import { renderGoalRoadmap } from './goal-roadmap-view.mjs';
import { getSchedule, SESSION_DEFINITIONS } from './schedule.mjs';
import { autoSession, deviceTimeZone, localSessionTime } from './auto-session.mjs';
import { cmClockReference } from './cm-clock-reference.mjs';
import { getSessionPlays } from './planner/session-plays.mjs';
import { DEFAULT_INSTRUMENTS, usd, fmt, isHyperliquidBTC, executionCopyAllowed, executionCostSnapshot, instrumentRiskSnapshot } from './engine.mjs';
import { sheetChoices, planSize, compareNativeRisk, nativeOrderType } from './desk-flow-model.mjs';

import { positionCompoundKey, positionCompoundAccount } from './compound-sheet.mjs';
import { fetchContractSpec, supportsContractLookup } from './contract-specs.mjs';
import { setNumericCopyValue } from './numeric-clipboard.mjs';

const $ = id => document.getElementById(id);
const read = id => $(id).validity.badInput ? NaN : $(id).value === '' ? undefined : $(id).valueAsNumber;
const quantityUnit=(unit,n)=>n===1?({contracts:'contract',shares:'share',lots:'lot',units:'unit'}[unit]??unit):unit;
// Keep this work-in-progress in the current tab, not in cloud sync or a URL.
const draftKey='riskdesk-position-draft-v1';
const draftFields=['rrEntry','rrStop','rrTarget','rrSide','flowType','flowEquity','flowRoom','flowTier','flowPct','flowDollars','flowReserve','flowCommitted',
  'flowGoal','flowLeverage','flowFreeMargin','flowDaily','flowMaxQty','flowMaxMinis','flowMaxMicros','flowCheckQty','flowSlip','flowSpread','flowFee','flowCash'];
const accountField=$('flowAccount');
let accountProfiles=[], flowVerifiedAt;
const flowCosts=()=>({slippageTicks:read('flowSlip')??0,spreadTicks:read('flowSpread')??0,feePerUnit:read('flowFee')??0});
function resetFlowVerification(){flowVerifiedAt=undefined;$('flowVerify').checked=false;}
const venueFields=['flowLeverage','flowFreeMargin','flowMaxQty','flowCheckQty','flowSlip','flowSpread','flowFee','flowCash'];
function storeDraft() {
  try {sessionStorage.setItem(draftKey,JSON.stringify({
    instrument:instrumentChoice.value, fields:Object.fromEntries(draftFields.map(id=>[id,$(id).value]))
  }));} catch {}
}
function restoreDraft() {
  try {
    const saved=JSON.parse(sessionStorage.getItem(draftKey));
    if (!saved?.fields || saved.instrument!==instrumentChoice.value) return;
    for (const id of draftFields) if (typeof saved.fields[id]==='string') $(id).value=saved.fields[id];
    $('rrForm').dispatchEvent(new Event('input'));
  } catch {}
}
const money = x => Number.isFinite(x) ? usd(x) : '—';
const sessions = [...SESSION_DEFINITIONS.filter(s => getSessionPlays(s.id).length)
  .map(s=>s.id==='crypto-spot'?{...s,name:'Crypto spot / perpetuals'}:s),
  {id:'cme-fx',name:'CME FX futures'},
  {id:'cme-crypto',name:'CME crypto futures',continuous:true}];
let manualSession=false, clockKey, clockReading;
const paint=(id,value)=>{if($(id).textContent!==value)$(id).textContent=value;};
function updateSessionClock(force=false) {
  const now=new Date(), zone=deviceTimeZone(), instrument=currentInstrument();
  const key=[Math.floor(now.getTime()/60000),zone,instrument?.id,instrument?.symbol,instrument?.platform,instrument?.asset].join('|');
  if(!force&&key===clockKey)return;
  clockKey=key;clockReading=autoSession(instrument,now,zone);
  const c=clockReading;
  paint('flowLocalTime',c.time+' · '+c.timeZone+(c.localWeekend?' · Local weekend':''));
  paint('flowMarketStatus',c.market+' · '+c.status);
  paint('flowMarketStage',c.stage+(c.note?' · '+c.note:''));
  paint('flowMarketTransition',c.transition?c.transitionLabel+': '+localSessionTime(c.transition,c.timeZone):'');
  const cm=cmClockReference(now,instrument);
  paint('flowCMClock',[cm.status,cm.stage,cm.window===cm.stage?.replace(/^S[0-9] /,'')?'':cm.window].filter(Boolean).join(' · '));

  paint('flowSelectionMode',manualSession?'Manual planning window. Market clock stays live.':'Automatic planning window');
  $('flowResumeAuto').hidden=!manualSession;
  const next=c.sessionId??'';
  const changed=!manualSession&&session.value!==next;
  if(changed)session.value=next;
  planDetails(changed);
}
const session = $('flowSession'), play = $('flowPlay');
const instrumentChoice = $('quickInstrument'), sizeInstrument = $('flowSizeInstrument'), sheet = $('flowSheet');
function selectSizingInstrument(id) {
  if (![...instrumentChoice.options].some(option=>option.value===id)) return;
  instrumentChoice.value=id;
  instrumentChoice.dispatchEvent(new Event('change'));
}
sizeInstrument.addEventListener('change',()=>selectSizingInstrument(sizeInstrument.value));
$('flowUseVestBTC').addEventListener('click',()=>selectSizingInstrument('vest-btc'));
let instrument, pending = false, choices = [], compoundSnapshot;
$('flowSendCompound').addEventListener('click',()=>{
  if (!compoundSnapshot) return;
  try {sessionStorage.setItem(positionCompoundKey,JSON.stringify({...compoundSnapshot,createdAt:Date.now()}));}
  catch {$('flowCompoundNotice').textContent='Could not share this plan in this browser. Open Compound and enter your numbers there.';return;}
  window.location.assign('./planner/compound/?from=position#ticketRoadmap');
});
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
  setNumericCopyValue($('flowCompareSize'), executionCopyAllowed(result.result,{pending:comparePending}) && !result.preview ? fmt(qty,12) : null);
  $('flowCompareLoss').textContent=money(Number.isFinite(qty)?shown.risk:NaN);
  const minimum=result.result?.orderMath?.minimumRisk??shown?.minimumUnitRisk;
  const warning=shown?.warnings?.find(msg=>/specification NOT verified/.test(msg));
  $('flowCompareStatus').textContent=comparePending?'Checking venue specifications…':
    (result.overRisk?'Minimum order shown for planning only. No size fits the cap.':result.issue||shown?.errors?.join(' ')||'Rounded down to the venue’s valid order increment.')+
    (Number.isFinite(minimum)?' Minimum order risk at this stop: '+money(minimum)+'.':'')+
    (warning&&!result.autoHyperliquid?' '+warning:'');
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
  const selectedProfile=accountProfiles.find(a=>a.id===accountField.value);
  const fields = {enforceSetupCap:true,type:$('flowType').value,platform:selectedProfile?.platform,profileLimits:selectedProfile,equity:read('flowEquity'),room:read('flowRoom'),tier:$('flowTier').value,percent:read('flowPct'),reserve:read('flowReserve'),committedRisk:read('flowCommitted'),
    dollars:read('flowDollars'),goal:read('flowGoal'),daily:read('flowDaily'),maxQty:read('flowMaxQty'),maxMiniQuantity:read('flowMaxMinis'),maxMicroQuantity:read('flowMaxMicros'),leverage:read('flowLeverage'),freeMargin:read('flowFreeMargin'),checkQty:read('flowCheckQty'),buyingPower:read('flowCash'),verifiedAt:flowVerifiedAt,verifiedCosts:flowVerifiedAt?executionCostSnapshot(flowCosts()):undefined,noDailyLimit:$('flowNoDaily').checked};
  const levels = {entry:read('rrEntry'),stop:read('rrStop'),target:read('rrTarget'),direction:$('rrSide').value};
  const picked = currentInstrument();
  const report = planSize(fields,levels,picked,flowCosts());
  const instrument=report.sizingInstrument??picked;
  const result = pending ? undefined : (report.preview??report.result);
  const badge=$('flowTicketStatus');
  const blocked=report.state==='blocked'||report.state==='instrument'||report.state==='stop';
  const missingSpec=report.state==='spec';
  const showVestOption=fields.type==='perp' && instrument?.reference==='BTC'
    && ['perp-custom','custom'].includes(instrument.platform);
  $('flowUseVestBTC').hidden=!showVestOption;
  paint('flowSpecHelp',isHyperliquidBTC(picked)
    ? 'BTC contract rules are automatic: 0.00001 BTC increments and $10 minimum order value. No manual specs needed.'
    : showVestOption
    ? 'Trading on Vest? Pick Vest BTC-PERP. For another venue, select that venue’s exact contract.'
    : 'Choose the exact contract shown at your venue. Changing it keeps your trade prices; check that they match the new market.');
  const sized=Number.isFinite(result?.quantity);
 const executable=executionCopyAllowed(report.result,{pending}) && !report.preview && !report.checkIssue && !report.marginShort && !report.qtyOver && (fields.type!=='perp' || (Number.isFinite(fields.leverage)&&Number.isFinite(fields.freeMargin)));
  badge.dataset.state=report.state??'inputs';
  badge.textContent=pending?'Checking specs':missingSpec?'Needs contract specs':report.overRisk?'Over-risked':(report.marginShort||report.marginBlocked)?'Margin shortfall':report.qtyOver?'Above size limit':report.state==='stop'?'Fix stop':report.preview?'Planned size':sized?(executable?'Sized · verified':'Planning only'):blocked?'No trade':'Needs inputs';
  $('flowLeverageField').hidden=fields.type!=='perp';
  $('flowFreeMarginField').hidden=fields.type!=='perp';
  $('flowCashField').hidden=fields.type!=='personal';
  $('flowStyleHelp').textContent={
    prop:'Uses your selected contract or lot increment and the loss and quantity limits you enter. Add any firm-specific daily or position cap.',
    perp:'Models the selected venue’s native units and minimum. Leverage only affects the estimated margin, not the loss at the stop.',
    personal:'Sizes shares, lots or units from the chosen instrument. For shares and spot, buying power also caps the size.',
  }[fields.type]??'';
  $('flowRiskOut').textContent=money(report.cap);
  $('flowSizeOut').textContent=sized ? fmt(result.quantity,12)+' '+quantityUnit(instrument.unit,result.quantity)+(report.preview?.kind==='minimum'?' (venue minimum)':'') : report.state==='stop'?'Fix stop':missingSpec?'Needs contract specs':blocked?'No trade':'Awaiting inputs';
  $('flowLossOut').textContent=money(result?.risk);
  $('flowRewardOut').textContent=sized&&Number.isFinite(report.reward)?money(report.reward):sized?'Enter valid target':'—';
  setNumericCopyValue($('flowRiskOut'), report.cap);
  // A quantity that fails hard risk or margin checks stays visible with its
  // warning, but is not offered as a paste-ready order quantity.
  setNumericCopyValue($('flowSizeOut'), executable ? fmt(result.quantity,12) : null, {until:executable?report.result.copyUntil:null});
  setNumericCopyValue($('flowLossOut'), !pending && sized ? result.risk : null);
  setNumericCopyValue($('flowRewardOut'), !pending && sized ? report.reward : null);
  $('flowFixStop').hidden=report.state!=='stop';
  $('flowSizeStatus').textContent=pending?'Refreshing contract specifications…':
    report.checkIssue || (report.overRisk?(report.preview?.kind==='minimum'?'No size: the venue’s smallest order is ':'The planned size is ')+'over the risk cap by '+money(result.risk-report.cap)+'. Planning only.':
    report.qtyOver?'This size exceeds the account’s quantity limit. Planning only.':
    report.marginShort?'This size does not fit the available margin you entered. Planning only.':
    report.issue || result?.errors?.join(' ') || (executable?'Sizing inputs verified. Not broker authorization.':'Planning estimate. Confirm inputs and current contract spec before copying.'));
  if (sized && report.qtyOver && (report.overRisk||report.marginShort)) $('flowSizeStatus').textContent += ' Also exceeds the account quantity limit.';
  if (sized && result.roundTripCosts===0) $('flowSizeStatus').textContent+=' No execution costs included.';
  const minimum=report.result?.orderMath?.minimumRisk??result?.minimumUnitRisk;
  const usableTicket = sized && !pending && !report.overRisk && !report.marginShort && !report.qtyOver && !report.checkIssue
    && (report.state==='sized'||report.state==='planned') && result.risk<=report.cap+1e-7;
  const costsIncluded=usableTicket&&result.roundTripCosts>0;
  const ticket=usableTicket?{type:fields.type,instrument:String(instrument.symbol).slice(0,90),tier:fields.tier,
    loss:result.risk,reward:Number.isFinite(report.reward)?report.reward:null,costsIncluded}:null;
  compoundSnapshot = ticket ? positionCompoundAccount({
    createdAt:Date.now(),equity:fields.equity,room:report.usable,risk:report.cap,goal:report.goal,minimum,ticket
  }) : null;
  renderGoalRoadmap($('flowGoalRoadmap'),{goal:report.goal,reward:ticket?.reward,loss:ticket?.loss,room:report.usable},{costsIncluded});
  $('flowSendCompound').disabled=!compoundSnapshot;
  if (!pending && !sized && Number.isFinite(minimum)) $('flowSizeStatus').textContent += ' Minimum order risk at this stop: '+money(minimum)+'.';
  const warning=report.result?.warnings?.find(message=>/specification NOT verified/.test(message)) || (report.preview&&!instrument?.verified?'Venue specification is not verified. Check the order increment and point value.':'');
  if (!report.autoHyperliquid && warning && !result?.errors?.length) $('flowSizeStatus').textContent += ' '+warning;
  $('flowExecution').hidden=!sized;
  $('flowContract').textContent=sized ? (report.side==='short'?'Short ':'Long ')+instrument.symbol+(report.autoHyperliquid?' · Hyperliquid · $10 minimum order value':' · minimum '+fmt(Number(instrument.minQuantity),12))+' · increment '+fmt(Number(instrument.quantityStep),12)+' '+instrument.unit : '';
  $('flowAppliedStop').textContent=sized ? 'Modeled stop: '+fmt(result.stop,10)+' · risk per '+quantityUnit(instrument.unit,1)+': '+money(result.perUnitLoss) : '';
  $('flowExposure').textContent=sized&&Number.isFinite(result.notionalUSD)?'Position value: '+money(result.notionalUSD)+
    (Number.isFinite(report.margin)?' · modeled margin + fee cushion: '+money(report.margin):fields.type==='perp'?' · enter leverage to estimate initial margin':''):'';
  const remaining=sized ? report.usable-result.risk : undefined;
  $('flowPostStop').textContent=sized?'Drawdown room after this modeled loss: '+money(remaining)+'.':'';
  const valuePerPoint=sized?Number(instrument.pointValueQuote)*Number(instrument.quoteToUSD)*result.quantity:NaN;
  $('flowNativeRate').textContent=Number.isFinite(valuePerPoint)?'At this size, a 1-point price move changes modeled P&L by $'+fmt(valuePerPoint,12)+' before costs.':'';
  $('flowMarginStatus').textContent=sized&&fields.type==='perp'
    ? report.marginShort?'Margin shortfall: '+money(report.margin-report.freeMargin)+' (available '+money(report.freeMargin)+').'
      : Number.isFinite(report.margin)&&Number.isFinite(report.freeMargin)? (report.marginCapped?'Available margin reduced the modeled size. ':'')+'Available margin entered: '+money(report.freeMargin)+'. Confirm the venue’s live margin requirements.'
      : 'Margin not checked. Add leverage and available margin to compare, or leave blank for sizing only.'
    : '';
  $('flowTargetNote').textContent=sized&&report.targetIssue ? report.targetIssue+' Size still uses your entry and stop.' : '';
  window.dispatchEvent(new CustomEvent('riskdesk:volatility-ticket',{detail:{
    instrumentId:picked?.id,
    quantity:!pending&&report.state==='sized'&&!report.overRisk&&!report.marginShort&&!report.qtyOver ? report.result?.quantity : undefined,
    stopDistance:Number.isFinite(levels.entry)&&Number.isFinite(levels.stop)&&report.state!=='stop' ? Math.abs(levels.entry-levels.stop) : undefined,
    targetDistance:Number.isFinite(levels.entry)&&Number.isFinite(levels.target)&&!report.targetIssue ? Math.abs(levels.target-levels.entry) : undefined,
  }}));
  renderComparison(fields,(instrument?.symbol?instrument.symbol+' · ':'')+$('flowSizeOut').textContent);
  $('flowGoalStatus').textContent=report.goalIssue ? 'Enter a nonnegative goal for projections. It does not affect position size.' : '';
}

function planDetails(reset = false) {
  const definition=sessions.find(x=>x.id===session.value);
  const plays=definition ? getSessionPlays(definition.id):[];
  if(reset) play.replaceChildren(new Option(definition?'Choose a play':'Choose a session first',''),...plays.map((p,i)=>new Option(p.name,String(i))));
  const p=play.value===''?null:plays[Number(play.value)];
  $('flowPlayHint').textContent=p ? p.watchFor+' Invalidation: '+p.invalidatedBy : '';
  if(!definition){paint('flowSessionHint',manualSession?'Pick a planning window.':'No active planning window selected. You can still choose one to prepare.');return;}
  const schedule=definition.continuous?null:getSchedule(new Date(),{id:definition.id});
  const instance=schedule?.active[0]??schedule?.next[0];
  const timing=definition.continuous?'Continuous reference window.':instance
    ? localSessionTime(instance.start,clockReading?.timeZone??deviceTimeZone())+' to '+localSessionTime(instance.end,clockReading?.timeZone??deviceTimeZone())+'.' : 'See the session clock for the next date.';
  const assets=(definition.assets??[]).map(x=>x.symbol).filter(Boolean).join(', ');
  paint('flowSessionHint',timing+(assets?' Watchlist: '+assets+'.':''));
}

function readSheets() {
  try{choices=sheetChoices(JSON.parse(localStorage.getItem('chicken-man-compound-sheets-v2')));}catch{choices=[];}
  const previous=sheet.value;
  sheet.replaceChildren(new Option('Choose a saved sheet',''),...choices.map(row=>new Option(row.label,row.key)));
  if([...sheet.options].some(option=>option.value===previous))sheet.value=previous;
  $('flowUseSheet').disabled=sheet.value==='';
  $('flowSheetNotice').textContent=choices.length ? 'Uses a single account’s modeled risk and saved drawdown. Verify that the figures are current.' : 'No usable individual sheet saved in this browser. Create one in Compound Sheets, or enter your numbers above.';
}
session.append(...sessions.map(x=>new Option(x.name,x.id)));
session.addEventListener('change',()=>{manualSession=!!session.value;updateSessionClock(true);planDetails(true);});
$('flowResumeAuto').addEventListener('click',()=>{manualSession=false;updateSessionClock(true);});
setInterval(updateSessionClock,15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)updateSessionClock(true);});
window.addEventListener('focus',()=>updateSessionClock(true));
play.addEventListener('change',()=>planDetails());
let lastInstrumentOptions;
window.addEventListener('riskdesk:instrument-changed',event=>{
  const previous=instrument?.id, oldSpec=instrumentRiskSnapshot(instrument);
  ({instrument,pending}=event.detail);
  if(oldSpec!==instrumentRiskSnapshot(instrument))resetFlowVerification();
  if (previous && instrument?.id!==previous) {
    for (const id of venueFields) if (id!=='flowMaxQty'||!accountField.value) $(id).value='';
    storeDraft();
    $('flowInstrumentNotice').textContent='Instrument changed. Trade prices kept; check them against the new market. Previous size, margin and cost inputs were cleared.';
  }
  const options=instrumentChoice.innerHTML;
  if (options!==lastInstrumentOptions) {
    sizeInstrument.replaceChildren(...[...instrumentChoice.children].map(option=>option.cloneNode(true)));
    lastInstrumentOptions=options;
  }
  sizeInstrument.value=instrumentChoice.value;
  updateSessionClock();
  renderSize();
});
window.addEventListener('riskdesk:account-limits',event=>{
  accountProfiles=event.detail;
  const previous=accountField.value;
  accountField.replaceChildren(new Option('Enter limits manually',''),...accountProfiles.map(a=>new Option(a.name,a.id)));
  if (accountProfiles.some(a=>a.id===previous)) accountField.value=previous;
});
accountField.addEventListener('focus',()=>window.dispatchEvent(new Event('riskdesk:request-account-limits')));
accountField.addEventListener('change',()=>{
  resetFlowVerification();
  const a=accountProfiles.find(account=>account.id===accountField.value);
  if(!a){renderSize();return;}
  $('flowType').value=a.stage==='personal'?'personal':a.platform==='futures'||a.platform==='forex'||a.platform==='custom'?'prop':'perp';
  for (const [id,value] of Object.entries({
    flowEquity:a.equity,flowRoom:Math.max(0,a.room),flowReserve:a.reserve,flowCommitted:a.committed,flowDaily:a.daily,flowMaxQty:a.maxQuantity,flowMaxMinis:a.maxMiniQuantity,flowMaxMicros:a.maxMicroQuantity,
    flowLeverage:null,flowFreeMargin:null,flowCheckQty:null,flowCash:null
  })) $(id).value=value??'';
  $('flowAccountStatus').textContent='Loaded a snapshot of '+a.name+'. Check limits and select the exact instrument you trade.';
  storeDraft();
  renderSize();
});
$('universal-size').addEventListener('input',event=>{
  if(event.target.id==='flowVerify')flowVerifiedAt=$('flowVerify').checked?Date.now():undefined;
  else if(event.target.matches('input,select'))resetFlowVerification();
  storeDraft();renderSize();
});
$('rrForm').addEventListener('input',()=>{storeDraft();renderSize();});
$('rrClear').addEventListener('click',()=>queueMicrotask(()=>{storeDraft();renderSize();}));
$('flowFixStop').addEventListener('click',()=>{ $('risk-reward').open=true; $('rrStop').focus({preventScroll:true}); });
$('flowUseLevels').addEventListener('click',()=>{$('flowType').focus();$('universal-size').scrollIntoView({block:'start'});});
sheet.addEventListener('change',()=>{$('flowUseSheet').disabled=sheet.value==='';});
$('flowUseSheet').addEventListener('click',()=>{
  const choice=choices.find(row=>row.key===sheet.value);
  if(!choice)return;
  accountField.value='';
  resetFlowVerification();
  $('flowAccountStatus').textContent='Using a Compound planning snapshot. Check the actual account limits before trading.';
  $('flowEquity').value=choice.equity;
  $('flowRoom').value=choice.room;
  $('flowDollars').value=Math.min(read('flowDollars')??Infinity,choice.dollars);
  // A previously entered percentage remains a stricter limit, not an implicit override.
  $('flowGoal').value=choice.goal??'';
  storeDraft();
  $('flowSheetNotice').textContent='Loaded '+choice.label+'. Check the account type and any tighter daily or position limits.';
  renderSize();
});
const openLegacy=()=>{if(location.hash==='#quick-size')$('desk-settings').open=true;};
window.addEventListener('hashchange',openLegacy);
window.addEventListener('pageshow',()=>{readSheets();renderSize();});
window.addEventListener('storage',event=>{if(event.key==='chicken-man-compound-sheets-v2'||event.key===null) readSheets();});
document.addEventListener('riskdesk:demo-reset',()=>{try{sessionStorage.removeItem(draftKey);}catch{}});
restoreDraft();
openLegacy();planDetails(true);updateSessionClock(true);readSheets();renderSize();
window.dispatchEvent(new Event('riskdesk:request-instrument'));
window.dispatchEvent(new Event('riskdesk:request-account-limits'));
