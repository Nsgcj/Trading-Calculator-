// Reconcile only user-reported fills. No feed, broker, order, or automatic confirmation.
const v=x=>typeof x==='number'?x:typeof x==='string'&&x.trim()?Number(x):NaN;
const pos=x=>Number.isFinite(x)&&x>0;
const nonneg=x=>Number.isFinite(x)&&x>=0;
const clean=x=>String(x??'').trim();
const grid=(x,t)=>pos(t)&&Number.isSafeInteger(Math.round(x/t))&&Math.abs(x/t-Math.round(x/t))<=1e-7;
const qround=x=>Number(x.toPrecision(14));
const clock=x=>typeof x==='string'&&/(Z|[+-]\d\d:\d\d)$/i.test(clean(x))?Date.parse(x):NaN;
const dir=x=>x==='long'?1:x==='short'?-1:0;
const risk=(side,price,stop,qty,point,cost)=>qty*(Math.abs(price-stop)*point+cost);
const lossSide=(side,price,stop)=>dir(side)*(price-stop)>0;
const wait=reason=>({state:'WAIT',reason});
function parts(r){return r.parts??{};}
export function checkActualFill(raw,context,reservation,existing=[]){
 const fillId=clean(raw.fillId), source=clean(raw.source), price=v(raw.price), time=clock(raw.time), review=clock(context.reviewTime);
 const point=v(context.pointUsd), tick=v(context.tick), step=v(context.qtyStep), cost=v(raw.cost), local=v(raw.localQty), runner=v(raw.runnerQty);
 const localStop=v(raw.localStop), runnerStop=v(raw.runnerStop), target=v(context.parentTarget), side=context.side;
 if(!fillId||existing.some(r=>r.fillId.toLowerCase()===fillId.toLowerCase())||!source)return wait('Use a unique actual fill ID and the original zone or candidate label.');
 if(!Number.isFinite(time)||!Number.isFinite(review)||time>review)return wait('Enter the actual fill and review timestamps with explicit offsets; the fill cannot be in the future.');
 if(!raw.verified||!dir(side)||!pos(point)||!pos(tick)||!pos(step)||!nonneg(cost)||!pos(target)||!pos(price)||!grid(price,tick))
  return wait('Verify exact fill price, venue tick and quantity grid, dollar value, original stop(s), common objective and round-trip cost.');
 if(![local,runner].every(x=>nonneg(x)&&grid(x,step))||!(local+runner>0))return wait('Enter actual part quantities on the venue grid; use zero for any unfilled part.');
 if((local>0&&(!pos(localStop)||!grid(localStop,tick)))||(runner>0&&(!pos(runnerStop)||!grid(runnerStop,tick))))return wait('Enter the verified original protection for each filled part on the price grid.');
 if(reservation&&(!reservation.parts||reservation.side!==side||!['yes','no'].includes(raw.working)))return wait('Select whether the rest of this same reserve is actually still working.');
 if(reservation){const p=parts(reservation);if((local>0&&p.local?.stop!==localStop)||(runner>0&&p.runner?.stop!==runnerStop))return wait('Stops do not match the original reservation. Reconcile the verified original stop prices; never widen them here.');}
 const protective=(local===0||lossSide(side,price,localStop))&&(runner===0||lossSide(side,price,runnerStop));
 const parentLow=v(reservation?.parentLow??context.parentLow), parentHigh=v(reservation?.parentHigh??context.parentHigh);
 const sourceLow=v(reservation?.zoneLow), sourceHigh=v(reservation?.zoneHigh);
 const outsideZone=(pos(parentLow)&&pos(parentHigh)&&(price<parentLow||price>parentHigh))||(pos(sourceLow)&&pos(sourceHigh)&&(price<sourceLow||price>sourceHigh));
 const perLeg={
  local:{qty:local,stop:local?localStop:null,risk:local?risk(side,price,localStop,local,point,cost):0},
  runner:{qty:runner,stop:runner?runnerStop:null,risk:runner?risk(side,price,runnerStop,runner,point,cost):0}
 };
 const actualRisk=perLeg.local.risk+perLeg.runner.risk;
 if(!nonneg(actualRisk))return wait('Risk is outside supported numeric range.');
 return {state:'RECORDED',fill:{fillId,source,price,time:clean(raw.time),qty:qround(local+runner),side,target,cost,risk:actualRisk,
    legs:perLeg,reservationId:reservation?.id??null,working:raw.working==='yes',protective,outsideZone}};
}
export function projectFills(reservations=[],fills=[],baseCap=null,perEntryMax=null){
 const actualOpenRisk=fills.reduce((s,x)=>s+x.risk,0), actualQty=fills.reduce((s,x)=>s+x.qty,0);
 const actualAvg=actualQty>0?fills.reduce((s,x)=>s+x.qty*x.price,0)/actualQty:null;
 const objectives=[...new Set(fills.map(x=>x.target))];
 const problems=fills.filter(x=>!x.protective).map(x=>x.source+': reported fill is at or beyond its original stop. Verify actual broker protection before any increase.');
 for(const x of fills)if(x.outsideZone)problems.push(x.source+': reported fill is outside its mapped zone. Actual risk is included; no further increases until reconciled.');
 if(nonneg(perEntryMax)){
  const manual=new Map();
  for(const x of fills)if(!x.reservationId){const key=x.source.toLowerCase();manual.set(key,(manual.get(key)??0)+x.risk);}
  for(const [key,total] of manual)if(total>perEntryMax+1e-7)problems.push(key+': manually reported entry exceeds the frozen 2% swing entry limit.');
 }
 const rows=reservations.map(r=>{
  const booked=fills.filter(x=>x.reservationId===r.id), p=parts(r);
  if(!booked.length||!r.parts)return {...r,openRisk:0,openQty:0};
  const remain=booked.at(-1).working;
  const local=qround((p.local?.qty??0)-booked.reduce((s,x)=>s+x.legs.local.qty,0));
  const runner=qround((p.runner?.qty??0)-booked.reduce((s,x)=>s+x.legs.runner.qty,0));
  const unit=k=>p[k]?.qty>0?p[k].risk/p[k].qty:0;
  const localQty=remain?Math.max(0,local):0, runnerQty=remain?Math.max(0,runner):0;
  const reserve=localQty*unit('local')+runnerQty*unit('runner');
  const openRisk=booked.reduce((s,x)=>s+x.risk,0);
  const allowance=Math.min(nonneg(r.allowance)?r.allowance:r.reserve,nonneg(perEntryMax)?perEntryMax:Infinity);
  if(local<-1e-8||runner<-1e-8)problems.push(r.label+': actual quantity exceeds the original planned leg. Reconcile before increasing exposure.');
  if(openRisk+reserve>allowance+1e-7)problems.push(r.label+': remaining reserve plus actual stop risk exceeds this row’s frozen allowance.');
  return {...r,reserve,openRisk,openQty:booked.reduce((s,x)=>s+x.qty,0),workingParts:{local:localQty,runner:runnerQty}};
 });
 return {rows,actualOpenRisk,actualQty,actualAvg,baseCap,problems,objective:objectives.length===1?objectives[0]:null};
}
export function rankNextCandidates({input={},ledger,budget,batchRows=[]}={}){
 if(!ledger||!(ledger.actualQty>0)||!budget)return {rows:[],best:null,reason:'Record an actual fill before comparing the next candidates.'};
 const sign=dir(input.side), scan=clock(input.reviewTime), target=v(input.parentTarget);
 const rows=[];
 const currentCutoff=clock(input.cutoffTime);
 const validWatch=input.parentActive&&input.verifiedPlan&&!input.localFailed&&!ledger.problems.length&&!budget.policyMismatch&&
  Number.isFinite(scan)&&(!clean(input.cutoffTime)||(Number.isFinite(currentCutoff)&&scan<currentCutoff))&&
  budget.committed<=budget.cap+1e-7&&ledger.objective===target;
 for(const r of ledger.rows){
  const localQty=r.workingParts?.local??r.parts?.local?.qty??0, runnerQty=r.workingParts?.runner??r.parts?.runner?.qty??0;
  const q=localQty+runnerQty;
  if(!(q>0))continue;
  const label=r.label??r.id, before=ledger.actualAvg, after=(before*ledger.actualQty+r.entry*q)/(ledger.actualQty+q);
  const modeledOpen=budget.open+r.reserve;
  const rrr=r.reserve>0?(sign*(target-r.entry)*v(input.pointUsd)-v(r.unitCosts))*q/r.reserve:null;
  const expiry=clock(r.expiresAt);
  const status=ledger.objective!==target||!input.parentActive||!input.verifiedPlan||input.localFailed||r.parentTarget!==target||r.side!==input.side||r.parentTF!==(input.parentTF||'4H')||r.parentLow!==v(input.parentLow)||r.parentHigh!==v(input.parentHigh)||r.parentStop!==v(input.parentStop)||
   v(r.pointUsd)!==v(input.pointUsd)||v(r.tick)!==v(input.tick)||v(r.step)!==v(input.qtyStep)||!lossSide(r.side,target,r.entry)?'INVALID':
   !Number.isFinite(scan)||!Number.isFinite(expiry)?'UNCONFIRMED':
   scan>=expiry||(Number.isFinite(currentCutoff)&&scan>=currentCutoff)?'EXPIRED':
   ledger.problems.length||budget.policyMismatch||budget.committed>budget.cap+1e-7?'BLOCKED':sign*(before-after)<=0?'NO PRICE IMPROVEMENT':
   rrr>0?'FEASIBLE':'INVALID';
  rows.push({label,status,entry:r.entry,before,after,improvement:sign*(before-after),qty:q,incrementalRisk:r.reserve,incrementalR:rrr,modeledOpen,sharedRisk:budget.committed});
 }
 for(const r of batchRows){
  if(ledger.rows.some(o=>o.label===r.label&&o.entry===r.entry))continue;
  const q=r.qty??0;
  const after=q>0?(ledger.actualAvg*ledger.actualQty+r.entry*q)/(ledger.actualQty+q):null;
  const gain=q>0?sign*(target-r.entry)*v(input.pointUsd)*q-(r.fees??NaN):null;
  const incrementalR=q>0&&r.risk>0&&Number.isFinite(gain)?gain/r.risk:null;
  const improvement=after===null?null:sign*(ledger.actualAvg-after);
  const watch=validWatch&&r.state==='PREVIEW'&&q>0&&r.risk<=budget.room+1e-7&&improvement>0&&incrementalR>0;
  rows.push({label:r.label,entry:r.entry,status:r.state==='PREVIEW'?'UNCONFIRMED':r.state==='SKIP'?'BLOCKED':'INVALID',qty:q,watch,
   before:ledger.actualAvg,after,improvement,incrementalR,
   incrementalRisk:r.risk??null,modeledOpen:q>0?budget.open+r.risk:null,sharedRisk:q>0?budget.committed+r.risk:null});
 }
 const best=rows.filter(r=>r.status==='FEASIBLE').sort((a,b)=>b.improvement-a.improvement||b.incrementalR-a.incrementalR)[0]??null;
 const bestWatch=rows.filter(r=>r.watch).sort((a,b)=>b.improvement-a.improvement||b.incrementalR-a.incrementalR)[0]??null;
 return {rows,best,bestWatch,reason:best?'Best modeled price improvement among feasible confirmed candidates; ties use cost-aware R. Not a recommendation to enter.':'No independently confirmed, feasible improvement in this view.'};
}
