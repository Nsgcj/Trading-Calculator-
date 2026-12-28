import {RISK_TIERS, MAX_EXECUTION_RISK_FRACTION,DEFAULT_ACCOUNTS,DEFAULT_INSTRUMENTS,getHeadroom,getRiskBudget,sizePosition,resolveSizingSpec,accountQuantityCap} from '../../engine.mjs';
import {mergeVestAccounts,readVestRoster} from '../../vest-accounts.mjs';
import {getContestInstrumentLimit,PHIDIAS_ADVENT_2026} from '../../contests.mjs';

const num=x=>x===null||x===undefined||String(x).trim()===''?NaN:Number(x);
const pos=x=>Number.isFinite(x)&&x>0;
const cents=x=>Math.floor(x*100+1e-8)/100;
export function savedProfiles(store){
 let saved={};try{saved=JSON.parse(store?.getItem('chicken-man-riskdesk-v1'))??{};}catch{}
 const merge=(items,presets)=>{const valid=Array.isArray(items)?items.filter(a=>typeof a?.id==='string'):[];const ids=new Set(valid.map(o=>o.id));return [...valid,...presets.filter(o=>!ids.has(o.id))];};
 return {accounts:mergeVestAccounts(merge(saved.accounts,DEFAULT_ACCOUNTS),readVestRoster(store)),
  instruments:merge(saved.instruments,DEFAULT_INSTRUMENTS),accountId:saved.accountId,instrumentId:saved.instrumentId};
}

export function matchInstrument(account,chart,instruments,selected){
 const choices=instruments.filter(i=>i.platform===account.platform&&((i.reference??i.symbol)===(chart.reference??chart.symbol)||i.id===chart.id));
 const instrument=choices.find(i=>i.id===selected)||choices.find(i=>i.id===chart.id)||choices.find(i=>i.id===account.instrumentId)
  ||(choices.length===1?choices[0]:null);
 return {choices,instrument};
}

export function bufferedStop(side,invalidation,tick,ticks){
 if(!pos(invalidation)||!pos(tick)||!Number.isInteger(ticks)||ticks<1||ticks>100)return null;
 const units=invalidation/tick;
 const raw=side==='long'?Math.floor(units+1e-9)-ticks:Math.ceil(units-1e-9)+ticks;
 const result=Number((raw*tick).toPrecision(12));
 return pos(result)?result:null;
}

export function planAccount({account,instrument,entry,anchor,invalidation,zones=[],firstPullback={},attempts=3,drawdownLimit,tradeRisk,riskTier,buffer=2,wick,now,compatible=true,enforceSetupCap=false}){
 const anchored=anchor!==undefined,e=num(anchored?anchor:entry),inv=num(invalidation),n=num(attempts),t=num(buffer);
 const userDraw=num(drawdownLimit), userRisk=num(tradeRisk);
 const manualDraw=String(drawdownLimit??'').trim()!=='',manualRisk=String(tradeRisk??'').trim()!=='';
 const draw=getHeadroom(account), savedBudget=getRiskBudget(account,1);
 const effective=Number.isFinite(savedBudget)?Math.min(savedBudget,manualDraw?userDraw:savedBudget):null;
 const tier=RISK_TIERS.find(item=>item.key===riskTier);
 const tierBudget=tier&&Number.isFinite(effective) ? getRiskBudget(account,tier.initial/100,manualDraw?userDraw:undefined) : null;
 const profileMax=getRiskBudget(account,MAX_EXECUTION_RISK_FRACTION,manualDraw?userDraw:undefined);
 const requestedCap=Number.isFinite(effective)&&(!manualDraw||userDraw>=0)
  ?manualRisk?(Number.isFinite(userRisk)&&userRisk>=0?cents(Math.min(effective,userRisk,tierBudget??Infinity)):null)
   :tierBudget!==null?cents(tierBudget):Number.isInteger(n)&&n>=1&&n<=50?cents(effective/n):null:null;
 const cap=!enforceSetupCap?requestedCap:requestedCap===null||profileMax===null?null:cents(Math.min(requestedCap,profileMax));
 const count=zones.length+(anchored?0:1);
 const base={drawdown:draw?.raw??null,available:effective,cap,perZone:cap===null||!count?null:cents(cap/count),count};
 if(!draw)return {...base,next:'Set remaining drawdown for this account.'};
 if(cap===null)return {...base,next:'Check drawdown, maximum risk per trade or the number of ideas to cover.'};
 if(cap===0)return {...base,next:'No trade: no idea budget remains.'};
 if(!pos(e)||!pos(inv)||e===inv)return {...base,next:!pos(e)?(anchored?'Enter the BOS return-to-origin level.':'Enter the main entry.'):'Enter a different main invalidation price.'};
 if(!instrument)return {...base,next:'Choose the executable instrument for this account.'};
 if(!compatible)return {...base,next:'Confirm the same price levels apply on this executable instrument.'};
 const side=e>inv?'long':'short', sign=side==='long'?1:-1;
 const extreme=num(wick);
 if(String(wick??'').trim()&&!pos(extreme))return {...base,next:'Enter a positive wick extreme, or clear it.'};
 if(pos(extreme)&&sign*(inv-extreme)<0)return {...base,next:'The wick extreme must be beyond main invalidation on the loss side.'};
 const edge=pos(extreme)?extreme:inv;
 const atPrice=price=>num(resolveSizingSpec(instrument,price)?.tickSize);
 const tick=atPrice(edge), stop=bufferedStop(side,edge,tick,t);
 if(stop===null)return {...base,next:'Check the instrument tick and stop buffer.'};
 const venueCap=account.contestId===PHIDIAS_ADVENT_2026.id||account.id===PHIDIAS_ADVENT_2026.id
  ?getContestInstrumentLimit(PHIDIAS_ADVENT_2026.id,instrument)?.maxQuantity:null;
 const classCap=accountQuantityCap(account,instrument);
 if(classCap.error)return {...base,next:classCap.error};
 const limits=[num(classCap.maxQuantity),num(venueCap)].filter(x=>Number.isFinite(x)&&x>=0);
 const accountCopy=(split)=>limits.length?{...account,maxQuantity:Math.min(...limits)/(split?count:1)}:account;
 const size=(price,stopPrice,split)=>{
  const risk=split?base.perZone:cap;
  if(risk===0)return {status:'BLOCKED',errors:['This zone’s risk budget is below one cent.']};
  const rate=num(instrument.takerFeeRate);
  const rateFee=Number.isFinite(rate)&&rate>=0?(price+stopPrice)*num(instrument.pointValueQuote)*num(instrument.quoteToUSD)*rate:0;
  const savedFee=num(instrument.feePerUnitUSD);
  return sizePosition({account:accountCopy(split),instrument,entry:price,side,stopMode:'price',stopInput:stopPrice,targetMode:'none',
   riskFraction:1,enforceSetupCap,usableDrawdownLimit:risk,slippageTicks:2,feePerUnit:Math.max(rateFee,Number.isFinite(savedFee)?savedFee:0),now});
 };
 const seen=new Set();
 const rows=(anchored?zones:[{...firstPullback,entry:e},...zones]).map((z,i)=>{
  const price=num(z.entry), local=num(z.local), tp=num(z.target);
  const onGrid=x=>{const step=atPrice(x);return pos(step)&&Math.abs(Math.round(x/step)-x/step)<1e-7;};
  if(!pos(price))return {next:'Enter the price of zone '+(i+1)+'.'};
  if(seen.has(price))return {price,next:'Use a distinct entry price for this zone.'};
  seen.add(price);
  if(!onGrid(price))return {price,next:'Price must align with this instrument’s tick.'};
  if((anchored||i>0)&&(sign*(e-price)<0||!(sign*(price-inv)>0)))return {price,next:anchored?'Entry must be within the BOS-to-invalidation range, excluding invalidation.':'Entry must be inside the main entry-to-invalidation range.'};
  const intraday=size(price,stop,true);
  const single=anchored||i===0?size(price,stop,false):null;
  let scalpStop=null,scalp=null,scalpNote=null;
  if(pos(local)){
   if(sign*(price-local)<=0||sign*(local-inv)<=0)scalpNote='Pullback invalidation must be between this entry and main invalidation.';
   else{
    scalpStop=bufferedStop(side,local,atPrice(local),1);
    if(!scalpStop||sign*(scalpStop-inv)<=0){scalpStop=null;scalpNote='The buffered scalp stop would leave the main setup range.';}
    else scalp=size(price,scalpStop,true);
   }
  }
  return {price,intraday,single,scalp,scalpStop,scalpNote,scalpSingle:(anchored||i===0)&&scalp?size(price,scalpStop,false):null,
   target:scalp&&pos(tp)&&sign*(tp-price)>0&&onGrid(tp)?tp:null,
   targetNote:scalp&&pos(tp)&&(!(sign*(tp-price)>0)||!onGrid(tp))?'Pullback target is on the wrong side or not on tick.':null};
 });
 return {...base,side,stop,rows};
}
