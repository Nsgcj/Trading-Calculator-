import {savedProfiles} from '../one-setup.mjs';
import {accountRoom,profileSpecs,quickCampaignSize,reviewTTL,campaignProfileQuantityCap} from './profiles.mjs';
import {planCampaign,planBatch,campaignBudget} from './model.mjs';
import {checkActualFill,projectFills,rankNextCandidates} from './fills.mjs';
const by=id=>document.getElementById(id);
const form=by('campaign'), read=by('readout'), record=by('record'), saved=by('saved');
const mode=by('planMode'), zonePanel=by('zonePanel'), zoneGrid=by('zoneRows'), modeNote=by('modeNote');
const timeframes=['1m','3m','5m','10m','15m','30m','45m','1H','2H','3H'];
const utc='Example: 2026-12-18T14:35:00Z or 2026-12-18T09:35:00-05:00';
const schemas=[
 ['Campaign and verification',[
 ['id','Campaign ID (venue, symbol, account alias and idea)','text',null,'Use the same ID for all adds in this idea. No account numbers.'],
 ['side','Direction','select',['long','short']],
 ['swingScale','Swing scale-in rule: 2% of verified usable drawdown maximum per first entry or add','checkbox'],
 ['parentTF','Higher setup timeframe','select',['1H','2H','3H','4H','6H','8H','12H','1D','1W'],null,'4H'],
 ['reviewTime','Current review time','text',null,utc],
 ['cutoffTime','Plan cutoff (optional)','text',null,utc],['cutoffSource','Approved cutoff source or manual reason (if set)','text'],
 ['parentActive','Original higher-timeframe setup still active','checkbox'],
 ['verifiedPlan','I verified the levels, execution specs, round-trip costs and current campaign risk','checkbox'],
 ['localFailed','Local setup already failed','checkbox']]],
 ['One remaining risk budget',[
 ['usableDrawdown','Usable drawdown before campaign charges ($)','number',null,'Use remaining account-to-floor room before charging the same losses/reserves below; subtract unrelated commitments. Do not add unrealized gains or reuse any room.'],
 ['capPct','Setup cap (% of usable drawdown; max 15)','number',null,'Existing starting guide: 10–12%; 15% absolute ceiling.','10'],
 ['manualCap','Smaller manual dollar cap (optional)','number'],
 ['realizedLoss','Cumulative realized losses ($)','number',null,'Add loss amounts from closed legs. Do not subtract realized gains.','0'],
 ['openRisk','Open legs: total modeled loss to their stops ($)','number',null,'Exclude fills recorded below. Include expected fees and slippage.','0'],
 ['workingRisk','Working or reserved legs: modeled loss if filled ($)','number',null,'Exclude candidates already reserved on this page. Include expected fees and slippage.','0']]],
 ['Fresh entry trigger',[
 ['localTF','Lower setup timeframe','select',timeframes],
 ['triggerTF','Separate trigger timeframe','select',['1m','3m','5m','10m','15m','30m','45m','1H','2H','3H','4H','6H','8H','12H','1D','1W']],
 ['triggerPlaybook','Approved swing playbook for owning-timeframe trigger (if applicable)','text'],
 ['ownerTriggerApproved','The named approved swing playbook allows this owning-timeframe closed trigger','checkbox'],
 ['eventId','Trigger event ID','text',null,'Give the same underlying move the same ID even if 5m and 15m both flag it.'],
 ['triggerFrom','Trigger candle opens','text',null,utc],['triggerTime','Trigger candle closes','text',null,utc],
 ['freshTrigger','Separate close-based trigger confirmed; no unconfirmed add','checkbox'],
 ['priorLog','Other already allocated triggers (optional)','textarea',null,'One per line: event ID | open ISO timestamp | close ISO timestamp. IDs reserved on this open page are included; retain earlier IDs in your own log.']]],
 ['Prices and limits',[
 ['idea','Candidate label (e.g., FVG or order block)','text'],['entry','One entry price for this add','number'],
 ['localEdge','Lower setup close-based invalidation','number'],['localStop','Hard stop for the local partial','number'],
 ['localTarget','Nearby structural partial target','number'],['setupAtr','Last closed ATR from the lower setup timeframe (optional)','number',null,'Context only. Do not use ATR from the entry trigger chart.'],
 ['localMultiple','Local ATR multiplier candidate (optional)','number'],
 ['parentLow','Higher-timeframe zone low','number'],['parentHigh','Higher-timeframe zone high','number'],['parentEdge','Original higher-timeframe close-based invalidation','number'],['parentStop','Hard stop for the higher-timeframe runner','number'],['parentTarget','Next verified higher-timeframe structural objective','number'],
 ['parentAtr','Last closed ATR from higher setup timeframe (optional)','number'],
 ['parentMultiple','Runner ATR multiplier candidate (optional)','number',null,'ATR candidates are research references. They do not override verified structure or sizing.'],
 ['originalLocalStop','Predeclared local hard stop (required with open/working exposure)','number'],['originalRunnerStop','Predeclared runner hard stop (required with open/working exposure)','number'],
 ['partialPct','Desired local partial share (%)','number',null,'Choose a split; no validated default. The actual split rounds to size increments.'],
 ['tick','Native price tick','number'],['qtyStep','Native quantity step (1 for whole futures contracts)','number'],['minQty','Minimum executable quantity per part (1 for whole futures contracts)','number'],
 ['pointUsd','USD per price point per unit','number'],['unitCosts','Round-trip fees + slippage per unit ($)','number'],
 ['sizeLimit','Verified remaining quantity ceiling (all batch candidates combined)','number',null,'Use the venue limit after subtracting other open, working and reserved quantities.']]]];
function control([id,label,type,options,hint,dflt]){
 const wrap=document.createElement('label'); wrap.className=type==='checkbox'?'check':'field';
 const node=document.createElement(type==='select'?'select':type==='textarea'?'textarea':'input');node.name=id;node.id=id;
 if(type==='select'){
  const blank=document.createElement('option');blank.value='';blank.textContent='Choose';node.append(blank);
  for(const x of options){const o=document.createElement('option');o.value=x;o.textContent=x;node.append(o);}
 } else if(type!=='textarea'){node.type=type;if(type==='number'){node.step='any';node.inputMode='decimal';}}
 if(dflt!==undefined)node.value=dflt;
 if(type==='checkbox'){wrap.append(node,document.createTextNode(label));}
 else {const span=document.createElement('span');span.textContent=label;wrap.append(span,node);}
 if(hint){const s=document.createElement('small');s.textContent=hint;wrap.append(s);}
 return wrap;
}
const sequentialFields=new Set(['localFailed','triggerTF','eventId','triggerFrom','triggerTime','freshTrigger','triggerPlaybook','ownerTriggerApproved','idea','entry','localEdge','localStop','localTarget','setupAtr','localMultiple']);
const sequentialBlocks=[];
for(const [name,fields] of schemas){
 const fs=document.createElement('fieldset'),legend=document.createElement('legend'), grid=document.createElement('div');
 legend.textContent=name;grid.className='grid';for(const field of fields){const cell=control(field);if(sequentialFields.has(field[0]))sequentialBlocks.push(cell);grid.append(cell);}fs.append(legend,grid);by('steps').append(fs);
}
const zoneFields=[
 ['label','Candidate label','text',null,'Example: first 15m FVG'],
 ['type','Zone type','select',['FVG','OB','Liquidity','Other']],
 ['sourceTF','Source timeframe','select',timeframes,'Blank uses the shared lower setup timeframe.'],
 ['low','Exact zone low','number'],
 ['high','Exact zone high','number',null,'Use equal bounds only for a liquidity point.'],
 ['entry','Exact planned fill','number'],
 ['weight','Relative risk weight','number',null,'Default 1; 0 skips the row.','1'],
 ['localEdge','Local close invalidation','number'],
 ['localStop','Local hard stop','number'],
 ['localTarget','Nearby structural partial target','number'],
 ['setupAtr','Last closed source ATR (optional)','number'],
];
const draftByZone=new Map();
let rowsCount=0, staged=null;
const fi=(i,key)=>'batch-'+i+'-'+key;
function rowData(){
 return Array.from({length:rowsCount},(_,i)=>Object.fromEntries(zoneFields.map(([key])=>[key,by(fi(i,key)).value])));
}
function setRows(){
 rowData().forEach((row,i)=>draftByZone.set(i,row));
 const raw=Number(by('zoneCount').value);
 rowsCount=Number.isInteger(raw)&&raw>=1&&raw<=12?raw:0;
 zoneGrid.replaceChildren();
 for(let i=0;i<rowsCount;i++){
  const fs=document.createElement('fieldset'),legend=document.createElement('legend'),grid=document.createElement('div');
  legend.textContent='Candidate '+(i+1);grid.className='grid';
  grid.append(...zoneFields.map(([key,...rest])=>control([fi(i,key),...rest.slice(0,4),draftByZone.get(i)?.[key]??rest[4]])));
  fs.append(legend,grid);zoneGrid.append(fs);
 }
}
function showMode(){
 const batch=mode.value==='batch';
 zonePanel.hidden=!batch;sequentialBlocks.forEach(x=>x.hidden=batch);
 by('calculate').textContent=batch?'Preview allocation':'Verify trigger & calculate';
 by('clearStage').hidden=batch||!staged;
 modeNote.textContent=batch?'All sizes are estimates. No trigger or risk reserved until you verify one in Confirm & reserve mode.':staged?
  'Reviewing a batch candidate. Its assigned dollars and maximum quantity stay locked; only smaller live limits can reduce them.':'Use a fresh independently confirmed trigger before reserving a candidate.';
}
by('zoneCount').addEventListener('input',setRows);setRows();
const pageHistory=new Map();
const actualBooks=new Map();
const historyKey=id=>id.trim().toLowerCase();
const stored=id=>pageHistory.get(historyKey(id))||[];
function manual(raw) {return raw.split('\n').map(x=>x.trim()).filter(Boolean).map(x=>{const [id,from,time,...extra]=x.split('|').map(v=>v.trim());return extra.length?{}:{id,from,time};});}
const fmt=x=>new Intl.NumberFormat('en-US',{maximumSignificantDigits:13}).format(x);
const usd=x=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(x);
const line=(container,label,value)=>{const p=document.createElement('p'),b=document.createElement('b');b.textContent=label+' ';p.append(b,document.createTextNode(value));container.append(p);};
let pending=null;
function inputData(forFill=false){
 const data=Object.fromEntries(new FormData(form));for(const el of form.querySelectorAll('input[type=checkbox]'))data[el.id]=el.checked;
 if(!forFill&&mode.value!=='batch'&&!data.idea?.trim())return {error:'Name the candidate entry before calculating.'};
 if(!data.id?.trim())return {error:'Enter a campaign ID before calculating.'};
 const profileError=profileBlock(data);if(profileError)return {error:profileError};
 if(profileType.value){
  const a=getProfiles().accounts.find(x=>x.id===profileAccount.value);
  if(a&&!forFill){const cap=campaignProfileQuantityCap(a,selectedSpec,data.sizeLimit);if(cap.error)return {error:cap.error};data.sizeLimit=cap.sizeLimit;}
  const daily=Number(a?.dailyRemaining);
  if(!a?.noDailyLimit&&a?.dailyRemaining!=null&&a.dailyRemaining!==''&&Number.isFinite(daily)&&daily>=0){
   // Daily loss room is a separate guard, not the denominator for the 2% cap.
   const prior=campaignBudget({...data,previousTriggers:stored(data.id)});
   if(!prior.state)data.manualCap=Math.min(prior.cap,daily+prior.committed);
  }
 }
 const previous=stored(data.id);if(!Array.isArray(previous))return {error:'The saved trigger history could not be read. Check the entered trigger history before using this planner.'};
 const book=actualBooks.get(historyKey(data.id));
 const base=campaignBudget({...data,previousTriggers:previous,ledgerPolicy:book?.policy,ledgerDrawBasis:book?.drawBasis});
 const ledger=projectFills(previous,book?.fills??[],book?.cap??null,base.perEntryMax);
 if(book?.fills?.some(r=>r.side!==data.side))ledger.problems.push('Recorded fills are in the original campaign direction. Use a different campaign ID for a different idea.');
 return {...data,ledger,actualOpenRisk:ledger.actualOpenRisk,ledgerCap:ledger.baseCap??undefined,ledgerPolicy:book?.policy,ledgerDrawBasis:book?.drawBasis,
  fillBookHold:ledger.problems.length>0,actualOnlyRunner:!!book?.fills.length&&book.fills.every(row=>row.legs.local.qty===0),
  protectedActualRunnerStop:book?.fills.reduce((stop,row)=>row.legs.runner.qty>0?(stop==null?row.legs.runner.stop:data.side==='long'?Math.max(stop,row.legs.runner.stop):Math.min(stop,row.legs.runner.stop)):stop,null),
  previousTriggers:[...ledger.rows,...manual(data.priorLog||'')]};
}
const lockNames=['id','side','parentTF','parentLow','parentHigh','parentEdge','parentStop','parentTarget','localTF','entry','localEdge','localStop','localTarget','tick','qtyStep','minQty','pointUsd','unitCosts','partialPct'];
function stageRow(data,row,i) {
 const source=rowData()[i];
 for(const key of ['entry','localEdge','localStop','localTarget','setupAtr'])by(key).value=String(source[key]??'');
 by('idea').value=row.label;
 by('localTF').value=row.timeframe;
 by('localMultiple').value='';
 for(const key of ['eventId','triggerFrom','triggerTime','triggerTF'])by(key).value='';
 by('freshTrigger').checked=false;
 by('triggerPlaybook').value='';by('ownerTriggerApproved').checked=false;
 by('localFailed').checked=false;
 staged={zoneLow:row.low,zoneHigh:row.high,swingScale:by('swingScale').checked,allowance:row.allowance,qtyCap:row.qtyCap,used:false,lock:Object.fromEntries(lockNames.map(k=>[k,by(k).value]))};
 mode.value='confirmed';showMode();record.hidden=true;pending=null;
 read.replaceChildren('Candidate loaded. Enter its fresh, separate trigger before calculating a reserve.');
 by('eventId').focus();
}
function renderBatch(data){
 const out=data.error?{state:'WAIT',reason:data.error}:planBatch(data,rowData());
 pending=null;record.hidden=true;read.replaceChildren();line(read,out.state+' ·',out.reason);
 if(out.budget){const b=out.budget;line(read,'Campaign cap',usd(b.cap)+' · New risk room '+usd(b.room));if(b.perEntryMax!==null)line(read,'Swing maximum per entry',usd(b.perEntryMax)+' (2% of '+usd(b.drawBasis)+' usable drawdown)');line(read,'Already charged',usd(b.realized)+' realized loss / '+usd(b.open)+' open / '+usd(b.working)+' working / '+usd(b.planned)+' reserved');}
 if(out.state!=='PREVIEW')return out;
 renderActual(data,out);
 line(read,'New zones',usd(out.newRisk)+' modeled stop loss if all newly planned legs fill, including '+usd(out.newFees)+' fees and slippage');
 line(read,'All-fill exposure',usd(out.allFillStops)+' open, working, reserved and newly planned stop risk. With realized losses: '+usd(out.capCharge)+' of '+usd(out.budget.cap)+' campaign cap.');
 line(read,'Unused room stays unassigned',usd(out.unusedAssignedRisk+out.unassignedRoom)+' after sizing; no silent transfer to other rows.');
 const cards=document.createElement('div');cards.className='result-grid';read.append(cards);
 for (const row of out.rows) {
  const card=document.createElement('section');cards.append(card);
  line(card,row.label,'#'+(row.i+1)+' · '+row.type.toUpperCase()+' · '+(row.timeframe||'source timeframe needed'));
  if([row.low,row.high,row.entry].every(Number.isFinite))line(card,'Zone / fill',fmt(row.low)+'–'+fmt(row.high)+' / '+fmt(row.entry)+(Number.isFinite(row.width)?' · width '+fmt(row.width):''));
  const levels=[['Parent invalidation',row.distances.invalidation],['Local hard stop',row.distances.localStop],['Parent hard stop',row.distances.parentStop]];
  for (const [name,d] of levels)if(Number.isFinite(d))line(card,'Distance to '+name,fmt(d)+' points');
  line(card,'Hard stops', (Number.isFinite(row.localStop)?fmt(row.localStop):'Not entered')+' local / '+(Number.isFinite(row.parentStop)?fmt(row.parentStop):'Not entered')+' runner');
  line(card,'Assigned risk',usd(row.allowance)+' · Modeled loss '+usd(row.risk));
  line(card,'Legal quantity',fmt(row.qty)+' total · '+fmt(row.localQty)+' partial / '+fmt(row.runnerQty)+' runner');
  if(row.overlapWith.length)line(card,'Overlapping zone',row.overlapWith.join(', ')+' · Do not count the same confirmation twice.');
  line(card,row.state,row.reason);
  if(row.state==='PREVIEW'){
   const btn=document.createElement('button');btn.type='button';btn.textContent='Verify trigger for this candidate';btn.addEventListener('click',()=>stageRow(data,row,row.i));card.append(btn);
  }
 }
 return out;
}
function render(data){
 if(mode.value==='batch')return renderBatch(data);
 if(!data.error&&staged&&(staged.used||staged.swingScale!==by('swingScale').checked||lockNames.some(k=>by(k).value!==staged.lock[k])))data={error:staged.used?
  'This batch candidate was reserved. Return to batch to preview another candidate.':'A staged price, timeframe or sizing input changed. Return to batch and re-preview before reserving.'};
 const out=data.error?{state:'WAIT',reason:data.error}:planCampaign(data,staged); pending=out.state==='PLAN'?data:null; record.hidden=!pending;
 read.replaceChildren();line(read,out.state+' ·',out.reason);
 if(out.budget){const q=out.budget;line(read,'Campaign cap',usd(q.cap)+' · Remaining '+usd(q.room));if(q.perEntryMax!==null)line(read,'Swing maximum per entry',usd(q.perEntryMax)+' (2% of '+usd(q.drawBasis)+' usable drawdown)');line(read,'Already charged',usd(q.realized)+' realized loss / '+usd(q.open)+' open / '+usd(q.working)+' working / '+usd(q.planned)+' reserved on this page');}
 for(const row of data.previousTriggers??[])if(Number.isFinite(row.reserve))line(read,'Reserved candidate',row.label+' @ '+fmt(row.entry)+' · '+usd(row.reserve)+' modeled risk if filled');
 renderActual(data);
 if(!pending)return out;
 const cols=document.createElement('div');cols.className='result-grid';read.append(cols);
 for(const [title,part] of [['Local partial',out.local],[out.parentTF+' runner',out.runner]]){
  const card=document.createElement('div');line(card,title,fmt(part.qty)+' units');line(card,'Close invalidation',fmt(part.edge));line(card,'Hard stop',fmt(part.stop));line(card,'Target',fmt(part.target));line(card,'Modeled risk',usd(part.risk));cols.append(card);
 }
 line(read,'This candidate’s combined modeled risk',usd(out.totalRisk));
 line(read,'Total if this and all reserved candidates fill',usd(out.riskIfBoth));
 line(read,'Actual split',fmt(out.actualLocalPct)+'% local / '+fmt(out.actualRunnerPct)+'% runner');
 line(read,'Plan cutoff',out.cutoff?out.cutoff.time+' · '+out.cutoff.source:'Not defined');
 line(read,'Local target hit, runner stopped',fmt(out.firstOnlyR)+'R after modeled costs');
 line(read,'Both targets hit',fmt(out.bothTargetsR)+'R after modeled costs');
 for(const leg of [out.atr,out.parentAtr])if(leg){
  line(read,leg.frame+' ATR context',fmt(leg.targetDistanceAtr)+' ATR from entry to the verified structural target');
  if(leg.candidate!==null)line(read,leg.frame+' ATR candidate (planning only)',leg.candidate>0?fmt(leg.candidate):'Not a positive price');
 }
 return out;
}
form.addEventListener('input',()=>{pending=null;record.hidden=true;read.replaceChildren('Inputs changed. Recalculate before using the plan.');if(by('actualReadout').textContent)by('actualReadout').replaceChildren('Inputs changed. Recalculate to refresh the post-fill view.');});
mode.addEventListener('change',()=>{showMode();pending=null;record.hidden=true;read.replaceChildren('Choose your next calculation.');});
by('clearStage').addEventListener('click',()=>{staged=null;showMode();pending=null;record.hidden=true;read.replaceChildren('Batch guard cleared. Enter a new independently confirmed plan.');});
showMode();
form.addEventListener('submit',e=>{e.preventDefault();saved.textContent='';render(inputData());read.focus();});
record.addEventListener('click',()=>{
 const data=inputData();if(!pending)return;
 const out=render(data);if(out.state!=='PLAN')return;
 try{
  const key=historyKey(data.id), rows=stored(data.id); if(!rows)throw Error();
  if(staged)staged.used=true;
  rows.push({id:data.eventId,from:data.triggerFrom,time:data.triggerTime,reserve:out.totalRisk,zoneLow:staged?.zoneLow,zoneHigh:staged?.zoneHigh,allowance:Math.min(staged?.allowance??out.totalRisk,out.budget.perEntryMax??Infinity),cap:out.budget.cap,drawBasis:out.budget.drawBasis,policy:out.budget.policy,parts:{local:out.local,runner:out.runner},pointUsd:Number(data.pointUsd),
   tick:Number(data.tick),step:Number(data.qtyStep),unitCosts:Number(data.unitCosts),parentTarget:out.runner.target,expiresAt:out.expiresAt,parentStop:out.runner.stop,parentLow:Number(data.parentLow),parentHigh:Number(data.parentHigh),parentTF:out.parentTF,side:data.side,label:data.idea,entry:Number(data.entry)});pageHistory.set(key,rows);
  saved.textContent='Candidate and risk reserved on this page only. It is not a fill. Plan the next entry under the same campaign ID to include its shared risk; don’t also count this page reserve in the manual working field.';
  render(inputData());refreshFillSources();pending=null;record.hidden=true;
 }catch{saved.textContent='Could not reserve this trigger. Do not reuse it; record it in the manual trigger log before planning again.';}
});

// Manual post-fill ledger. This panel is outside the planning form and never submits anywhere.
const actualPanel=by('actualFields'), actualRead=by('actualReadout'), actualStatus=by('actualStatus');
const actualFields=[
 ['haveEntered','Have you entered? Show actual fill details','checkbox'],
 ['actualReserve','Matching reservation (optional)','select',[]],
 ['actualSource','Original source zone or candidate label','text'],
 ['actualFillId','Unique actual fill ID or personal log reference','text'],
 ['actualPrice','Exact actual fill price','number'],
 ['actualTime','Actual fill timestamp with offset','text',null,utc],
 ['actualLocal','Actual local-part quantity (0 if none)','number',null,null,'0'],
 ['actualRunner','Actual runner quantity (1 for a whole-contract runner)','number',null,null,'0'],
 ['actualLocalStop','Verified original local hard stop (required if local filled)','number'],
 ['actualRunnerStop','Verified original runner hard stop (required if runner filled)','number'],
 ['actualCost','Modeled round-trip fees and slippage per filled unit ($)','number'],
 ['actualWorking','Unfilled remainder of matching reservation is still working?','select',['yes','no'], 'A canceled or fully filled remainder releases its unused modeled risk. This does not cancel any order.'],
 ['actualVerified','I checked the actual price, quantities, original hard stops and cost','checkbox'],
];
const gate=control(actualFields[0]);by('actualGate').append(gate);
for(const item of actualFields.slice(1))actualPanel.append(control(item));
by('haveEntered').addEventListener('change',()=>{actualPanel.hidden=!by('haveEntered').checked;by('recordActual').hidden=actualPanel.hidden;refreshFillSources();});
function refreshFillSources(){
 const id=by('id').value, options=by('actualReserve'), prev=options.value;
 options.replaceChildren();
 const base=document.createElement('option');base.value='';base.textContent='No reservation / manually entered';options.append(base);
 for(const row of stored(id)){
  const o=document.createElement('option');o.value=row.id;o.textContent=row.label+' · '+fmt(row.entry);options.append(o);
 }
 if(stored(id).some(r=>r.id===prev))options.value=prev;
}
by('actualReserve').addEventListener('change',()=>{
 const r=stored(by('id').value).find(q=>q.id===by('actualReserve').value);
 if(!r)return;
 by('actualSource').value=r.label;
 by('actualLocalStop').value=r.parts?.local?.stop??'';
 by('actualRunnerStop').value=r.parts?.runner?.stop??'';
 by('actualCost').value=r.unitCosts??'';
});
by('id').addEventListener('input',()=>{refreshFillSources();actualRead.replaceChildren();actualStatus.textContent='';});
function renderActual(data,batch=null){
 actualRead.replaceChildren(); if(data.error||!data.ledger)return;
 const b=campaignBudget(data);if(b.state)return;
 if(!(data.ledger.actualQty>0))return;
 const l=data.ledger, sign=data.side==='long'?1:-1, r=p=>Number(p)>0?fmt(sign*(l.actualAvg-Number(p)))+' points':'Not entered';
 line(actualRead,'Actual weighted-average entry',fmt(l.actualAvg)+' · '+fmt(l.actualQty)+' locally recorded open units');
 line(actualRead,'Remaining campaign headroom',usd(b.room)+' · '+usd(b.cap)+' cap; '+usd(b.committed)+' modeled total charged');
 line(actualRead,'Cost-inclusive risk',usd(b.actualOpen)+' filled on this page / '+usd(b.externalOpen)+' other open / '+usd(b.planned)+' still reserved / '+usd(b.working)+' other working / '+usd(b.realized)+' cumulative realized losses');
 line(actualRead,'Average distance to parent close invalidation',r(data.parentEdge));line(actualRead,'Average distance to parent hard stop',r(data.parentStop));
 for(const p of l.problems)line(actualRead,'No increases',p);
 if(b.committed>b.cap)line(actualRead,'No increases','Actual modeled charges exceed the campaign cap. A better average does not refund risk.');
 const ranked=rankNextCandidates({input:data,ledger:l,budget:b,batchRows:batch?.rows??[]});
 line(actualRead,ranked.best?'Best-priced confirmed candidate':'Confirmed candidates',ranked.best?ranked.best.label+' · '+ranked.reason:ranked.reason);
 if(ranked.bestWatch)line(actualRead,'Best-priced watch (unconfirmed; no add)',ranked.bestWatch.label+' @ '+fmt(ranked.bestWatch.entry)+' · Only if a separate approved trigger confirms.');
 for(const row of ranked.rows) {
  const card=document.createElement('section');actualRead.append(card);
  line(card,row.label,row.status+(Number.isFinite(row.entry)?' at '+fmt(row.entry):''));
  if(Number.isFinite(row.after)){line(card,'Average if filled',fmt(row.before)+' → '+fmt(row.after));line(card,'Open / all committed risk if filled',usd(row.modeledOpen)+' / '+usd(row.sharedRisk));}
  if(Number.isFinite(row.incrementalR))line(card,'Incremental cost-aware R to the same higher target',fmt(row.incrementalR)+'R · '+usd(row.incrementalRisk)+' at its stop');
 }
}
by('recordActual').addEventListener('click',()=>{
 const data=inputData(true);
 if(data.error){actualStatus.textContent=data.error;return;}
 const budget=campaignBudget(data);
 if(budget.state||budget.policyMismatch){actualStatus.textContent=budget.reason??'Use this campaign’s original risk policy before recording another fill.';return;}
 const key=historyKey(data.id), book=actualBooks.get(key)??{cap:budget.cap,drawBasis:budget.drawBasis,policy:budget.policy,fills:[]};
 const reservation=stored(data.id).find(r=>r.id===by('actualReserve').value);
 const value=id=>by(id).value;
 const hit=checkActualFill({fillId:value('actualFillId'),source:value('actualSource'),price:value('actualPrice'),time:value('actualTime'),localQty:value('actualLocal'),runnerQty:value('actualRunner'),localStop:value('actualLocalStop'),
  runnerStop:value('actualRunnerStop'),cost:value('actualCost'),working:value('actualWorking'),verified:by('actualVerified').checked},data,reservation,book.fills);
 if(hit.state!=='RECORDED'){actualStatus.textContent=hit.reason;return;}
 book.cap=Math.min(book.cap,budget.cap);book.drawBasis=Math.min(book.drawBasis,budget.drawBasis);book.fills.push(hit.fill);actualBooks.set(key,book);
 actualStatus.textContent='Actual fill recorded on this page. Matching planned risk was replaced, not added again. Refreshing clears these records.';
 pending=null;record.hidden=true;read.replaceChildren('Actual entry changed the campaign risk. Recalculate planned candidates.');
 by('actualFillId').value='';by('actualVerified').checked=false;
 renderActual(inputData(true));
});

const review=by('reviewTime');review.value=new Date().toISOString();

// Profiles only copy snapshots from the existing Risk Desk storage; this page writes no account or fill data.
const profileType=by('profileType'), profileAccount=by('profileAccount'), profileInstrument=by('profileInstrument');
const profileVerify=by('profileVerified');
let verifiedAt=NaN,selectedSpec=null;
const bindings=new Map();
const getProfiles=()=>{try{return savedProfiles(globalThis.localStorage);}catch{return savedProfiles(null);}};
function selectChoices(el,items,label) {
 el.replaceChildren(new Option(label,''),...items.map(i=>new Option(i.name??i.symbol,i.id)));
}
function modeOf(a) {
 return a.stage==='personal'||a.stage==='live'?'personal':a.platform==='futures'?'prop':
  ['vest','hyperliquid','perp-custom','binance-linear','bybit-linear'].includes(a.platform)?'perp':null;
}
function clearProfileVerification(){
 verifiedAt=NaN;profileVerify.checked=false;by('verifiedPlan').checked=false;
 by('profileResult').textContent='';record.hidden=true;pending=null;
}
function refreshProfileSpecs(){
 const data=getProfiles(), a=data.accounts.find(x=>x.id===profileAccount.value);
 const specs=data.instruments.filter(x=>a?x.platform===a.platform:profileType.value==='prop'?x.platform==='futures':
  profileType.value==='perp'?['vest','hyperliquid','perp-custom','binance-linear','bybit-linear'].includes(x.platform):true);
 selectChoices(profileInstrument,specs,'Enter exact specs manually');
}
profileType.addEventListener('change',()=>{
 selectChoices(profileAccount,getProfiles().accounts.filter(a=>!a.contestId&&modeOf(a)===profileType.value),'Manual on this page');
 profileAccount.dispatchEvent(new Event('change'));
});
profileAccount.addEventListener('change',()=>{
 clearProfileVerification();selectedSpec=null;
 for(const k of ['usableDrawdown','tick','qtyStep','minQty','pointUsd','sizeLimit','unitCosts'])by(k).value='';
 const a=getProfiles().accounts.find(x=>x.id===profileAccount.value),room=accountRoom(a);
 if(Number.isFinite(room))by('usableDrawdown').value=room;
 by('profileNote').textContent=Number.isFinite(room)?'Copied a saved snapshot, not a live balance. Check it now; enter unrelated commitments and the actual venue ceiling separately.':'No verified saved balance. Enter current usable drawdown and limits manually.';
 refreshProfileSpecs();
});
profileInstrument.addEventListener('change',()=>{
 clearProfileVerification();
 selectedSpec=getProfiles().instruments.find(x=>x.id===profileInstrument.value)??null;
 const spec=profileSpecs(selectedSpec);
 for(const k of ['tick','qtyStep','minQty','pointUsd','sizeLimit','unitCosts'])by(k).value=spec?.[k]??'';
 if(!spec)by('profileNote').textContent='No current verified specs for this symbol. Enter and verify the exact native specs manually.';
});
profileVerify.addEventListener('change',()=>{verifiedAt=profileVerify.checked?Date.now():NaN;});
form.addEventListener('input',e=>{
 if(['usableDrawdown','tick','qtyStep','minQty','pointUsd','unitCosts','sizeLimit','id','profileSymbol'].includes(e.target.id))clearProfileVerification();
});
function profileBlock(data){
 const key=historyKey(data.id), hasRecords=stored(data.id).length>0||actualBooks.has(key);
 if(!profileType.value)return hasRecords&&bindings.has(key)?'Select this campaign’s original account and execution instrument.':null;
 if(!profileInstrument.value&&!by('profileSymbol').value.trim())return 'Enter the exact execution symbol for manual specs.';
 if(!Number.isFinite(verifiedAt)||Date.now()-verifiedAt>=reviewTTL||selectedSpec?.lookupAt&&Date.now()-selectedSpec.lookupAt>=86400000)return 'Reverify current usable drawdown and exact venue specs.';
 const fingerprint=JSON.stringify([profileType.value,profileAccount.value,profileInstrument.value||by('profileSymbol').value.trim().toUpperCase(),
  data.tick,data.qtyStep,data.minQty,data.pointUsd]);
 if(hasRecords&&bindings.get(key)!==fingerprint)return 'This campaign ID has already been used with another account or contract. Use a different ID.';
 if(!data.error)bindings.set(key,fingerprint);
 return null;
}
by('profilePreview').addEventListener('click',()=>{
 const data=inputData(true);
 const result=by('profileResult');
 if(data.error){result.textContent=data.error;return;}
 if(!profileType.value){result.textContent='Select an account type first.';return;}
 const block=profileBlock(data);
 if(block){result.textContent=block;return;}
 const cap=campaignProfileQuantityCap(getProfiles().accounts.find(a=>a.id===profileAccount.value),selectedSpec,data.sizeLimit);
 if(cap.error){result.textContent=cap.error;return;}
 const out=quickCampaignSize({...data,sizeLimit:cap.sizeLimit},{entry:by('profileEntry').value,edge:by('profileEdge').value,
  stop:by('profileStop').value,verifiedAt,platform:profileType.value==='prop'?'futures':selectedSpec?.platform,
  minNotional:Number(selectedSpec?.minNotionalQuote)*Number(selectedSpec?.quoteToUSD)});
 result.textContent=(out.perEntry==null?'':'2% ceiling '+usd(out.perEntry)+' · available for this entry '+usd(out.budget)+' · ')+
  (out.reason??(fmt(out.qty)+(out.qty===1&&profileType.value==='prop'?' whole contract; can be planned as a full runner, no fractional split':' native units')+' · modeled loss '+usd(out.loss)+' · planning only; no reservation.'));
});
profileType.dispatchEvent(new Event('change'));
