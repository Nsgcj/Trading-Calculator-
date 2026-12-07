import {decisionCard} from './decision-card.mjs';
import {parseBlsCalendar} from './calendar.mjs';
import {assistantLabels, readSetup, applyApproved, nextSetupQuestion, selectReviewPlan, makeReviewPrompt, releaseOverlap} from './assistant.mjs';
import {assess, defaults, horizons, hydrate, modes, steps, storageKey} from './model.mjs';

const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let saved;
try { saved=localStorage.getItem(storageKey); } catch {}
const state=hydrate(saved);
const modeLabel={fundamental:'Fundamental',cm:'Chicken Man'};
const modeDesc={
 fundamental:'The default while you’re working without Chicken Man. Uses its own thesis, Volume Profile and setup-wide risk checklist.',
 cm:'Reference and planning mode. Exact P1–P8 rules are not reproduced here; if you cannot verify them, stay in WAIT. This guide does not unlock CM access.'
};
const stepNotes=[
 'Choose the account and trade style before planning a position.',
 'State why the asset might move, then record the structure and what would change your mind.',
 'A zone or sweep is a reference. Record proof, invalidation and a reachable first exit.',
 'Check the whole idea against effective loss headroom. If the smallest order won’t fit, stand aside.',
 'Use this checklist as a decision aid, not a signal or account authorization.'
];
const money=x=>x===null?'Not calculated':Number.isFinite(x)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(x):'Not calculated';
const number=x=>x===null?'Not calculated':Number.isFinite(x)?String(Number(x.toPrecision(9))):'Not calculated';
const field=(key,label,hint='',type='text',options=[],p=state.plans[state.mode])=>{
 const id='g-'+key, v=p[key], described=hint?' aria-describedby="'+id+'-hint"':'';
 const help=hint?'<small id="'+id+'-hint">'+esc(hint)+'</small>':'';
 if(type==='check')return '<label class="guide-check"><input id="'+id+'" name="'+key+'" type="checkbox"'+(v?' checked':'')+described+'><span>'+esc(label)+help+'</span></label>';
 const attrs=' id="'+id+'" name="'+key+'"'+described;
 let control;
 if(type==='select')control='<select'+attrs+'><option value="">Choose one</option>'+options.map(([key,txt])=>'<option value="'+esc(key)+'"'+(key===v?' selected':'')+'>'+esc(txt)+'</option>').join('')+'</select>';
 else if(type==='area')control='<textarea'+attrs+' rows="3" maxlength="1000">'+esc(v)+'</textarea>';
 else control='<input'+attrs+' type="'+type+'" value="'+esc(v)+'" '+(type==='number'?'step="any" inputmode="decimal"':'maxlength="150" autocomplete="off"')+'>';
 return '<div class="guide-field'+(type==='area'?' guide-wide':'')+'"><label for="'+id+'">'+esc(label)+'</label>'+control+help+'</div>';
};
const select=(k,l,o,h='')=>field(k,l,h,'select',o);
const area=(k,l,h)=>field(k,l,h,'area');
const num=(k,l,h)=>field(k,l,h,'number');
const check=(k,l,h)=>field(k,l,h,'check');
const sides=[['long','Long'],['short','Short']];
const biases=[['bullish','Bullish'],['bearish','Bearish'],['neutral','Neutral'],['conditional','Conditional / insufficient']];
const accountHints={
 prop:'Record static/trailing drawdown, current floor, daily limit, any news/overnight restrictions and flat deadline. Use current remaining headroom, not advertised account size.',
 perp:'Record the venue’s loss/liquidation and leverage rules, quantity units, funding and margin. Verify actual usable headroom independently of position margin.',
 live:'Record broker rules, margin/liquidation constraints and your own daily and total portfolio loss limits. For an unleveraged holding, enter your self-imposed loss limits.'
};
function section(p) {
 const cm=state.mode==='cm';
 if(p.step===0) return '<div class="guide-fields">'+
 select('account','Account type',[['prop','Prop'],['perp','Perp / perpetual'],['live','Live brokerage / cash']])+
 select('horizon','Trade style',[['scalp','Scalp'],['intraday','Intraday'],['swing','Swing'],['holding','Stock holding']])+
 '<div id="accountHint" class="guide-callout guide-wide"></div>'+
 num('remaining','Remaining total loss limit (USD)','Current equity minus active floor, or your verified remaining self-imposed loss limit.')+
 num('daily','Remaining daily loss limit (USD)','Use the tighter account or personal daily limit. If only your total limit applies, enter that same remaining amount.')+
 num('exposure','Other open risk not yet counted (USD)','Only include concurrent exposure not already accounted for in the two remaining limits.')+
 num('reserve','Additional safety reserve (USD)','Leave headroom for uncertain fills or changes not already included in per-unit trading costs.')+
 area('rules','Applicable rules','Loss calculation, restrictions, hours, account deadlines and margin/liquidation where applicable.')+
 field('ruleSource','Rules source / checked date','Example: firm dashboard, reviewed today. Do not enter credentials or account numbers.')+
 check('verified','I checked these restrictions and remaining limits.')+'</div>';
 if(p.step===1) return '<div class="guide-fields">'+
 field('symbol','Instrument and contract','Example: MNQ with its exact expiry, or BTC-USDT on the named venue.')+
 select('market','Asset class',[['index','Equity index futures'],['stocks','Stocks / ETFs'],['fx','FX'],['metals','Metals'],['crypto','Crypto'],['energy','Energy'],['other','Other']])+
 field('session','Session or review horizon','Record the time zone; for a holding, include the planned review date.')+
 select('bias','Research bias',biases)+
 '<div class="guide-callout guide-wide" id="marketHint"></div>'+
 area('why',cm?'Fundamental brief':'Why this asset, why now?',cm?'Global macro, calendar, intermarket, asset drivers, narrative, conditional bias. Timestamp your evidence.':'Name a verified catalyst or thesis, the time horizon, and a plausible alternative.')+
 area('invalidates','What would change the idea?','State a testable condition. This does not replace the hard price stop.')+
 area('structure',cm?'Blueprint: confirmed 1H+ structure':'Hourly structure and prior levels',cm?'Only Blueprint votes direction. Identify the governing swing and evidence.':'Map prior monthly, weekly and daily extremes, then define trend, balance or transition on 1H.')+
 (cm?select('direction','Blueprint vote',[...sides,['unclear','Unclear / no vote']])+select('conflict','Research vs. structure',[['aligned','Aligned'],['neutral','Neutral / no directional conflict'],['approved','Conflict; exact approved A+ exception verified'],['unresolved','Conflict not resolved']],'Even an approved exception cannot replace Blueprint direction.'):'')+'</div>';
 if(p.step===2) return '<div class="guide-fields">'+
 select('side','Planned direction',sides)+
 (cm?select('play','Approved play',Array.from({length:8},(_,i)=>['P'+(i+1),'P'+(i+1)]).concat([['N0','N0 · no play']]))+
 area('compass','Compass context (optional)','VWAP, value and day type describe the environment. No vote or veto.')+
 area('clock','Clock: session, range and news gate','Record the verified window, range completion, and event/flat deadlines. A first break or sweep is not proof.')+
 select('clockState','Clock decision',[['pass','Session and news gates verified'],['blocked','Gate blocked']])+
 select('playState','Exact play rules',[['pass','Approved trigger and cancellation rules verified'],['failed','Failed / no qualifying play']],'Leave blank if the current rulebook is unavailable.'):
 area('map','Volume Profile anchor and zone boundaries','Fix the profile start and end before entry. Record bounds for the selected zone; do not redraw after the fact.')+
 select('zone','Premarked entry zone',[['bull','Bull zone'],['bear','Bear zone'],['poc','POC zone']],'POC is a location, not a trade.')+
 select('proofFrame','Completed confirmation timeframe',[['30m','30 minutes'],['45m','45 minutes'],['60m','60 minutes']]))+
 area('trigger','Observed entry proof',cm?'Record the approved play proof. For an opening range, distinguish accepted break/retest from reclaim.':'Describe the completed reaction and follow-through/retest. A liquidity sweep or order block alone does not qualify.')+
 num('entry','First planned entry')+num('stop','Hard structural stop','Size from the stop; never move it to fit the account.')+
 num('target','First target','Use the first reachable opposing level, not the most optimistic outcome.')+
 num('target2','Second target / runner (optional)')+
 (!cm?num('entry2','Second entry (optional)','Preplanned only. It uses the same setup stop and the same risk budget.')+
 area('entry2Proof','Fresh proof needed for the second entry','Leave blank if using one leg. Do not add merely because price is cheaper.'):'')+
 area('exitPlan','Exit / management plan','Record partials, runner, time exit and conditions for canceling. Never convert an unplanned scalp into a swing.')+'</div>';
 if(p.step===3)return '<div class="guide-callout">Enter contract specs for the exact venue and instrument. The simple model below is for linear USD-valued exposure; it does not estimate margin or liquidation.</div><div class="guide-fields">'+
 num('ideaCap','Maximum loss for this entire idea (USD)')+
 num('realized','Realized loss already used by this idea (USD)','Enter 0 if none. This reduces the idea cap; account headroom uses your current remaining limits.')+
 num('pointValue','USD per 1.0 price move per order unit','MNQ example: $2 per point per contract. For other instruments, confirm the exact conversion, including quote currency.')+
 num('tickSize','Minimum price increment','MNQ example: 0.25 index points.')+
 num('min','Minimum order quantity')+num('lotStep','Quantity increment')+
 num('quantity','First entry quantity')+(!cm&&p.entry2!==''?num('quantity2','Second entry quantity'):'')+
 num('costPerUnit','Estimated round-trip cost per order unit (USD)','Include applicable fees, spread and expected slippage. Do not count the same cost twice.')+
 num('minReward','Minimum reward/risk at first target','Your predeclared rule, not a universal threshold. Review assumes all entered legs fill and exit at the first target.')+
 check('specVerified','I verified the instrument specs and confirmed linear USD risk applies.')+'</div>';
 const data=assess(p,state.mode);
 const row=(label,val)=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(val||'Not recorded')+'</dd></div>';
 return '<dl class="guide-summary">'+row('Guide',modeLabel[state.mode])+row('Account / style',[p.account,p.horizon].filter(Boolean).join(' / '))+
 row('Instrument / session',[p.symbol,p.session].filter(Boolean).join(' / '))+row('Idea',p.why)+row('Structure',p.structure)+
 row('Setup',cm?p.play:p.zone)+row('Entry proof',p.trigger)+row('Entry / stop / first target',[p.entry,p.stop,p.target].map(x=>x||'—').join(' / '))+
 row('Exit plan',p.exitPlan)+row('Usable loss headroom',money(data.headroom))+row('Estimated plan loss',money(data.risk))+'</dl>'+
 '<p class="guide-callout">Confirm the current rules, prices and specs again if anything changes. Use the Risk Calculator for a second sizing check. This guide never authorizes execution.</p>';
}

const marketHints={
 index:'Index futures: check rates, calendar, major earnings and breadth. Identify the exact contract.',
 stocks:'Stocks: check filings, earnings/guidance, sector and the next gap catalyst.',
 fx:'FX: compare base versus quote policy paths and relevant release risks.',
 metals:'Metals: check the dollar, real yields and the instrument’s own demand and supply.',
 crypto:'Crypto: check venue and contract type, flows, funding and key events.',
 energy:'Energy: check inventory, supply, calendar and contract expiry.',
 other:'Identify the scheduled event, primary source, and how it affects the asset and horizon.'
};
function save() {
 try { localStorage.setItem(storageKey,JSON.stringify(state)); }
 catch { $('modeNote').textContent=modeDesc[state.mode]+' This browser cannot save the draft.'; }
}
function feedback() {
 const p=state.plans[state.mode], r=assess(p,state.mode);
 const getNum=k=>p[k]!==''&&Number.isFinite(Number(p[k]))&&Number(p[k])>=0?Number(p[k]):null;
 const limits=['remaining','daily'].map(getNum).filter(v=>v!==null);
 const cap=getNum('ideaCap'), entry=getNum('entry'), hardStop=getNum('stop');
 const adjust=r.headroom===null&&limits.length?Math.max(0,Math.min(...limits)-(getNum('exposure')??0)-(getNum('reserve')??0)):null;
 const upper=r.headroom===null?(adjust!==null&&cap!==null?Math.min(adjust,cap):adjust??cap):null;
 const detail=[];
 if(r.headroom!==null)detail.push(money(r.headroom)+' account headroom');
 if(r.allowed!==null)detail.push(money(r.allowed)+' modeled setup cap incl. prior loss');
 if(upper!==null)detail.push('Up to '+money(upper)+' before unentered account or idea limits');
 if(entry>0&&hardStop>0&&entry!==hardStop)detail.push(number(Math.abs(entry-hardStop))+' points from first entry to stop');
 if(r.risk!==null)detail.push(money(r.risk)+' modeled loss incl. prior losses');
 const next=!limits.length?'Enter current total loss headroom.':p.remaining===''?'Enter the total loss limit.':p.daily===''?'Enter the daily limit (or same amount if none is tighter).':
 p.exposure===''?'Enter any uncounted open risk.':p.reserve===''?'Enter the safety reserve.':!entry?'Enter your first planned price.':!hardStop?'Enter the structural stop.':cap===null?'Enter the full idea cap.':null;
 $('guideRiskEarly').innerHTML='<strong>Risk as you go</strong>'+(detail.length?'<p>'+detail.map(esc).join(' · ')+'</p>':'')+
 (next?'<small>Next for the estimate: '+esc(next)+'</small>':'')+'<small>Planning only. This does not clear SOP, account, or venue checks.</small>';
 const hint=$('accountHint');
 if(hint)hint.textContent=[accountHints[p.account]??'Select an account type to see what to verify.',horizons[p.horizon]??''].join(' ').trim();
 if($('marketHint'))$('marketHint').textContent=marketHints[p.market]??'Choose an asset class for a research prompt.';
 const kinds=r.checks.map(list=>list.some(x=>x.hard)?'Blocked':list.length?'Open':'Checked');
 $('stepNav').querySelectorAll('button').forEach((el,i)=>{el.querySelector('small').textContent=i===4?'Summary':kinds[i];});
 const issues=p.step===4?r.issues:r.checks[p.step];
 const lead=p.step===4?r.status:issues.some(x=>x.hard)?'BLOCKED':issues.length?'CHECK BEFORE MOVING ON':'STEP CHECKED';
 const details=issues.length?'<ul>'+issues.map(x=>'<li>'+esc(x.text)+'</li>').join('')+'</ul>':'';
 const metrics=p.step>=3?'<div class="guide-metrics">'+[
  ['Account headroom',money(r.headroom)],['Usable setup cap¹',money(r.allowed)],['Loss incl. prior losses',money(r.risk)],
  ['Net reward at target¹',money(r.reward)],['Net reward/risk',r.rewardR===null?'Not calculated':number(r.rewardR)+'R'],
  ['First-leg ceiling',number(r.maxFirst)]
 ].map(([l,v])=>'<div><small>'+l+'</small><strong>'+esc(v)+'</strong></div>').join('')+'</div><small>¹ All planned legs assumed filled; the setup cap includes risk already realized on this idea. The ceiling is a math check, not a recommended order.</small>':'';
 $('stepFeedback').innerHTML='<strong class="guide-status" data-status="'+esc(lead)+'">'+esc(lead)+'</strong>'+details+metrics;
}
function render(focus=false){
 const p=state.plans[state.mode];
 document.documentElement.dataset.guideMode=state.mode;
 $('zoneGuideLink').hidden=state.mode!=='fundamental';
 $('fundamentalSopLink').hidden=state.mode!=='fundamental';
 $('modeButtons').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===state.mode)));
 $('modeNote').textContent=modeDesc[state.mode];
 $('stepNav').innerHTML=steps.map((label,i)=>'<button type="button" data-step="'+i+'"'+(i===p.step?' aria-current="step"':'')+'><span class="guide-step-number">0'+(i+1)+'</span><span>'+label+'<small></small></span></button>').join('');
 $('stepBody').innerHTML='<div class="guide-kicker">STEP 0'+(p.step+1)+' / 0'+steps.length+'</div><h2 id="stepHeading" tabindex="-1">'+steps[p.step]+'</h2><p class="guide-step-note">'+stepNotes[p.step]+'</p>'+section(p);
 $('stepActions').innerHTML=(p.step>0?'<button type="button" data-move="-1" class="guide-secondary">Back</button>':'<span></span>')+(p.step<4?'<button type="button" data-move="1" class="guide-primary">Next: '+steps[p.step+1]+' →</button>':'<a class="guide-primary" href="../#quick-size">Open Risk Calculator →</a>');
 feedback();
 if(focus){$('stepHeading').focus({preventScroll:true}); if(matchMedia('(max-width: 740px)').matches)$('stepHeading').scrollIntoView({block:'start'});}
}
function go(i){if(steps[i]){state.plans[state.mode].step=i;save();render(true);}}
$('modeButtons').addEventListener('click',e=>{
 const mode=e.target.closest('button')?.dataset.mode;
 if(modes.includes(mode)&&state.mode!==mode){state.mode=mode;save();resetAssistant();render();}
});
$('stepNav').addEventListener('click',e=>{const i=e.target.closest('button')?.dataset.step;if(i!==undefined)go(Number(i));});
$('stepActions').addEventListener('click',e=>{const d=e.target.closest('button')?.dataset.move;if(d)go(state.plans[state.mode].step+Number(d));});
$('guideForm').addEventListener('submit',e=>e.preventDefault());
$('guideForm').addEventListener('input',e=>{
 const key=e.target.name;
 if(!Object.hasOwn(defaults,key)||key==='step')return;
 const p=state.plans[state.mode];
 p[key]=e.target.type==='checkbox'?e.target.checked:e.target.value;
 const invalidate=(keys,field)=>{
  if(keys.includes(key)&&p[field]){p[field]=false;const control=$('g-'+field);if(control)control.checked=false;}
 };
 invalidate(['account','horizon','rules','ruleSource','remaining','daily','exposure','reserve'],'verified');
 invalidate(['pointValue','tickSize','lotStep','min','symbol','market'],'specVerified');
 if(key==='play'&&p.playState){p.playState='';$('g-playState').value='';}
 if(key==='clock'&&p.clockState){p.clockState='';$('g-clockState').value='';}
 if(key==='entry2'&&p.entry2===''){p.quantity2='';p.entry2Proof='';$('g-entry2Proof').value='';}
 save();feedback();showNext();
 if($('reviewSetup').open){refreshShares();invalidateReview();}
});

const label={...assistantLabels,verified:'Account rules confirmed',specVerified:'Instrument specs confirmed',clockState:'Clock gate status',playState:'Play verification',compass:'Compass context'};
let suggestions={}, generation=0;
const plan=()=>state.plans[state.mode];
function resetAssistant(){
 $('setupStory').value='';
 $('setupSuggestions').replaceChildren();
 $('setupNext').hidden=true;
 $('reviewSetup').open=false;
 $('reviewSetup').hidden=true;
 $('openReview').setAttribute('aria-expanded','false');
 $('setupShares').replaceChildren();
 $('checkCalendar').checked=false;
 $('calendarInputs').hidden=true;
 for(const id of ['tradeStart','tradeEnd','newsBefore','newsAfter','blsUpload'])$(id).value='';
 suggestions={};invalidateReview();
}
function invalidateReview(){
 generation++;
 $('copyReview').textContent='Copy for ChatGPT';
 $('reviewOut').replaceChildren();
 $('reviewCopyFallback').hidden=true;
 $('reviewPrompt').value='';
}
const button=(id,caption)=>'<button type="button" id="'+id+'" class="guide-secondary">'+caption+'</button>';
function showNext(){
 const q=nextSetupQuestion(plan(),state.mode);
 const shell=$('setupNext');
 if(shell.hidden)return;
 shell.innerHTML=q?'<strong>Next question</strong><br>'+esc(q.text)+'<div class="assist-buttons">'+button('jumpSetup','Open this field')+'</div>':
 '<strong>Every required field has an answer.</strong> Run Review my setup to check for contradictions and risk blocks.';
}
$('setupStory').addEventListener('input',()=>{suggestions={};$('setupSuggestions').replaceChildren();});
$('readSetup').addEventListener('click',()=>{
 const {patch,ambiguous}=readSetup($('setupStory').value,state.mode);
 suggestions=Object.fromEntries(Object.entries(patch).filter(([k,v])=>plan()[k]!==v));
 const entries=Object.entries(suggestions);
 const msg=ambiguous.length?'<p>Left ambiguous: '+ambiguous.map(k=>esc(label[k])).join(', ')+'. Open the field to confirm it yourself.</p>':'';
 $('setupSuggestions').innerHTML=(entries.length?'<h3>Suggested fields</h3><p>Check each suggestion you want to apply. Changes do not verify the account, instrument, or a Chicken Man gate.</p>'+
 entries.map(([k,v])=>'<label class="guide-check"><input type="checkbox" value="'+esc(k)+'"><span><strong>'+esc(label[k])+'</strong>: '+esc(v)+
 (plan()[k]?'<small>Replaces: '+esc(plan()[k])+'</small>':'')+'</span></label>').join('')+'<div class="assist-buttons">'+button('applySetup','Apply selected suggestions')+'</div>':
 '<p>No new unambiguous fields identified. You can use labels such as “entry”, “stop”, “target” and “thesis:”.</p>')+msg;
 $('setupNext').hidden=false;showNext();
});
$('setupSuggestions').addEventListener('click',e=>{
 if(e.target.id!=='applySetup')return;
 const keys=[...$('setupSuggestions').querySelectorAll('input:checked')].map(el=>el.value);
 if(!keys.length)return;
 state.plans[state.mode]=applyApproved(plan(),suggestions,keys,state.mode);
 suggestions={};
 $('setupSuggestions').textContent=keys.length+' selected field'+(keys.length===1?'':'s')+' applied to the '+modeLabel[state.mode]+' draft.';
 save();render();showNext();refreshShares();invalidateReview();
});
$('setupNext').addEventListener('click',e=>{
 if(e.target.id==='jumpSetup'){
  const q=nextSetupQuestion(plan(),state.mode);
  if(q){go(q.step);$('g-'+q.key)?.focus();}
 }
});
function selectedKeys(){return [...$('setupShares').querySelectorAll('input:checked')].map(e=>e.value);}
function refreshShares(){
 const was=new Set(selectedKeys());
 $('setupShares').innerHTML=Object.entries(label).filter(([k])=>plan()[k]!==''&&plan()[k]!==false&&Object.hasOwn(defaults,k))
 .map(([k,name])=>'<label class="guide-check"><input type="checkbox" value="'+esc(k)+'"'+(was.has(k)?' checked':'')+'><span>'+esc(name)+'</span></label>').join('')||
 '<p class="guide-step-note">There are no filled fields in this mode yet.</p>';
}
$('openReview').addEventListener('click',()=>{
 const open=!$('reviewSetup').open;
 $('reviewSetup').hidden=!open;$('reviewSetup').open=open;
 if(open)refreshShares();
 $('openReview').setAttribute('aria-expanded',String(open));
});
$('reviewSetup').addEventListener('toggle',()=>$('openReview').setAttribute('aria-expanded',String($('reviewSetup').open)));
for(const [id,on] of [['selectReviewFields',true],['clearReviewFields',false]]){
 $(id).addEventListener('click',()=>{$('setupShares').querySelectorAll('input').forEach(c=>c.checked=on);invalidateReview();});
}
$('setupShares').addEventListener('change',invalidateReview);
$('checkCalendar').addEventListener('change',()=>{$('calendarInputs').hidden=!$('checkCalendar').checked;invalidateReview();});
$('calendarInputs').addEventListener('input',invalidateReview);
const bls='https://www.bls.gov/schedule/';
const fmtEt=s=>esc(s.replace('T',' '))+' ET';
function reviewLocal(){
 const chosen=selectReviewPlan(plan(),selectedKeys());
 const result=assess(chosen,state.mode);
 const top=nextSetupQuestion(chosen,state.mode);
 return {chosen,result,top};
}
$('runReview').addEventListener('click',async()=>{
 invalidateReview();
 const run=generation, mode=state.mode;
 const {chosen,result,top}=reviewLocal();
 const open=result.issues.filter(i=>!i.hard);
 const hard=result.issues.filter(i=>i.hard);
 const cap=result.maxFirst!==null?' Mathematical first-entry ceiling: '+number(result.maxFirst)+' units.':'';
 const proof=mode==='cm'?'CM requires the original play and Clock gate; missing access stays at WAIT.':
 'Fundamental requires a premarked Volume Profile zone and completed confirmation. A touch or sweep alone is not proof.';
 const card=decisionCard(chosen,result,mode,top);
 const checks='<section aria-label="Decision card" class="guide-decision"><h3>Decision card</h3><dl>'+
  '<dt>Direction</dt><dd>'+esc(card.direction)+'<small>'+esc(card.source)+'</small></dd>'+
  '<dt>Planning status</dt><dd>'+esc(card.status)+'<small>Selected fields only. Not permission to trade live.</small></dd>'+
  '<dt>Next action</dt><dd>'+esc(card.next)+'</dd></dl></section><p>'+Object.keys(chosen).length+
  '<dt>Next action</dt><dd>'+esc(card.next)+'</dd>'+
  '<dt>Marked context / level</dt><dd>'+esc(card.location)+'</dd>'+
  '<dt>Recorded trigger evidence</dt><dd>'+esc(card.trigger)+'</dd>'+
  '<dt>Stop / first target / effective setup cap</dt><dd>'+esc(card.stop)+' / '+esc(card.target)+' / '+esc(money(card.cap))+'</dd></dl></section><p>'+Object.keys(chosen).length+
 ' selected fields. Unshared information counts as unknown.</p><p>'+esc(proof)+'</p>'+
 (hard.length?'<h3>What blocks this plan</h3><ul>'+hard.map(i=>'<li>'+esc(i.text)+'</li>').join('')+'</ul>':'')+
 (open.length?'<h3>What’s missing or unverified</h3><ul>'+open.map(i=>'<li>'+esc(i.text)+'</li>').join('')+'</ul>':'')+
 (result.risk!==null?'<p>Calculated setup loss, including prior loss: '+esc(money(result.risk))+'.'+esc(cap)+'</p>':cap?'<p>'+esc(cap.trim())+'</p>':'');
 const renderCalendar=content=>{$('reviewOut').innerHTML=checks+content;};
 renderCalendar('');
 if(!$('checkCalendar').checked)return;
 const start=$('tradeStart').value,end=$('tradeEnd').value,before=$('newsBefore').valueAsNumber,after=$('newsAfter').valueAsNumber;
 const source='<a href="'+bls+'" target="_blank" rel="noopener noreferrer">Official BLS release calendar</a>';
 const section='<h3>Scheduled U.S. labor releases</h3>';
 const limit='<p>This only checks BLS against the window you entered. It does not verify the CM Clock, firm rules, Fed events, earnings, or other calendars.</p>';
 try{
  releaseOverlap([],start,end,before,after);
  renderCalendar(section+'<p>Checking '+source+'…</p>'+limit);
  const file=$('blsUpload').files[0];
  let events, sourceNote;
  if(file){
   if(file.size>2_000_000)throw new Error('The calendar file is too large.');
   events=parseBlsCalendar(await file.text());
   sourceNote='Compared against the BLS file you supplied. The app cannot confirm when it was downloaded.';
  }else{
   let data;
   try{
    const response=await fetch('/.netlify/functions/guide-catalysts',{signal:AbortSignal.timeout(5500)});
    if(!response.ok)throw new Error('BLS unavailable');
    data=await response.json();
    if(!Array.isArray(data.events)||!data.events.length||!Number.isFinite(Date.parse(data.checkedAt)))throw new Error('Malformed schedule');
    events=data.events;
    sourceNote='Feed fetched '+data.checkedAt;
   }catch{
    const response=await fetch('./bls-snapshot.json',{signal:AbortSignal.timeout(3000)});
    if(!response.ok)throw new Error('The live feed is unavailable. Upload the official BLS .ics above to compare its schedule.');
    data=await response.json();
    const age=Date.now()-Date.parse(data.checkedAt);
    if(!Number.isFinite(age)||age<0||age>86_400_000)throw new Error('The live feed is unavailable and the saved copy is stale. Upload the official BLS .ics above to check your window.');
    events=data.events;
    sourceNote='Live feed unavailable. Compared against an official BLS snapshot downloaded '+data.checkedAt+'. Recheck for schedule changes.';
   }
  }
  if(run!==generation)return;
  if(!Array.isArray(events)||!events.length)throw new Error('The calendar returned no verifiable schedule.');
  const hits=releaseOverlap(events,start,end,before,after);
  const inCoverage=events[0].eastern.slice(0,10)<=start.slice(0,10)&&events.at(-1).eastern.slice(0,10)>=end.slice(0,10);
  const copy=hits.length?'<p><strong>Restricted-window overlap</strong> under your entered '+before+' minute before / '+after+
  ' minute after rule:</p><ul>'+hits.slice(0,24).map(h=>'<li>'+esc(h.title)+' · '+fmtEt(h.eastern)+'</li>').join('')+'</ul>':
  inCoverage?'<p>No BLS overlap found in the published feed for this window.</p>':
  '<p>The selected window extends outside this feed’s published dates. Treat it as unverified.</p>';
  renderCalendar(section+copy+'<p>'+source+' · '+esc(sourceNote)+'</p>'+limit);
 }catch(error){
  if(run===generation)renderCalendar(section+'<p>'+esc(error.name==='TimeoutError'?'Calendar timed out; the window is unverified.':error.message)+'</p><p>'+source+'</p>'+limit);
 }
});
$('copyReview').addEventListener('click',async()=>{
 const {chosen,result}=reviewLocal();
 const calendar=$('checkCalendar').checked?$('reviewOut').querySelector('h3:last-of-type')?.textContent==='Scheduled U.S. labor releases'?
   $('reviewOut').innerText.split('Scheduled U.S. labor releases').at(-1).trim():'Requested but not checked here. Do not infer a clear window.':null;
 const prompt=makeReviewPrompt(state.mode,chosen,result,calendar);
 try {await navigator.clipboard.writeText(prompt);$('reviewCopyFallback').hidden=true;$('copyReview').textContent='Copied for ChatGPT';}
 catch {$('reviewCopyFallback').hidden=false;$('reviewPrompt').value=prompt;$('reviewPrompt').select();}
});
render();
