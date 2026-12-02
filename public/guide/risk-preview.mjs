const n=x=>x===null||x===undefined||String(x).trim()===''?null:Number(x);
const cents=x=>Math.floor(x*100+1e-8)/100;
const pos=x=>Number.isFinite(x)&&x>0;
const nonneg=x=>Number.isFinite(x)&&x>=0;
export function riskPreview(input={}){
 const entry=n(input.entry), invalidation=n(input.invalidation), options=n(input.options);
 const total=n(input.headroom),daily=n(input.daily),reserve=n(input.reserve),exposure=n(input.exposure),prior=n(input.prior);
 const ideas=n(input.ideas), accounts=n(input.accounts), counter=n(input.counter), share=n(input.policy??100);
 const distance=pos(entry)&&pos(invalidation)&&entry!==invalidation?Math.abs(entry-invalidation):null;
 const hasOptions=Number.isInteger(options)&&options>=1&&options<=12;
 const hasIdeas=Number.isInteger(ideas)&&ideas>=1&&ideas<=50;
 const hasAccounts=Number.isInteger(accounts)&&accounts>=1&&accounts<=20;
 const limits=[total,daily].filter(nonneg);
 const rawLimit=limits.length?Math.min(...limits):null;
 const limitSource=rawLimit===null?null:nonneg(daily)&&(!nonneg(total)||daily<total)?'daily':'headroom';
 const outstanding=[];
 if(total===null)outstanding.push('total headroom');
 if(daily===null&&!input.noDaily)outstanding.push('daily cap, if any');
 if(reserve===null)outstanding.push('safety cushion');
 if(exposure===null)outstanding.push('other open risk');
 if(prior===null)outstanding.push('prior loss on this idea');
 const invalid=[total,daily,reserve,exposure,prior].some(x=>x!==null&&!nonneg(x));
 const usable=limits.length&&!invalid?Math.max(0,Math.min(...limits)-(reserve??0)-(exposure??0)):null;
 const base=usable!==null&&hasIdeas?cents((usable+(prior??0))/ideas):null;
 const budget=pct=>{
  if(base===null||!nonneg(pct)||pct>100)return null;
  const available=cents(Math.max(0,Math.min(usable,cents(base*pct/100)-(prior??0))));
  return {available, perZone:hasOptions?cents(available/options):null,
   accountTotal:hasAccounts?cents(available*accounts):null};
 };
 const trend=budget(100), against=budget(counter);
 let next;
 if(invalid)next='Correct any negative or invalid account limit.';
 else if(!limits.length)next='Enter current loss headroom per account to see a dollar estimate.';
 else if(!hasIdeas)next='Enter how many losing ideas this headroom needs to cover.';
 else if(!hasOptions)next='Enter the number of distinct entry options to split the budget.';
 else if(distance===null)next=!pos(entry)?'Enter the first entry price for distance to invalidation.':!pos(invalidation)||entry===invalidation?'Enter a different, positive setup invalidation price to show distance.':'Confirm the price levels.';
 else if(outstanding.length)next='To tighten this upper estimate, enter '+outstanding[0]+'.';
 const p=input.first??{}, fill=n(p.entry), inv=n(p.invalidation), tick=n(p.tick), buffer=n(p.buffer);
 const value=n(p.value),min=n(p.min),step=n(p.step),cost=n(p.cost);
 let qty=null, qtyNext=null;
 const exact=budget(share);
 const grid=(x,q)=>Math.abs(x/q-Math.round(x/q))<1e-7;
 if(exact){
  if(outstanding.length)qtyNext='Confirm account limits before estimating quantities.';
  else if(!pos(p.weightShare)||p.weightShare>1)qtyNext='Enter a valid risk weight for each planned zone in Detailed sizing.';
  else if(!pos(fill))qtyNext='Enter the first executable fill price in Detailed sizing.';
  else if(!pos(inv))qtyNext='Enter its structural invalidation in Detailed sizing.';
  else if(!['long','short'].includes(p.side)||(p.side==='long'?fill<=inv:fill>=inv))qtyNext='Confirm the side and that invalidation is beyond the entry.';
  else if(!Number.isInteger(buffer)||buffer<1||buffer>1000)qtyNext='Enter the stop buffer in ticks.';
  else if(!pos(tick))qtyNext='Enter tick size for the executable instrument.';
  else if(!grid(fill,tick))qtyNext='Align the first executable fill to the tick size.';
  else if(!pos(value))qtyNext='Enter the value of one price point per unit.';
  else if(!pos(min)||!pos(step)||!grid(min,step)||min<step)qtyNext='Confirm the venue minimum and quantity increment.';
  else if(!nonneg(cost))qtyNext='Enter estimated round-trip costs per unit.';
  else {
   const stop=Number(((p.side==='long'?Math.floor((inv-buffer*tick)/tick+1e-9):Math.ceil((inv+buffer*tick)/tick-1e-9))*tick).toPrecision(12));
   const unitRisk=Math.abs(fill-stop)*value+cost;
   const raw=Math.floor(exact.available*p.weightShare/unitRisk/(8*step)+1e-9)*8*step;
   if(pos(stop)&&pos(unitRisk))qty={size:raw>=8*min?Number(raw.toPrecision(12)):0,stop,unitRisk};
  }
 }
 return {distance,side:distance===null?null:entry>invalidation?'long':'short',trend,counter:against,qty,qtyNext,next,outstanding,hasAccounts,inputs:{total,daily,reserve,exposure,prior,ideas,options,accounts,rawLimit,limitSource}};
}
