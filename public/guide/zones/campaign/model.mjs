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
function readBudget(input){
  const draw=n(input.usableDrawdown), capInput=n(input.capPct), realized=n(input.realizedLoss),
    externalOpen=n(input.openRisk), actualOpen=n(input.actualOpenRisk??0), working=n(input.workingRisk);
  const open=externalOpen+actualOpen;
  if(![draw,realized,externalOpen,actualOpen,working].every(nonnegative)||!positive(capInput)||capInput>F*100)
    return {state:'WAIT',reason:'Enter current usable drawdown, a setup cap above 0% and at most 15%, and nonnegative losses and commitments.'};
  const dollar=n(input.manualCap), useManual=String(input.manualCap??'').trim()!=='';
  if(useManual&&!nonnegative(dollar))return {state:'WAIT',reason:'Enter a nonnegative dollar cap, or leave it blank.'};
  const requestedCap=floorCents(Math.min(draw*capInput/100,useManual?dollar:Infinity));
  const reserves=(input.previousTriggers??[]).filter(row=>row.reserve!==undefined);
  if(!reserves.every(row=>nonnegative(row.reserve)))return {state:'WAIT',reason:'Check the current page’s reserved amounts.'};
  const policy=input.swingScale===true?'swing':'legacy';
  const drawBasis=Math.min(draw,nonnegative(input.ledgerDrawBasis)?input.ledgerDrawBasis:draw,...reserves.map(row=>nonnegative(row.drawBasis)?row.drawBasis:draw));
  const perEntryMax=policy==='swing'?floorCents(drawBasis*0.02):null;
  const policyMismatch=(input.ledgerPolicy&&input.ledgerPolicy!==policy)||reserves.some(row=>row.policy&&row.policy!==policy);
  const cap=Math.min(requestedCap,nonnegative(input.ledgerCap)?input.ledgerCap:requestedCap,...reserves.map(row=>nonnegative(row.cap)?row.cap:requestedCap));
  const planned=reserves.reduce((sum,row)=>sum+row.reserve,0);
  const committed=realized+open+working+planned;
  const room=floorCents(Math.max(0,cap-committed));
  return {cap,realized,open,actualOpen,externalOpen,working,planned,room,committed,policy,policyMismatch,drawBasis,perEntryMax};
}
export const campaignBudget=readBudget;
export function planCampaign(input={},staged=null){return assessCandidate(input,null,staged);}
function assessCandidate(input,previewAllowance,staged=null){
  const {side,localTF,triggerTF}=input, parentTF=input.parentTF||'4H', sign=side==='long'?1:side==='short'?-1:0;
  const contextBudget=readBudget(input);
  if(contextBudget.state)return contextBudget;
  const {planned,open,externalOpen,working}=contextBudget;
  const reserves=(input.previousTriggers??[]).filter(row=>row.reserve!==undefined);
  if(staged!==null&&(!nonnegative(staged.allowance)||!positive(staged.qtyCap)))
    return {state:'WAIT',reason:'Recalculate this candidate in batch allocation first.',budget:contextBudget};
  const room=Math.min(contextBudget.room,contextBudget.perEntryMax??Infinity,previewAllowance??Infinity,staged?.allowance??Infinity);
  const budget=contextBudget;
  const no=(reason,state='WAIT')=>({state,reason,budget});
  if(budget.policyMismatch)return no('This campaign already has records under a different risk policy. Use the original policy and campaign ID.','SKIP');
  if(input.fillBookHold)return no('An actual fill needs reconciliation or exceeded its frozen allowance. No increases.','SKIP');
  if(room<=0)return no('The campaign risk budget is exhausted.','SKIP');
  if(!input.parentActive)return no('The original higher-timeframe setup must still be active.');
  if(previewAllowance===null&&!input.freshTrigger)return no('No fresh, separately confirmed entry trigger. Do not add.');
  if(!input.verifiedPlan)return no('Verify the instrument, venue sizes, chart levels, stops, costs, and campaign commitments.');
  if(input.localFailed)return no('A failed local setup cannot become a runner. A new setup needs a fresh trigger.','SKIP');
  const ownerApproval=input.ownerTriggerApproved===true&&triggerTF===parentTF&&String(input.triggerPlaybook??'').trim()!=='';
  if(!sign||!tfMin[localTF]||!tfMin[parentTF]||tfMin[localTF]>=tfMin[parentTF]||(previewAllowance===null&&(!tfMin[triggerTF]||(tfMin[triggerTF]>tfMin[localTF]&&!ownerApproval))))
    return no('Choose direction and a lower setup timeframe. A higher trigger is allowed only on the owning timeframe with the named approved swing playbook.');
  const id=eventKey(input.eventId), time=epoch(input.triggerTime), from=epoch(input.triggerFrom), scan=epoch(input.reviewTime);
  if(previewAllowance===null&&(!id||![time,from,scan].every(finite)||from>=time||time>scan||scan-time>tfMin[triggerTF]*60000))
    return no('Record a fresh trigger ID, its bar-open and bar-close times, and review time in ISO 8601 with an explicit offset. Review must be within one trigger bar.');
  const cutoffText=String(input.cutoffTime??'').trim(), cutoff=cutoffText?epoch(cutoffText):null;
  if(cutoffText&&(!finite(cutoff)||!String(input.cutoffSource??'').trim()))return no('Enter a cutoff with explicit time offset and the approved playbook or manual reason.');
  if(previewAllowance!==null&&cutoff!==null&&!finite(scan))return no('Enter the review time to check the recorded cutoff.');
  if(cutoff!==null&&scan>=cutoff)return no('The recorded plan cutoff has passed.','SKIP');
  if(previewAllowance===null)for(const row of (input.previousTriggers??[])){
    const oldId=eventKey(row.id), oldFrom=epoch(row.from), oldTime=epoch(row.time);
    if(!oldId||![oldFrom,oldTime].every(finite)||oldFrom>=oldTime||oldTime>scan)return no('Check timestamps and event IDs in the previous-trigger log.');
    if(oldId===id||Math.max(oldFrom,from)<Math.min(oldTime,time)||oldTime===time)
      return no('This trigger was already allocated or overlaps an earlier trigger window. No second allocation.','SKIP');
  }
  const vals=['entry','localEdge','localStop','localTarget','parentEdge','parentStop','parentTarget','tick','minQty','qtyStep','pointUsd','unitCosts','partialPct','sizeLimit'].map(k=>n(input[k]));
  const [entry,localEdge,localStop,localTarget,parentEdge,parentStop,parentTarget,tick,minQty,step,pointUsd,unitCosts,partialPct,venueSizeLimit]=vals;
  const sizeLimit=Math.min(venueSizeLimit,staged?.qtyCap??Infinity);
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
  if ((open>0||working>0)&&((!positive(originalLocal)&&(!input.actualOnlyRunner||externalOpen>0||working>0))||(!positive(originalRunner)&&!positive(n(input.protectedActualRunnerStop)))))return no('Enter both predeclared stops before planning an add to existing campaign exposure.');
  if ((positive(originalLocal)&&sign*(localStop-originalLocal)<-EPS)||(positive(originalRunner)&&sign*(parentStop-originalRunner)<-EPS))
    return no('Proposed stop would widen the predeclared risk.','SKIP');
  if(reserves.some(row=>positive(row.parentStop)&&sign*(parentStop-row.parentStop)<-EPS))return no('Proposed runner stop would widen a prior reservation in this campaign.','SKIP');
  if(positive(n(input.protectedActualRunnerStop))&&sign*(parentStop-n(input.protectedActualRunnerStop))<-EPS)return no('Proposed runner stop would widen the recorded actual runner protection.','SKIP');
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
    expiresAt:previewAllowance===null?new Date(Math.min(time+tfMin[triggerTF]*60000,cutoff??Infinity)).toISOString():null,
    parentTF,actualLocalPct:lq/(lq+rq)*100,actualRunnerPct:rq/(lq+rq)*100,
    atr:positive(a)?{frame:localTF,targetDistanceAtr:Math.abs(localTarget-entry)/a,candidate:positive(lm)?entry+sign*a*lm:null}:null,
    parentAtr:positive(pa)?{frame:parentTF,targetDistanceAtr:Math.abs(parentTarget-entry)/pa,candidate:positive(pm)?entry+sign*pa*pm:null}:null};
}
const zoneTypes=new Set(['fvg','ob','liquidity','other']);
export function planBatch(input={},zones=[]){
  const budget=readBudget(input);
  if(budget.state)return budget;
  if(!Array.isArray(zones)||zones.length<1||zones.length>12)return {state:'WAIT',reason:'Choose 1 to 12 entry zones.',budget};
  const weights=zones.map(z=>String(z.weight??'').trim()===''?1:n(z.weight));
  if(weights.some(w=>!nonnegative(w))||!weights.some(positive))
    return {state:'WAIT',reason:'Use nonnegative relative weights and a positive weight on at least one row.',budget};
  const maxWeight=Math.max(...weights), normalized=weights.map(w=>w/maxWeight), sum=normalized.reduce((a,w)=>a+w,0);
  const near=n(input.parentLow), far=n(input.parentHigh), tick=n(input.tick), parentEdge=n(input.parentEdge), parentStop=n(input.parentStop);
  const batchLimit=n(input.sizeLimit), step=n(input.qtyStep);
  if(!positive(batchLimit)||!positive(step)||!Number.isSafeInteger(Math.floor(batchLimit/step)))
    return {state:'WAIT',reason:'Enter the verified combined quantity limit and legal quantity step.',budget};
  const maxSteps=Math.floor(batchLimit/step+EPS);
  const prepared=zones.map((z,i)=>{
    const low=n(z.low),high=n(z.high),entry=n(z.entry), localStop=n(z.localStop), type=String(z.type??'').trim().toLowerCase();
    const timeframe=String(z.sourceTF??'').trim()||input.localTF;
    const geometry=positive(low)&&positive(high)&&positive(entry)&&high>=low&&(high>low||type==='liquidity')&&entry>=low&&entry<=high;
    const allowance=Math.min(budget.perEntryMax??Infinity,floorCents(budget.room*normalized[i]/sum));
    const qtyCap=roundQty(Math.floor(maxSteps*normalized[i]/sum+EPS),step);
    const label=String(z.label??'').trim()||'Zone '+(i+1);
    const width=high>=low&&positive(low)?high-low:null;
    const dist=(level)=>positive(entry)&&positive(level)?Math.abs(entry-level):null;
    const overlapWith=zones.flatMap((o,j)=>i!==j&&geometry&&positive(n(o.low))&&positive(n(o.high))&&n(o.low)<=n(o.high)&&Math.max(low,n(o.low))<=Math.min(high,n(o.high))?[j+1]:[]);
    return {i,label,type,timeframe,low,high,entry,localStop,parentStop,width,allowance,qtyCap,overlapWith,distances:{invalidation:dist(parentEdge),localStop:dist(localStop),parentStop:dist(parentStop)},z,geometry};
  });
  const rows=prepared.map(({z,geometry,...row})=>{
    const no=(reason,state='WAIT')=>({...row,state,reason,qty:0,localQty:0,runnerQty:0,risk:0,fees:0});
    if(row.allowance<=0)return no('No assigned risk; this row receives no size.','SKIP');
    if(!zoneTypes.has(row.type)||!geometry)return no('Enter the type, valid zone low/high and a planned fill inside the zone. Only a liquidity point may have equal bounds.');
    if(!positive(near)||!positive(far)||near>=far||row.low<near||row.high>far)
      return no('The entire candidate zone must be inside the higher-timeframe zone.');
    if(positive(tick)&&[row.low,row.high].some(x=>Math.abs(x/tick-Math.round(x/tick))>1e-6))
      return no('Use chart bounds aligned with the execution instrument’s price tick.');
    if(row.qtyCap<=0)return no('This row’s quantity allowance is below one legal increment.','SKIP');
    const plan=assessCandidate({...input,sizeLimit:row.qtyCap,localTF:row.timeframe,entry:row.entry,localEdge:z.localEdge,localStop:row.localStop,localTarget:z.localTarget,
      localFailed:z.localFailed===true,setupAtr:z.setupAtr,localMultiple:null,parentMultiple:null},row.allowance);
    if(plan.state!=='PLAN')return no(plan.reason,plan.state);
    const qty=Number((plan.local.qty+plan.runner.qty).toPrecision(14));
    return {...row,state:'PREVIEW',reason:row.overlapWith.length?'Overlaps another row. Confirm a distinct underlying event before any reserve.':'Planning only. Separate fresh trigger still required.',
      qty,localQty:plan.local.qty,runnerQty:plan.runner.qty,risk:plan.totalRisk,fees:qty*n(input.unitCosts)};
  });
  const assigned=rows.reduce((a,r)=>a+r.allowance,0);
  const newRisk=rows.reduce((a,r)=>a+r.risk,0);
  const newFees=rows.reduce((a,r)=>a+r.fees,0);
  const committed=budget.planned+budget.open+budget.working+budget.realized;
  const newQty=rows.reduce((a,r)=>a+r.qty,0);
  if (assigned>budget.room+EPS||newRisk>budget.room+EPS||newQty>batchLimit+EPS)
    return {state:'WAIT',reason:'The candidate allocations exceeded remaining risk. Check the budget and weights.',budget};
  return {state:'PREVIEW',reason:'Planning only. No candidate was reserved; confirm each independently in the sequential planner.',budget,rows,assigned,newRisk,newFees,newQty,
    allFillStops:budget.planned+budget.open+budget.working+newRisk,capCharge:committed+newRisk,
    unusedAssignedRisk:Math.max(0,assigned-newRisk),unassignedRoom:Math.max(0,budget.room-assigned)};
}
