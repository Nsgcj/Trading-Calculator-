import {getHeadroom,roundQuantityDown,contractLookupCurrent,accountQuantityCap} from '../../../engine.mjs';
import {campaignBudget} from './model.mjs';
const n=x=>String(x??'').trim()===''?NaN:Number(x);
const pos=x=>Number.isFinite(x)&&x>0;
export const reviewTTL=15*60*1000;
export function accountRoom(account){
 const usable=account?.verified===true?getHeadroom(account)?.usable:undefined;
 return Number.isFinite(usable)?usable:undefined;
}
export function profileSpecs(spec,now=Date.now()){
 if(!spec?.verified||spec.platform==='hyperliquid'||!contractLookupCurrent(spec.lookupAt,now))return null;
 const tick=n(spec.tickSize),qtyStep=n(spec.quantityStep),minQty=n(spec.minQuantity),pointUsd=n(spec.pointValueQuote)*n(spec.quoteToUSD);
 if(![tick,qtyStep,minQty,pointUsd].every(pos)||minQty<qtyStep||spec.platform==='futures'&&(qtyStep!==1||!Number.isInteger(minQty)))return null;
 return {tick,qtyStep,minQty,pointUsd};
}
export function campaignProfileQuantityCap(account,instrument,entered) {
 const cap=accountQuantityCap(account,instrument);
 if(cap.error)return {error:cap.error};
 if(cap.maxQuantity==null)return {sizeLimit:entered};
 const qty=n(entered);
 if(!Number.isFinite(qty)||qty<0)return {error:'Enter a verified remaining quantity ceiling before sizing.'};
 return {sizeLimit:Math.min(qty,cap.maxQuantity)};
}
export function quickCampaignSize(input,{entry,edge,stop,verifiedAt,now=Date.now(),platform,minNotional}={}){
 if(!Number.isFinite(verifiedAt)||now<verifiedAt||now-verifiedAt>=reviewTTL)return {reason:'Verify current drawdown and exact venue specs before sizing.'};
 if(input.fillBookHold)return {reason:'Recorded fill review is on hold. Resolve the fill ledger before sizing an increase.'};
 const b=campaignBudget({...input,swingScale:true});
 if(b.state||b.policyMismatch)return {reason:b.reason??'Use a separate campaign ID for a new risk policy.'};
 const budget=Math.min(b.room,b.perEntryMax),s=input.side==='long'?1:input.side==='short'?-1:0;
 const [e,i,t,tick,step,min,point,cost]=[entry,edge,stop,input.tick,input.qtyStep,input.minQty,input.pointUsd,input.unitCosts].map(n);
 if(!s||![e,i,t,tick,step,min,point].every(pos)||!Number.isFinite(cost)||cost<0||(e-i)*s<=0||(i-t)*s<=0||
    [e,t].some(x=>Math.abs(x/tick-Math.round(x/tick))>1e-7)||platform==='futures'&&(step!==1||!Number.isInteger(min)))
  return {budget,perEntry:b.perEntryMax,reason:'Check direction, entry, invalidation, tick-aligned hard stop, exact quantity specs and round-trip costs.'};
 const low=n(input.parentLow),high=n(input.parentHigh);
 if(pos(low)&&pos(high)&&low<=high&&(e<low||e>high))
  return {budget,perEntry:b.perEntryMax,reason:'Entry is outside the entered higher-timeframe setup bounds.'};
 const perUnit=(e-t)*s*point+cost,c=n(input.sizeLimit);
 if(!Number.isFinite(c)||c<0)return {budget,perEntry:b.perEntryMax,reason:'Enter a verified remaining quantity ceiling before sizing.'};
 const bound=Math.min(budget/perUnit,c);
 let qty=roundQuantityDown(bound,step);
 if(qty>bound||qty*perUnit>budget)qty=roundQuantityDown(qty-step,step);
 if(qty<min||(minNotional>0&&qty*e*n(input.pointUsd)<minNotional))return {budget,perEntry:b.perEntryMax,reason:'No legal size fits this stop, venue minimum and remaining risk.'};
 return {qty,budget,perEntry:b.perEntryMax,loss:qty*perUnit,room:b.room};
}
