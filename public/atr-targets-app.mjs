import { atrTimeframes, atrTradeTargets, calculateFibRatio, setupAtrTimeframes, setupAtrDistances, atrSetupMultipliers } from './atr-targets.mjs';

const byId = id => document.getElementById(id);
const panel = byId('atr-targets');
if (panel) {
  const form = byId('atrTargetsForm');
  const status = byId('atrTargetsStatus');
  const prices = byId('rrForm');
  const tfSelect = byId('atrSetupTf');
  const entryTfSelect = byId('atrEntryTf');
  for (const [select, input] of [[tfSelect,'atrSetupValue'],[entryTfSelect,'atrEntryValue']]) {
    select.add(new Option('Choose the timeframe', ''));
    for (const [value,label] of Object.entries(setupAtrTimeframes)) select.add(new Option(label,value));
    // An entered reading must not be relabeled as a new timeframe.
    select.addEventListener('change', () => { byId(input).value = ''; });
  }
  const read = key => {
    const input = byId(key);
    return input.validity.badInput ? NaN : input.value === '' ? undefined : input.valueAsNumber;
  };
  const format = value => Number(value.toPrecision(15)).toString();
  const descriptions = {
    missing: 'Enter ATR', invalid: 'Use ATR above zero', waiting: 'Needs entry and stop',
    'invalid-tick': 'Check tick size', 'not-profitable-side': 'Target is not beyond entry and anchor',
    'out-of-range': 'Outside calculation range', 'missing-level': 'Enter a chart level', 'invalid-level': 'Invalid chart level',
  };
  function setResult(id, value, fallback) {
    const output = byId(id);
    const button = panel.querySelector(`[data-number-copy="${id}"]`);
    const ready = Number.isFinite(value);
    output.textContent = ready ? format(value) : fallback;
    if (ready) output.dataset.copyValue = output.textContent;
    else delete output.dataset.copyValue;
    button.disabled = !ready;
  }
  function render() {
    const entry=read('rrEntry'),stop=read('rrStop'),side=byId('rrSide').value;
    const mode = byId('atrMode').value;
    const setup = mode === 'setup', execution = mode === 'entry', structure = mode === 'structure';
    const legacyMode = mode === 'legacy', ladder = setup || execution;
    const useSession = !structure && byId('atrAnchorMode').value === 'session';
    const heldLevel = structure ? undefined : useSession ? (read('atrSessionOpen') ?? NaN) : read('atrAnchor');
    const opposite = useSession || structure ? undefined : read('atrOpposite');
    const tick = read('atrTick');
    for (const id of ['atrAnchorModeField','atrHeldField','atrOppositeField','atrSessionField']) {
      byId(id).hidden = structure || (id === 'atrSessionField' ? !useSession : id !== 'atrAnchorModeField' && useSession);
    }
    byId('atrSessionOpen').disabled = !useSession;
    byId('atrFibStatus').hidden = structure || useSession;
    const source = setup ? tfSelect.value : entryTfSelect.value;
    const selectedTf = setupAtrTimeframes[source];
    const methodReady = !!selectedTf && (!setup || !!byId('atrSetupType').value);
    for (const id of ['atrSetupTypeField','atrSetupTfField','atrSetupValueField']) byId(id).hidden = !setup;
    byId('atrEntryFields').hidden = !execution;
    byId('atrSetupValue').disabled = !setup || !methodReady;
    byId('atrEntryValue').disabled = !execution || !methodReady;
    byId('atrSetupValueLabel').textContent = (setupAtrTimeframes[tfSelect.value] || 'Setup') + ' ATR(14)';
    byId('atrEntryValueLabel').textContent = (setupAtrTimeframes[entryTfSelect.value] || 'Entry chart') + ' ATR(14)';
    byId('atrMethodNote').textContent = setup
      ? 'Use the chart that formed the setup. The 1× / 1.5× / 2× ladder is for testing.'
      : execution ? 'Use the chart where the entry triggered. Compare the same 1× / 1.5× / 2× ladder.'
      : structure ? 'Enter chart levels you mapped before entry. No ATR multiplier is used.'
      : 'Original baseline: 1× each of the 15m, 1H and 4H readings.';
    const reading = ladder ? read(setup ? 'atrSetupValue' : 'atrEntryValue') : undefined;
    const atr = ladder ? setupAtrDistances(methodReady ? source : '', reading)
      : Object.fromEntries(atrTimeframes.map(tf => [tf, read('atrValue-' + tf)]));
    const levels = structure ? Object.fromEntries(atrTimeframes.map(tf => [tf,read('atrLevel-' + tf)])) : undefined;
    const {anchor, direction, anchorValid, directionValid, tickInvalid, outOfOrder, targets}
      = atrTradeTargets({entry, stop, side, heldLevel, tick, atr, levels});
    byId('atrTick').setAttribute('aria-invalid', String(tickInvalid));
    byId('atrLinkedBasis').textContent=directionValid&&anchorValid
      ? (direction==='long'?'Long':'Short')+' · '+(structure ? 'Chart levels' : 'Projected from '+(useSession?'session open ':heldLevel===undefined?'entry ':'held level ')+format(anchor))+' · Stop '+format(stop)
      : 'Add an entry and a stop on the correct side to set direction.';
    const rangeReady = calculateFibRatio({ anchor, direction, opposite, target: anchor }) !== null;
    byId('atrOppositeLabel').textContent = direction === 'short' ? 'Opening-range high (Fib 1)'
      : direction === 'long' ? 'Opening-range low (Fib 0)' : 'Other opening-range edge';
    byId('atrOpposite').setAttribute('aria-invalid', String(opposite !== undefined && (!Number.isFinite(opposite) || (anchorValid && directionValid && !rangeReady))));
    byId('atrFibStatus').textContent = tickInvalid ? 'Enter a positive tick size, or clear it to use raw prices.'
      : opposite === undefined ? 'Enter the other opening-range edge to calculate ratios.'
      : !anchorValid || !directionValid ? 'Enter the held level and direction first.'
      : !rangeReady ? 'For a short, enter a high above the held low. For a long, enter a low below the held high.'
      : '';
    let ready = 0;
    for (const [i,row] of targets.entries()) {
      const legacy = byId('atrLegacy-' + row.timeframe);
      legacy.hidden = !legacyMode;
      byId('atrStructure-' + row.timeframe).hidden = !structure;
      byId('atrLevel-' + row.timeframe).disabled = !structure;
      byId('atrValue-' + row.timeframe).disabled = !legacyMode;
      const basis = ladder ? (selectedTf ? selectedTf + ' ATR' : 'source ATR') : setupAtrTimeframes[row.timeframe] + ' ATR';
      byId('atrTargetLabel-' + row.timeframe).textContent = 'TP'+(i+1)+' · '+(structure?'Chart level':(ladder?atrSetupMultipliers[i]:1)+'× '+basis);
      const price=row.target,validPrice=row.status==='calculated';
      const output=byId('atrOutput-'+row.timeframe);
      setResult(output.id,validPrice?price:null,ladder&&!methodReady?'Choose '+(setup?'setup and timeframe':'entry timeframe'):(descriptions[row.status]??'Check inputs'));
      output.dataset.atrStatus=row.status;
      const ratio=validPrice?calculateFibRatio({anchor,direction,opposite,target:Number(format(price))}):null;
      const fib=byId('atrFib-'+row.timeframe);
      setResult(fib.id,ratio,'—');
      fib.dataset.atrStatus=ratio===null?'waiting':'calculated';
      fib.closest('.atr-fib-row').hidden=ratio===null;
      byId('atrRR-'+row.timeframe).textContent=validPrice?(row.rMultiple<.01?'<0.01':new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(row.rMultiple))+'R before costs':'';
      const apply=panel.querySelector('[data-use-atr="'+row.timeframe+'"]');
      apply.disabled=!validPrice;
      apply.dataset.target=validPrice?format(price):'';
      byId('atrValue-' + row.timeframe).setAttribute('aria-invalid', String(row.status === 'invalid'));
      if (validPrice) ready++;
    }
    status.textContent = useSession && !anchorValid ? 'Enter a verified session open price in Optional: projection anchor.' : !anchorValid || !directionValid
      ? (entry!==undefined&&stop!==undefined&&!directionValid?'Check entry, stop and direction. The stop must be on the loss side of entry.':'Enter your entry and stop above.')
      : tickInvalid ? 'Check the optional chart tick size.'
      : ready ? ready + ' of 3 targets calculated.'+(outOfOrder?' These are not in increasing reward order. Review the levels before using them as a ladder.':'')
      : targets.some(row => row.status === 'calculated') ? 'No targets fit the tick size.'
      : structure ? 'Enter a chart target on the profit side of entry.'
      : ladder ? (methodReady ? 'Enter the '+selectedTf+' ATR(14).' : (setup?'Choose the setup and its source timeframe.':'Choose the entry chart timeframe.')) : 'Enter a valid ATR for any timeframe.';
  }
  window.addEventListener('riskdesk:apply-atr-reading',event=>{
    const {timeframe,atr}=event.detail??{};
    if(!Number.isFinite(atr)||atr<=0)return;
    const mode=byId('atrMode').value;
    const input= mode==='setup'&&tfSelect.value===timeframe ? byId('atrSetupValue')
      : mode==='entry'&&entryTfSelect.value===timeframe ? byId('atrEntryValue')
      : mode==='legacy'&&atrTimeframes.includes(timeframe) ? byId('atrValue-'+timeframe) : null;
    if(!input || input.disabled)return;
    input.value=String(atr);
    render();
    event.preventDefault();
  });
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', render);
  form.addEventListener('change', render);
  prices.addEventListener('input',render);
  prices.addEventListener('change',render);
  byId('rrClear').addEventListener('click',()=>queueMicrotask(render));
  for(const button of panel.querySelectorAll('[data-use-atr]'))button.addEventListener('click',()=>{if(button.disabled||!button.dataset.target)return;const target=byId('rrTarget');target.value=button.dataset.target;target.dispatchEvent(new Event('input',{bubbles:true}));});
  byId('atrClear').addEventListener('click', () => { form.reset(); render(); });
  const open = () => { byId('risk-reward').open = true; };
  const openHash = () => { if (location.hash === '#atr-targets') open(); };
  document.querySelector('a[href="#atr-targets"]')?.addEventListener('click', open);
  window.addEventListener('hashchange', openHash);
  openHash();
  render();
}
