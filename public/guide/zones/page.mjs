import {riskPreview} from '../risk-preview.mjs';
import {planZones,scalpContext} from '../zones.mjs';
import {hydrate,storageKey} from '../model.mjs';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,digits=8)=>Number.isFinite(v)?new Intl.NumberFormat('en-US',{maximumFractionDigits:digits}).format(v):'—';
const fill=(id,v)=>{$(id).value=v??'';};
const get=id=>$(id).value;
const profileIDs={headroom:'headroom',count:'count',daily:'daily',reserve:'reserve',attempts:'attempts',exposure:'exposure',prior:'prior'};
const specIDs={tick:'tick',value:'value',min:'min',step:'step',cost:'cost'};
const params=['style','side','buffer','invalidation','low','high','vwap','fixed','tpBasis','tp2Basis','trim'];
const collect=ids=>Object.fromEntries(Object.entries(ids).map(([k,id])=>[k,get(id)]));
let venue=null, revision=0;
const textField=(i,k,label,type='number',v='')=>'<div class="guide-field"><label for="z'+i+k+'">'+esc(label)+'</label><input id="z'+i+k+'" data-zone-key="'+k+'" type="'+type+'" '+(type==='number'?'step="any" inputmode="decimal"':'maxlength="30"')+' value="'+esc(v)+'"></div>';
const oldRows=()=>[...$('zoneRows').querySelectorAll('fieldset')].map(f=>Object.fromEntries([...f.querySelectorAll('input')].map(el=>[el.dataset.zoneKey,el.value])));
function drawRows(seed){
 const rows=seed??oldRows(), count=Math.max(0,Math.min(11,Math.trunc(Number(get('additional')))||0))+1;
 $('zoneRows').innerHTML=Array.from({length:count},(_,i)=>{
  const z=rows[i]??{};
  return '<fieldset class="zone-row"><legend>'+(!i?'First entry zone':'Additional zone '+i)+'</legend><div class="guide-fields">'+
   textField(i,'tag','Zone label (OB, base, FVG, etc.)','text',z.tag)+textField(i,'entry','Worst planned fill price','number',z.entry)+
   textField(i,'weight','Risk weight','number',z.weight??'1')+
   textField(i,'inv','Local invalidation','number',z.inv)+textField(i,'tp1','Local TP1 reference','number',z.tp1)+
   textField(i,'tp2','Local TP2 reference','number',z.tp2)+'</div></fieldset>';
 }).join('');
 sync();
}
function sync(){
 const scalp=get('style')==='scalp';
 $('rangeFields').hidden=scalp;
 $('vwapField').hidden=get('tpBasis')!=='vwap';
 $('fixedField').hidden=get('tp2Basis')!=='fixed';
 $('zoneRows').querySelectorAll('[data-zone-key="inv"], [data-zone-key="tp1"], [data-zone-key="tp2"]').forEach(el=>el.parentElement.hidden=!scalp);
}
$('zoneForm').addEventListener('input',e=>{
 $('result').hidden=true;
 if(['style','tpBasis','tp2Basis'].includes(e.target.id))sync();
 if(['instrument','tick','value','min','step','cost'].includes(e.target.id)){
  revision++; venue=null; $('vestCosts').hidden=true; $('quoteNote').textContent='';
 }
});
$('additional').addEventListener('change',()=>drawRows());
$('example').addEventListener('click',()=>{
 revision++;
 venue=null;$('vestCosts').hidden=true;$('quoteNote').textContent='Load Vest specs, then confirm executable prices and estimate additional costs.';
 for(const [id,v] of Object.entries({
  count:3,headroom:10,daily:'',reserve:2,attempts:3,exposure:0,prior:0,style:'intraday',side:'long',
  buffer:1,additional:4,invalidation:7380.5,low:7380.5,high:7438.5,tpBasis:'mid',vwap:'',tp2Basis:'edge',fixed:7431.25,trim:'',tick:'',value:'',min:'',step:'',cost:'',extras:'',
  instrument:'MES chart example / Vest ES-PERP execution unverified'
 }))fill(id,v);
 drawRows([{tag:'OB (example placement)',entry:'7401'},{tag:'Base 1'},{tag:'Base 2'},{tag:'Base 3'},{tag:'FVG'}]);
 for(const id of ['dailySetup','dailyTrend','h4Setup','h4Trend','quickFrame','m30Setup','m15Setup','localEntry','localInv'])fill(id,'');
 fill('localCount',1);$('noDaily').checked=true;
 fill('quickEntry',7401);fill('quickInv',7380.5);fill('quickCount',5);fill('quickSource','higher');fill('detailPolicy',100);showQuick();
 $('notice').textContent='Illustration: 2.00 cushion, one-tick buffer, and five zones including the first. Fill the unlisted zone prices and correct their order. 7,431.25 is preloaded as the optional inside-range TP2; the opposing edge is 7,438.50 if both supplied percentages describe this same range. Confirm before relying on these assumptions.';
 updateDetailed();
});
$('copyDraft').addEventListener('click',()=>{
 let p;
 try{p=hydrate(localStorage.getItem(storageKey)).plans.fundamental;}catch{}
 if(!p?.symbol&&!p?.entry&&!p?.remaining&&!p?.horizon){$('notice').textContent='No saved Fundamental draft with a symbol, entry, allowance, or horizon was found.';return;}
 revision++;venue=null;$('vestCosts').hidden=true;$('result').hidden=true;$('quoteNote').textContent='Confirm that the imported specs and costs are still current.';
 for(const [id,v] of Object.entries({instrument:p.symbol,headroom:p.remaining,daily:p.daily,reserve:p.reserve,exposure:p.exposure,prior:p.realized,tick:p.tickSize,value:p.pointValue,min:p.min,step:p.lotStep,cost:p.costPerUnit,
  additional:p.entry2?'1':'0',invalidation:'',low:'',high:'',fixed:'',vwap:'',trim:'',extras:'',buffer:''}))fill(id,v);
 fill('detailPolicy',100);$('noDaily').checked=false;
 if(['long','short'].includes(p.side))fill('side',p.side);
 if(['scalp','intraday'].includes(p.horizon))fill('style',p.horizon);
 drawRows([{entry:p.entry,tag:'First planned zone'},...(p.entry2?[{entry:p.entry2,tag:'Additional planned zone'}]:[])]);
 fill('quickEntry','');fill('quickInv','');fill('quickCount',p.entry2?2:1);fill('quickSource','');showQuick();
 $('notice').textContent='Copied the values you chose to bring in. The saved hard stop was not treated as structural invalidation. Confirm the actual levels and rules.';
 updateDetailed();
});
$('vest').addEventListener('click',async()=>{
 const version=++revision;
 $('quoteNote').textContent='Checking Vest public contract metadata…';
 try{
  const response=await fetch('/.netlify/functions/vest-specs?market=es',{signal:AbortSignal.timeout(6000)});
  if(!response.ok)throw Error();
  const r=await response.json();
  if(version!==revision)return;
  if(r.symbol!=='ES-PERP'||![r.tickSize,r.pointValueQuote,r.minQuantity,r.quantityStep].every(x=>Number.isFinite(x)&&x>0))throw Error();
  for(const [id,v] of Object.entries({instrument:'Vest ES-PERP (USDC)',tick:r.tickSize,value:r.pointValueQuote,min:r.minQuantity,step:r.quantityStep,cost:''}))fill(id,v);
  venue={rate:r.takerFeeRate};$('vestCosts').hidden=!Number.isFinite(venue.rate);
  $('quoteNote').textContent='Loaded public Vest ES-PERP quote specs. '+(Number.isFinite(venue.rate)?'Enter extra costs to estimate fees, or enter your own total cost.':'Enter an explicit total round-trip cost.');
  updateDetailed();
 }catch{if(version===revision)$('quoteNote').textContent='Could not verify public Vest specs. Confirm the exact contract in Vest and enter only verified inputs.';}
});
const dollars=x=>x==null?'—':'$'+fmt(x,4);
function exits(e){return e?'TP1 '+fmt(e.tp1)+' · TP2 '+fmt(e.tp2)+' · Runner '+fmt(e.runner):'Exact three-way partials don’t fit this size.';}
function ladder(r){
 if(!r.shared)return '';
 const s=r.shared, levels=[
  {p:s.stop,label:'Buffered shared stop'},
  {p:s.inv,label:'Setup invalidation'},
  ...r.rows.map(z=>({p:z.entry,label:z.tag+(z.qty?' · '+fmt(z.qty)+' units':' · skipped')})),
  {p:s.tp1,label:'TP1 · close 75%'},
  {p:s.tp2,label:'TP2 · close half the remainder'},
 ].sort((a,b)=>b.p-a.p);
 return '<h3>Price ladder</h3><ul class="zone-ladder">'+levels.map(z=>'<li><b>'+fmt(z.p)+'</b><span>'+esc(z.label)+'</span></li>').join('')+'</ul>';
}
function render(r,costLabel,focus=false){
 const shell=$('result');
 shell.innerHTML='<div class="guide-kicker">04 / PLAN CHECK</div><h2 class="zone-result">'+esc(r.status)+'</h2><p>'+esc(r.text)+'</p>'+
 (r.ideaCap!==undefined?'<div class="zone-lines"><p><strong>Idea cap per account:</strong> '+dollars(r.ideaCap)+' · '+dollars(r.room)+' remaining after this idea’s prior losses</p>'+
 (r.rows?'<p><strong>First entry to invalidation:</strong> '+fmt(r.firstDistance)+' points · minimum legal first-order loss with buffer/costs '+dollars(r.minFirstRisk)+'</p>'+
 '<p><strong>All proposed fills at stop:</strong> '+dollars(r.risk)+' per account · '+dollars(r.combinedRisk)+' across '+fmt(r.accounts,0)+' identical account(s), excluding already realized losses.</p>':'')+
 (costLabel?'<p>'+esc(costLabel)+'</p>':'')+'</div>':'')+
 (r.rows?ladder(r)+(r.style==='intraday'?'<h3>Exit plan if all planned zones fill</h3><p>'+esc(exits(r.exits))+'</p>'+
 (r.be!=null?'<p>After TP2, cost-adjusted runner break-even is '+fmt(r.be)+' at that fill mix. Recalculate it after actual fills or trims; a stop may fill worse.</p>':''):'')+
 '<div class="zone-rows-out">'+r.rows.map((z,i)=>'<article class="zone-output"><h3>'+esc(z.tag)+'</h3><p>Entry '+fmt(z.entry)+' · stop '+fmt(z.stop)+' · TP1 '+fmt(z.tp1)+' · TP2 '+fmt(z.tp2)+
 '</p><p>Risk allocation '+dollars(z.slice)+' · '+(z.qty?fmt(z.qty)+' units · '+dollars(z.risk)+' modeled risk':'skip: exact exit size does not fit')+'</p>'+
 (r.style==='scalp'&&z.qty?'<p>'+esc(exits(z.exits))+' · runner break-even '+fmt(z.be)+'</p>':'')+
 (z.trim?'<p>If this zone fails and you actually trim at the next price ('+fmt(z.trim.at)+'), the modeled trim is '+fmt(z.trim.q)+' units. Loss '+dollars(z.trim.loss)+
 '; projected reduction in worst-case loss '+dollars(z.trim.riskReduction)+'. No risk credit before confirmation.</p>':'')+'</article>').join('')+'</div>'+
 (r.status==='MATH CHECKED'&&r.takeProfitScenario!=null?'<p><strong>Modeled result:</strong> '+dollars(r.takeProfitScenario)+' per account if those modeled fills and both partials execute, with the runner out at net break-even. Excludes prior losses and any modeled trim; not a return forecast or a target used to size up.</p>':''):'');
 shell.hidden=false;if(focus){shell.focus({preventScroll:true});shell.scrollIntoView({block:'start'});}
}
function updateDetailed(focus=false){
 const zones=oldRows(), input={...Object.fromEntries(params.map(id=>[id,get(id)])),zones,profile:collect(profileIDs),policyPercent:get('detailPolicy'),spec:collect(specIDs)};
 let costLabel='';
 if(input.spec.cost===''&&Number.isFinite(venue?.rate)&&get('extras')!==''&&Number(get('extras'))>=0){
  const buffer=Number(input.buffer)*Number(input.spec.tick);
  const prices=input.style==='scalp'?zones.flatMap(z=>[z.entry,z.tp1,z.tp2,Number(z.inv)+buffer]):[input.high,input.vwap,input.fixed,Number(input.invalidation)+buffer,...zones.map(z=>z.entry)];
  const price=Math.max(...prices.map(Number).filter(Number.isFinite));
  if(price>0){
   input.spec.cost=2*price*venue.rate*Number(input.spec.value)+Number(get('extras'));
   costLabel='Estimated round trip '+dollars(input.spec.cost)+' per unit, including Vest taker fees and your extra-cost allowance.';
  }
 }
 render(planZones(input),costLabel,focus);
 showRisk(input);
}
$('zoneForm').addEventListener('submit',e=>{e.preventDefault();updateDetailed(true);});
drawRows();

const quickFields=['quickEntry','quickInv','quickCount','quickSource','dailySetup','dailyTrend','h4Setup','h4Trend','quickFrame','m30Setup','m15Setup','localEntry','localInv','localCount','quickFactor'];
function readQuick(){
 const levels=prefix=>({entry:get(prefix+'Entry'),invalidation:get(prefix+'Inv'),options:get(prefix+'Count')});
 return scalpContext({dailySetup:get('dailySetup'),dailyTrend:get('dailyTrend'),h4Setup:get('h4Setup'),h4Trend:get('h4Trend'),
  source:get('quickSource'),localFrame:get('quickFrame'),m30Setup:get('m30Setup'),m15Setup:get('m15Setup'),
  higher:levels('quick'),local:levels('local'),counterPercent:get('quickFactor'),profile:collect(profileIDs)});
}
function showQuick(){
 $('quickMap').hidden=get('quickSource')==='local';
 $('higherMapTitle').textContent=get('quickSource')==='higher'?'Daily / 4H levels':'Entry and invalidation';
 $('lowContext').hidden=get('quickSource')!=='local';
 $('quickCountField').hidden=get('quickSource')==='local';
 $('localCountField').hidden=get('quickSource')!=='local';
 $('localBranch').hidden=get('quickSource')!=='local';
 showRisk();
 const r=readQuick(), out=$('quickOut'), send=$('sendQuick');
 $('quickTransfer').textContent='';
 if(r.reason){
  out.innerHTML='<p><strong>WAIT.</strong> '+esc(r.reason)+'</p>';
  send.hidden=true;return;
 }
 const cards=[['trend','Trend · full base cap',r.trend],['counter','Countertrend · reduced cap',r.counter]].map(([key,title,b])=>
  '<article data-selected="'+String(key===r.alignment)+'"><h3>'+title+'</h3>'+
  (b.error?'<p>'+esc(b.error)+'</p>':'<p><strong>'+dollars(b.perZone)+'</strong> per entry option</p><p>'+dollars(b.ideaCap)+
   ' idea cap · '+dollars(b.room)+' still available · '+dollars(b.unassigned)+' left unallocated</p>'+
   (!b.room?'<p>No risk available under this policy.</p>':'')+
   (b.room>0&&!b.perZone?'<p>Too little risk to allocate a full cent per option.</p>':''))+'</article>').join('');
 out.innerHTML='<p><strong>'+esc(r.side.toUpperCase())+' · '+fmt(r.distance)+' points to invalidation</strong> (before any stop buffer). '+
  fmt(r.share,1)+'% of eligible risk per distinct option.</p>'+
  '<p><strong>'+(r.alignment==='trend'?'With the Daily/4H trend':'Against the Daily/4H trend')+
  '.</strong> Sizing from the '+esc(r.frame)+' level map. This is not a confirmed 1m entry.</p>'+
  (r.framesDisagree?'<p>30m and 15m setups disagree. Only the selected map supplies levels.</p>':'')+
  '<div class="quick-cards">'+cards+'</div><p>These are risk dollars, not order sizes. Confirm real entry prices, local stops, venue minimums and costs before sizing.</p>';
 const pick=r[r.alignment];
 send.hidden=!pick||!pick.perZone;
}
$('zoneForm').addEventListener('input',()=>updateDetailed());
$('additional').addEventListener('change',()=>updateDetailed());
$('sendQuick').addEventListener('click',()=>{
 const r=readQuick(), pick=r[r.alignment];
 if(!pick?.perZone)return;
 fill('style','scalp');fill('side',r.side);fill('detailPolicy',r.alignment==='counter'?get('quickFactor'):100);
 fill('additional',r.count-1);
 drawRows([{entry:r.entry,tag:'First scalp entry'}]);
 updateDetailed();
 $('quickTransfer').textContent='Copied the selected map’s first entry, side, entry count and risk cap. Confirm each scalp’s own stop and targets below; the setup invalidation was not copied over them.';
 $('detailedStructure').scrollIntoView({block:'start'});
 $('z0inv').focus({preventScroll:true});
});
function showRisk(detailed){
 const base=collect(profileIDs),prefix=get('quickSource')==='local'?'local':'quick';
 const r=riskPreview({...base,ideas:base.attempts,accounts:base.count, noDaily:$('noDaily').checked,
  entry:get(prefix+'Entry'),invalidation:get(prefix+'Inv'),options:get(prefix+'Count'),counter:get('quickFactor')});
 const t=r.trend,c=r.counter;
 const b=r.inputs, has=(v)=>Number.isFinite(v);
 const terms=[];
 if(has(b.total))terms.push(dollars(b.total)+' entered headroom');
 if(has(b.daily))terms.push(dollars(b.daily)+' daily cap'+(b.limitSource==='daily'?' (limiting)':''));
 if(has(b.reserve)&&b.reserve>0)terms.push(dollars(b.reserve)+' cushion');
 if(has(b.exposure)&&b.exposure>0)terms.push(dollars(b.exposure)+' other open risk');
 if(has(b.prior)&&b.prior>0)terms.push(dollars(b.prior)+' prior loss');
 $('riskStrip').hidden=!t;
 if(t){const dock=dollars(t.available)+' / idea · '+dollars(t.perZone)+' / zone · '+dollars(t.accountTotal)+' all accounts';
 if($('riskStrip').textContent!==dock)$('riskStrip').textContent=dock;}

 const format=(title,b)=>'<article><h3>'+title+'</h3><p><strong>'+esc(dollars(b.available))+'</strong> per trade / account</p>'+
  '<p>'+esc(dollars(b.perZone))+' per zone / account</p>'+
  (b.accountTotal!==null?'<p>'+esc(dollars(b.accountTotal))+' across identical accounts / trade</p>':'')+'</article>';
 $('basicRisk').innerHTML='<div class="guide-callout"><strong>Basic risk preview</strong>'+
  (r.distance!==null?'<p>'+esc(fmt(r.distance))+' points from entry to invalidation, before any buffer.</p>':'')+
  (t?'<p><strong>Using:</strong> '+esc(terms.join(' · '))+' · '+esc(fmt(b.ideas,0))+' ideas · '+esc(fmt(b.options,0))+' zones · '+esc(fmt(b.accounts,0))+' accounts.</p>':'')+
  (t?'<div class="quick-cards">'+format('Full base budget',t)+(c?format('Countertrend comparison',c):'')+'</div>':'')+
  (t&&r.outstanding.length?'<p><strong>Upper estimate only, not order size.</strong> Excludes: '+esc(r.outstanding.join(', '))+'.</p>':'')+
  (r.next?'<p><strong>Next:</strong> '+esc(r.next)+'</p>':'')+'</div>';
 if(!detailed)return;
 const weights=detailed.zones.map(z=>z.weight&&Number(z.weight));
 const sum=weights.length&&weights.every(w=>Number.isFinite(w)&&w>0)?weights.reduce((a,b)=>a+b,0):null;
 const out=detailed.zones.map((z,i)=>riskPreview({...base,ideas:base.attempts,accounts:base.count,noDaily:$('noDaily').checked,
  policy:detailed.policyPercent,first:{...detailed.spec,side:detailed.side,buffer:detailed.buffer,entry:z.entry,weightShare:sum?weights[i]/sum:null,
    invalidation:detailed.style==='scalp'?z.inv:detailed.invalidation}}));
 const ready=out.flatMap((d,i)=>d.qty?[{...d.qty,i}]:[]);
 const pending=out.find(d=>!d.qty);
 const next=pending?.qtyNext??pending?.next;
 $('detailEarly').innerHTML='<strong>Zone sizing as you type</strong>'+
  (ready.length?'<ul>'+ready.map(d=>'<li>Zone '+(d.i+1)+': '+esc(d.size?fmt(d.size)+' units maximum at stop '+fmt(d.stop):'exact partial exits don’t fit this allocation')+'</li>').join('')+'</ul><small>Before targets; not order-ready.</small>':'')+
  (next?'<p><strong>Next:</strong> '+esc(next)+'</p>':'');

}
// Some mobile restores and autofill paths update DOM values without an input event.
const profileSignature=()=>[...Object.values(profileIDs),...quickFields].map(get).concat($('noDaily').checked).join('|');
let lastProfile='';
function refreshWhenChanged(){
 const sig=profileSignature();if(sig===lastProfile)return;
 lastProfile=sig;showQuick();updateDetailed();
}
$('noDaily').addEventListener('change',()=>{if($('noDaily').checked)fill('daily','');refreshWhenChanged();});
$('daily').addEventListener('input',()=>{if(get('daily')!=='')$('noDaily').checked=false;});
for(const type of ['input','change','focusout']) document.addEventListener(type,refreshWhenChanged);
window.addEventListener('pageshow',refreshWhenChanged);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshWhenChanged();});
setInterval(()=>{if(!document.hidden)refreshWhenChanged();},260);
refreshWhenChanged();
