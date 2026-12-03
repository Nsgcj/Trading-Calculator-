import {savedProfiles,matchInstrument,planAccount} from './one-setup.mjs';
import {getHeadroom,usd,fmt} from '../../engine.mjs';
import {supportsContractLookup,fetchContractSpec} from '../../contract-specs.mjs';
const $=id=>document.getElementById(id);
const value=id=>$(id).value;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let storage;try{storage=localStorage;}catch{}
const profile=savedProfiles(storage);
const plannerKey='risk-desk-one-setup-accounts-v1';
let persisted={};try{persisted=JSON.parse(storage?.getItem(plannerKey))??{};}catch{}
let selected=new Set(Array.isArray(persisted.accounts)?persisted.accounts:[profile.accountId??'vest']);
let mapped=persisted.mapped&&typeof persisted.mapped==='object'?{...persisted.mapped}:{};
const current=new Map(), pending=new Map();
let zones=[{}];
const persist=()=>{try{storage?.setItem(plannerKey,JSON.stringify({accounts:[...selected],mapped,chart:value('chart')}));}catch{}};
const option=(v,t)=>new Option(t,v);
const currency=x=>usd(x);
const priceInput=(id,label,val='')=>'<div class="guide-field"><label for="'+id+'">'+label+'</label><input id="'+id+'" type="number" step="any" inputmode="decimal" value="'+esc(val)+'"></div>';
const direction=(id,label)=>'<div class="guide-field"><label for="'+id+'">'+label+'</label><select id="'+id+'"><option value="">Not recorded</option><option value="up">Bullish / up</option><option value="down">Bearish / down</option><option value="unclear">Unclear / range</option></select></div>';
$('context').innerHTML=direction('daily','Daily trend')+direction('h4','4H trend')+direction('m30','30m structure')+direction('m15','15m structure');
$('chart').append(option('','Choose instrument'));
for(const s of profile.instruments)$('chart').append(option(s.id,s.symbol+' · '+s.platform));
$('chart').value=persisted.chart??profile.instrumentId??'';
function syncAccounts(){
 const accounts=profile.accounts.filter(a=>selected.has(a.id)||getHeadroom(a));
 $('accounts').replaceChildren(...accounts.map(a=>{
  const l=document.createElement('label');l.className='guide-check';
  const c=document.createElement('input');c.type='checkbox';c.value=a.id;c.checked=selected.has(a.id);
  const span=document.createElement('span');span.textContent=a.name;
  l.append(c,span);return l;
 }));
}
function drawZones(){
 $('additional').innerHTML=zones.slice(1).map((z,i)=>'<div class="zone-line">'+priceInput('entry'+(i+1),'Additional entry '+(i+1),z.entry)+'<button type="button" data-remove="'+(i+1)+'" class="guide-secondary remove">Remove entry '+(i+1)+'</button></div>').join('');
 $('pullbackFields').innerHTML=zones.map((z,i)=>'<div class="zone-line"><strong>'+(i?'Additional entry '+i:'Main entry')+'</strong><div class="guide-fields">'+
  priceInput('local'+i,'Pullback invalidation',z.local)+priceInput('target'+i,'Pullback target (optional)',z.target)+'</div></div>').join('');
 $('addZone').disabled=zones.length>=12;
}
function readZones(){
 zones=zones.map((z,i)=>({entry:i?value('entry'+i):value('entry'),local:value('local'+i),target:value('target'+i)}));
}
$('addZone').onclick=()=>{if(zones.length>=12)return;readZones();zones.push({});drawZones();render();$('entry'+(zones.length-1)).focus();};
$('additional').addEventListener('click',e=>{if(!e.target.dataset.remove)return;readZones();zones.splice(Number(e.target.dataset.remove),1);drawZones();render();});
$('accounts').addEventListener('change',e=>{if(e.target.type!=='checkbox')return;e.target.checked?selected.add(e.target.value):selected.delete(e.target.value);$('samePrices').checked=false;persist();render();});
$('chart').addEventListener('change',()=>{$('samePrices').checked=false;persist();render();});
function readContext(){
 const t=value('daily'), h=value('h4'), l=value('m30'), s=value('m15');
 const e=Number(value('entry')),i=Number(value('invalidation'));
 if(!t&&!h&&!l&&!s)return '';
 if(t&&h&&t!==h)return 'Daily and 4H disagree. Treat sizes as math only, not a confirmed trend setup.';
 if(!['up','down'].includes(t)||!['up','down'].includes(h))return 'Higher-timeframe trend is not confirmed.';
 if(e>0&&i>0&&e!==i&&((e>i)!==(t==='up')))return 'Main entry direction disagrees with Daily and 4H. This is not a pullback in the main trend.';
 if([l,s].some(v=>['up','down'].includes(v)&&v!==t))return 'Lower timeframe is pulling back against the main trend. Use its level for the scalp, not as a separate trade idea.';
 return 'Daily and 4H define the main trend. Use 30m/15m levels to refine, not replace, this setup.';
}
function refreshSpec(i){
 if(!supportsContractLookup(i)||current.has(i.id)||pending.has(i.id))return;
 if(i.verified&&(!i.lookupAt||Date.now()-i.lookupAt<86400000))return;
 const job=fetchContractSpec(i);
 pending.set(i.id,job);
 job.then(spec=>current.set(i.id,{...i,...spec,verified:true,lookupAt:Date.now()}),()=>current.set(i.id,null))
  .finally(()=>{pending.delete(i.id);render();});
}
function sizeLabel(r,unit){
 if(!r)return '—';
 if(!Number.isFinite(r.quantity))return 'No size: '+(r.errors?.[0]??'check inputs');
 return fmt(r.quantity,12)+' '+unit+' · '+currency(r.risk)+' modeled loss';
}
function entryRows(result,unit){
 return '<ul class="size-list">'+result.rows.map((z,i)=>'<li><b>'+(i?'Entry '+(i+1):'Main entry')+(z.price?' · '+fmt(z.price,10):'')+'</b>'+
 (z.next?'<small class="notes">'+esc(z.next)+'</small>':'<small class="notes">Intraday allocation: <strong>'+esc(sizeLabel(z.intraday,unit))+'</strong></small>'+
 (z.single?'<small class="notes">If taking only the main entry: <strong>'+esc(sizeLabel(z.single,unit))+'</strong></small>':'')+
 (z.scalp?'<small class="notes">Scalp instead: <strong>'+esc(sizeLabel(z.scalp,unit))+'</strong> · SL '+fmt(z.scalpStop,10)+(z.target?' · TP '+fmt(z.target,10):'')+'</small>':'')+
 (z.scalpSingle?'<small class="notes">If taking only the main-entry scalp: <strong>'+esc(sizeLabel(z.scalpSingle,unit))+'</strong></small>':'')+
 (z.scalpNote||z.targetNote?'<small class="notes">'+esc(z.scalpNote??z.targetNote)+'</small>':''))+'</li>').join('')+'</ul>';
}
function render(){
 readZones();
 $('contextNote').textContent=readContext();
 const acc=profile.accounts.filter(a=>selected.has(a.id));
 $('accountSummary').textContent=acc.length?acc.length+' selected: '+acc.map(a=>a.name).join(', '):'Select saved accounts';
 const chart=profile.instruments.find(q=>q.id===value('chart'));
 const matches=acc.map(a=>({a,...(chart?matchInstrument(a,chart,profile.instruments,mapped[a.id]):{})}));
 const cross=matches.some(x=>x.instrument&&x.instrument.id!==chart?.id&&x.instrument.symbol!==chart?.symbol);
 $('mixed').hidden=!cross;
 if(!acc.length){$('sizes').textContent='Choose at least one saved account to see quantities.';return;}
 if(chart&&value('entry')&&value('invalidation'))for(const x of matches)if(x.instrument)refreshSpec(x.instrument);
 const html=matches.map(({a,choices,instrument:i})=>{
  const lookup=i?current.get(i.id):undefined;
  const needs=i&&supportsContractLookup(i)&&(!i.verified||(i.lookupAt&&Date.now()-i.lookupAt>=86400000));
  const available=i&&(lookup??(!needs?i:null));
  const compatible=!i||i.symbol===chart?.symbol||$('samePrices').checked;
  const q=planAccount({account:a,instrument:available,entry:value('entry'),invalidation:value('invalidation'),
   zones:zones.slice(1),firstPullback:zones[0],attempts:value('attempts'),buffer:value('buffer'),wick:value('wick'),compatible});
  const options=choices?.length>1?'<div class="guide-field"><label for="match-'+esc(a.id)+'">Execution contract</label><select data-acc="'+esc(a.id)+'" id="match-'+esc(a.id)+'"><option value="">Choose contract</option>'+
   choices.map(s=>'<option value="'+esc(s.id)+'"'+(i?.id===s.id?' selected':'')+'>'+esc(s.symbol)+'</option>').join('')+'</select></div>':'';
  let next=q.next;
  if(!chart)next='Select the chart instrument.';
  else if(!i&&value('entry')&&value('invalidation')&&!choices?.length)next='No saved matching contract on this account. Add or verify one in Risk Desk.';
  else if(i&&needs&&!available&&value('entry')&&value('invalidation'))next=pending.has(i.id)?'Loading venue order specs…':'Current venue specs unavailable. Verify this contract in Risk Desk before sizing.';
  const draw=q.drawdown===null?'Drawdown unavailable':currency(q.drawdown)+' remaining drawdown';
  return '<article class="size-card"><h3>'+esc(a.name)+'</h3><p>'+esc(draw)+(q.cap!==null?' · <strong>'+esc(currency(q.cap))+'</strong> idea cap · '+esc(currency(q.perZone))+' per zone':'')+'</p>'+
   options+(i?'<small class="notes">'+esc(i.symbol)+(available?.lookupAt?' · Specs fetched '+new Date(available.lookupAt).toLocaleTimeString():'')+'</small>':'')+
   (q.stop?'<p><b>Intraday SL:</b> '+fmt(q.stop,10)+' · '+q.side.toUpperCase()+'</p>'+entryRows(q,available.unit)+(q.rows.some(z=>z.intraday?.planOnly||z.scalp?.planOnly)?'<small>Contest account is plan-only.</small>':'')+(available.verified&&a.verified?'':'<small>Verify saved account and contract settings before use.</small>'):'<p>'+esc(next)+'</p>')+'</article>';
 }).join('');
 if($('sizes').innerHTML!==html)$('sizes').innerHTML=html;
}
$('sizes').addEventListener('change',e=>{if(!e.target.dataset.acc)return;mapped[e.target.dataset.acc]=e.target.value;$('samePrices').checked=false;persist();render();});
document.addEventListener('input',e=>{if(e.target.closest('#sizes,#accounts')||e.target.id==='chart')return;render();});
window.addEventListener('pageshow',render);
syncAccounts();drawZones();render();
