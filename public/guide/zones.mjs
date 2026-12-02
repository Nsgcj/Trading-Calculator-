const number=v=>v===null||v===undefined||String(v).trim()===''?NaN:Number(v);
const finite=(v,min=0)=>Number.isFinite(v)&&v>=min;
const clean=v=>Number(v.toPrecision(12));
const down=(v,inc)=>clean(Math.floor(v/inc+1e-9)*inc), up=(v,inc)=>clean(Math.ceil(v/inc-1e-9)*inc);
const aligned=(v,inc)=>Math.abs(v/inc-Math.round(v/inc))<1e-7;
const eps=1e-8;

// Quantity legs live on this grid. Never manufacture an untradeable partial or residual.
export function splitExits(q,min,step){
 const total=Math.round(q/step), smallest=Math.round(min/step);
 if(total<3*smallest)return null;
 const a=Math.min(Math.floor(total*0.75),total-2*smallest);
 const b=Math.floor((total-a)/2);
 if(a<smallest||b<smallest||total-a-b<smallest)return null;
 return {tp1:clean(a*step),tp2:clean(b*step),runner:clean((total-a-b)*step),
  exact:a*8===total*6&&b*8===total};
}
export function ideaBudget(profile, percent=100){
 const [remain,daily,reserve,exposure,prior,attempts]=['headroom','daily','reserve','exposure','prior','attempts'].map(k=>number(profile?.[k]));
 if(!finite(remain)||(!finite(daily)&&profile?.daily!==''&&profile?.daily!==undefined)||!finite(exposure)||!finite(prior)
  ||!finite(reserve,.01)||!Number.isInteger(attempts)||attempts<1||attempts>50)
  return {error:'Enter current loss headroom, cushion, other risk, prior losses on this idea, and ideas to protect. Leave daily blank only if verified none applies.'};
 percent=number(percent);
 if(!finite(percent)||percent>100)return {error:'Choose a policy between 0% and 100% of the base idea cap.'};
 const headroom=Math.min(remain,Number.isFinite(daily)?daily:remain)-exposure-reserve;
 // The current headroom already includes the recorded prior loss on this same idea.
 const base=Math.max(0,down((headroom+prior)/attempts,.01));
 const ideaCap=down(base*percent/100,.01);
 return {ideaCap,room:Math.max(0,Math.min(clean(ideaCap-prior),headroom)),prior,base};
}

export function quickAllocation({entry,invalidation,options,frame,structure,profile,counterPercent=50}){
 const first=number(entry),last=number(invalidation),count=number(options);
 if(!finite(first,1e-12)||!finite(last,1e-12)||first===last||!Number.isInteger(count)||count<1||count>12)
  return {error:'Enter a positive first entry and a different invalidation price, plus the number of distinct entry options (1–12, including the first).'};
 const side=first>last?'long':'short';
 const validFrame=['30m','15m','5m'].includes(frame);
 const alignment=validFrame&&['up','down'].includes(structure)?
  ((side==='long')===(structure==='up')?'trend':'counter'):null;
 const trend=ideaBudget(profile,100), counter=ideaBudget(profile,counterPercent);
 const slice=b=>{
  if(b.error)return b;
  const perZone=down(b.room/count,.01);
  return {...b,perZone,unassigned:clean(b.room-perZone*count)};
 };
 return {side,entry:first,invalidation:last,distance:clean(Math.abs(first-last)),count,share:100/count,alignment,trend:slice(trend),counter:slice(counter)};
}

export function planZones(input){
 const wait=(text)=>({status:'WAIT',text}), no=(text,fields={})=>({status:'NO TRADE',text,...fields});
 const {side,style,spec,profile,zones=[]}=input, scalp=style==='scalp', sign=side==='long'?1:side==='short'?-1:0;
 if(!sign||!['scalp','intraday'].includes(style))return wait('Choose long or short and an intraday or scalp plan.');
 if(!Array.isArray(zones)||!zones.length||zones.length>12)return wait('Enter the first zone and up to 11 distinct additional zones.');
 const budget=ideaBudget(profile,input.policyPercent??100);
 if(budget.error)return wait(budget.error);
 const {ideaCap,room,prior}=budget;
 const count=number(profile.count);
 if(!Number.isInteger(count)||count<1||count>20)return wait('Enter the number of accounts with identical current limits.');
 if(!(room>0))return no('No idea risk remains under this policy after current exposure, cushion and realized losses.',{ideaCap,room});
 const [tick, value, min, step,cost]=['tick','value','min','step','cost'].map(k=>number(spec?.[k]));
 if(![tick,value,min,step].every(x=>finite(x,1e-12))||!finite(cost)||!aligned(min,step)||min<step)
  return {...wait('Confirm exact instrument tick, quote value per full point, venue minimum and increment, and total round-trip costs per unit.'),ideaCap,room};
 const buffer=number(input.buffer);
 if(!Number.isInteger(buffer)||buffer<1||buffer>1000)return {...wait('Enter the number of ticks beyond the actual invalidation. A buffer is not protection against every wick or gap.'),ideaCap,room};
 const trim=number(input.trim);
 if(input.trim!==''&&input.trim!==undefined&&(!finite(trim)||trim>100))return wait('Trim percentage must be between 0 and 100.');
 const stopAt=inv=>side==='long'?down(inv-buffer*tick,tick):up(inv+buffer*tick,tick);
 const earlierTP=x=>side==='long'?down(x,tick):up(x,tick);
 let shared=null;
 if(!scalp){
  const inv=number(input.invalidation), low=number(input.low), high=number(input.high);
  const useVwap=input.tpBasis==='vwap', useFixed=input.tp2Basis==='fixed';
  const t1=useVwap?number(input.vwap):(low+high)/2, t2=useFixed?number(input.fixed):side==='long'?high:low;
  if(![inv,low,high,t1,t2].every(x=>finite(x,1e-12))||high<=low)
   return {...wait('Enter shared invalidation and the actual range low/high; choose midpoint or supply VWAP for TP1.'),ideaCap,room};
  if(t1<=low||t1>=high||t2<low||t2>high)return no('TP1 must be inside the chosen range; TP2 cannot be outside it.',{ideaCap,room});
  shared={inv,stop:stopAt(inv),tp1:earlierTP(t1),tp2:earlierTP(t2)};
 }
 const rows=[];
 for(let i=0;i<zones.length;i++){
  const z=zones[i], entry=number(z.entry), weight=number(z.weight);
  if(!finite(entry,1e-12)||!finite(weight,1e-12))return {...wait('Supply the planned fill and risk weight for zone '+(i+1)+'. Do not assume the listed zones are all distinct.'),ideaCap,room};
  const inv=scalp?number(z.inv):shared.inv, stop=scalp?stopAt(inv):shared.stop;
  const tp1=scalp?earlierTP(number(z.tp1)):shared.tp1, tp2=scalp?earlierTP(number(z.tp2)):shared.tp2;
  if(![inv,stop,tp1,tp2].every(x=>finite(x,1e-12)))return {...wait('Zone '+(i+1)+' needs its own local invalidation and two local profit references.'),ideaCap,room};
  if(!aligned(entry,tick))return no('Zone '+(i+1)+' entry is not aligned to the instrument tick.',{ideaCap,room});
  if(sign*(entry-inv)<=0||sign*(inv-stop)<=0||sign*(tp1-entry)<=0||sign*(tp2-tp1)<=0)
   return no('Zone '+(i+1)+' has a stop, invalidation or target on the wrong side, or tick rounding collapsed two levels.',{ideaCap,room});
  if(i&&sign*(rows[i-1].entry-entry)<=0)return no('Zones must step toward the original invalidation, with no equal or overlapping entry prices.',{ideaCap,room});
  rows.push({entry,inv,stop,tp1,tp2,weight,unitRisk:clean(Math.abs(entry-stop)*value+cost),
   tag:String(z.tag||'Zone '+(i+1)).slice(0,30)});
 }
 const weightSum=rows.reduce((s,r)=>s+r.weight,0);
 let risk=0,totalQ=0;
 for(const r of rows){
  r.slice=room*r.weight/weightSum;
  r.rawQty=down(r.slice/r.unitRisk,step);
  r.qty=down(r.rawQty,8*step);
  if(r.qty+eps<8*min)r.qty=0;
  r.risk=clean(r.qty*r.unitRisk);
  if(r.risk>r.slice+eps)return no('Quantity precision is unsupported for this risk and venue.',{ideaCap,room});
  totalQ+=r.qty;risk+=r.risk;
  if(scalp&&r.qty)r.exits=splitExits(r.qty,min,step);
 }
 totalQ=clean(totalQ);risk=clean(risk);
 const exits=!scalp&&totalQ?splitExits(totalQ,min,step):null;
 const avg=totalQ?clean(rows.reduce((s,r)=>s+r.entry*r.qty,0)/totalQ):null;
 const atBE=(entry)=>side==='long'?up(entry+cost/value,tick):down(entry-cost/value,tick);
 const scenario=(p,entry)=>{
  if(!p.exits)return null;
  return clean(p.exits.tp1*((p.tp1-entry)*sign*value-cost)+p.exits.tp2*((p.tp2-entry)*sign*value-cost));
 };
 let illustration=scalp?0:scenario({...shared,exits},avg);
 if(scalp)for(const r of rows){
  if(!r.qty)continue;
  r.be=atBE(r.entry);r.tpScenario=scenario(r,r.entry);
  if(r.tpScenario===null)illustration=null;
  else if(illustration!==null)illustration+=r.tpScenario;
 }
 if(!scalp&&trim>0){
  for(let i=0;i<rows.length-1;i++){
   const r=rows[i], at=rows[i+1].entry;
   const q=trim===100?r.qty:down(Math.min(r.qty*trim/100,r.qty-8*min),8*step);
   if(q+eps<min||q<=0)continue;
   r.trim={q,at,loss:clean(q*(Math.abs(r.entry-at)*value+cost)),riskReduction:clean(q*Math.abs(at-r.stop)*value)};
  }
 }
 const common={style,rows,sign,ideaCap,room,firstDistance:clean(Math.abs(rows[0].entry-rows[0].inv)),minFirstRisk:clean(rows[0].unitRisk*min),
  totalQ,risk,accounts:count,shared,combinedRisk:clean(risk*count),avg,exits,be:avg!==null?atBE(avg):null,takeProfitScenario:illustration,prior};
 if(!rows[0].qty){
  return no(rows[0].unitRisk*min>room+eps?'The first legal order exceeds the entire idea cap. Do not tighten the stop to force it.':
   rows[0].rawQty+eps<min?'The first legal order exceeds its zone allocation. Replan weights or use fewer zones, not a tighter stop.':'The minimum size for the exact 75% / 12.5% / 12.5% split does not fit at the first zone.',common);
 }
 if((!scalp&&sign*(shared.tp2-common.be)<=0)||(scalp&&rows.some(r=>r.qty&&sign*(r.tp2-r.be)<=0)))
  return no('TP2 does not reach the cost-adjusted break-even level for the runner.',common);
 if((scalp&&rows.some(r=>r.qty&&!r.exits))||(!scalp&&!exits))
  return no('These sizes cannot execute two partial exits and leave a legal runner. Do not round size up to make the split work.',common);
 return {status:'MATH CHECKED',text:'Planning only. A zone is not an entry signal; verify the SOP reaction before each fill.',...common};
}

export function scalpContext({dailySetup,dailyTrend,h4Setup,h4Trend,source,localFrame,m30Setup,m15Setup,higher,local,profile,counterPercent}){
 const setup=v=>['bullish','bearish'].includes(v);
 const trend=v=>['up','down'].includes(v);
 const wait=reason=>({reason,alignment:null});
 if(![dailySetup,h4Setup].every(v=>setup(v)||v==='unclear')||!trend(dailyTrend)||!trend(h4Trend))
  return wait('Record the Daily and 4H setups and trends. If the higher-timeframe trend is unclear, stay at WAIT.');
 if(dailyTrend!==h4Trend)return wait('Daily and 4H trends conflict. Leave this setup at WAIT rather than borrowing levels from one chart.');
 if(!['higher','local'].includes(source))return wait('Choose whether this scalp comes from the Daily/4H setup or a separate 30m/15m setup.');
 const levels=source==='higher'?higher:local;
 if(!levels)return wait('Map the selected setup’s first entry, invalidation and number of entry options.');
 const frame=source==='higher'?'Daily / 4H':localFrame;
 const q=quickAllocation({...levels,profile,counterPercent});
 if(q.error)return wait((source==='higher'?'Daily / 4H: ':'Separate 30m / 15m setup: ')+q.error);
 const bias=q.side==='long'?'bullish':'bearish';
 const alignment=((q.side==='long')===(dailyTrend==='up'))?'trend':'counter';
 if(source==='higher'){
  if(alignment==='counter')
   return wait('This side is against the Daily/4H trend. Use a separate 30m/15m setup with its own levels.');
  if(dailySetup!==bias||h4Setup!==bias)
   return wait('Both higher-timeframe setups must support that side to use the Daily/4H level map. Otherwise map a separate 30m/15m setup.');
 }else{
  if(!['30m','15m'].includes(frame))return wait('Choose the 30m or 15m chart that defines the separate setup and levels.');
  const chosen=frame==='30m'?m30Setup:m15Setup;
  if(!setup(chosen))return wait('Record the setup direction on the selected '+frame+' chart.');
  if(chosen!==bias)return wait('The selected '+frame+' setup direction does not match the side implied by the local levels.');
  if(number(higher?.entry)===q.entry&&number(higher?.invalidation)===q.invalidation)
   return wait('The separate setup cannot reuse the entire Daily/4H entry and invalidation pair. Record its own levels.');
 }
 const framesDisagree=source==='local'&&setup(m30Setup)&&setup(m15Setup)&&m30Setup!==m15Setup;
 return {...q,source,frame,alignment,framesDisagree,reason:null};
}
