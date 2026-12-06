import { getSchedule, SESSION_DEFINITIONS } from './schedule.mjs';
import { getSessionPlays } from './planner/session-plays.mjs';
import { DEFAULT_INSTRUMENTS, usd, fmt } from './engine.mjs';
import { sheetChoices, planSize, compareNativeRisk, nativeOrderType } from './desk-flow-model.mjs';

import { fetchContractSpec, supportsContractLookup } from './contract-specs.mjs';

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

const compareChoice=$('flowCompareInstrument');
compareChoice.append(...DEFAULT_INSTRUMENTS.filter(nativeOrderType).map(x=>new Option(
  x.symbol+' · '+(x.platform==='futures'?'futures contracts':x.unit)+' · '+x.name,x.id)));
let compareSpec, compareRequest, comparePending=false;
function renderComparison(fields,primary) {
  const next=compareSpec??DEFAULT_INSTRUMENTS.find(x=>x.id===compareChoice.value);
  const result=compareNativeRisk(fields,{entry:read('flowCompareEntry'),stop:read('flowCompareStop')},next,{feePerUnit:read('flowCompareFee')});
  const shown=comparePending?undefined:(result.preview??result.result);
  const qty=shown?.quantity;
  $('flowCompareCap').textContent=money(result.cap);
  $('flowComparePrimary').textContent=primary;
  $('flowCompareSize').textContent=Number.isFinite(qty)?fmt(qty,12)+' '+quantityUnit(next.unit,qty)+(result.overRisk?' · Over-risked':''):result.state==='blocked'?'No trade':'—';
  $('flowCompareLoss').textContent=money(Number.isFinite(qty)?shown.risk:NaN);
  const minimum=result.result?.orderMath?.minimumRisk??shown?.minimumUnitRisk;
  const warning=shown?.warnings?.find(msg=>/specification NOT verified/.test(msg));
  $('flowCompareStatus').textContent=comparePending?'Checking venue specifications…':
    (result.overRisk?'Minimum order shown for planning only. No size fits the cap.':result.issue||shown?.errors?.join(' ')||'Rounded down to the venue’s valid order increment.')+
    (Number.isFinite(minimum)?' Minimum order risk at this stop: '+money(minimum)+'.':'')+
    (warning?' '+warning:'');
}
compareChoice.addEventListener('change',async()=>{
  compareRequest?.abort();
  compareSpec=undefined;
  const next=DEFAULT_INSTRUMENTS.find(x=>x.id===compareChoice.value);
  comparePending=!!next&&supportsContractLookup(next);
  renderSize();
  if(!comparePending)return;
  const request=new AbortController();compareRequest=request;
  try {
    const spec=await fetchContractSpec(next,{signal:request.signal});
    if(!request.signal.aborted)compareSpec={...next,...spec};
  } catch {} finally {
    if(!request.signal.aborted){comparePending=false;renderSize();}
  }
});
$('flowCompareUsePrices').addEventListener('click',()=>{
  $('flowCompareEntry').value=$('rrEntry').value;
  $('flowCompareStop').value=$('rrStop').value;
  renderSize();
});

function renderSize() {
  const fields = {type:$('flowType').value,equity:read('flowEquity'),room:read('flowRoom'),percent:read('flowPct'),
    dollars:read('flowDollars'),goal:read('flowGoal'),daily:read('flowDaily'),maxQty:read('flowMaxQty'),leverage:read('flowLeverage'),freeMargin:read('flowFreeMargin'),checkQty:read('flowCheckQty'),buyingPower:read('flowCash')};
  const levels = {entry:read('rrEntry'),stop:read('rrStop'),target:read('rrTarget'),direction:$('rrSide').value};
  const instrument = currentInstrument();
  const report = planSize(fields,levels,instrument,{slippageTicks:read('flowSlip'),spreadTicks:read('flowSpread'),feePerUnit:read('flowFee')});
  const result = pending ? undefined : (report.preview??report.result);
  const badge=$('flowTicketStatus');
  const blocked=report.state==='blocked'||report.state==='instrument'||report.state==='stop';
  const sized=Number.isFinite(result?.quantity);
  badge.dataset.state=report.state??'inputs';
  badge.textContent=pending?'Checking specs':report.overRisk?'Over-risked':report.marginShort?'Margin shortfall':report.qtyOver?'Above size limit':report.state==='stop'?'Fix stop':report.preview?'Planned size':sized?'Size estimated':blocked?'No trade':'Needs inputs';
  $('flowLeverageField').hidden=fields.type!=='perp';
  $('flowFreeMarginField').hidden=fields.type!=='perp';
  $('flowCashField').hidden=fields.type!=='personal';
  $('flowStyleHelp').textContent={
    prop:'Uses your selected contract or lot increment and the loss and quantity limits you enter. Add any firm-specific daily or position cap.',
    perp:'Models the selected venue’s native units and minimum. Leverage only affects the estimated margin, not the loss at the stop.',
    personal:'Sizes shares, lots or units from the chosen instrument. For shares and spot, buying power also caps the size.',
  }[fields.type]??'';
  $('flowRiskOut').textContent=money(report.cap);
  $('flowSizeOut').textContent=sized ? fmt(result.quantity,12)+' '+quantityUnit(instrument.unit,result.quantity)+(report.preview?.kind==='minimum'?' (venue minimum)':'') : report.state==='stop'?'Fix stop':blocked?'No trade':'Awaiting inputs';
  $('flowLossOut').textContent=money(result?.risk);
  $('flowRewardOut').textContent=sized&&Number.isFinite(report.reward)?money(report.reward):sized?'Enter valid target':'—';
  $('flowFixStop').hidden=report.state!=='stop';
  $('flowSizeStatus').textContent=pending?'Refreshing contract specifications…':
    report.checkIssue || (report.overRisk?'Over-risked by '+money(result.risk-report.cap)+'. Size shown for planning only; it does not fit your risk cap.':
    report.qtyOver?'This size exceeds the account’s quantity limit. Planning only.':
    report.marginShort?'This size does not fit the available margin you entered. Planning only.':
    report.issue || result?.errors?.join(' ') || 'Planning estimate. Check your account and contract rules before trading.');
  if (sized && report.qtyOver && report.overRisk) $('flowSizeStatus').textContent += ' Also exceeds the account quantity limit.';
  const minimum=report.result?.orderMath?.minimumRisk??result?.minimumUnitRisk;
  if (!pending && !sized && Number.isFinite(minimum)) $('flowSizeStatus').textContent += ' Minimum order risk at this stop: '+money(minimum)+'.';
  const warning=report.result?.warnings?.find(message=>/specification NOT verified/.test(message)) || (report.preview&&!instrument?.verified?'Venue specification is not verified. Check the order increment and point value.':'');
  if (warning && !result?.errors?.length) $('flowSizeStatus').textContent += ' '+warning;
  $('flowExecution').hidden=!sized;
  $('flowContract').textContent=sized ? (report.side==='short'?'Short ':'Long ')+instrument.symbol+' · minimum '+fmt(Number(instrument.minQuantity),12)+' · increment '+fmt(Number(instrument.quantityStep),12)+' '+instrument.unit : '';
  $('flowAppliedStop').textContent=sized ? 'Modeled stop: '+fmt(result.stop,10)+' · risk per '+quantityUnit(instrument.unit,1)+': '+money(result.perUnitLoss) : '';
  $('flowExposure').textContent=sized&&Number.isFinite(result.notionalUSD)?'Position value: '+money(result.notionalUSD)+
    (Number.isFinite(report.margin)?' · estimated initial margin: '+money(report.margin):fields.type==='perp'?' · enter leverage to estimate initial margin':''):'';
  const remaining=sized&&report.preview ? fields.room-result.risk : result?.reservePostStop;
  $('flowPostStop').textContent=sized?'Drawdown room after this modeled loss: '+money(remaining)+'.':'';
  const valuePerPoint=sized?Number(instrument.pointValueQuote)*Number(instrument.quoteToUSD)*result.quantity:NaN;
  $('flowNativeRate').textContent=Number.isFinite(valuePerPoint)?'At this size, a 1-point price move changes modeled P&L by $'+fmt(valuePerPoint,12)+' before costs.':'';
  $('flowMarginStatus').textContent=sized&&fields.type==='perp'
    ? report.marginShort?'Margin shortfall: '+money(report.margin-report.freeMargin)+' (available '+money(report.freeMargin)+').'
      : Number.isFinite(report.margin)&&Number.isFinite(report.freeMargin)?'Available margin entered: '+money(report.freeMargin)+'. Venue may require more for fees or open positions.'
      : 'Margin is not verified. Enter venue leverage and available margin to compare.'
    : '';
  $('flowTargetNote').textContent=sized&&report.targetIssue ? report.targetIssue+' Size still uses your entry and stop.' : '';
  renderComparison(fields,(instrument?.symbol?instrument.symbol+' · ':'')+$('flowSizeOut').textContent);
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
$('flowFixStop').addEventListener('click',()=>{ $('risk-reward').open=true; $('rrStop').focus({preventScroll:true}); });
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
