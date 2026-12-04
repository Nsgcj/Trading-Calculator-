import { getSchedule, SESSION_DEFINITIONS } from './schedule.mjs';
import { getSessionPlays } from './planner/session-plays.mjs';
import { DEFAULT_INSTRUMENTS, usd, fmt } from './engine.mjs';
import { sheetChoices, planSize } from './desk-flow-model.mjs';

const $ = id => document.getElementById(id);
const read = id => $(id).validity.badInput ? NaN : $(id).value === '' ? undefined : $(id).valueAsNumber;
const quantityUnit=(unit,n)=>n===1?({contracts:'contract',shares:'share',lots:'lot',units:'unit'}[unit]??unit):unit;
const money = x => Number.isFinite(x) ? usd(x) : '—';
const sessions = SESSION_DEFINITIONS.filter(s => getSessionPlays(s.id).length);
const formatET = new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
const session = $('flowSession'), play = $('flowPlay');
const instrumentChoice = $('quickInstrument'), sheet = $('flowSheet');
let instrument, pending = false, choices = [];
const currentInstrument = () => instrument?.id === instrumentChoice.value ? instrument : DEFAULT_INSTRUMENTS.find(value=>value.id===instrumentChoice.value);

function renderSize() {
  const fields = {type:$('flowType').value,equity:read('flowEquity'),room:read('flowRoom'),percent:read('flowPct'),
    dollars:read('flowDollars'),goal:read('flowGoal'),daily:read('flowDaily'),maxQty:read('flowMaxQty')};
  const levels = {entry:read('rrEntry'),stop:read('rrStop'),target:read('rrTarget'),direction:$('rrSide').value};
  const instrument = currentInstrument();
  const report = planSize(fields,levels,instrument,{slippageTicks:read('flowSlip'),spreadTicks:read('flowSpread'),feePerUnit:read('flowFee')});
  const result = pending ? undefined : report.result;
  $('flowRiskOut').textContent=money(report.cap);
  $('flowSizeOut').textContent=Number.isFinite(result?.quantity) ? fmt(result.quantity,12)+' '+quantityUnit(instrument.unit,result.quantity) : '—';
  $('flowLossOut').textContent=money(result?.risk);
  $('flowRewardOut').textContent=money(report.reward === undefined || pending ? NaN : report.reward);
  $('flowSizeStatus').textContent=report.issue || (pending ? 'Refreshing contract specifications…' :
    result?.errors?.join(' ') || 'Planning estimate only. Verify your account limits, fees and contract specs before trading.');
  const warning = result?.warnings?.find(message=>/specification NOT verified/.test(message));
  if (warning && !result?.errors?.length) $('flowSizeStatus').textContent += ' '+warning;
  $('flowGoalStatus').textContent=Number.isFinite(report.goal) ? 'Account profit goal: '+money(report.goal)+'. This does not increase the trade risk cap.' : '';
}

function planDetails(reset = false) {
  const definition=sessions.find(x=>x.id===session.value);
  const plays=definition ? getSessionPlays(definition.id):[];
  if(reset) play.replaceChildren(new Option(definition?'Choose a play':'Choose a session first',''),...plays.map((p,i)=>new Option(p.name,String(i))));
  const p=play.value===''?null:plays[Number(play.value)];
  $('flowPlayHint').textContent=p ? p.watchFor+' Invalidation: '+p.invalidatedBy : '';
  if(!definition){$('flowSessionHint').textContent='Pick a window to see its time, watchlist and plays.';return;}
  const schedule=getSchedule(new Date(),{kind:definition.kind});
  const instance=[...schedule.active,...schedule.upcoming,...schedule.next].find(x=>x.id===definition.id);
  const timing=definition.continuous?'Continuous reference window.':instance
    ? formatET.format(instance.start)+' to '+formatET.format(instance.end)+'.' : 'See the session clock for the next date.';
  const assets=(definition.assets??[]).map(x=>x.symbol).filter(Boolean).join(', ');
  $('flowSessionHint').textContent=timing+(assets?' Watchlist: '+assets+'.':'');
}

function readSheets() {
  try{choices=sheetChoices(JSON.parse(localStorage.getItem('chicken-man-compound-sheets-v2')));}catch{choices=[];}
  const previous=sheet.value;
  sheet.replaceChildren(new Option('Choose a saved sheet',''),...choices.map((row,i)=>new Option(row.label,String(i))));
  if([...sheet.options].some(option=>option.value===previous))sheet.value=previous;
  $('flowUseSheet').disabled=sheet.value==='';
  $('flowSheetNotice').textContent=choices.length ? 'Uses a single account’s modeled risk and saved drawdown. Verify that the figures are current.' : 'No usable individual sheet saved in this browser. Create one in Compound Sheets, or enter your numbers above.';
}
session.append(...sessions.map(x=>new Option(x.name,x.id)));
session.addEventListener('change',()=>planDetails(true));
play.addEventListener('change',()=>planDetails());
window.addEventListener('riskdesk:instrument-changed',event=>{({instrument,pending}=event.detail);renderSize();});
$('universal-size').addEventListener('input',renderSize);
$('rrForm').addEventListener('input',renderSize);
$('rrClear').addEventListener('click',()=>queueMicrotask(renderSize));
$('flowUseLevels').addEventListener('click',()=>{$('flowType').focus();$('universal-size').scrollIntoView({block:'start'});});
sheet.addEventListener('change',()=>{$('flowUseSheet').disabled=sheet.value==='';});
$('flowUseSheet').addEventListener('click',()=>{
  const choice=sheet.value===''?null:choices[Number(sheet.value)];
  if(!choice)return;
  $('flowEquity').value=choice.equity;
  $('flowRoom').value=choice.room;
  $('flowDollars').value=choice.dollars;
  // A previously entered percentage remains a stricter limit, not an implicit override.
  $('flowGoal').value=choice.goal??'';
  $('flowSheetNotice').textContent='Loaded '+choice.label+'. Check the account type and any tighter daily or position limits.';
  renderSize();
});
const openLegacy=()=>{if(location.hash==='#quick-size')$('desk-settings').open=true;};
window.addEventListener('hashchange',openLegacy);
window.addEventListener('pageshow',readSheets);
openLegacy();planDetails(true);readSheets();renderSize();
window.dispatchEvent(new Event('riskdesk:request-instrument'));
