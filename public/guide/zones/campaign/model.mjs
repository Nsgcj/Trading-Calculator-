// 4H campaign decision support. No broker APIs and no order submission.
const F=0.15;
const EPS=1e-9;
const n=x=>typeof x==='number'?x:typeof x==='string'&&x.trim()?Number(x):NaN;
const finite=x=>Number.isFinite(x);
const positive=x=>finite(x)&&x>0;
const nonnegative=x=>finite(x)&&x>=0;
const tfMin={ '1m':1,'3m':3,'5m':5,'10m':10,'15m':15,'30m':30,'45m':45,'1H':60,'2H':120,'3H':180,'4H':240,'6H':360,'8H':480,'12H':720,'1D':1440,'1W':10080 };
const roundQty=(steps,step)=>Number((steps*step).toPrecision(14));
const floorCents=x=>Math.floor(x*100+EPS)/100;
const epoch=x=>typeof x==='string'&&x.trim()&&/(Z|[+-]\d\d:\d\d)$/i.test(x.trim())?Date.parse(x):NaN;
const eventKey=x=>String(x??'').trim().toLowerCase();
export function planCampaign(input={}){
  const {side,localTF,triggerTF}=input, parentTF=input.parentTF||'4H', sign=side==='long'?1:side==='short'?-1:0;
  const draw=n(input.usableDrawdown), capInput=n(input.capPct), realized=n(input.realizedLoss),
    open=n(input.openRisk), working=n(input.workingRisk);
  if(![draw,realized,open,working].every(nonnegative)||!positive(capInput)||capInput>F*100)
    return {state:'WAIT',reason:'Enter current usable drawdown, a setup cap above 0% and at most 15%, and nonnegative losses and commitments.'};
  const dollar=n(input.manualCap), useManual=String(input.manualCap??'').trim()!=='';
  if(useManual&&!nonnegative(dollar))return {state:'WAIT',reason:'Enter a nonnegative dollar cap, or leave it blank.'};
  const requestedCap=floorCents(Math.min(draw*capInput/100,useManual?dollar:Infinity));
  const reserves=(input.previousTriggers??[]).filter(row=>row.reserve!==undefined);
  if(!reserves.every(row=>nonnegative(row.reserve)))return {state:'WAIT',reason:'Check the current page’s reserved amounts.'};
  const cap=Math.min(requestedCap,...reserves.map(row=>nonnegative(row.cap)?row.cap:requestedCap));
  const planned=reserves.reduce((sum,row)=>sum+row.reserve,0);
  const committed=realized+open+working+planned;
  const room=floorCents(Math.max(0,cap-committed));
  const budget={cap,realized,open,working,planned,room};
  const no=(reason,state='WAIT')=>({state,reason,budget});
  if(room<=0)return no('The campaign risk budget is exhausted.','SKIP');
  if(!input.parentActive)return no('The original higher-timeframe setup must still be active.');
  if(!input.freshTrigger)return no('No fresh, separately confirmed entry trigger. Do not add.');
  if(!input.verifiedPlan)return no('Verify the instrument, venue sizes, chart levels, stops, costs, and campaign commitments.');
  if(input.localFailed)return no('A failed local setup cannot become a runner. A new setup needs a fresh trigger.','SKIP');
  if(!sign||!tfMin[localTF]||!tfMin[parentTF]||tfMin[localTF]>=tfMin[parentTF]||!tfMin[triggerTF]||tfMin[triggerTF]>tfMin[localTF])
    return no('Choose long or short, a lower setup timeframe, and a trigger timeframe no higher than the setup.');
  const id=eventKey(input.eventId), time=epoch(input.triggerTime), from=epoch(input.triggerFrom), scan=epoch(input.reviewTime);
  if(!id||![time,from,scan].every(finite)||from>=time||time>scan||scan-time>tfMin[triggerTF]*60000)
    return no('Record a fresh trigger ID, its bar-open and bar-close times, and review time in ISO 8601 with an explicit offset. Review must be within one trigger bar.');
  const cutoffText=String(input.cutoffTime??'').trim(), cutoff=cutoffText?epoch(cutoffText):null;
  if(cutoffText&&(!finite(cutoff)||!String(input.cutoffSource??'').trim()))return no('Enter a cutoff with explicit time offset and the approved playbook or manual reason.');
  if(cutoff!==null&&scan>=cutoff)return no('The recorded plan cutoff has passed.','SKIP');
  for(const row of (input.previousTriggers??[])){
    const oldId=eventKey(row.id), oldFrom=epoch(row.from), oldTime=epoch(row.time);
    if(!oldId||![oldFrom,oldTime].every(finite)||oldFrom>=oldTime||oldTime>scan)return no('Check timestamps and event IDs in the previous-trigger log.');
    if(oldId===id||Math.max(oldFrom,from)<Math.min(oldTime,time)||oldTime===time)
      return no('This trigger was already allocated or overlaps an earlier trigger window. No second allocation.','SKIP');
  }
  const vals=['entry','localEdge','localStop','localTarget','parentEdge','parentStop','parentTarget','tick','minQty','qtyStep','pointUsd','unitCosts','partialPct','sizeLimit'].map(k=>n(input[k]));
  const [entry,localEdge,localStop,localTarget,parentEdge,parentStop,parentTarget,tick,minQty,step,pointUsd,unitCosts,partialPct,sizeLimit]=vals;
  if(!vals.slice(0,11).every(positive)||!nonnegative(unitCosts)||!positive(partialPct)||partialPct>=100||!positive(sizeLimit))
    return no('Enter positive structural prices, verified native tick/size limits, dollar point value, and a partial above 0% and below 100%. Enter nonnegative round-trip cost.');
  const parentLow=n(input.parentLow), parentHigh=n(input.parentHigh);
  if(!positive(parentLow)||!positive(parentHigh)||parentLow>=parentHigh||entry<parentLow||entry>parentHigh)
    return no('Enter the higher-timeframe zone low and high; the candidate entry must be inside both boundaries.');
  if((sign>0&&parentEdge>parentLow)||(sign<0&&parentEdge<parentHigh))
    return no('Higher-timeframe close invalidation must be at or beyond the loss-side zone boundary.');
  if(reserves.some(row=>row.parentTF&&(row.parentTF!==parentTF||row.side!==side||row.parentLow!==parentLow||row.parentHigh!==parentHigh)))
    return no('This candidate does not match the recorded parent zone and direction for this campaign.');
  if (![parentLow,parentHigh,entry,localEdge,localStop,localTarget,parentEdge,parentStop,parentTarget].every(x=>Math.abs(x/tick-Math.round(x/tick))<=1e-6))
    return no('All priced levels must align with the execution instrument’s price tick.');
  if(sign*(entry-localEdge)<=0||sign*(entry-parentEdge)<=0||sign*(localEdge-localStop)<=0||sign*(parentEdge-parentStop)<=0)
    return no('Both invalidation edges must be on the loss side of entry, and each hard stop strictly beyond its own edge.');
  if(sign*(localTarget-entry)<=0||sign*(parentTarget-localTarget)<=0)
    return no('The verified higher-timeframe objective must be beyond the nearby local target on the profit side.');
  const originalLocal=n(input.originalLocalStop), originalRunner=n(input.originalRunnerStop);
  if ([['originalLocalStop',originalLocal],['originalRunnerStop',originalRunner]].some(([key,value])=>String(input[key]??'').trim()&&!positive(value)))
    return no('Check the original stops, or leave them blank on the first planned entry.');
  if ((open>0||working>0)&&(!positive(originalLocal)||!positive(originalRunner)))return no('Enter both predeclared stops before planning an add to existing campaign exposure.');
  if ((positive(originalLocal)&&sign*(localStop-originalLocal)<-EPS)||(positive(originalRunner)&&sign*(parentStop-originalRunner)<-EPS))
    return no('Proposed stop would widen the predeclared risk.','SKIP');
  if(reserves.some(row=>positive(row.parentStop)&&sign*(parentStop-row.parentStop)<-EPS))return no('Proposed runner stop would widen a prior reservation in this campaign.','SKIP');
  const a=n(input.setupAtr), pa=n(input.parentAtr), lm=n(input.localMultiple), pm=n(input.parentMultiple);
  if(String(input.setupAtr??'').trim()&&!positive(a))return no('Use a positive ATR from the local setup timeframe, or leave it blank.');
  if(String(input.parentAtr??'').trim()&&!positive(pa))return no('Use a positive ATR from the higher setup timeframe, or leave it blank.');
  for(const [key,mult,atr] of [['localMultiple',lm,a],['parentMultiple',pm,pa]])if(String(input[key]??'').trim()&&(!positive(mult)||!positive(atr)))return no('An ATR multiplier needs a positive ATR from that setup timeframe and a positive multiplier.');
  const rLocal=Math.abs(entry-localStop)*pointUsd+unitCosts;
  const rRunner=Math.abs(entry-parentStop)*pointUsd+unitCosts;
  if(![rLocal,rRunner].every(positive))return no('Check the stop distances and costs.');
  const minSteps=Math.ceil(minQty/step-EPS);
  let maxSteps=Math.floor(Math.min(sizeLimit,room/Math.min(rLocal,rRunner))/step);
  if(!Number.isSafeInteger(minSteps)||!Number.isSafeInteger(maxSteps))return no('Quantity precision does not fit the sizing grid.');
  const split=units=>{
    const l=Math.floor(units*partialPct/100+EPS), r=units-l;
    return {lp:l,rp:r,risk:roundQty(l,step)*rLocal+roundQty(r,step)*rRunner};
  };
  let lo=0,hi=maxSteps;
  while(lo<hi){const mid=lo+Math.ceil((hi-lo)/2); if(split(mid).risk<=room)lo=mid;else hi=mid-1;}
  const {lp,rp,risk}=split(lo);
  if(lp<minSteps||rp<minSteps)return no('The local partial or runner is below minimum legal size. Skip this two-part plan. A single futures contract cannot be split: separately plan either a full local exit or a full runner. Use a smaller contract only if your venue permits it and you verify its specs.','SKIP');
  const lq=roundQty(lp,step), rq=roundQty(rp,step);
  const localNet=Math.abs(localTarget-entry)*pointUsd-unitCosts;
  const runnerNet=Math.abs(parentTarget-entry)*pointUsd-unitCosts;
  if(!(localNet>0&&runnerNet>0))return no('A modeled target does not clear estimated round-trip costs.','SKIP');
  const local={qty:lq,edge:localEdge,stop:localStop,target:localTarget,risk:lq*rLocal,netAtTarget:lq*localNet};
  const runner={qty:rq,edge:parentEdge,stop:parentStop,target:parentTarget,risk:rq*rRunner,netAtTarget:rq*runnerNet};
  return {state:'PLAN',riskIfBoth:planned+risk,reason:'Review only. No orders, no automatic adds.',budget,local,runner,totalRisk:risk,
    firstOnlyR:(local.netAtTarget-runner.risk)/risk, bothTargetsR:(local.netAtTarget+runner.netAtTarget)/risk,
    cutoff:cutoffText?{time:cutoffText,source:String(input.cutoffSource).trim()}:null,
    parentTF,actualLocalPct:lq/(lq+rq)*100,actualRunnerPct:rq/(lq+rq)*100,
    atr:positive(a)?{frame:localTF,targetDistanceAtr:Math.abs(localTarget-entry)/a,candidate:positive(lm)?entry+sign*a*lm:null}:null,
    parentAtr:positive(pa)?{frame:parentTF,targetDistanceAtr:Math.abs(parentTarget-entry)/pa,candidate:positive(pm)?entry+sign*pa*pm:null}:null};
}