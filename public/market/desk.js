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
 out.innerHTML=regimePanel(current)+picker+pickPast+(past?regimePanel(past,true):'')+rows.map(a=>{
 const old=past?.assets?.find(r=>r[0]===a[0]);
 const outlook=(current?.outlook??[]).find(r=>r[0]===a[0]);
 return '<article class="asset-card"><h2>'+H(a[0])+'</h2>'+biasPanel(a[0],current)+'<div class="bias-grid"><section><h3>Current</h3>'+reads(a)+assetDetails(a[0])+'</section><section><h3>Past</h3>'+(old?'<p class="small">'+H(past.label)+'</p>'+biasPanel(a[0],past,'bias-past')+reads(old):'<p>No saved read for this exact market at the selected checkpoint.</p>')+'</section><section class="outlook"><h3>Projected outlook</h3>'+(outlook?'<p class="small">'+H(outlook[1])+' · Scenario, not a signal</p>'+[['Base case',outlook[2]],['Upside if',outlook[3]],['Downside if',outlook[4]],['Evidence & limits',outlook[5]]].map(([n,v])=>'<p class="label">'+n+'</p><p>'+fmt(v)+'</p>').join(''):'<p>No supported outlook recorded for this checkpoint.</p>')+'</section></div></article>';
 }).join('')+(rows.length?'':(current?'<p>No saved read for this market at the latest checkpoint.</p>':'<p>Load private reads to see the saved checkpoints.</p>'));
}
if(view==='plays'){const rows=data.plays.filter(r=>selected==='All'||inMarket(r,selected));out.innerHTML=picker+'<p class="small">'+rows.length+' playbook '+(rows.length===1?'variant':'variants')+' shown. Phase is not a grade. No complete trigger means no grade.</p><details class="legend"><summary>Grading and phase rules</summary><p>Context · Forming · Armed · Confirmed · Entry available or missed · Managing · Resolved. A play uses only its own rules.</p><dl>'+data.grades.map(r=>'<dt>'+fmt(r[0])+'</dt><dd>'+fmt(r[1])+'</dd>').join('')+'</dl><p>Off-window matches never earn S/A. A tested positive adaptation can earn B; a clean untested match is C. This does not change entry permission.</p></details>'+rows.map(r=>setupCard(r,detailsFor(current).find(d=>d[0]===r[0]))).join('')+(rows.length?'':'<p>No approved positive playbook variant in this preview for '+H(selected)+'.</p>');}
if(view==='history'){out.innerHTML=picker+'<h2 class="sectiontitle">What changed</h2>'+((selected==='All'&&syncedHistory.length)?syncedHistory.map(z=>'<article class="history"><h3>'+H(z.label)+'</h3><p>'+H(z.summary)+'</p>'+regimePanel(z,true)+'</article>').join(''):'')+'<p class="small">Saved checkpoint observations. An unchanged check never creates a new trade signal.</p>'+data.archive.filter(r=>selected==='All'||selected===r[0]).map(r=>'<article class="history"><h3>'+H(r[0])+'</h3><p><time>'+H(r[3])+'</time> &nbsp;'+H(r[4])+'</p><p class="small"><time>'+H(r[1])+'</time> &nbsp;'+H(r[2])+'</p></article>').join('');}
}
const et=x=>new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'}).format(new Date(x));
const key=z=>z?z.checkpoint+'|'+z.observed:'';
const regimeNames={VIX:'VIX · equity implied volatility',DXY:'DXY · dollar',US10Y:'US 10-year nominal yield',REAL10Y:'US 10-year real yield',AUDJPY:'AUD/JPY · risk proxy',BREADTH_CREDIT:'Market breadth / high-yield credit'};
const regimeAgreementNames={risk_on:'Risk-on',risk_off:'Risk-off',mixed:'Mixed / correlation caution',insufficient:'Insufficient evidence'};
const regimeActionNames={normal:'Normal approved risk only',reduce:'Reduce exposure',stand_aside:'Stand aside',wait:'WAIT · no new risk'};
function vixBand(v){return typeof v!=='number'||!Number.isFinite(v)||v<0?'Unverified':v<15?'Calm / complacency':v<20?'Normal':v<25?'Elevated':v<30?'Stress':'Severe stress / panic';}
function regimePanel(snapshot,compact=false){
 const g=snapshot?.marketRegime;
 if(!g||!Array.isArray(g.readings)){
  const empty='<p class="small">Not recorded for this checkpoint. The new fields populate from scheduled recaps after the upgrade; no historical values are inferred.</p><div class="regime-overview"><div><p class="label">VIX regime</p><h3>Unverified</h3><p>Level / change not recorded</p></div><div><p class="label">Risk sentiment</p><h3>Insufficient evidence</h3><p class="regime-action">WAIT · no new risk</p></div></div><div class="regime-grid">'+Object.values(regimeNames).map(name=>'<div class="regime-reading"><h3>'+H(name)+'</h3><p class="regime-value">Not recorded</p></div>').join('')+'</div>';
  return compact?'<details class="regime-panel regime-history"><summary>Market regime · not recorded</summary>'+empty+'</details>':'<section class="regime-panel" aria-label="Market regime"><h2>Market regime · mandatory check</h2>'+empty+'</section>';
 }
 const row=v=>{
  const [key,value,dir,status,t,source]=v;
  const badge=status==='observed'?'Observed':status==='delayed'?'Delayed':status==='closed'?'Closed / historical':'Missing';
  return '<div class="regime-reading"><div class="regime-reading-head"><h3>'+H(regimeNames[key]??key)+'</h3><span class="regime-badge" data-regime-status="'+H(status)+'">'+H(badge)+'</span></div><div class="regime-value">'+H(value==='MISSING'?'Not verified':value)+'</div><p class="small">'+H(dir==='unverified'?'Direction unverified':dir)+' · '+H(t==='MISSING'?'No observation timestamp':when(t))+'</p><p class="small">'+H(source)+'</p></div>';
 };
 const validRow=v=>Array.isArray(v)&&v.length===6&&v.every(x=>typeof x==='string');
 const validNotes=Array.isArray(g.assetNotes)?g.assetNotes.filter(v=>Array.isArray(v)&&v.length===2&&v.every(x=>typeof x==='string')):[];
 const extras=Array.isArray(g.extras)?g.extras.filter(validRow):[];
 const readings=Object.keys(regimeNames).map(k=>g.readings.find(v=>validRow(v)&&v[0]===k)??[k,'MISSING','unverified','missing','MISSING','Not recorded']);
 const notes=validNotes.map(v=>'<div><dt>'+H(v[0])+'</dt><dd>'+H(v[1])+'</dd></div>').join('');
 const content='<div class="regime-overview"><div><p class="label">VIX regime</p><h3>'+H((typeof g.vixLevel==='number'?g.vixLevel.toFixed(2)+' · ':'')+vixBand(g.vixLevel))+'</h3><p>'+H(g.vixChange)+'</p></div><div><p class="label">Risk sentiment</p><h3>'+H(regimeAgreementNames[g.agreement]??'Unverified')+'</h3><p class="regime-action">'+H(regimeActionNames[g.riskAction]??'Unverified')+'</p></div></div><p class="regime-rationale">'+H(g.rationale)+'</p><div class="regime-grid">'+readings.map(row).join('')+'</div>'+(extras.length?'<details class="regime-extra"><summary>Asset-specific and corroborating indicators ('+extras.length+')</summary><div class="regime-grid">'+extras.map(row).join('')+'</div></details>':'')+(notes?'<details class="regime-extra"><summary>Asset-specific implications</summary><dl class="regime-notes">'+notes+'</dl></details>':'')+'<p class="small">Saved decision context only, not a real-time quote. VIX and intermarket readings cannot replace the approved chart trigger, news or risk gates. No size increase.</p>';
 return compact?'<details class="regime-panel regime-history"><summary>Market regime · '+H(regimeAgreementNames[g.agreement]??'Unverified')+' · '+H(regimeActionNames[g.riskAction]??'Unverified')+'</summary>'+content+'</details>':'<section class="regime-panel" aria-label="Market regime"><h2>Market regime · mandatory check</h2><p class="small">Saved checkpoint '+H(snapshot.label??'')+' · observed '+H(when(snapshot.observed))+'</p>'+content+'</section>';
}
function biasPanel(a,s,extraClass=''){
 const row=s?.biasBoard?.find(x=>Array.isArray(x)&&x.length===8&&x[0]===a);
 const labels=['Fundamental','Technical','Gamma','Quant'];
 if(!row)return '<section class="bias-head '+extraClass+'"><p class="label">Estimated bias</p><strong>Not recorded for this checkpoint</strong></section>';
 return '<section class="bias-head '+extraClass+'" aria-label="Estimated market bias"><p class="label">Estimated bias</p><h3>'+H(row[1])+'</h3><p class="bias-meta">'+H(row[2])+' · Confidence: '+H(row[3])+'</p><dl class="bias-factors">'+labels.map((n,i)=>'<div><dt>'+n+'</dt><dd>'+H(row[i+4])+'</dd></div>').join('')+'</dl>'+(s.biasBoardSource?'<p class="small">'+H(s.biasBoardSource)+'</p>':'')+'</section>';
}
const reads=a=>{
 const raw=String(a[2]??'');
 const marker=/\s*TradingView Technicals:\s*/i;
 const match=marker.exec(raw);
 const chart=(match?raw.slice(0,match.index):raw).replace(/\bFreshness:\s*\{[^{}]*\}/i,'').trim()||'Unverified';
 const rating=(match?raw.slice(match.index+match[0].length):'').trim()||'Unverified for this checkpoint.';
 const split=(value,pattern)=>{const text=String(value??'');const m=pattern.exec(text);return m?[text.slice(0,m.index).trim(),text.slice(m.index+m[0].length).trim()]:[text,''];};
 const [macro,events]=split(a[1],/\bEconomic releases:\s*/i);
 const [fundamentals,fundEvidence]=split(macro,/\bEvidence:\s*/i);
 const [gamma,gammaEvidence]=split(a[3],/\bEvidence:\s*/i);
 const evidence=[['Fundamental bias',fundamentals,fundEvidence],['Chart structure / playbook',chart],['TradingView Technicals',rating,'Indicator cross-check from the same price data, not an independent vote or entry signal.'],['Gamma exposure',gamma,gammaEvidence],['Quantitative evidence',a[4]]];
 return freshnessPanel(raw)+evidence.map(([n,v,info])=>'<p class="label">'+n+'</p><p>'+fmt(v||'Unverified for this checkpoint.')+'</p>'+(info?'<p class="small">'+fmt(info)+'</p>':'')).join('')+
 '<details class="market-setup"><summary>Economic release evidence</summary><p>'+fmt(events||'No event evidence recorded for this checkpoint.')+'</p><p class="small">Locked forecast, first actual, revision and 5m/15m reactions are tracked separately when verified. A reaction alone does not prove cause.</p></details>';
};
const when=v=>v&&Number.isFinite(Date.parse(v))?et(v)+' ET':'Not recorded';
const freshnessLabels={ready:'Source check complete',completed_no_setup:'Completed: no setup',not_assessed:'Not assessed',stale:'Stale',failed:'Check failed'};
const utcTime=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v.replace('Z','.000Z')?Date.parse(v):NaN;
function freshnessFrom(raw){
 const m=/\bFreshness:\s*(\{[^{}]*\})/i.exec(String(raw??''));
 if(!m)return null;
 try{const x=JSON.parse(m[1]);
 if(!Object.hasOwn(freshnessLabels,x.status)||typeof x.source!=='string'||!x.source.trim())return null;
 return x;}catch{return null;}
}
function sourceGate(f,now=Date.now()){
 if(!f)return 'Not assessed: no symbol-specific source record';
 if(f.status==='failed')return 'Check failed';
 if(f.status==='not_assessed')return 'Not assessed';
 if(f.status==='stale'||utcTime(f.expires)<=now)return 'Stale: source check expired';
 if(f.status==='completed_no_setup')return 'Completed: no setup';
 const o=utcTime(f.observed),b=utcTime(f.closedBar),e=utcTime(f.expires);
 if(!(b<=o&&o<=now&&e>o&&e>now&&Number.isFinite(f.delayMinutes)&&f.delayMinutes>=0)) return 'Unverified: missing or invalid source timing';
 return '';
}
function freshnessPanel(raw){
 const f=freshnessFrom(raw);
 if(!f)return '<p class="small">Freshness: Not assessed for this exact symbol.</p>';
 const fields=[['Source',f.source],['Observed',when(f.observed)],['Last closed bar',when(f.closedBar)],['Verified delay',typeof f.delayMinutes==='number'&&Number.isFinite(f.delayMinutes)&&f.delayMinutes>=0?f.delayMinutes+' min':'Unverified'],['Check expiry',when(f.expires)]];
 return '<details class="market-setup"><summary>'+H(sourceGate(f)||freshnessLabels[f.status])+'</summary><dl>'+fields.map(([k,v])=>'<dt>'+H(k)+'</dt><dd>'+H(v)+'</dd>').join('')+'</dl></details>';
}
const detailsFor=s=>s?.setupDetails??[];
function setupCard(r,d){
 const lines=d?[['Validated',d[5]],['Invalidated / expired',d[6]],['Still unverified',d[7]],['Key levels & next confirmation',d[9]],['Entry cutoff & exit',d[10]],['Evidence / source',d[11]]]:[];
 return '<article class="item setup"><h3>'+H(r[1])+'</h3><p class="small">'+(d?H(d[1])+' · '+H(d[2])+' · '+H(d[3])+' · ':'')+H(r[0])+'</p><p class="state">'+H(/\b(?:ready|entry conditions met|entry available|eligible|live-eligible)\b/i.test(r[2])&&!/review.only|research.only|not ready/i.test(r[2])?'Not ready · see current source and entry window':r[2])+'</p>'+(d?'<p><b>Setup time:</b> '+fmt(d[4])+'</p><p><b>Bias now:</b> '+fmt(d[8])+'</p><details><summary>Rule-by-rule evidence</summary>'+lines.map(([k,v])=>'<p><b>'+k+':</b> '+fmt(v)+'</p>').join('')+'</details>':'<p>'+fmt(r[3])+'</p>')+'</article>';
}
function assetDetails(name){
 const rows=detailsFor(current).filter(d=>d[1]===name).map(d=>[data.plays.find(r=>r[0]===d[0]),d]).filter(([r])=>r);
 return rows.length?'<details class="market-setup"><summary>Setup evidence ('+rows.length+')</summary>'+rows.map(([r,d])=>setupCard(r,d)).join('')+'</details>':'';
}
out.addEventListener('change',e=>{if(e.target.id==='compare'){pastKey=e.target.value;render();document.getElementById('compare')?.focus();}});
document.querySelector('nav').addEventListener('click',e=>{let b=e.target.closest('button[data-view]');if(b)setView(b.dataset.view);});out.addEventListener('click',e=>{let b=e.target.closest('button[data-market]');if(b){filter=b.dataset.market;render();out.querySelector('button[data-market="'+filter+'"]')?.focus();}});render();

const byId=x=>document.getElementById(x);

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
