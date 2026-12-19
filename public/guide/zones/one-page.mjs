import {ENTRY_LOG_PREFIX,readZoneEntries,savedZoneId,updateZoneEntries,zoneEntryKey} from './entry-log.mjs';
import {liquidityGate,markedLiquidity} from './liquidity-gate.mjs';
import {suggestZoneStops,zonePatterns} from './zone-stops.mjs';
import {readSetupJournal,writeSetupJournal} from './setup-journal.mjs';
import {allocateConfluence,assessConfluence,lowerFrames,timeframes,timeframeRole} from './confluence.mjs';
import { importedIdeaLimit, readZoneHandoff } from '../../compound-zone.mjs';
import {savedProfiles,matchInstrument,planAccount} from './one-setup.mjs';
import {getHeadroom,usd,fmt,resolveSizingSpec} from '../../engine.mjs';
import {supportsContractLookup,fetchContractSpec} from '../../contract-specs.mjs';
const $=id=>document.getElementById(id);
const value=id=>$(id).value;
const num=x=>x===null||x===undefined||String(x).trim()===''?NaN:Number(x);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let storage;try{storage=localStorage;}catch{}
const profile=savedProfiles(storage), key='risk-desk-one-setup-accounts-v1';
let saved={};try{saved=JSON.parse(storage?.getItem(key))??{};}catch{}
let selected=new Set(Array.isArray(saved.accounts)?saved.accounts:[profile.accountId??'vest']);
const sheetToken=new URL(location.href).searchParams.get('sheet');
let session;try{session=sessionStorage;}catch{}
const handoff=readZoneHandoff(session,sheetToken);
const imported=new Map(handoff?.accounts.map(a=>[a.id,a])??[]);
if(handoff) selected=new Set(imported.keys());
$('compoundSource').hidden=!sheetToken;
$('plannerRiskOverrides').open=!handoff;
$('riskOverrideTitle').textContent=handoff?'Lower these limits (optional)':'Set manual limits';
$('compoundStatus').textContent=handoff
 ? 'Using '+handoff.sheet+' · drawdown snapshot from the Compound Calculator. Check balances before sizing.'
 : 'This sheet could not be loaded in this tab. Return to the Compound Calculator and choose Use in Zone Planner again.';
$('clearCompound').onclick=()=>{
 const target=new URL(location.href);target.searchParams.delete('sheet');location.assign(target);
};
let mapped=saved.mapped&&typeof saved.mapped==='object'?{...saved.mapped}:{};
let quick=Array.isArray(saved.quick)?saved.quick.filter(q=>typeof q?.id==='string'&&typeof q.name==='string'&&Number.isFinite(q.room)&&q.room>=0):[];
let editorId=null,zones=[{}];
const current=new Map(),pending=new Set();
const displayedCaps=new Map();
const persist=()=>{try{storage?.setItem(key,JSON.stringify({accounts:sheetToken?(saved.accounts??[profile.accountId??'vest']):[...selected],mapped,chart:value('chart'),quick}));}catch{}};
const option=(v,t)=>new Option(t,v);
const priceInput=(id,label,val='')=>'<div class="guide-field"><label for="'+id+'">'+esc(label)+'</label><input id="'+id+'" type="number" step="any" inputmode="decimal" value="'+esc(val)+'"></div>';
$('referenceFields').innerHTML=['Monthly','Weekly','Daily'].map((x,i)=>priceInput('high'+i,'Previous '+x+' high')+priceInput('low'+i,'Previous '+x+' low')).join('');
$('chart').append(option('','Choose instrument'));
for(const s of profile.instruments)$('chart').append(option(s.id,s.symbol+' · '+s.platform));
$('chart').value=saved.chart??profile.instrumentId??'';
const contexts={};
const liquidityTypes=[['','Choose label (optional)'],['swing','Swing high / low'],['equal','Equal highs / lows'],
 ['session','Session high / low'],['previous','Previous period high / low'],['manual','Other marked level']];
function liquidityFields(id,item){
 if(id==='1m')return '';
 return '<details class="liquidity-fields"'+(item.liquidity?' open':'')+'><summary>Liquidity before reversal</summary>'+
  '<label class="guide-check"><input type="checkbox" id="liq-required-'+id+'"'+(item.liquidity?' checked':'')+'><span>Require a sweep before this setup confirms</span></label>'+
  '<div id="liq-fields-'+id+'"'+(item.liquidity?'':' hidden')+'><div class="guide-fields">'+
  zoneSelect('liq-type-'+id,'Liquidity type',liquidityTypes,item.liquidityType)+
  priceInput('liq-price-'+id,'Liquidity target price',item.liquidityPrice)+
  priceInput('liq-extreme-'+id,'Observed sweep high or low',item.liquidityExtreme)+'</div>'+
  '<p id="liq-state-'+id+'" class="notes"></p><p id="liq-hint-'+id+'" class="notes"></p></div></details>';
}
let contextFrame='';
function drawContext(){
 const frame=value('mainTimeframe');
 contextFrame=frame;
 const frames=lowerFrames(frame);
 const holder=$('contextRows');
 holder.innerHTML=frames.length?frames.map(([id,label])=>{
  const item=contexts[id]??{};
  return '<details class="context-row" data-context="'+esc(id)+'"'+(item.open?' open':'')+'><summary>'+esc(label+' · '+timeframeRole(id))+'</summary>'+
   '<div class="guide-fields"><label class="guide-field"><span>Structure direction</span><select id="context-side-'+esc(id)+'">'+
   [['','Not mapped'],['long','Bullish'],['short','Bearish']].map(([v,t])=>'<option value="'+v+'"'+(item.direction===v?' selected':'')+'>'+t+'</option>').join('')+'</select></label>'+
   '<label class="guide-field"><span>Structure stage</span><select id="context-status-'+esc(id)+'"><option value="forming">Forming</option><option value="confirmed"'+(item.status==='confirmed'?' selected':'')+'>Confirmed on my chart</option></select></label>'+
   priceInput('context-anchor-'+id,'Local BOS return-to-origin (optional)',item.anchor)+
   priceInput('context-inv-'+id,'Local invalidation (optional)',item.invalidation)+'</div>'+liquidityFields(id,item)+
   '<button type="button" data-level-frame="'+esc(id)+'" class="guide-secondary">+ Add entry zone on '+esc(label)+'</button></details>';
 }).join(''):'<p class="notes">'+esc(frame?'No lower timeframes for this selection.':'Choose the main setup timeframe first.')+'</p>';
}
function readContext(){
 for(const [id] of lowerFrames(contextFrame)){
  const direction=$('context-side-'+id);
  if(!direction)continue;
  const gated=$('liq-required-'+id);
  contexts[id]={liquidity:gated?.checked===true,liquidityType:gated?value('liq-type-'+id):'',
   liquidityPrice:gated?value('liq-price-'+id):'',liquidityExtreme:gated?value('liq-extreme-'+id):'',
   direction:direction.value,status:value('context-status-'+id),
   anchor:value('context-anchor-'+id),invalidation:value('context-inv-'+id),
   open:direction.closest('details').open};
 }
}
$('mainTimeframe').append(...timeframes.map(([id,label])=>option(id,label+' · '+timeframeRole(id))));
$('mainTimeframe').addEventListener('change',()=>{
 readContext();drawContext();if(value('mainTimeframe'))$('lowerContext').open=true;render();
});
function refreshLiquidity(){
 for(const [id] of lowerFrames(contextFrame)){
  const row=contexts[id],pane=$('liq-fields-'+id);
  if(!pane||!row)continue;
  pane.hidden=!row.liquidity;
  if(!row.liquidity)continue;
  const side=row.direction, anchor=num(row.anchor), invalidation=num(row.invalidation);
  const state=liquidityGate({enabled:true,side,target:num(row.liquidityPrice),extreme:num(row.liquidityExtreme),invalidation}).state;
  const end=side==='short'?'high':'low';
  const messages={
   direction:'Choose this timeframe’s direction first.',
   mark:'Mark a liquidity '+end+' to watch before looking for a reversal.',
   outside:'The liquidity target is at or past invalidation. Mark a valid target before the setup fails.',
   wait:'WAIT · A touch does not count. Enter the observed '+end+' once price trades '+(side==='short'?'above':'below')+' the target.',
   invalidated:'WAIT · The observed excursion reached setup invalidation. Recheck this setup.',
   swept:row.status==='confirmed'?'Sweep recorded; your marked chart confirmation now counts.':'Sweep recorded; now wait for separate chart confirmation of the reversal.',
  };
  $('liq-state-'+id).textContent=messages[state]??'';
  const references=['Monthly','Weekly','Daily'].map((label,index)=>({label,price:num(value((side==='short'?'high':'low')+index))}));
  const hints=markedLiquidity({side,anchor,invalidation,references});
  $('liq-hint-'+id).textContent=hints.length?'From your marked chart references: '+hints.map(x=>x.label+' '+end+' '+fmt(x.price,12)).join(' · ')+'. Use only levels you’ve checked.':'No eligible marked references. Enter a swing, equal or session '+end+' from the chart.';
 }
}
function allAccounts(){
 const native=profile.accounts.map(a=>{
  const override=quick.find(q=>q.id===a.id);
  if(!override)return a;
  const hasBalance=!!getHeadroom(a);
  if(hasBalance)return {...a,name:override.name,plannerLimit:override.room};
  return {...a,name:override.name,equity:override.room,floor:0,reserve:0,verified:false,plannerOnly:true};
 });
 const manualFromSheet=[...imported.values()].filter(row=>!row.saved&&!native.some(a=>a.id===row.id))
  .map(row=>{
   const edit=quick.find(q=>q.id===row.id);
   return {...row, platform:edit?.platform??row.platform, plannerLimit:edit?.sheetLimit, equity:row.room,
     floor:0,reserve:0,verified:false,plannerOnly:true};
  });
 const missingSaved=[...imported.values()].filter(row=>row.saved&&!native.some(a=>a.id===row.id))
  .map(row=>({id:row.id,name:row.name,platform:'',missingSaved:true}));
 return [...native,...manualFromSheet,...missingSaved,...quick.filter(q=>!native.some(a=>a.id===q.id)&&!imported.has(q.id)&&!q.id.startsWith('compound-manual-')).map(q=>({
  id:q.id,name:q.name,platform:q.platform,instrumentId:mapped[q.id],equity:q.room,floor:0,reserve:0,
  maxQuantity:null,verified:false,plannerOnly:true
 }))];
}
function syncAccounts(){
 const accounts=allAccounts().filter(a=>selected.has(a.id)||getHeadroom(a)||profile.accountId===a.id);
 $('accounts').replaceChildren(...accounts.map(a=>{
  const row=document.createElement('div');row.className='account-option';
  const l=document.createElement('label');l.className='guide-check';
  const c=document.createElement('input');c.type='checkbox';c.value=a.id;c.checked=selected.has(a.id);
  const span=document.createElement('span');span.textContent=a.name;
  l.append(c,span);
  const edit=document.createElement('button');edit.type='button';edit.className='guide-secondary remove';edit.dataset.edit=a.id;
  edit.textContent=!a.platform&&!a.missingSaved?'Set venue':'Edit';edit.disabled=!!a.missingSaved;edit.setAttribute('aria-label','Edit '+a.name);row.append(l,edit);return row;
 }));
}
function openEditor(id){
 editorId=id;const a=allAccounts().find(o=>o.id===id),q=quick.find(o=>o.id===id);
 $('accountEditor').hidden=false;
 $('quickName').value=a?.name??'';
 const platform=a?.platform??'vest';
 if(![...$('quickPlatform').options].some(o=>o.value===platform))$('quickPlatform').append(option(platform,platform));
 $('quickPlatform').value=platform;
 $('quickPlatform').disabled=!!a&&profile.accounts.some(o=>o.id===id);
 $('quickRoom').value=imported.has(id)&&!imported.get(id).saved
  ? a?.plannerLimit??imported.get(id).room : q?.room??(a?getHeadroom(a)?.raw??'':'');
 $('accountHelp').textContent=a&&!a.plannerOnly?'This is a planner override only. It cannot raise a saved account limit.':'This is a manual planning balance, not a live broker connection.';
 $('quickName').focus();
}
$('addAccount').onclick=()=>openEditor(null);
$('cancelAccount').onclick=()=>{$('accountEditor').hidden=true;editorId=null;};
$('saveAccount').onclick=()=>{
 const name=value('quickName').trim(),room=num(value('quickRoom')),platform=value('quickPlatform');
 if(!name||!platform||!Number.isFinite(room)||room<0){$('accountHelp').textContent='Enter an account label, execution platform and nonnegative drawdown.';return;}
 const id=editorId??'quick-zone-'+(globalThis.crypto?.randomUUID?.()??String(Date.now()));
 const sheetRow=imported.get(id);
 quick=[...quick.filter(q=>q.id!==id),{id,name,room,platform,
  sheetLimit:sheetRow&&!sheetRow.saved&&room!==sheetRow.room?room:undefined}];
 selected.add(id);$('accountEditor').hidden=true;editorId=null;$('samePrices').checked=false;
 persist();syncAccounts();render();
};
$('accounts').addEventListener('click',e=>{if(e.target.dataset.edit)openEditor(e.target.dataset.edit);});
$('accounts').addEventListener('change',e=>{
 if(e.target.type!=='checkbox')return;
 e.target.checked?selected.add(e.target.value):selected.delete(e.target.value);
 $('samePrices').checked=false;persist();render();
});
$('chart').addEventListener('change',()=>{$('samePrices').checked=false;persist();render();});
const titleFrame=id=>timeframes.find(row=>row[0]===id)?.[1]??id;
const intradayFrames=new Set(['2h','1h','30m','15m']);
const zoneSelect=(id,label,options,value)=>'<label class="guide-field"><span>'+label+'</span><select id="'+id+'">'+
 options.map(([key,name])=>'<option value="'+esc(key)+'"'+(key===value?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>';
function drawZones(){
 zones.forEach(z=>{z.zoneId??=crypto.randomUUID();});
 const frames=timeframes.map(([id,label])=>[id,label]);
 $('levels').innerHTML=zones.map((z,i)=>'<div class="zone-line">'+priceInput('entry'+i,'Level '+(i+1)+' · actual entry price',z.entry)+
  '<div class="level-preview" id="levelPreview'+i+'" aria-live="polite"></div>'+
  '<div class="zone-entry-log" id="entryLog'+i+'" hidden>'+
  '<b id="logCount'+i+'" role="status"></b> <button type="button" class="guide-secondary" data-log-live="'+i+'">Log entry</button> '+
  '<button type="button" class="guide-secondary" data-undo-live="'+i+'" hidden>Undo last log</button>'+
  '<small id="logNote'+i+'" class="notes" role="status"></small></div>'+
  '<details'+(z.zoneOpen?' open':'')+' id="features'+i+'"><summary>Entry zone and stop ideas</summary><div class="guide-fields">'+
  zoneSelect('pattern'+i,'Entry zone type',[['','Choose type'],...zonePatterns],z.pattern)+
  zoneSelect('frame'+i,'Entry timeframe',[['','Choose timeframe'],...frames],z.frame)+
  zoneSelect('parent'+i,'Structure this entry follows',[['','Auto: nearest matching intraday structure'],...frames.filter(([id])=>intradayFrames.has(id))],z.parent)+
  priceInput('zoneLow'+i,'Zone low',z.low)+priceInput('zoneHigh'+i,'Zone high',z.high)+'</div>'+
  '<div class="level-preview" id="featurePreview'+i+'" aria-live="polite"></div></details>'+
  '<details'+(z.open?' open':'')+' id="scalp'+i+'"><summary>Scalp at Level '+(i+1)+'</summary><div class="guide-fields">'+
  priceInput('local'+i,'Pullback invalidation',z.local)+priceInput('target'+i,'Pullback target (optional)',z.target)+'</div></details>'+
  (zones.length>1?'<button type="button" data-remove="'+i+'" class="guide-secondary remove">Remove Level '+(i+1)+'</button>':'')+'</div>').join('');
 $('addZone').disabled=zones.length>=12;
}
function readZones(){zones=zones.map((z,i)=>({
 zoneId:z.zoneId,entry:value('entry'+i),local:value('local'+i),target:value('target'+i),open:$('scalp'+i).open,
 pattern:value('pattern'+i),frame:value('frame'+i),parent:value('parent'+i),low:value('zoneLow'+i),high:value('zoneHigh'+i),
 zoneOpen:$('features'+i).open,
}));}
function addLevel(frame=''){
 if(zones.length>=12)return;
 readZones();
 const blank=zones.length===1&&!zones[0].entry&&!zones[0].pattern&&!zones[0].frame&&!zones[0].local&&!zones[0].target;
 const newLevel=frame?{frame, parent:intradayFrames.has(frame)?frame:'', zoneOpen:true}:{};
 if(frame&&blank)zones[0]=newLevel;else zones.push(newLevel);
 drawZones();render();$('entry'+(zones.length-1)).focus();
}
$('addZone').onclick=()=>addLevel();
$('contextRows').addEventListener('click',e=>{if(e.target.dataset.levelFrame)addLevel(e.target.dataset.levelFrame);});
$('levels').addEventListener('click',e=>{
 if(e.target.dataset.remove!==undefined){readZones();zones.splice(Number(e.target.dataset.remove),1);drawZones();render();return;}
 if(e.target.dataset.applyEdge===undefined)return;
 const i=Number(e.target.dataset.applyEdge), edge=num(e.target.dataset.edge);
 if(!Number.isFinite(edge))return;
 $('local'+i).value=String(edge);
 $('scalp'+i).open=true;render();$('local'+i).focus();
});
function contextForZone(z, side){
 const entryRank=timeframes.findIndex(([id])=>id===z.frame);
 const mainId=value('mainTimeframe');
 const pool=timeframes.filter(([id],i)=>intradayFrames.has(id)&&(entryRank<0||i<=entryRank));
 function mapped(id){
  if(id===mainId)return {label:titleFrame(id),side,level:num(value('invalidation')),stage:'main'};
  const row=contexts[id];
  if(!row||!lowerFrames(mainId).some(([frame])=>frame===id))return null;
  const a=num(row.anchor),inv=num(row.invalidation);
  if(!(a>0&&inv>0&&a!==inv))return null;
  const inferred=a>inv?'long':'short';
  if(row.direction&&row.direction!==inferred)return null;
  return {label:titleFrame(id),side:inferred,level:inv,stage:row.status};
 }
 if(z.parent) {
  if(!pool.some(([id])=>id===z.parent))return {note:'Choose structure on the same or a slower timeframe than the entry.'};
  const chosen=mapped(z.parent);
  if(!chosen)return {note:'Map both BOS and invalidation on the chosen structure timeframe.'};
  if(chosen.side!==side)return {note:'This zone follows an opposing setup. Map it as a separate idea; no stop is suggested for the main trade here.', opposing:true};
  return chosen;
 }
 const candidates=pool.map(([id])=>mapped(id)).filter(x=>x?.side===side);
 return candidates.reverse().find(x=>x.stage==='confirmed'||x.stage==='main')??candidates[0]
   ??{note:'Map an aligned 2H, 1H, 30m, or 15m invalidation for an intraday stop idea.'};
}
function zoneIdea(z,i,{chart,side,mappedRange,inv,anchor,accounts}){
 if(!z.pattern&&!z.low&&!z.high)return '';
 if(!mappedRange)return '<p class="notes">Map the main BOS and invalidation to establish a direction first.</p>';
 const parent=contextForZone(z,side);
 if(parent.opposing)return '<p class="notes">'+esc(parent.note)+'</p>';
 const mainTick=resolveSizingSpec(chart,inv)?.tickSize;
 const mainFrame=timeframes.findIndex(([id])=>id===value('mainTimeframe'));
 const input={side,entry:num(z.entry),low:num(z.low),high:num(z.high),pattern:z.pattern,
  intradayLevel:parent.level,swingLevel:mainFrame>=0&&mainFrame<=4?inv:null,swingWick:num(value('wick')),intradayTicks:num(value('buffer'))};
 const idea=suggestZoneStops({...input,tick:mainTick});
 if(idea.error)return '<p class="notes">'+esc(idea.error)+'</p>';
 const line=(label,detail,source)=>detail?'<p><b>'+esc(label)+'</b> · '+(detail.stop?esc(fmt(detail.stop,12))+' stop idea':'add a chart instrument for a tick buffer')+
  ' · '+esc(source+' '+fmt(detail.edge,12))+'</p>':'';
 const source=side==='short'?'far high':'far low';
 const localReady=idea.scalp.stop&&(side==='short'?idea.scalp.stop<inv:idea.scalp.stop>inv)&&
  (side==='short'?idea.scalp.edge>=anchor:idea.scalp.edge<=anchor);
 const prices=accounts.filter(row=>row.instrument&&row.instrument.id!==chart?.id).map(({a,instrument})=>{
  const plan=suggestZoneStops({...input,tick:resolveSizingSpec(instrument,inv)?.tickSize});
  return '<small class="notes">'+esc(a.name+' '+instrument.symbol+' illustration only: '+[plan.scalp?.stop,plan.intraday?.stop,plan.swing?.stop].map(value=>value?fmt(value,12):'—').join(' / '))+'</small>';
 }).join('');
 return '<p class="notes">Chart-based stop ideas for review. Distances use the chart tick, not proof of a fill.</p>'+
  line('Scalp',idea.scalp,source)+
  (line('Intraday',idea.intraday,(parent.label??'local')+(parent.stage==='forming'?' forming':'')+' invalidation')||
   '<p class="notes">'+esc(parent.note??'Intraday invalidation must be at or beyond the loss-side edge.')+'</p>')+
  (line('Swing',idea.swing,'main higher-timeframe loss boundary')||'<p class="notes">Swing needs a mapped 2H-or-higher main invalidation beyond the zone.</p>')+
  (localReady?'<button class="guide-secondary" type="button" data-apply-edge="'+i+'" data-edge="'+idea.scalp.edge+'">Use zone edge for scalp sizing</button>':'')+prices;
}
const journalOutcomes={open:'Open','played-out':'Played out',invalidated:'Invalidated'};
let journal=readSetupJournal(storage);
const liveZoneKey=row=>zoneEntryKey(value('chart'),row.zoneId,row.entry);
const savedKey=(record,index)=>zoneEntryKey(record.plan.chart,savedZoneId(record,index),record.plan.zones[index]?.entry);
const zoneCount=entries=>entries.length+' '+(entries.length===1?'entry':'entries')+' logged';
function paintLiveLog(z,i){
 const key=liveZoneKey(z), panel=$('entryLog'+i);
 panel.hidden=!key;
 if(panel.dataset.key!==key){$('logNote'+i).textContent='';panel.dataset.key=key??'';}
 if(!key)return;
 const events=readZoneEntries(storage,key);
 $('logCount'+i).textContent=zoneCount(events);
 panel.querySelector('[data-undo-live]').hidden=!events.length;
}
function paintJournalLogs(record){
 const panel=$('journalZoneEntries');
 const rows=record?.plan.zones.flatMap((zone,i)=>{
  const key=savedKey(record,i);
  if(!key)return [];
  const events=readZoneEntries(storage,key), last=events.at(-1);
  return ['<div class="zone-entry-log"><b>Level '+(i+1)+' · '+esc(fmt(num(zone.entry),12))+' · '+zoneCount(events)+'</b> '+
   '<button type="button" class="guide-secondary" data-log-review="'+i+'">Log entry</button> '+
   (last?'<button type="button" class="guide-secondary" data-undo-review="'+i+'">Undo last log</button>'+
    '<small class="notes">Last recorded '+esc(new Date(last).toLocaleString())+' (log time)</small>':'')+'</div>'];
 })??[];
 panel.hidden=!rows.length;
 panel.innerHTML=rows.length?'<p class="notes">Entries you actually took. This is a manual log, not a count of touches or fills from a broker.</p>'+rows.join(''):'';
}
function safeLog(key,action,node){
 const events=updateZoneEntries(storage,key,action);
 node.textContent=events?(action==='log'?'Entry recorded.':'Last log removed.'):'Could not update the entry log in this browser.';
 return events;
}
function fillJournalPicker(id=''){
 const picker=$('journalPicker');
 picker.replaceChildren(option('','Choose a saved setup'),...journal.map(r=>option(r.id,
  r.name+' · '+journalOutcomes[r.outcome]+' · '+new Date(r.createdAt).toLocaleDateString())));
 picker.value=id;
 showJournalRecord();
}
function showJournalRecord(){
 const record=journal.find(r=>r.id===value('journalPicker'));
 $('loadJournalSetup').disabled=!record;
 $('journalOutcomeFields').hidden=!record;
 $('journalOutcome').value=record?.outcome??'open';
 $('journalNotes').value=record?.notes??'';
 paintJournalLogs(record);
 return record;
}
$('journalPicker').addEventListener('change',()=>{showJournalRecord();$('journalStatus').textContent='';});
function retainJournal(next){
 if(!writeSetupJournal(storage,next)){
  $('journalStatus').textContent='Could not save in this browser. Keep your current chart map open.';return false;
 }
 journal=next;return true;
}
function saveCurrentMap(){
 readZones();readContext();
 const chart=value('chart'),mainTimeframe=value('mainTimeframe'),anchor=value('anchor'),invalidation=value('invalidation');
 if(!chart||!(num(anchor)>0&&num(invalidation)>0&&num(anchor)!==num(invalidation))){
  $('journalStatus').textContent='Choose a chart and enter different BOS and invalidation prices to save.';return;
 }
 const stamp=new Date();
 const name=value('journalName').trim()||[profile.instruments.find(row=>row.id===chart)?.symbol,mainTimeframe, num(anchor)>num(invalidation)?'long':'short'].filter(Boolean).join(' ');
 const id=crypto.randomUUID();
 const references=Object.fromEntries(['high0','low0','high1','low1','high2','low2'].map(field=>[field,value(field)]));
 const record={id,name,createdAt:stamp.toISOString(),outcome:'open',notes:'',
  plan:{chart,mainTimeframe,anchor,invalidation,buffer:value('buffer'),wick:value('wick'),
   zones:zones.map(row=>({...row})),contexts:Object.fromEntries(Object.entries(contexts).map(([k,row])=>[k,{...row}])), references}};
 if(!retainJournal([record,...journal]))return;
 fillJournalPicker(id);
 $('journalStatus').textContent='Chart map saved. You can come back to log what happened.';
 return record;
}
$('saveJournalSetup').onclick=()=>{$('setupJournal').open=true;saveCurrentMap();};
$('levels').addEventListener('click',event=>{
 const button=event.target.closest('[data-log-live],[data-undo-live]');
 if(!button)return;
 readZones();
 const index=Number(button.dataset.logLive??button.dataset.undoLive);
 const key=liveZoneKey(zones[index]), notice=$('logNote'+index);
 if(!key)return;
 const action=button.dataset.logLive===undefined?'undo':'log';
 // A first live log also files its chart snapshot so it can be found again in review.
 if(action==='log'&&!journal.some(record=>record.plan.zones.some((_,i)=>savedKey(record,i)===key))&&!saveCurrentMap()){
  notice.textContent='Choose a chart and complete the BOS and invalidation to save this entry.';return;
 }
 if(!safeLog(key,action,notice))return;
 paintLiveLog(zones[index],index);
 paintJournalLogs(journal.find(row=>row.id===value('journalPicker')));
});
$('journalZoneEntries').addEventListener('click',event=>{
 const button=event.target.closest('[data-log-review],[data-undo-review]');
 if(!button)return;
 const record=journal.find(row=>row.id===value('journalPicker'));
 if(!record)return;
 const index=Number(button.dataset.logReview??button.dataset.undoReview);
 const action=button.dataset.logReview===undefined?'undo':'log';
 if(!safeLog(savedKey(record,index),action,$('journalStatus')))return;
 paintJournalLogs(record);
 zones.forEach(paintLiveLog);
 $('journalZoneEntries').querySelector('[data-'+action+'-review="'+index+'"]')?.focus();
});
$('loadJournalSetup').onclick=()=>{
 const record=journal.find(r=>r.id===value('journalPicker'));
 if(!record)return;
 const plan=record.plan;
 for(const key of ['chart','mainTimeframe','anchor','invalidation','buffer','wick'])$(key).value=plan[key]|| (key==='buffer'?'2':'');
 for(const key of ['high0','low0','high1','low1','high2','low2'])$(key).value=plan.references?.[key]??'';
 for(const key of Object.keys(contexts))delete contexts[key];
 for(const [key,row] of Object.entries(plan.contexts??{}))contexts[key]={...row,status:'forming',liquidityExtreme:''};
 zones=plan.zones?.length?plan.zones.map((row,i)=>({...row,zoneId:savedZoneId(record,i)})):[{}];
 drawZones();drawContext();$('lowerContext').open=!!plan.mainTimeframe;$('samePrices').checked=false;
 $('journalName').value=record.name;
 $('journalStatus').textContent='Chart map loaded. Reconfirm any chart evidence and check current account limits before sizing.';
 render();
};
$('saveJournalOutcome').onclick=()=>{
 const record=journal.find(r=>r.id===value('journalPicker'));
 if(!record)return;
 const next=journal.map(row=>row.id===record.id?{...row,outcome:value('journalOutcome'),notes:value('journalNotes').trim()}:row);
 if(!retainJournal(next))return;
 fillJournalPicker(record.id);
 $('journalStatus').textContent='Outcome saved: '+journalOutcomes[value('journalOutcome')]+'.';
};
fillJournalPicker();
function refreshSpec(i){
 if(!supportsContractLookup(i)||current.has(i.id)||pending.has(i.id))return;
 if(i.verified&&(!i.lookupAt||Date.now()-i.lookupAt<86400000))return;
 pending.add(i.id);
 fetchContractSpec(i).then(spec=>current.set(i.id,{...i,...spec,verified:true,lookupAt:Date.now()}),()=>current.set(i.id,null))
  .finally(()=>{pending.delete(i.id);render();});
}
function sizeLabel(r,unit){
 if(!r)return '—';
 if(!Number.isFinite(r.quantity)){
  const reason=r.errors?.[0]??'check inputs';
  const minimum=Number.isFinite(r.minimumUnitRisk)&&Number.isFinite(r.budget)&&r.minimumUnitRisk>r.budget
   ?' Minimum order risks '+usd(r.minimumUnitRisk)+'; budget '+usd(r.budget)+'.':'';
  return 'No size: '+reason+minimum;
 }
 return fmt(r.quantity,12)+' '+unit+' · '+usd(r.risk)+' modeled loss';
}
function rowHtml(z,i,unit){
 if(!z)return '';
 return (z.next?'<small class="notes">'+esc(z.next)+'</small>':'<small class="notes">Split across levels: <strong>'+esc(sizeLabel(z.intraday,unit))+'</strong></small>'+
 (z.single?'<small class="notes">Only this level: <strong>'+esc(sizeLabel(z.single,unit))+'</strong></small>':'')+
 (z.scalp?'<small class="notes">Scalp instead: <strong>'+esc(sizeLabel(z.scalp,unit))+'</strong> · SL '+fmt(z.scalpStop,10)+(z.target?' · TP '+fmt(z.target,10):'')+'</small>':'')+
 (z.scalpSingle?'<small class="notes">Only this scalp: <strong>'+esc(sizeLabel(z.scalpSingle,unit))+'</strong></small>':'')+
 (z.scalpNote||z.targetNote?'<small class="notes">'+esc(z.scalpNote??z.targetNote)+'</small>':''));
}
function render(){
 readZones();
 const anchor=num(value('anchor')),inv=num(value('invalidation'));
 const mappedRange=anchor>0&&inv>0&&anchor!==inv;
 const direction=anchor>inv?'LONG':'SHORT';
 $('setupMap').textContent=mappedRange?direction+' geometry · '+fmt(Math.abs(anchor-inv),10)+' points, BOS to invalidation. Only entered Level prices get sized.'
  :!(anchor>0)?'Next: enter the BOS return-to-origin level.':'Next: enter a different setup invalidation.';
 readContext();refreshLiquidity();
 const context=assessConfluence({main:value('mainTimeframe'),anchor,invalidation:inv,
  observations:Object.fromEntries(Object.entries(contexts).map(([id,row])=>[id,{...row,anchor:num(row.anchor),invalidation:num(row.invalidation),hasLevels:!!(row.anchor||row.invalidation),liquidityPrice:num(row.liquidityPrice),liquidityExtreme:num(row.liquidityExtreme)}]))});
 const hasContext=context.status!=='UNSCORED';
 const contextBanner=$('confluenceStatus');
 contextBanner.hidden=!hasContext;
 if(hasContext){
  const msg={
   WAIT:'Wait for confirmation in the main direction before sizing it.',
   'WAIT FOR SWEEP':'A required liquidity sweep in the main direction is still pending. No main setup size yet.',
   'CHECK LEVELS':'Check that local BOS and invalidation match the direction you marked.',
   MIXED:'Mixed structure: the planner is holding part of the main cap back.',
   ALIGNED:'Your confirmed lower structure aligns with the main idea. The account cap stays unchanged.',
  };
  const invalid=context.rows.filter(row=>!row.valid).map(row=>row.label);
  contextBanner.textContent=context.status+' · '+direction+' stays the main idea. Aligned '+fmt(context.alignedScore,3)+' · opposing '+fmt(context.opposingScore,3)+' points. '+msg[context.status]
   +(invalid.length?' Check levels for '+invalid.join(', ')+'.':'');
 }
 const allocationCards=[];
 const acc=allAccounts().filter(a=>selected.has(a.id));
 $('accountSummary').textContent=acc.length?acc.length+' selected: '+acc.map(a=>a.name).join(', '):'Select saved accounts';
 const chart=profile.instruments.find(q=>q.id===value('chart'));
 const matches=acc.map(a=>({a,...(chart?matchInstrument(a,chart,profile.instruments,mapped[a.id]):{})}));
 const cross=matches.some(x=>x.instrument&&x.instrument.id!==chart?.id);
 $('mixed').hidden=!cross;
 if(chart&&mappedRange)for(const x of matches)if(x.instrument)refreshSpec(x.instrument);
 const inline=zones.map(()=>[]);
 displayedCaps.clear();
 const html=matches.map(({a,choices,instrument:i})=>{
  const lookup=i?current.get(i.id):undefined;
  const needs=i&&supportsContractLookup(i)&&(!i.verified||(i.lookupAt&&Date.now()-i.lookupAt>=86400000));
  const available=i&&(lookup??(!needs?i:null));
  const rowPlan=imported.get(a.id);
  const remaining=getHeadroom(a)?.usable;
  const drawValues=[num(a.plannerLimit),num(value('drawdownLimit'))].filter(Number.isFinite);
  const maxDraw=drawValues.length?Math.min(...drawValues):'';
  const fromSheet=rowPlan?importedIdeaLimit(rowPlan,remaining,maxDraw,num(value('tradeRisk'))):null;
  const badOverride=[num(value('drawdownLimit')),num(value('tradeRisk'))].some(v=>Number.isFinite(v)&&v<0);
  const needsPriceCheck=i&&i.id!==chart?.id&&!$('samePrices').checked;
  const planInputs={enforceSetupCap:true,account:a,instrument:available,compatible:!needsPriceCheck,anchor:value('anchor'),invalidation:value('invalidation'),zones,
   drawdownLimit:badOverride?maxDraw:(fromSheet?.drawdown??maxDraw),
   riskTier:value('setupRiskTier'),tradeRisk:(!handoff&&!sheetToken)||badOverride?value('tradeRisk'):(fromSheet?.risk??0),buffer:value('buffer'),wick:value('wick')};
  // Read the existing cap without requesting full sizing, then apply the context cap once.
  const base=hasContext?planAccount({...planInputs,instrument:null}):null;
  const allocated=base?allocateConfluence(base.cap,context):null;
  const q=planAccount(allocated?{...planInputs,tradeRisk:allocated.main}:planInputs);
  if(rowPlan)displayedCaps.set(a.id,q);
  if(allocated)allocationCards.push('<p><b>'+esc(a.name)+'</b> · '+direction+' main '+usd(allocated.main)
   +' · '+(direction==='LONG'?'SHORT':'LONG')+' alternative '+usd(allocated.alternative)+' (plan only) · held back '+usd(allocated.held)+'</p>');
  const flag=needsPriceCheck?' · confirm matching prices':'';
  const options=choices?.length>1?'<div class="guide-field"><label for="match-'+esc(a.id)+'">Execution contract</label><select data-acc="'+esc(a.id)+'" id="match-'+esc(a.id)+'"><option value="">Choose contract</option>'+
   choices.map(s=>'<option value="'+esc(s.id)+'"'+(i?.id===s.id?' selected':'')+'>'+esc(s.symbol)+'</option>').join('')+'</select></div>':'';
  let next=hasContext&&allocated?.main===0&&base.cap>0?(context.status==='WAIT FOR SWEEP'?'WAIT: record the required liquidity sweep first.':'WAIT: confirm structure in the main direction before sizing.'):q.next;
  if(a.missingSaved)next='This saved profile is no longer available. Reopen the Compound Calculator and choose a current account.';
  else if(sheetToken&&!rowPlan)next='Not included in this sheet. Use manual limits to size this account.';
  else if(rowPlan&&!a.platform)next='Select Set venue beside this account to match a contract.';
  else if(!chart)next='Select the chart instrument.';
  else if(!i&&mappedRange&&!choices?.length)next='No matching saved contract for this account.';
  else if(i&&needs&&!available&&mappedRange)next=pending.has(i.id)?'Loading venue order specs…':'Current venue specs unavailable. Verify this contract in Risk Desk before sizing.';
  zones.forEach((z,j)=>{
   if(!z.entry)return;
   const price=num(z.entry), labels='<b>'+esc(a.name)+(i?' · '+esc(i.symbol):'')+esc(flag)+'</b>';
   const invalid=mappedRange&&(!(price>0)||price<Math.min(anchor,inv)||price>Math.max(anchor,inv)||price===inv);
   if(invalid)inline[j].push('<div>'+labels+'<small class="notes">Entry must be within the BOS-to-invalidation range, excluding invalidation.</small></div>');
   else if(q.rows?.[j])inline[j].push('<div>'+labels+rowHtml(q.rows[j],j,available.unit)+'</div>');
   else inline[j].push('<div>'+labels+'<small class="notes">'+esc(next??'Check account settings.')+'</small></div>');
  });
  const draw=q.drawdown===null?'Drawdown unavailable':usd(q.drawdown)+' remaining drawdown';
  const limited=Number.isFinite(q.available)&&q.available<q.drawdown?' · using '+usd(q.available):'';
  return '<article class="size-card"><h3>'+esc(a.name)+'</h3><p>'+esc(draw+limited)+(q.cap!==null?' · <strong>'+esc(usd(q.cap))+'</strong> idea cap · '+esc(usd(q.perZone))+' reserved per level':'')+'</p>'+
   (rowPlan?'<small class="notes">'+esc('Compound sheet: '+usd(rowPlan.risk)+' max loss on '+usd(rowPlan.room)+' drawdown'+
    ((base??q).cap!==null&&(base??q).cap<rowPlan.risk?' · reduced by current drawdown or tighter limit':'')+'.')+'</small>':'')+
   options+(i?'<small class="notes">'+esc(i.symbol+flag)+(available?.lookupAt?' · Specs fetched '+new Date(available.lookupAt).toLocaleTimeString():'')+'</small>':'')+
   (q.stop?'<p><b>Intraday SL:</b> '+fmt(q.stop,10)+' · '+q.side.toUpperCase()+'</p>'+
    (q.rows.some(z=>z.intraday?.planOnly||z.scalp?.planOnly)?'<small>Contest account is plan-only.</small>':'')+
    (available.verified&&a.verified?'':'<small>Verify saved account and contract settings before use.</small>'):'<p>'+esc(next)+'</p>')+'</article>';
 }).join('')||'Choose at least one saved account to see quantities.';
 if($('sizes').innerHTML!==html)$('sizes').innerHTML=html;
 const allocations=$('confluenceBudgets');
 allocations.hidden=!allocationCards.length;
 const allocationMarkup=allocationCards.join('')+(allocationCards.length?'<p class="notes">These allocations share one account cap. An alternative requires its own entry and stop; it is not added to the main trade or sized here.</p>':'');
 if(allocations.innerHTML!==allocationMarkup)allocations.innerHTML=allocationMarkup;
 const amounts=handoff?.accounts.map(row=>{
  const current=displayedCaps.get(row.id);
  const status=!selected.has(row.id)?'Not selected.':current?.cap==null?'Confirm saved drawdown before sizing.':'';
  const readOnly=(label,value)=>'<label class="guide-field"><span>'+label+'</span><input type="text" value="'+esc(usd(value))+'" readonly></label>';
  return '<article class="size-card compound-risk-card"><h3>'+esc(row.name)+'</h3>'+ (status?'<p>'+esc(status)+'</p>':
   '<div class="guide-fields">'+readOnly('Drawdown used',current.available)+readOnly('Max loss for this trade',current.cap)+'</div>'+
   (current.cap<row.risk||current.available<row.room?'<small class="notes">'+esc('Sheet imported '+usd(row.room)+' drawdown and '+usd(row.risk)+' max loss. A tighter account or setup limit applies.')+'</small>':''))
   +'</article>';
 }).join('')??'';
 if($('compoundAmounts').innerHTML!==amounts)$('compoundAmounts').innerHTML=amounts;
 zones.forEach((z,i)=>{const text=inline[i].length?inline[i].join(''):(z.entry?'<small>Choose an account for size.</small>':'<small>Enter a price to see sizing here.</small>');
  const el=$('levelPreview'+i);if(el.innerHTML!==text)el.innerHTML=text;
  const ideas=$('featurePreview'+i),idea=zoneIdea(z,i,{chart,side:direction.toLowerCase(),mappedRange,inv,anchor,accounts:matches});
  if(ideas.innerHTML!==idea)ideas.innerHTML=idea;
  paintLiveLog(z,i);
 });
}
$('sizes').addEventListener('change',e=>{if(!e.target.dataset.acc)return;mapped[e.target.dataset.acc]=e.target.value;$('samePrices').checked=false;persist();render();});
function onEdit(e){
 const targetId=e.target.id??'';
 if(targetId.startsWith('liq-price-')||targetId.startsWith('context-side-')){
  const frame=targetId.startsWith('liq-price-')?targetId.slice(10):targetId.slice(13);
  const observed=$('liq-extreme-'+frame);
  if(observed&&e.type==='input')observed.value='';
 }
 if(e.type==='input'){
  const match=targetId.match(/^(?:liq-price-|liq-extreme-|liq-required-|context-side-)(.+)$/);
  if(match&&$('liq-required-'+match[1])?.checked)$('context-status-'+match[1]).value='forming';
 }
 if(e.target.closest?.('#sizes,#accounts,#accountEditor,#setupJournal')||['chart','mainTimeframe'].includes(e.target.id))return;render();}
document.addEventListener('input',onEdit);
document.addEventListener('change',onEdit);
window.addEventListener('pageshow',()=>{
 const old=journal.find(row=>row.id===value('journalPicker'));
 const dirty=old&&($('journalOutcome').value!==old.outcome||$('journalNotes').value!==old.notes);
 if(!dirty){journal=readSetupJournal(storage);fillJournalPicker(old?.id);}
 render();
});
window.addEventListener('storage',event=>{
 if(event.key?.startsWith(ENTRY_LOG_PREFIX)){
  paintJournalLogs(journal.find(row=>row.id===value('journalPicker')));
  zones.forEach(paintLiveLog);
 }
});
syncAccounts();drawZones();drawContext();render();
const reviewSetup=new URL(location.href).searchParams.get('reviewSetup');
if(reviewSetup){
 $('setupJournal').open=true;
 if(journal.some(record=>record.id===reviewSetup)){
  fillJournalPicker(reviewSetup);
  $('loadJournalSetup').click();
 }else $('journalStatus').textContent='This setup is not on this device. Sync or import it from Account & Sync first.';
}
