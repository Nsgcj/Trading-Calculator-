import {begin,decrypt,envelope,pending} from './session.js';
const data=JSON.parse(document.querySelector('#records').textContent), out=document.querySelector('#main-view');
const markets=['ES','NQ','GC','CL','ZS','BTC'];let view='latest',filter='All',syncedHistory=[],current=null,pastKey='';const marketOf=name=>/ES[ZHUM]20|CME ES\b/.test(name)?'ES':/NQ[ZHUM]20|CME NQ\b/.test(name)?'NQ':/COMEX GC|\bGC[FGJMQVZ]20/.test(name)?'GC':/NYMEX CL|\bCL[A-Z]20/.test(name)?'CL':/\bZS\b|CBOT ZS/.test(name)?'ZS':/BTC/.test(name)?'BTC':null;
const H=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const fmt=s=>H(s).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>');
const inMarket=(row,m)=>row[0].includes('CRT '+m)||row[0].endsWith(' '+m)||row[1].startsWith(m+' ')||(m==='CL'&&row[0]==='R-12')||(m==='ZS'&&row[0]==='R-14');
function setView(v){view=v;document.querySelectorAll('nav button').forEach(b=>b.dataset.view===v?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));render();}
function render(){const selected=markets.includes(filter)?filter:'All';const picker='<div class="filters" aria-label="Filter by asset">'+['All',...markets].map(m=>'<button data-market="'+m+'" aria-pressed="'+(m===selected)+'">'+m+'</button>').join('')+'</div>';
if(view==='latest'){
 const earlier=syncedHistory.filter(z=>key(z)!==key(current));
 const past=earlier.find(z=>key(z)===pastKey)||earlier[0];
 const pickPast=earlier.length?'<label class="compare"><span>Compare with</span><select id="compare">'+earlier.map(z=>'<option value="'+H(key(z))+'" '+(z===past?'selected':'')+'>'+H(z.label)+'</option>').join('')+'</select></label>':'';
 const rows=data.assets.filter(a=>selected==='All'||marketOf(a[0])===selected);
 out.innerHTML=picker+pickPast+rows.map(a=>{
 const old=past?.assets?.find(r=>r[0]===a[0]);
 const outlook=(current?.outlook??[]).find(r=>r[0]===a[0]);
 return '<article class="asset-card"><h2>'+H(a[0])+'</h2>'+biasPanel(a[0],current)+'<div class="bias-grid"><section><h3>Current</h3>'+reads(a)+assetDetails(a[0])+'</section><section><h3>Past</h3>'+(old?'<p class="small">'+H(past.label)+'</p>'+biasPanel(a[0],past,'bias-past')+reads(old):'<p>No saved read for this exact market at the selected checkpoint.</p>')+'</section><section class="outlook"><h3>Projected outlook</h3>'+(outlook?'<p class="small">'+H(outlook[1])+' · Scenario, not a signal</p>'+[['Base case',outlook[2]],['Upside if',outlook[3]],['Downside if',outlook[4]],['Evidence & limits',outlook[5]]].map(([n,v])=>'<p class="label">'+n+'</p><p>'+fmt(v)+'</p>').join(''):'<p>No supported outlook recorded for this checkpoint.</p>')+'</section></div></article>';
 }).join('')+(rows.length?'':(current?'<p>No saved read for this market at the latest checkpoint.</p>':'<p>Load private reads to see the saved checkpoints.</p>'));
}
if(view==='plays'){const rows=data.plays.filter(r=>selected==='All'||inMarket(r,selected));out.innerHTML=picker+'<p class="small">'+rows.length+' playbook '+(rows.length===1?'variant':'variants')+' shown. Phase is not a grade. No complete trigger means no grade.</p><details class="legend"><summary>Grading and phase rules</summary><p>Context · Forming · Armed · Confirmed · Entry available or missed · Managing · Resolved. A play uses only its own rules.</p><dl>'+data.grades.map(r=>'<dt>'+fmt(r[0])+'</dt><dd>'+fmt(r[1])+'</dd>').join('')+'</dl><p>Off-window matches never earn S/A. A tested positive adaptation can earn B; a clean untested match is C. This does not change entry permission.</p></details>'+rows.map(r=>setupCard(r,detailsFor(current).find(d=>d[0]===r[0]))).join('')+(rows.length?'':'<p>No approved positive playbook variant in this preview for '+H(selected)+'.</p>');}
if(view==='history'){out.innerHTML=picker+'<h2 class="sectiontitle">What changed</h2>'+((selected==='All'&&syncedHistory.length)?syncedHistory.map(z=>'<article class="history"><h3>'+H(z.label)+'</h3><p>'+H(z.summary)+'</p></article>').join(''):'')+'<p class="small">Saved checkpoint observations. An unchanged check never creates a new trade signal.</p>'+data.archive.filter(r=>selected==='All'||selected===r[0]).map(r=>'<article class="history"><h3>'+H(r[0])+'</h3><p><time>'+H(r[3])+'</time> &nbsp;'+H(r[4])+'</p><p class="small"><time>'+H(r[1])+'</time> &nbsp;'+H(r[2])+'</p></article>').join('');}
}
const key=z=>z?z.checkpoint+'|'+z.observed:'';
function biasPanel(a,s,extraClass=''){
 const row=s?.biasBoard?.find(x=>Array.isArray(x)&&x.length===8&&x[0]===a);
 const labels=['Fundamental','Technical','Gamma','Quant'];
 if(!row)return '<section class="bias-head '+extraClass+'"><p class="label">Estimated bias</p><strong>Not recorded for this checkpoint</strong></section>';
 return '<section class="bias-head '+extraClass+'" aria-label="Estimated market bias"><p class="label">Estimated bias</p><h3>'+H(row[1])+'</h3><p class="bias-meta">'+H(row[2])+' · Confidence: '+H(row[3])+'</p><dl class="bias-factors">'+labels.map((n,i)=>'<div><dt>'+n+'</dt><dd>'+H(row[i+4])+'</dd></div>').join('')+'</dl>'+(s.biasBoardSource?'<p class="small">'+H(s.biasBoardSource)+'</p>':'')+'</section>';
}
const reads=a=>['Fundamental bias','Technical / playbook','Gamma exposure','Quantitative evidence'].map((n,i)=>'<p class="label">'+n+'</p><p>'+fmt(a[i+1])+'</p>').join('');
const detailsFor=s=>s?.setupDetails??[];
function setupCard(r,d){
 const lines=d?[['Validated',d[5]],['Invalidated / expired',d[6]],['Still unverified',d[7]],['Key levels & next confirmation',d[9]],['Entry cutoff & exit',d[10]],['Evidence / source',d[11]]]:[];
 return '<article class="item setup"><h3>'+H(r[1])+'</h3><p class="small">'+(d?H(d[1])+' · '+H(d[2])+' · '+H(d[3])+' · ':'')+H(r[0])+'</p><p class="state">'+H(r[2])+'</p>'+(d?'<p><b>Setup time:</b> '+fmt(d[4])+'</p><p><b>Bias now:</b> '+fmt(d[8])+'</p><details><summary>Rule-by-rule evidence</summary>'+lines.map(([k,v])=>'<p><b>'+k+':</b> '+fmt(v)+'</p>').join('')+'</details>':'<p>'+fmt(r[3])+'</p>')+'</article>';
}
function assetDetails(name){
 const rows=detailsFor(current).filter(d=>d[1]===name).map(d=>[data.plays.find(r=>r[0]===d[0]),d]).filter(([r])=>r);
 return rows.length?'<details class="market-setup"><summary>Setup evidence ('+rows.length+')</summary>'+rows.map(([r,d])=>setupCard(r,d)).join('')+'</details>':'';
}
out.addEventListener('change',e=>{if(e.target.id==='compare'){pastKey=e.target.value;render();document.getElementById('compare')?.focus();}});
document.querySelector('nav').addEventListener('click',e=>{let b=e.target.closest('button[data-view]');if(b)setView(b.dataset.view);});out.addEventListener('click',e=>{let b=e.target.closest('button[data-market]');if(b){filter=b.dataset.market;render();out.querySelector('button[data-market="'+filter+'"]')?.focus();}});render();

const byId=x=>document.getElementById(x);
const et=x=>new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'}).format(new Date(x));
let lastKey='';
const status=s=>{byId('sync-status').textContent=s;};
function receive(j){
 const s=j?.latest;
 if(j?.state!=='stored'||!Array.isArray(s?.assets)||!Array.isArray(s?.plays))return;

 const k=[s.checkpoint,s.observed,j.state,j.history?.length].join('|');
 if(k!==lastKey){lastKey=k;current=s;data.assets=s.assets;data.plays=s.plays;syncedHistory=Array.isArray(j.history)?j.history:[];render();}
 byId('snapshot-time').textContent=s.label;
 byId('observed-time').textContent='Observed '+et(s.observed)+' ET';
 byId('desk-summary').textContent=s.summary;
 const age=(Date.now()-Date.parse(s.observed))/36e5;
 status('Saved desk checkpoint'+(age>2?' · more than 2 hours old.':'.')+' Saved in this tab. Tap Refresh private reads for the latest scheduled check.');
 byId('load-market').textContent='Refresh private reads';byId('clear-market').hidden=false;
}
async function connect(){
 const b=byId('load-market');b.disabled=true;
 try{status('Opening your private Market Desk in this tab.');location.assign(await begin());}
 catch{b.disabled=false;status('This browser could not start a private connection. Try opening Risk Desk in Safari.');}
}
function clear(){try{sessionStorage.removeItem(envelope);sessionStorage.removeItem(pending);}catch{}location.reload();}
async function restore(){
 try{const saved=sessionStorage.getItem(envelope);if(saved)receive(await decrypt(JSON.parse(saved)));}
 catch{try{sessionStorage.removeItem(envelope);}catch{}status('The private view expired in this tab. Load private market reads to reconnect.');}
}
const legacy=/^#(?:trade-planner|universal-size|risk-reward|atr-targets|quick-size)$/;
if(legacy.test(location.hash)||['account','instrument'].some(k=>new URLSearchParams(location.search).has(k)))location.replace('/risk.html'+location.search+location.hash);
else {byId('load-market').addEventListener('click',connect);byId('clear-market').addEventListener('click',clear);restore();addEventListener('pageshow',restore);}
