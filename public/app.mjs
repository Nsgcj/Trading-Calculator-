import {accountReferences} from './account-references.mjs';
import {supportsContractLookup,fetchContractSpec} from './contract-specs.mjs';
import {getCurrentPrice,supportsCurrentPrice} from './quotes.mjs';
import {accountRiskSnapshot,instrumentRiskSnapshot,executionCostSnapshot,verifiedAccountAt,verifiedInstrumentAt,executionCopyAllowed,ACCOUNT_STAGES,MODES,DEFAULT_ACCOUNTS,DEFAULT_INSTRUMENTS,sizePosition,resolveExitInputs,getAccountFloor,getHeadroom,contractLookupCurrent,usd,fmt} from './engine.mjs';
import {PHIDIAS_ADVENT_2026,getContestStatus,getContestInstrumentLimit,PHIDIAS_ADVENT_PLATFORM_LAUNCH,getAdventSizingGate,ADVENT_PLAN_ONLY_MESSAGES} from './contests.mjs';
import {mergeVestAccounts,readVestRoster} from './vest-accounts.mjs';
import {createQuickSize} from './quick-size-app.mjs';
import {setNumericCopyValue} from './numeric-clipboard.mjs';
const STORAGE_KEY='chicken-man-riskdesk-v1';
const $=id=>document.getElementById(id);
const clone=o=>structuredClone(o);
const escapeHTML=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const inputNumber=id=>$(id).value.trim()===''?NaN:Number($(id).value);
const optionalNumber=id=>$(id).value.trim()===''?null:Number($(id).value);
const pct=v=>Number.isFinite(v)?Number((100*v).toFixed(2)).toLocaleString('en-US',{maximumFractionDigits:2})+'%':'—';
const defaultModeFractions=Object.fromEntries(Object.entries(MODES).map(([key,mode])=>[key,mode.fraction]));
function addMissingPresets(saved, presets) {
 const savedIds = new Set(saved.map(item => item.id));
 return [...saved, ...clone(presets.filter(item => !savedIds.has(item.id)))];
}
let state=(()=>{
 const roster=readVestRoster();
 try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  if (saved?.accounts?.length && Array.isArray(saved.accounts) && saved?.instruments?.length && Array.isArray(saved.instruments) && saved.modeFractions) {
   return {
    ...saved,
    mode: Object.hasOwn(MODES,saved.mode)?saved.mode:'normal',
    modeFractions: {...defaultModeFractions,...saved.modeFractions},
    accounts: mergeVestAccounts(addMissingPresets(saved.accounts, DEFAULT_ACCOUNTS).map(account=>{
     const preset=DEFAULT_ACCOUNTS.find(item=>item.id===account.id);
     return account.stage || !preset?.stage ? account : {...account,stage:preset.stage};
    }),roster),
    instruments: addMissingPresets(saved.instruments, DEFAULT_INSTRUMENTS).map(instrument=>{
     if(instrument.sourceUrl || instrument.platform!=='futures') return instrument;
     const official=DEFAULT_INSTRUMENTS.find(preset=>preset.id===instrument.id);
     const originalSource=/^(CME(?:\/COMEX|\/NYMEX)? contract specification|Confirm tick and point value against the exchange and confirm prop firm order limits)$/;
     const exchangeFields=['tickSize','pointValueQuote','quoteToUSD','quantityStep','minQuantity'];
     if(!official?.sourceUrl || !originalSource.test(instrument.source) || !exchangeFields.every(key=>instrument[key]===official[key])) return instrument;
     return {...instrument,source:official.source,sourceUrl:official.sourceUrl,verified:true};
    }),
   };
  }
 } catch {}
 return { accounts:mergeVestAccounts(clone(DEFAULT_ACCOUNTS),roster), instruments:clone(DEFAULT_INSTRUMENTS), accountId:'vest', instrumentId:'vest-nq', mode:'normal', modeFractions:{...defaultModeFractions}, side:'long' };
})();
let currentResult=null,lastStopMode='price',quoteRequest,specRequest,entryQuote;
let displayedContestStatus;
const contestDateTime=new Intl.DateTimeFormat('en-US',{
 timeZone:'America/New_York',weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short',
});
function save(){try{localStorage.setItem(STORAGE_KEY,JSON.stringify(state));}catch{}}
function selectedAccount(){return state.accounts.find(a=>a.id===state.accountId)||state.accounts[0];}
function selectedInstrument(){return state.instruments.find(s=>s.id===state.instrumentId)??{};}
function isPhidiasContest(){
 const account=selectedAccount();
 return account.id===PHIDIAS_ADVENT_2026.id || account.contestId===PHIDIAS_ADVENT_2026.id;
}
function fillAccounts(){
 const groups=new Map();
 for(const account of state.accounts){
  const label=ACCOUNT_STAGES[account.stage]??'Saved profiles';
  if(!groups.has(label)){
   const group=document.createElement('optgroup');
   group.label=label;
   groups.set(label,group);
  }
  groups.get(label).append(new Option(account.name,account.id));
 }
 $('accountSelect').replaceChildren(...groups.values());
 if(!state.accounts.some(a=>a.id===state.accountId))state.accountId=state.accounts[0].id;
 $('accountSelect').value=state.accountId;
 quickSize.syncAccounts($('accountSelect'));
}
const platformNames={
 vest:'Vest','perp-custom':'Custom Perpetuals',futures:'Futures',custom:'Personal / FX',hyperliquid:'Hyperliquid',
 'binance-linear':'Binance USDⓈ-M','bybit-linear':'Bybit USDT',
};
function fillInstruments(restoreAccountChoice=false){
 const account=selectedAccount();
 const preferred=restoreAccountChoice?account.instrumentId:state.instrumentId;
 const chosen=state.instruments.find(instrument=>instrument.id===preferred)
  ?? state.instruments.find(instrument=>instrument.id===state.instrumentId)
  ?? state.instruments[0];
 state.instrumentId=chosen?.id??'';
 account.instrumentId=state.instrumentId;
 const groups=new Map();
 const samePlatform=state.instruments.filter(instrument=>instrument.platform===account.platform);
 const otherInstruments=state.instruments.filter(instrument=>instrument.platform!==account.platform);
 for(const instrument of [...samePlatform,...otherInstruments]){
  const platform=platformNames[instrument.platform]??instrument.platform;
  const label=`${platform} · ${instrument.asset||'Other'}`;
  if(!groups.has(label)){
   const group=document.createElement('optgroup');
   group.label=label;
   groups.set(label,group);
  }
  groups.get(label).append(new Option(`${instrument.symbol} · ${instrument.name}`,instrument.id));
 }
 $('instrumentSelect').replaceChildren(...groups.values());
 $('instrumentSelect').value=state.instrumentId;
 quickSize.syncInstruments($('instrumentSelect'));
 $('instrumentAccount').textContent=`Sizing account: ${account.name}.`;
}
function selectAccount(id,restoreInstrument=true){
 const previousInstrument=state.instrumentId;
 state.accountId=id;
 $('accountSelect').value=id;
 fillInstruments(restoreInstrument);
 syncAccountFields();
 if(previousInstrument!==state.instrumentId) syncSpecFields();
 save();refresh();
}
function selectInstrument(id){
 const instrument=state.instruments.find(item=>item.id===id);
 if(!instrument) return;
 state.instrumentId=instrument.id;
 fillInstruments();
 syncSpecFields();save();refresh();
}

function contestStatusKey({status,session,nextSession},now){
 const platform=isPhidiasContest()?selectedAccount().adventPlatform:null;
 const gate=getAdventSizingGate({status},now,platform);
 return `${status}:${(session??nextSession)?.date??''}:${platform??''}:${gate??''}`;
}
function renderContest(status,now){
 const {status:phase,session,nextSession}=status;
 const key=contestStatusKey(status,now);
 if(displayedContestStatus!==key){
  displayedContestStatus=key;
  $('contestStatus').textContent={upcoming:'Upcoming',open:'Session open',closed:'Between sessions',ended:'Contest ended'}[phase];
  const doubleDoor=(session??nextSession)?.doubleDoor;
  let timeline='';
  if(session) timeline=`Session ends ${contestDateTime.format(new Date(session.closesAt))}.`;
  else if(nextSession) timeline=`Next session opens ${contestDateTime.format(new Date(nextSession.opensAt))}.`;
  else timeline=`Final Bell was ${contestDateTime.format(new Date(PHIDIAS_ADVENT_2026.endsAt))}.`;
  if(doubleDoor) timeline+=` Double Door · ${doubleDoor}.`;
  $('contestSession').textContent=timeline;
 }
 const active=isPhidiasContest();
 $('selectContestAccount').hidden=active;
 $('contestInstrumentLimit').hidden=!active;
 $('contestPlatformField').hidden=!active;
 if(!active) return;
 const platform=selectedAccount().adventPlatform;
 $('contestPlatform').value=['rithmic-deepchart','ninjatrader-tradovate'].includes(platform)?platform:'';
 const gate=getAdventSizingGate(status,now,platform);
 const message=gate==='platform-pending'||gate==='platform-unknown'?ADVENT_PLAN_ONLY_MESSAGES[gate]+' ':'';
 $('contestPlatformStatus').textContent=message+'Check your Phidias member area to confirm actual account access.';
 const instrument=selectedInstrument();
 const limit=getContestInstrumentLimit(PHIDIAS_ADVENT_2026.id,instrument);
 $('contestInstrumentLimit').textContent=limit
  ? `${limit.symbol} · ${limit.maxQuantity} ${limit.contractClass==='micro'?'micros':'standard or mini contracts'} maximum. If you already hold positions, enter the remaining cap for this contract below.`
  : `${instrument.symbol} has no supported contract match for this contest. Select a Phidias-authorized futures contract from the catalog.`;
}
const nextStage={evaluation:'sim-funded','sim-funded':'live-funded'};
function showReference(id, url){
 const link=$(id);
 link.hidden=!url;
 if(url) link.href=url;
}
function renderAccountReferences(){
 const account=selectedAccount();
 const {fees,daily,publishedFee}=accountReferences(account,selectedInstrument());
 $('dailyRule').textContent=daily?.[0]??(account.stage==='personal'
  ? 'Set a personal daily cap if you use one.'
  : 'Use the current daily allowance for your specific plan, if any.');
 showReference('dailySource',daily?.[1]);
 const savedFee=account.commissions?.[selectedInstrument().id];
 const feeText=fees?.[0]??'Round-trip fees depend on the broker, instrument and account. Enter them in execution costs if applicable.';
 $('feeSchedule').textContent=savedFee!==undefined && savedFee!==''?`${feeText} Modeled fee: ${usd(Number(savedFee))} per native unit.`:feeText;
 showReference('feeSource',fees?.[1]);
 const button=$('applyPublishedFee');
 button.hidden=publishedFee===undefined;
 if(!button.hidden) button.textContent=`Use published ${usd(publishedFee)} / round trip`;
}
function syncAccountCommission(){
 const account=selectedAccount(),instrument=selectedInstrument();
 $('feePerUnit').value=account.commissions?.[instrument.id]??'0';
 renderAccountReferences();
}
function syncAccountFields(){
 const a=selectedAccount();
 const contest=isPhidiasContest();
 for(const k of ['equity','reserve','committedRisk','maxQuantity','maxMiniQuantity','maxMicroQuantity'])$(k).value=a[k]??'';
 $('futuresClassCaps').hidden=a.platform!=='futures'||contest;
 $('floor').value=getAccountFloor(a)??'';
 $('floor').readOnly=contest;
 $('accountQuantityLabel').textContent=contest?'Remaining position cap (optional)':'Account max quantity';
 renderDailyRemaining();
 $('accountVerified').checked=verifiedAccountAt(a);
 $('accountVerified').labels[0].textContent=contest
  ? 'I checked the contest account’s equity, available position limit and rules in Phidias.'
  : "I checked the balance, working and open risk, account limits and entered costs. Valid for 30 minutes.";
 $('noDailyLimit').checked=Boolean(a.noDailyLimit);
 $('dailyRemaining').disabled=Boolean(a.noDailyLimit);
 syncAccountCommission();
 $('accountReference').hidden=contest||!a.sourceUrl;
 if(a.sourceUrl) $('accountReference').href=a.sourceUrl;
 $('accountFloorLabel').textContent=contest?'Static contest floor':a.stage==='personal'?'Personal loss floor':'Current failure floor';
 const next=nextStage[a.stage];
 $('createFundedBtn').hidden=!next;
 if(next) $('createFundedBtn').textContent=`+ Create ${ACCOUNT_STAGES[next]} profile`;
 const notes = {
  vest: 'Enter your live Vest equity and failure floor. The $500/$490 profile is an illustration.',
  futures: 'Enter the current failure floor, daily loss allowance and position limits for your prop firm program.',
 };
 $('accountNote').textContent = contest?'Enter your current simulated equity. The initial equity is $10,000. A loss down to $0 ends that entry.' : a.stage==='sim-funded' || a.stage==='live-funded'
  ? 'Enter this funded account’s own equity, current floor, daily loss allowance and position cap.'
  : a.stage==='personal'?'Enter equity and the minimum balance you want to keep. Add a daily loss limit or position cap if applicable.'
  : notes[a.platform] ?? 'Enter your current equity, loss floor and any venue or account limits.';
}
function syncSpecFields(){
 syncAccountCommission();
 $('copyLevelStatus').hidden=true;
 const s=selectedInstrument();
 cancelQuote();
 entryQuote=null;
 updateQuoteControl();
 cancelSpecLookup();
 $('lookupSpec').disabled=false;
 $('lookupSpec').hidden=!supportsContractLookup(s);
 $('lookupStatus').hidden=true;
 renderSpec(s);
 $('entry').value='';
 $('stopInput').value='';
 if ($('stopMode').value!=='budget') $('stopMode').value='price';
 $('plannedQuantity').value='';
 $('plannedQuantityUnit').textContent=s.unit;
 lastStopMode='price';setStopLabel();
 maybeFetchEntry();
 const needsRules=s.lookupAt==null || !contractLookupCurrent(s.lookupAt);
 if(supportsContractLookup(s) && needsRules && s.source!=='User-edited contract specification') void lookupSpec();
}
const specificationSources={
 'vest':'https://docs.vestmarkets.com/trading/markets',
 'hyperliquid':'https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/tick-and-lot-size',
 'bybit-linear':'https://bybit-exchange.github.io/docs/v5/market/instrument',
 'binance-linear':'https://developers.binance.com/docs/derivatives/usds-margined-futures/market-data/rest-api/Exchange-Information',
};
function renderSpec(s){
 const pairs={tickSize:s.tickSize,pointValue:s.pointValueQuote,conversion:s.quoteToUSD,pipSize:s.pipSize,qtyStep:s.quantityStep,minQty:s.minQuantity,minNotional:s.minNotionalQuote};
 for(const [id,v] of Object.entries(pairs))$(id).value=v??'';
 const isCurrent=contractLookupCurrent(s.lookupAt);
 $('specVerified').checked=verifiedInstrumentAt(s);
 $('specVerified').disabled=s.platform==='hyperliquid' || Boolean(s.lookupAt);
 $('manualSpecConfirmation').hidden=$('specVerified').disabled || false;
 $('specSource').textContent=`${s.source||'Custom broker specification'} · Native order size: ${s.unit} · ${s.symbol}. Price input is independent.`;
 const reference=$('contractReference');
 const url=s.sourceUrl??specificationSources[s.platform];
 reference.hidden=!url;
 if(url) reference.href=url;
}
function cancelSpecLookup(){
 specRequest?.abort();
 specRequest=null;
}
async function lookupSpec(){
 const instrument=selectedInstrument();
 cancelSpecLookup();
 const request=new AbortController();
 specRequest=request;
 $('lookupSpec').disabled=true;
 const status=$('lookupStatus');
 status.hidden=false;
 status.textContent='Loading published order rules…';
 refresh();
 try {
  const rules=await fetchContractSpec(instrument,{signal:request.signal});
  if(request.signal.aborted) return;
  Object.assign(instrument,rules,{lookupAt:Date.now(),verified:true});
  instrument.verification={at:instrument.lookupAt,snapshot:instrumentRiskSnapshot(instrument)};
  renderSpec(instrument);
  status.textContent='Published rules loaded. Quote conversion and costs are separate estimates.';
  save();
 } catch {
  if(!request.signal.aborted) status.textContent='Broker lookup unavailable. The desk is using existing specs.';
 } finally {
  if(specRequest===request){
   specRequest=null;
   $('lookupSpec').disabled=false;
   refresh();
  }
 }
}
function setStopLabel(){
 const mode=$('stopMode').value;
 $('stopLabel').textContent=({price:'Structural stop price',points:'Stop distance (price points)',ticks:'Stop distance (ticks)',pips:'Stop distance (pips)'})[mode]??'Structural stop price';
 const includeStop=$('useStop').checked;
 const budgetStop=includeStop && mode==='budget';
 const automaticStop=exitInputs().stopMode==='auto';
 $('stopModeField').hidden=!includeStop;
 $('assumedMoveField').hidden=!automaticStop;
 $('scenarioHelp').hidden=!automaticStop;
 $('manualStopField').hidden=!includeStop || budgetStop;
 $('plannedQuantityField').hidden=!budgetStop;
 $('budgetStopNote').hidden=!budgetStop;
 $('manualStopNote').hidden=!includeStop || budgetStop;
}
function updateTargetMode(){
 const includeTarget=$('useTarget').checked;
 const automaticTarget=exitInputs().targetMode==='auto';
 const budgetTarget=exitInputs().targetMode==='budget';
 $('autoTargetNote').hidden=!automaticTarget;
 $('targetModeField').hidden=!includeTarget;
 $('rrField').hidden=!includeTarget;
 $('rrLabel').textContent=budgetTarget?'Target risk-budget multiple':exitInputs().stopMode==='auto'?'Target automatic-stop multiple':'Target stop-distance multiple';
 $('budgetTargetNote').hidden=!budgetTarget;
}
function updateQuoteControl(){
 const instrument=selectedInstrument();
 const supported=supportsCurrentPrice(instrument);
 const isMnq=instrument.id==='f-mnq';
 $('currentPrice').hidden=!supported;
 $('currentPrice').disabled=false;
 $('mnqQuoteSource').hidden=!isMnq;
 $('quoteStatus').textContent=$('entry').value
  ? 'Using your entered price.'
  : supported?'The desk will load the last available public price.'
  : isMnq?'Use the last price for your MNQ contract month. CME quotes are delayed.'
  : 'No public feed for this instrument. Enter your broker price.';
}
function cancelQuote(){
 quoteRequest?.abort();
 quoteRequest=null;
}
function maybeFetchEntry(){
 if($('entry').value==='' && supportsCurrentPrice(selectedInstrument()) && !quoteRequest) void fetchEntry();
}
function describeQuote({source,time,lastKnown}){
 const timestamp=Number.isFinite(time)?new Date(time).toLocaleString():'';
 return [source,lastKnown?'last known price':'public quote',timestamp].filter(Boolean).join(' · ');
}
async function fetchEntry(){
 cancelQuote();
 const request=new AbortController();
 quoteRequest=request;
 $('currentPrice').disabled=true;
 $('quoteStatus').textContent='Fetching the last available public price…';
 refresh();
 try {
  const quote=await getCurrentPrice(selectedInstrument(),{signal:request.signal});
  if (request.signal.aborted) return;
  entryQuote=quote;
  $('entry').value=quote.price;
  $('quoteStatus').textContent=describeQuote(quote);
 } catch {
  if (!request.signal.aborted) {
   const previous=entryQuote?describeQuote({...entryQuote,lastKnown:true}):'Using your entered price.';
   $('quoteStatus').textContent=$('entry').value?'Quote refresh unavailable. '+previous:'Public price unavailable. Enter your broker price.';
  }
 } finally {
  if (quoteRequest===request){
   quoteRequest=null;
   $('currentPrice').disabled=false;
   refresh();
  }
 }
}
function setMode(mode){
 state.mode=mode;
 for(const key of Object.keys(MODES)){
  const b=$('mode-'+key);b.classList.toggle('active',key===mode);b.setAttribute('aria-pressed',String(key===mode));
 }
 $('lotteryNotice').hidden=!MODES[mode].level;
 const fraction=state.modeFractions[mode];
 $('riskPercent').value=Number.isFinite(fraction)?Number((fraction*100).toFixed(4)):'';
 for(const key of Object.keys(MODES))$(key+'Percent').textContent=pct(state.modeFractions[key]);
 save();refresh();
}
function exitInputs(){
 return resolveExitInputs({
  useStop:$('useStop').checked,useTarget:$('useTarget').checked,
  stopMode:$('stopMode').value,stopInput:inputNumber('stopInput'),plannedQuantity:inputNumber('plannedQuantity'),
  assumedMovePercent:inputNumber('assumedMove'),targetMode:$('targetMode').value,rr:inputNumber('rr'),
 });
}
function params(fraction=state.modeFractions[state.mode],now=Date.now(),mode=state.mode){
 return {account:selectedAccount(),instrument:selectedInstrument(),side:state.side,entry:quoteRequest||specRequest?NaN:inputNumber('entry'),...exitInputs(),slippageTicks:inputNumber('slippageTicks'),spreadTicks:inputNumber('spreadTicks'),feePerUnit:inputNumber('feePerUnit'),stressExtraTicks:inputNumber('stressTicks'),riskFraction:fraction,now,enforceSetupCap:true,paperOnly:mode==='lotteryMid'||mode==='lottery'};
}
function renderSummary(r){
 const a=selectedAccount(),h=getHeadroom(a);
 $('kEquity').textContent=usd(Number(a.equity));$('kRoom').textContent=h?usd(h.raw):'—';
 $('kBudget').textContent=usd(r?.budget);
 $('budgetAccount').textContent=a.name;
 $('kBuffer').textContent=r?.risk===undefined?'—':usd(r.reservePostStop);
 $('floorText').textContent=h?`${usd(h.usable)} usable`:'—';
 $('floorFill').style.width=h&&h.raw>0?`${Math.min(100,Math.max(0,(r?.budget??0)/h.raw*100))}%`:'0%';
}
function formatExitPrice(price){
 const [coefficient,exponent='0']=String(selectedInstrument().tickSize).split('e');
 const precision=Math.max(0,(coefficient.split('.')[1]?.length??0)-Number(exponent));
 return fmt(price,Math.max(10,Math.min(20,precision)));
}
function renderExitPrice(field,button,price){
 $(field).textContent=formatExitPrice(price);
 $(button).disabled=!Number.isFinite(price) || price<=0;
}
async function copyExitPrice(field,label){
 if(!executionCopyAllowed(currentResult,{pending:Boolean(specRequest||quoteRequest)}))return;
 const price=$(field).textContent;
 $('copyLevelStatus').hidden=false;
 try {
  await navigator.clipboard.writeText(price.replaceAll(',',''));
  $('copyLevelStatus').textContent=label+' copied.';
 } catch {
  $('copyLevelStatus').textContent='Clipboard unavailable. Select and copy the price directly.';
 }
}
function renderTicket(r){
 const good=r&&r.status!=='BLOCKED'&&Number.isFinite(r.quantity),s=selectedInstrument();
 const pending=Boolean(specRequest||quoteRequest);
 const ready=executionCopyAllowed(r,{pending});
 const tickSource=s.lookupAt?(contractLookupCurrent(s.lookupAt)?'Broker':'Last broker lookup'):s.sourceUrl?'Exchange':'Profile';
 $('appliedTickSize').textContent=specRequest?'Loading…':Number(s.tickSize)>0?`${formatExitPrice(s.tickSize)} · ${tickSource}`:'—';
 const hasMinimum=Number.isFinite(r.minimumUnitRisk);
 $('minimumTradeRiskRow').hidden=!hasMinimum;
 $('minimumTradeRisk').textContent=hasMinimum?`${usd(r.minimumUnitRisk)} / ${usd(r.budget)} budget`:'—';
 $('statusChip').className='state-chip '+(pending?'':r?.status==='CALCULATED'?'calculated':r?.status==='BLOCKED'?'blocked':'');
 $('statusChip').textContent=specRequest?'LOADING SPECS':quoteRequest?'QUOTING':good&&r.planOnly?'PLAN ONLY':r?.status??'PENDING';
 $('quantity').textContent=pending?'—':good?fmt(r.quantity,10):'NO TRADE';
 setNumericCopyValue($('quantity'), ready ? fmt(r.quantity,10) : null,{until:ready?r.copyUntil:null});
 $('quantityUnit').textContent=s.unit??'';
 $('estimatedCosts').textContent=good?usd(r.roundTripCosts):'—';
 $('allocationUsed').textContent=good?usd(Math.max(0,r.budget-r.risk)):'—';
 const exits=exitInputs();
 const entry=inputNumber('entry'), stop=inputNumber('stopInput');
 const previewWidth=Number.isFinite(r.stopDistance)?r.stopDistance:
  (exits.stopMode==='price'&&entry>0&&stop>0&&entry!==stop)?Math.abs(entry-stop):null;
 const basic=[Number.isFinite(r.budget)?usd(r.budget)+' risk budget per idea':'Set valid account equity, floor and reserve',
  previewWidth!==null?fmt(previewWidth,6)+' points to stop':null].filter(Boolean);
 const next=!pending&&r.status==='BLOCKED'?r.errors?.[0]:!pending&&exits.stopMode==='price'&&!(stop>0)?'Enter the structural stop for distance.':null;
 $('ticketEarly').textContent=basic.join(' · ')+(next?' · Next: '+next:'');
 const fixedSize=exits.stopMode==='budget';
 $('stopPriceLabel').textContent=exits.stopMode==='auto'?'Suggested stop-loss':'Stop-loss price';
 $('targetPriceLabel').textContent=exits.targetMode==='auto'?'Suggested take-profit':'Take-profit price';
 $('notional').textContent=good?usd(r.notionalUSD):'—';
 $('quantityCaption').textContent=fixedSize?'PLANNED SIZE · NATIVE PLATFORM UNITS':'MAX POSITION SIZE · NATIVE PLATFORM UNITS';
 $('quantityHint').textContent=good?`${s.symbol} · ${state.side.toUpperCase()} · ${fixedSize?'fixed planned quantity':'estimated maximum native quantity'}${r.contestCapApplied?' · contest cap applied':''}`:'Risk budget, platform minimum or setup validation prevents sizing.';
 $('actualRisk').textContent=good?'−'+usd(r.risk):'—';
 $('targetProfit').textContent=good?usd(r.expectedReward):'—';
 $('effectiveRR').textContent=good&&Number.isFinite(r.rrNet)?`1 : ${fmt(r.rrNet,2)}`:'—';
 renderExitPrice('stopPrice','copyStopPrice',r.stop);
 renderExitPrice('targetPrice','copyTargetPrice',r.target);
 $('stopWidth').textContent=Number.isFinite(r.stopDistance)?`${fmt(r.stopDistance,6)} pts · ${fmt(r.stopTicks,2)} ticks`:'—';
 $('stressRisk').textContent=good?'−'+usd(r.stressRisk):'—';
 $('statusMessage').className='status-message '+(pending?'':r?.status==='BLOCKED'?'blocked':r?.status==='CALCULATED'?'verified':'');
 $('statusMessage').textContent=specRequest?'Loading published tick size and order rules…':quoteRequest?'Fetching public price before sizing…':r?.status==='BLOCKED'?'BLOCKED — '+(r.errors[0]||'One or more hard risk checks failed.') :r?.planOnly?'PLAN ONLY · '+(ADVENT_PLAN_ONLY_MESSAGES[r.contestGate]??'Paper scenario, not an executable ticket.'):r?.status==='VERIFY'?'VERIFY BEFORE USE — numbers are illustrative; check the account rules and any unverified contract assumptions.':'SIZED — values include entered execution costs. This is not broker permission to execute.';
 $('warningList').replaceChildren(...(r?.warnings||[]).map(message=>{const el=document.createElement('div');el.className='warning-item';el.textContent=message;return el;}));
 if(!pending && r?.errors?.length>1)for(const message of r.errors.slice(1)){const el=document.createElement('div');el.className='warning-item';el.textContent=message;$('warningList').append(el);}
 $('copyBtn').disabled=!ready;
 $('copyStopPrice').disabled ||= !ready;
 $('copyTargetPrice').disabled ||= !ready;
}
function renderModes(now){
 const body=$('modeTable');body.replaceChildren();
 for(const mode of Object.keys(MODES)){
  const fraction=state.modeFractions[mode],r=sizePosition(params(fraction,now,mode));
  const tr=document.createElement('tr');if(mode===state.mode)tr.className='row-highlight';
  const label=r.status==='BLOCKED'?'NO SIZE':r.planOnly?'PLAN ONLY':r.status==='VERIFY'?'VERIFY':'SIZED';
  const style=r.status==='BLOCKED'?'bad-text':r.status==='CALCULATED'?'good-text':'';
  tr.innerHTML=`<td>${escapeHTML(MODES[mode].label)}</td><td>${escapeHTML(usd(r.budget))}</td><td>${escapeHTML(fmt(r.quantity,10))}</td><td>${escapeHTML(r.risk===undefined?'—':'−'+usd(r.risk))}</td><td>${escapeHTML(fmt(r.stop,10))}</td><td>${escapeHTML(fmt(r.target,10))}</td><td class="${style}">${label}</td>`;
  body.append(tr);
 }
}
function renderUnits(r){
 const s=selectedInstrument(),point=s.pointValueQuote*s.quoteToUSD,tick=point*s.tickSize;
 $('unitPoint').textContent=point>0?`${usd(point)} / 1.0 point`:'NEEDS SPEC';
 $('unitTick').textContent=tick>0?`${usd(tick)} per tick of ${fmt(s.tickSize,6)} · 1 ${s.unit==='lots'?'lot':s.unit==='contracts'?'contract':'unit'}`:'Missing broker multiplier or FX conversion.';
 const items=[['Order unit',s.unit],['Minimum order',fmt(s.minQuantity,6)+' '+s.unit],['Increment',fmt(s.quantityStep,6)+' '+s.unit]];
 if(s.pipSize)items.push(['Pip value / 1 unit',point>0?usd(point*s.pipSize):'Add quote→USD conversion']);
 if(r?.quantity)items.push(['Modeled exposure per point',usd(r.quantity*point)]);
 const sibling=state.instruments.filter(o=>o.id!==s.id&&o.reference===s.reference&&o.pointValueQuote*o.quoteToUSD>0).slice(0,2);
 for(const other of sibling){
  const eq=r?.quantity?r.quantity*point/(other.pointValueQuote*other.quoteToUSD):0;
  items.push([`P&L equivalent in ${other.symbol}`,r?.quantity?`${fmt(eq,5)} ${other.unit}*`:'—']);
 }
 $('unitBridge').replaceChildren(...items.map(([k,v])=>{const el=document.createElement('div');el.className='unit-item';const label=document.createElement('span');label.textContent=k;const strong=document.createElement('b');strong.textContent=v;el.append(label,strong);return el;}));
}
function renderDailyRemaining(){
 const account=selectedAccount(),field=$('dailyRemaining');
 const auto=account.noDailyLimit || account.dailyRemaining==null || account.dailyRemaining==='';
 const available=getHeadroom(account)?.usable;
 field.value=auto?(Number.isFinite(available)?available.toFixed(2):''):account.dailyRemaining;
 $('dailyRemainingBasis').textContent=auto
  ? (account.noDailyLimit ? 'Auto from equity minus floor and reserve.' : 'Auto from equity minus floor and reserve. Enter a separate daily allowance if one applies.')
  : 'Using the entered daily allowance alongside the account drawdown limit. Clear to return to auto.';
}
function refresh(){
 const now=Date.now();
 setStopLabel();updateTargetMode();
 if(document.activeElement!==$('dailyRemaining')) renderDailyRemaining();
 const inputs=params(state.modeFractions[state.mode],now);
 const r=sizePosition(inputs);currentResult=r;
 renderContest(getContestStatus(PHIDIAS_ADVENT_2026.id,now),now);
 renderSummary(r);renderTicket(r);renderModes(now);renderUnits(r);
 quickSize.render({...inputs,specPending:Boolean(specRequest)},state.mode);
 window.dispatchEvent(new CustomEvent('riskdesk:instrument-changed',{detail:{instrument:inputs.instrument,pending:Boolean(specRequest)}}));
}
function updateAccount(event){
 const account=selectedAccount();
 for(const key of ['equity','reserve']) account[key]=inputNumber(key);
 account.committedRisk=optionalNumber('committedRisk');
 account.floor=isPhidiasContest()?getAccountFloor(account):inputNumber('floor');
 account.maxQuantity=optionalNumber('maxQuantity');
 account.maxMiniQuantity=optionalNumber('maxMiniQuantity');
 account.maxMicroQuantity=optionalNumber('maxMicroQuantity');
 if(event.target.id==='dailyRemaining') account.dailyRemaining=optionalNumber('dailyRemaining');
 account.noDailyLimit=$('noDailyLimit').checked;
 account.verified=event.target.id==='accountVerified'&&$('accountVerified').checked;
 if(account.verified)account.verification={at:Date.now(),snapshot:accountRiskSnapshot(account),costs:executionCostSnapshot(params())};
 else {delete account.verification;$('accountVerified').checked=false;}
 $('dailyRemaining').disabled=account.noDailyLimit;
 save();refresh();
}
function invalidateAccountCheck(){
 const account=selectedAccount();account.verified=false;delete account.verification;$('accountVerified').checked=false;
}
function updateCommission(){
 invalidateAccountCheck();
 const account=selectedAccount(),instrument=selectedInstrument();
 account.commissions??={};
 account.commissions[instrument.id]=$('feePerUnit').value;
 renderAccountReferences();save();refresh();
}
function updateSpec(event){
 const s=selectedInstrument();
 const fields={tickSize:'tickSize',pointValue:'pointValueQuote',conversion:'quoteToUSD',pipSize:'pipSize',qtyStep:'quantityStep',minQty:'minQuantity',minNotional:'minNotionalQuote'};
 const field=event.target.id;
 const conversionOnly=field==='conversion';
 if(!conversionOnly) {
  cancelSpecLookup();
  $('lookupSpec').disabled=false;
  $('lookupStatus').hidden=true;
 }
 s[fields[field]]=optionalNumber(field);
 delete s.verification;
 if(!conversionOnly){
  s.verified=false;
  delete s.lookupAt;
  delete s.sourceUrl;
  s.source='User-edited contract specification';
 }
 $('specVerified').checked=Boolean(s.verified && (contractLookupCurrent(s.lookupAt)));
 $('specVerified').disabled=s.platform==='hyperliquid' || Boolean(s.lookupAt);
 $('manualSpecConfirmation').hidden=$('specVerified').disabled;
 $('specSource').textContent=`${s.source} · ${s.symbol}`;
 save();refresh();
}
function switchStopMode(){
 const prev=lastStopMode,next=$('stopMode').value,s=selectedInstrument(),entry=inputNumber('entry'),current=inputNumber('stopInput');
 if(next!=='budget' && prev!==next && Number.isFinite(current)&&Number.isFinite(entry)&&current>0){
  const dist=prev==='price'?Math.abs(entry-current):current*(prev==='points'?1:prev==='ticks'?s.tickSize:s.pipSize||0);
  const nextVal=next==='price'?entry+(state.side==='long'?-1:1)*dist:dist/(next==='points'?1:next==='ticks'?s.tickSize:s.pipSize||NaN);
  $('stopInput').value=Number.isFinite(nextVal)?Number(nextVal.toPrecision(12)):'';
 }
 if (next!=='budget') lastStopMode=next;
 setStopLabel();refresh();
}
function openAccountPanel(fromAccount){
 const panel=$('newAccountPanel');
 const current=selectedAccount();
 panel.hidden=false;
 $('newAccountPlatform').value=current.platform;
 $('newAccountStage').value=fromAccount?nextStage[current.stage]:'personal';
 $('newAccountName').value=fromAccount?`${current.name.replace(/\s*[—·]\s*(Evaluation|Simulated funded|Sim Funded|Live Funded|example|setup required).*$/i,'')} · ${ACCOUNT_STAGES[nextStage[current.stage]]}`:'';
 $('newAccountName').focus();
}
function init(){
 $('newAccountStage').replaceChildren(...Object.entries(ACCOUNT_STAGES).map(([id,label])=>new Option(label,id)));
 const entryUrl=new URL(window.location.href);
 const linkedAccount=state.accounts.find(account=>account.id===entryUrl.searchParams.get('account'));
 const linkedInstrument=state.instruments.find(instrument=>instrument.id===entryUrl.searchParams.get('instrument'));
 if(linkedAccount){
  state.accountId=linkedAccount.id;
  entryUrl.searchParams.delete('account');
 }
 if(linkedInstrument){
  state.instrumentId=linkedInstrument.id;
  entryUrl.searchParams.delete('instrument');
 }
 if(linkedAccount||linkedInstrument) window.history.replaceState(window.history.state,'',entryUrl);
 fillAccounts();fillInstruments(Boolean(linkedAccount&&!linkedInstrument));syncAccountFields();syncSpecFields();setMode(state.mode||'normal');
 $('accountSelect').addEventListener('change',()=>selectAccount($('accountSelect').value));
 const launch=PHIDIAS_ADVENT_PLATFORM_LAUNCH;
 $('contestLaunchTimes').textContent=`First-session activation: Rithmic / DeepChart ${contestDateTime.format(new Date(launch.earlyAt))}; NinjaTrader / Tradovate ${contestDateTime.format(new Date(launch.lateAt))}.`;
 $('contestLaunchSource').href=launch.sourceUrl;
 $('contestPlatform').addEventListener('change',()=>{
  if(!isPhidiasContest()) return;
  selectedAccount().adventPlatform=$('contestPlatform').value;
  save();refresh();
 });
 $('selectContestAccount').addEventListener('click',()=>{
  selectAccount(PHIDIAS_ADVENT_2026.id);
  $('accountSelect').focus();
 });
 $('instrumentSelect').addEventListener('change',()=>selectInstrument($('instrumentSelect').value));
 for(const mode of Object.keys(MODES))$('mode-'+mode).addEventListener('click',()=>setMode(mode));
 for(const k of ['equity','floor','reserve','committedRisk','dailyRemaining','maxQuantity','maxMiniQuantity','maxMicroQuantity'])$(k).addEventListener('input',updateAccount);
 $('accountVerified').addEventListener('change',updateAccount);
 $('noDailyLimit').addEventListener('change',updateAccount);
 $('dailyRemaining').addEventListener('focus',()=>{
  if(selectedAccount().dailyRemaining==null) $('dailyRemaining').select();
 });
 $('dailyRemaining').addEventListener('blur',renderDailyRemaining);
 $('riskPercent').addEventListener('input',()=>{const v=inputNumber('riskPercent');state.modeFractions[state.mode]=v/100;for(const key of Object.keys(MODES))$(key+'Percent').textContent=pct(state.modeFractions[key]);save();refresh();});
 for(const side of ['long','short'])$(side+'Btn').addEventListener('click',()=>{state.side=side;for(const k of ['long','short']){$(k+'Btn').classList.toggle('active',side===k);$(k+'Btn').setAttribute('aria-pressed',String(side===k));}save();refresh();});
 for(const id of ['useStop','useTarget','stopMode','targetMode']){
  $(id).addEventListener('change',()=>{
   if(id==='stopMode') switchStopMode();
   maybeFetchEntry();refresh();
  });
 }
 $('currentPrice').addEventListener('click',fetchEntry);
 $('entry').addEventListener('input',()=>{
  cancelQuote();entryQuote=null;
  updateQuoteControl();refresh();
 });
 $('entry').addEventListener('change',()=>{
  if($('entry').value==='') maybeFetchEntry();
  refresh();
 });
 for(const id of ['stopInput','plannedQuantity','rr'])$(id).addEventListener('change',()=>{
  maybeFetchEntry();refresh();
 });
 $('stopInput').addEventListener('input',refresh);
 for(const id of ['assumedMove','plannedQuantity','rr','stressTicks'])$(id).addEventListener('input',refresh);
 for(const id of ['slippageTicks','spreadTicks'])$(id).addEventListener('input',()=>{invalidateAccountCheck();save();refresh();});
 $('feePerUnit').addEventListener('input',updateCommission);
 $('applyPublishedFee').addEventListener('click',()=>{
  const {publishedFee}=accountReferences(selectedAccount(),selectedInstrument());
  if(publishedFee===undefined) return;
  $('feePerUnit').value=publishedFee;
  updateCommission();
 });
 for(const id of ['tickSize','pointValue','conversion','pipSize','qtyStep','minQty','minNotional'])$(id).addEventListener('input',updateSpec);
 $('lookupSpec').addEventListener('click',lookupSpec);
 $('specVerified').addEventListener('change',()=>{const s=selectedInstrument();s.verified=$('specVerified').checked;if(s.verified)s.verification={at:Date.now(),snapshot:instrumentRiskSnapshot(s)};else delete s.verification;save();refresh();});
 $('addAccountBtn').addEventListener('click',()=>{
  if($('newAccountPanel').hidden) openAccountPanel(false);
  else $('newAccountPanel').hidden=true;
 });
 $('createFundedBtn').addEventListener('click',()=>openAccountPanel(true));
 $('saveAccountBtn').addEventListener('click',()=>{
  const name=$('newAccountName').value.trim();if(!name){$('newAccountName').focus();return;}
  const platform = $('newAccountPlatform').value;
  const id = 'account-' + Date.now();
  const stage=$('newAccountStage').value;
  const newAccount = { id, name, platform, stage, reserve: 0, dailyRemaining: null, maxQuantity: null, verified: false };
  state.accounts.push(newAccount);state.accountId=id;
  fillAccounts();fillInstruments(true);syncAccountFields();syncSpecFields();$('newAccountPanel').hidden=true;$('newAccountName').value='';save();refresh();
 });
 $('addInstrumentBtn').addEventListener('click',()=>{$('newInstrumentPanel').hidden=!$('newInstrumentPanel').hidden;});
 $('saveInstrumentBtn').addEventListener('click',()=>{
  const symbol=$('newInstrumentSymbol').value.trim().toUpperCase().replace(/[^A-Z0-9._-]/g,'').slice(0,24),name=$('newInstrumentName').value.trim();
  if(!symbol||!name){(!symbol?$('newInstrumentSymbol'):$('newInstrumentName')).focus();return;}
  const id='instrument-'+Date.now(),s={...clone(selectedInstrument()),id,symbol,name,verified:false,source:'Custom instrument — verify contract size, min step and currency conversion'};
  delete s.lookupAt;
  delete s.sourceUrl;
  state.instruments.push(s);state.instrumentId=id;fillInstruments();syncSpecFields();$('newInstrumentPanel').hidden=true;save();refresh();
 });
 $('copyStopPrice').addEventListener('click',()=>copyExitPrice('stopPrice','Stop-loss'));
 $('copyTargetPrice').addEventListener('click',()=>copyExitPrice('targetPrice','Take-profit'));
 $('copyBtn').addEventListener('click',async()=>{
  if(isPhidiasContest()) refresh();
  const r=currentResult;if(!executionCopyAllowed(r,{pending:Boolean(specRequest||quoteRequest)}))return;
  const a=selectedAccount(),s=selectedInstrument();
  const plan=`CHICKEN MAN — RISK DESK\nACCOUNT: ${a.name}\nINSTRUMENT: ${s.symbol}\nSIDE: ${state.side.toUpperCase()}\nMODE: ${MODES[state.mode].label} (${pct(state.modeFractions[state.mode])} of usable drawdown)\nEQUITY: ${usd(a.equity)} | FLOOR: ${usd(getAccountFloor(a))} | RISK BUDGET: ${usd(r.budget)}\nENTRY: ${fmt(r.entry,10)}\nSTOP: ${fmt(r.stop,10)} (${r.stopMode==='auto'?'suggested':r.stopMode==='budget'?'drawdown budget':'manual'}) | TARGET: ${fmt(r.target,10)} (${r.targetMode==='auto'?'suggested':r.targetMode==='budget'?'drawdown budget':'stop distance'})\nORDER QUANTITY: ${fmt(r.quantity,10)} ${s.unit}\nMODELED LOSS: ${usd(r.risk)} | TARGET NET: ${usd(r.expectedReward)} | STRESS LOSS: ${usd(r.stressRisk)}\nModeled remaining floor buffer: ${usd(r.reservePostStop)}\nExecution estimates included. Not broker authorization. Stops may slip. Live rules must be checked.`;
  try{await navigator.clipboard.writeText(plan);$('copyBtn').textContent='Copied ✓';setTimeout(()=>{$('copyBtn').innerHTML='Copy position plan <span>↗</span>';},1800);}catch{const old=$('copyBtn').textContent;$('copyBtn').textContent='Clipboard unavailable — use HTTPS';setTimeout(()=>{$('copyBtn').textContent=old;},1800);}
 });
 $('resetBtn').addEventListener('click',()=>{if(!window.confirm('Reset saved accounts and instrument settings to examples?'))return;localStorage.removeItem(STORAGE_KEY);document.dispatchEvent(new Event('riskdesk:demo-reset'));window.location.reload();});
 for(const key of ['long','short']){$(key+'Btn').classList.toggle('active',state.side===key);$(key+'Btn').setAttribute('aria-pressed',String(state.side===key));}
 refresh();
 window.setInterval(()=>{
  const now=Date.now();
  const contest=getContestStatus(PHIDIAS_ADVENT_2026.id,now);
  if(currentResult?.copyVerified && now>=currentResult.copyUntil){refresh();return;}
   if(contestStatusKey(contest,now)===displayedContestStatus) return;
  if(isPhidiasContest()) refresh();
  else renderContest(contest,now);
 },1000);
}
window.addEventListener('riskdesk:request-instrument',()=>window.dispatchEvent(new CustomEvent('riskdesk:instrument-changed',{detail:{instrument:selectedInstrument(),pending:Boolean(specRequest)}})));
if(!state.quickSize || typeof state.quickSize!=='object' || Array.isArray(state.quickSize)) state.quickSize={};
const quickSize=createQuickSize({
 settings:state.quickSize,
 save,
 selectAccount:id=>selectAccount(id,false),
 selectInstrument,
 selectMode:setMode,
});
init();

window.addEventListener('riskdesk:request-account-limits',()=>window.dispatchEvent(new CustomEvent('riskdesk:account-limits',{
 detail:state.accounts.filter(account=>Number(account.equity)>0 && getHeadroom(account) && !account.contestId && account.stage!=='contest')
  .map(account=>({id:account.id,name:account.name,stage:account.stage,platform:account.platform,
   equity:Number(account.equity),room:getHeadroom(account).raw,reserve:account.reserve,committed:account.committedRisk,
   daily:account.noDailyLimit ? null:account.dailyRemaining,maxQuantity:account.maxQuantity,
   maxMiniQuantity:account.maxMiniQuantity,maxMicroQuantity:account.maxMicroQuantity}))
})));
