import { DEFAULT_INSTRUMENTS, usd, fmt } from './engine.mjs';
import { setupAtrTimeframes } from './atr-targets.mjs';
import { atrFuturesSymbolMatches, normalizeAtrReading, normalizePlaybookRows, volatilityKey, volatilityMove, volatilityStorageKey } from './volatility-context.mjs';

const root=document.querySelector('[data-volatility-view]');
if(root){
  const view=root.dataset.volatilityView, risk=view==='risk', compound=view==='compound';
  const $=id=>root.querySelector('#vol'+id);
  const common=`<summary>Asset &amp; timeframe ATR · ${risk?'risk context':compound?'compound scenarios':'playbook results'}</summary>
    <p class="hedge-help">ATR(14) measures price movement, not a guaranteed gain, a worst-case loss, or a win rate. Match the exact chart feed, product, and timeframe.</p>
    <div class="hedge-fields">
      <label class="field">Saved ATR reading<select id="volSaved"></select></label>
      <label class="field">Calculator instrument<select id="volInstrument"></select></label>
      <label class="field">Exact chart ticker (venue:symbol)<input id="volSymbol" placeholder="e.g. CME_MINI:NQH2027" maxlength="81"></label>
      <label class="field">ATR timeframe<select id="volTimeframe"></select></label>
      <label class="field">ATR(14) in price units<input id="volAtr" type="number" min="0" step="any" inputmode="decimal"></label>
      <label class="field">Source candle closed (your device time)<input id="volClose" type="datetime-local" step="1"></label>
    </div>
    <button type="button" id="volSave" class="copy-button">Save reading on this device</button>
    ${risk?'<button type="button" id="volUseTarget" class="copy-button" disabled>Use reading in matching ATR target field</button><p class="hedge-help" id="volTargetStatus" role="status"></p>':''}
    <p class="hedge-help" id="volStatus" role="status"></p>`;
  const chartMetrics=`<div class="hedge-fields">
      <label class="field">USD per 1.0 price move per native unit (verified at your venue)<input id="volPoint" type="number" min="0" step="any" inputmode="decimal"></label>
      <label class="field">Planned quantity (native units)<input id="volQty" type="number" min="0" step="any" inputmode="decimal"></label>
      ${compound?`<label class="field">Structural stop distance (price units)<input id="volStop" type="number" min="0" step="any" inputmode="decimal"></label>
      <label class="field">Target distance (ATR multiple)<input id="volMultiple" type="number" min="0" step="any" inputmode="decimal"></label>
      <label class="field">Modeled round-trip costs for full size (USD)<input id="volCosts" type="number" min="0" step="any" inputmode="decimal"></label>`:''}
    </div>`;
  const rowsMarkup=`<p class="hedge-help">Paste trades for one exact asset, timeframe, and playbook at a time. Load a saved reading to fill its identity only. The current ATR reading above is never used to score older trades. Each row needs the ATR known at that entry and its already-calculated net R after costs.</p>
    <label class="field" for="volRows">CSV: entryUtc,atrCloseUtc,atr,side,entry,exit,netR</label>
    <textarea id="volRows" rows="4" maxlength="200000" aria-label="ATR playbook trade rows" placeholder="2026-12-10T14:45:00Z,2026-12-10T14:30:00Z,10,long,100,112,1.1" style="width:100%;max-width:100%;box-sizing:border-box"></textarea>`;
  root.innerHTML=common+(risk||compound?chartMetrics:rowsMarkup)+
    `<p class="hedge-help" id="volResult" aria-live="polite"></p>`+
    (compound?'<button type="button" class="copy-button" id="volUse" disabled>Use this hypothetical winner in 30 / 60 / 90</button><p class="hedge-help" id="volApplied"></p>':'');
  const records=()=>{
    try {const saved=JSON.parse(localStorage.getItem(volatilityStorageKey));return (Array.isArray(saved)?saved:[]).map(x=>normalizeAtrReading(x)).filter(Boolean);}
    catch{return [];}
  };
  const instruments=new Map(DEFAULT_INSTRUMENTS.map(x=>[x.id,x]));
  $('Instrument').replaceChildren(new Option('Choose market/product',''),...[...instruments.values()].map(x=>new Option(x.symbol+' · '+x.name,x.id)));
  $('Timeframe').replaceChildren(new Option('Choose timeframe',''),...Object.entries(setupAtrTimeframes).map(([key,label])=>new Option(label,key)));
  const num=id=>$(id).value.trim()!==''?$(id).valueAsNumber:NaN;
  const localDate=iso=>{const date=new Date(iso);return new Date(+date-date.getTimezoneOffset()*60000).toISOString().slice(0,19);};
  const identity=()=>({instrument:$('Instrument').value,symbol:$('Symbol').value,timeframe:$('Timeframe').value});
  const futuresMismatch=()=>{
    const contract=instruments.get($('Instrument').value);
    return contract?.platform==='futures' && !!$('Symbol').value.trim() && !atrFuturesSymbolMatches($('Symbol').value,contract.symbol);
  };
  const formReading=()=>{
    if(futuresMismatch())return null;
    const date=new Date($('Close').value);
    return normalizeAtrReading({...identity(),atr:num('Atr'),closedAt:Number.isFinite(+date)?date.toISOString():''});
  };
  function fillSaved(selected=''){
    const product=$('Instrument').value;
    $('Saved').replaceChildren(new Option('Select a saved reading',''),...records().filter(x=>!risk||!product||product===x.instrument).map(r=>new Option(r.symbol+' · '+setupAtrTimeframes[r.timeframe]+' · '+new Date(r.closedAt).toLocaleString(),volatilityKey(r))));
    $('Saved').value=selected;
  }
  function pointForInstrument(){
    if (!$('Point')) return;
    const s=instruments.get($('Instrument').value);
    // Standard exchange multipliers are known for USD-quoted futures only. Everything else requires user-confirmed USD conversion.
    $('Point').value=s?.platform==='futures' && s.quoteToUSD===1 && s.pointValueQuote>0 ? String(s.pointValueQuote):'';
  }
  const freshHours={'1d':96,'1w':192,'1mo':840};
  let useR=null, lastRiskId, riskTicket;
  function render(){
    const reading=formReading();
    $('Status').textContent=reading
      ? reading.symbol+' · '+setupAtrTimeframes[reading.timeframe]+' · candle closed '+new Date(reading.closedAt).toLocaleString()+' · user-entered, not a live feed.'
      : futuresMismatch() ? 'Enter the dated futures contract for the selected product, not another root or a continuous ticker.' : 'To save a reading, enter the exact venue ticker, timeframe, ATR, and source candle close.';
    useR=null;
    const fresh = reading && Date.now()-Date.parse(reading.closedAt)<=(freshHours[reading.timeframe]??24)*3600000;
    if(risk)$('UseTarget').disabled = !fresh || (riskTicket && riskTicket.instrumentId!==reading.instrument);
    if(!risk&&!compound){
      const stats=futuresMismatch()?null:normalizePlaybookRows($('Rows').value,identity());
      $('Result').textContent=stats ? stats.count
        ? stats.count+' scored · '+stats.excluded+' excluded · Average exit move '+fmt(stats.meanAtr,2)+'× ATR · Average recorded net '+fmt(stats.meanNetR,3)+'R. This does not replace the original results.'
        : 'No rows scored. Verify the market, timeframe, entry time, and ATR candle closed by entry. Excluded: '+stats.excluded+'.'
        : 'No trade rows loaded.';
      return;
    }
    if(compound)$('Use').disabled=true;
    if(!reading){$('Result').textContent='No volatility estimate until the ATR reading is identified.';return;}
    const ticket=risk&&riskTicket?.instrumentId===reading.instrument?riskTicket:null;
    const stop=compound?num('Stop'):ticket?.stopDistance;
    const target=compound?num('Multiple')*reading.atr:ticket?.targetDistance;
    const out=volatilityMove({atr:reading.atr,pointValueUSD:num('Point'),quantity:risk&&Number.isFinite(ticket?.quantity)&&!$('Qty').value?ticket.quantity:num('Qty'),stopDistance:stop,targetDistance:target,costs:compound?num('Costs'):undefined});
    const portions=[Number.isFinite(out.perUnit)?usd(out.perUnit)+' per ATR per native unit':'USD value unavailable: enter the verified USD per point.',
      Number.isFinite(out.oneAtr)?usd(out.oneAtr)+' per ATR at this quantity (gross)':null,
      Number.isFinite(out.stopAtr)?'Stop '+fmt(out.stopAtr,2)+'× ATR':null,
      Number.isFinite(out.targetAtr)?'Target '+fmt(out.targetAtr,2)+'× ATR':null,
      compound&&Number.isFinite(out.loss)?'Scenario loss '+usd(out.loss)+' at stop':null,
      compound&&Number.isFinite(out.reward)?'Scenario winner '+usd(out.reward)+' after modeled costs':null,
      compound&&Number.isFinite(out.r)?fmt(out.r,3)+'R net':null];
    $('Result').textContent=portions.filter(Boolean).join(' · ') + (compound?' · Scenario only; use observed win rate and trade frequency.':' · Your actual dollar loss still comes from the stop, costs and size.');
    if(compound && out.r>=.01 && out.r<=100 && fresh){
      useR=out.r;
      $('Use').disabled=false;
    }else if(compound && out.r>=.01 && out.r<=100){
      $('Result').textContent+=' · Reading is outside its freshness window; enter a fresh reading to apply this scenario.';
    }
  }
  function load(r){
    if(!r)return;
    $('Instrument').value=r.instrument;$('Symbol').value=r.symbol;$('Timeframe').value=r.timeframe;
    $('Atr').value=r.atr;$('Close').value=localDate(r.closedAt);
    pointForInstrument();fillSaved(volatilityKey(r));render();
  }
  $('Instrument').addEventListener('change',()=>{
    $('Symbol').value='';$('Atr').value='';$('Close').value='';
    if($('Qty'))$('Qty').value='';
    pointForInstrument();fillSaved();
  });
  $('Timeframe').addEventListener('change',()=>{$('Atr').value='';$('Close').value='';});
  $('Symbol').addEventListener('change',()=>{$('Atr').value='';$('Close').value='';});
  $('Saved').addEventListener('change',()=>load(records().find(x=>volatilityKey(x)===$('Saved').value)));
  $('Save').addEventListener('click',()=>{
    const r=formReading();
    if(!r){render();return;}
    const entries=[r,...records().filter(x=>volatilityKey(x)!==volatilityKey(r))].slice(0,120);
    try{
      localStorage.setItem(volatilityStorageKey,JSON.stringify(entries));
      fillSaved(volatilityKey(r));render();
      $('Status').textContent+=' Saved locally.';
    }catch{$('Status').textContent='Reading is usable here, but this browser could not save it.';}
  });
  root.addEventListener('input',render);
  root.addEventListener('change',render);
  if(compound)$('Use').addEventListener('click',()=>{
    if(useR===null)return;
    const field=document.getElementById('oddsReward');
    field.value=String(Number(useR.toPrecision(10)));
    field.dispatchEvent(new Event('input',{bubbles:true}));
    $('Applied').textContent='Hypothetical net winner copied. Check the rest of your assumptions before running the model.';
  });
  if(risk)$('UseTarget').addEventListener('click',()=>{
    const reading=formReading();
    if(!reading || $('UseTarget').disabled)return;
    const event=new CustomEvent('riskdesk:apply-atr-reading',{detail:reading,cancelable:true});
    const applied=!window.dispatchEvent(event);
    $('TargetStatus').textContent=applied?'ATR copied into the matching target field. No trade prices were changed.':'Choose a matching target timeframe in the take-profit panel first.';
  });
  if(risk)window.addEventListener('riskdesk:volatility-ticket',({detail})=>{
    riskTicket=detail;
    if(lastRiskId!==detail.instrumentId){
      lastRiskId=detail.instrumentId;
      $('Instrument').value=detail.instrumentId??'';
      $('Instrument').disabled=!!$('Instrument').value;
      $('Symbol').value='';$('Atr').value='';$('Close').value='';$('Qty').value='';
      pointForInstrument();fillSaved();
    }
    render();
  });
  window.addEventListener('storage',event=>{if(event.key===volatilityStorageKey)fillSaved($('Saved').value);});
  fillSaved();render();
}
