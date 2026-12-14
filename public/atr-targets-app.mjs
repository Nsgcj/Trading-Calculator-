import { atrTimeframes, atrTradeTargets, calculateFibRatio } from './atr-targets.mjs';

const byId = id => document.getElementById(id);
const panel = byId('atr-targets');
if (panel) {
  const form = byId('atrTargetsForm');
  const status = byId('atrTargetsStatus');
  const prices = byId('rrForm');
  const read = key => {
    const input = byId(key);
    return input.validity.badInput ? NaN : input.value === '' ? undefined : input.valueAsNumber;
  };
  const format = value => Number(value.toPrecision(15)).toString();
  const descriptions = {
    missing: 'Enter ATR', invalid: 'Use ATR above zero', waiting: 'Needs entry and stop',
    'invalid-tick': 'Check tick size', 'not-profitable-side': 'Target is not beyond entry and anchor',
    'out-of-range': 'Outside calculation range',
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
    const heldLevel=read('atrAnchor'),opposite=read('atrOpposite'),tick=read('atrTick');
    const atr = Object.fromEntries(atrTimeframes.map(tf => [tf, read('atrValue-' + tf)]));
    const {anchor, direction, anchorValid, directionValid, tickInvalid, outOfOrder, targets}=atrTradeTargets({entry,stop,side,heldLevel,tick,atr});
    byId('atrTick').setAttribute('aria-invalid', String(tickInvalid));
    byId('atrLinkedBasis').textContent=directionValid&&anchorValid
      ? (direction==='long'?'Long':'Short')+' · Projected from '+(heldLevel===undefined?'entry ':'held level ')+format(anchor)+' · Stop '+format(stop)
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
    for (const row of targets) {
      const price=row.target,validPrice=row.status==='calculated';
      const output=byId('atrOutput-'+row.timeframe);
      setResult(output.id,validPrice?price:null,descriptions[row.status]??'Check inputs');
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
    status.textContent = !anchorValid || !directionValid
      ? (entry!==undefined&&stop!==undefined&&!directionValid?'Check entry, stop and direction. The stop must be on the loss side of entry.':'Enter your entry and stop above.')
      : tickInvalid ? 'Check the optional chart tick size.'
      : ready ? ready + ' of 3 targets calculated.'+(outOfOrder?' These are not in increasing reward order. Review the levels before using them as a ladder.':'')
      : targets.some(row => row.status === 'calculated') ? 'No targets fit the tick size.'
      : 'Enter a valid ATR for any timeframe.';
  }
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
