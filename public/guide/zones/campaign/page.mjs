import {planCampaign} from './model.mjs';
const by=id=>document.getElementById(id);
const form=by('campaign'), read=by('readout'), record=by('record'), saved=by('saved');
const timeframes=['1m','3m','5m','10m','15m','30m','45m','1H','2H','3H'];
const utc='Example: 2026-12-18T14:35:00Z or 2026-12-18T09:35:00-05:00';
const schemas=[
 ['Campaign and verification',[
 ['id','Campaign ID (venue, symbol, account alias and idea)','text',null,'Use the same ID for all adds in this idea. No account numbers.'],
 ['side','Direction','select',['long','short']],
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
 ['openRisk','Open legs: total modeled loss to their stops ($)','number',null,'Include expected fees and slippage.','0'],
 ['workingRisk','Working or reserved legs: modeled loss if filled ($)','number',null,'Exclude candidates already reserved on this page. Include expected fees and slippage.','0']]],
 ['Fresh entry trigger',[
 ['localTF','Lower setup timeframe','select',timeframes],
 ['triggerTF','Separate trigger timeframe','select',timeframes],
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
 ['sizeLimit','Verified maximum quantity for this additional entry','number']]]];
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
for(const [name,fields] of schemas){
 const fs=document.createElement('fieldset'),legend=document.createElement('legend'), grid=document.createElement('div');
 legend.textContent=name;grid.className='grid';grid.append(...fields.map(control));fs.append(legend,grid);by('steps').append(fs);
}
const pageHistory=new Map();
const historyKey=id=>id.trim().toLowerCase();
const stored=id=>pageHistory.get(historyKey(id))||[];
function manual(raw) {return raw.split('\n').map(x=>x.trim()).filter(Boolean).map(x=>{const [id,from,time,...extra]=x.split('|').map(v=>v.trim());return extra.length?{}:{id,from,time};});}
const fmt=x=>new Intl.NumberFormat('en-US',{maximumSignificantDigits:13}).format(x);
const usd=x=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(x);
const line=(container,label,value)=>{const p=document.createElement('p'),b=document.createElement('b');b.textContent=label+' ';p.append(b,document.createTextNode(value));container.append(p);};
let pending=null;
function inputData(){
 const data=Object.fromEntries(new FormData(form));for(const el of form.querySelectorAll('input[type=checkbox]'))data[el.id]=el.checked;
 if(!data.idea?.trim())return {error:'Name the candidate entry before calculating.'};
 if(!data.id?.trim())return {error:'Enter a campaign ID before calculating.'};
 const previous=stored(data.id);if(!Array.isArray(previous))return {error:'The saved trigger history could not be read. Check the entered trigger history before using this planner.'};
 return {...data,previousTriggers:[...previous,...manual(data.priorLog||'')]};
}
function render(data){
 const out=data.error?{state:'WAIT',reason:data.error}:planCampaign(data); pending=out.state==='PLAN'?data:null; record.hidden=!pending;
 read.replaceChildren();line(read,out.state+' ·',out.reason);
 if(out.budget){const q=out.budget;line(read,'Campaign cap',usd(q.cap)+' · Remaining '+usd(q.room));line(read,'Already charged',usd(q.realized)+' realized loss / '+usd(q.open)+' open / '+usd(q.working)+' working / '+usd(q.planned)+' reserved on this page');}
 for(const row of data.previousTriggers??[])if(Number.isFinite(row.reserve))line(read,'Reserved candidate',row.label+' @ '+fmt(row.entry)+' · '+usd(row.reserve)+' modeled risk if filled');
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
form.addEventListener('input',()=>{if(pending){pending=null;record.hidden=true;read.replaceChildren('Inputs changed. Recalculate before using the plan.');}});
form.addEventListener('submit',e=>{e.preventDefault();saved.textContent='';render(inputData());read.focus();});
record.addEventListener('click',()=>{
 const data=inputData();if(!pending)return;
 const out=render(data);if(out.state!=='PLAN')return;
 try{
  const key=historyKey(data.id), rows=stored(data.id); if(!rows)throw Error();
  rows.push({id:data.eventId,from:data.triggerFrom,time:data.triggerTime,reserve:out.totalRisk,cap:out.budget.cap,parentStop:out.runner.stop,parentLow:Number(data.parentLow),parentHigh:Number(data.parentHigh),parentTF:out.parentTF,side:data.side,label:data.idea,entry:Number(data.entry)});pageHistory.set(key,rows);
  saved.textContent='Candidate and risk reserved on this page only. It is not a fill. Plan the next entry under the same campaign ID to include its shared risk; don’t also count this page reserve in the manual working field.';
  render(inputData());pending=null;record.hidden=true;
 }catch{saved.textContent='Could not reserve this trigger. Do not reuse it; record it in the manual trigger log before planning again.';}
});
const review=by('reviewTime');review.value=new Date().toISOString();
