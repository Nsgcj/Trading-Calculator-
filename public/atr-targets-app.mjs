import { atrTimeframes, calculateAtrTargets, calculateFibRatio, roundAtrChartPrice } from './atr-targets.mjs';

const byId = id => document.getElementById(id);
const panel = byId('atr-targets');
if (panel) {
  const form = byId('atrTargetsForm');
  const status = byId('atrTargetsStatus');
  const read = key => {
    const input = byId(key);
    return input.validity.badInput ? NaN : input.value === '' ? undefined : input.valueAsNumber;
  };
  const format = value => Number(value.toPrecision(15)).toString();
  const descriptions = {
    missing: 'Enter ATR', invalid: 'Use ATR above zero', waiting: 'Needs level & direction',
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
    const anchor = read('atrAnchor');
    const direction = byId('atrDirection').value;
    const opposite = read('atrOpposite');
    const tick = read('atrTick');
    const tickInvalid = tick !== undefined && !(Number.isFinite(tick) && tick > 0);
    byId('atrTick').setAttribute('aria-invalid', String(tickInvalid));
    const atr = Object.fromEntries(atrTimeframes.map(tf => [tf, read('atrValue-' + tf)]));
    const { anchorValid, directionValid, targets } = calculateAtrTargets({ anchor, direction, atr });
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
      const price = row.status !== 'calculated' || tickInvalid ? null
        : tick === undefined ? row.target : roundAtrChartPrice(row.target, tick);
      const validPrice = price !== null && (direction === 'short' ? price < anchor : price > anchor);
      const reason = descriptions[row.status] ?? (tickInvalid ? 'Check tick size' : 'Target does not fit the tick size');
      const output = byId('atrOutput-' + row.timeframe);
      setResult(output.id, validPrice ? price : null, reason);
      output.dataset.atrStatus = validPrice ? 'calculated' : row.status === 'calculated' ? 'invalid' : row.status;
      const ratio = validPrice ? calculateFibRatio({ anchor, direction, opposite, target: Number(format(price)) }) : null;
      setResult('atrFib-' + row.timeframe, ratio, '—');
      byId('atrFib-' + row.timeframe).dataset.atrStatus = ratio === null ? 'waiting' : 'calculated';
      byId('atrValue-' + row.timeframe).setAttribute('aria-invalid', String(row.status === 'invalid'));
      if (validPrice) ready++;
    }
    status.textContent = !anchorValid || !directionValid
      ? 'Enter the held level and choose long or short.'
      : tickInvalid ? 'Check the optional chart tick size.'
      : ready ? ready + ' of 3 targets calculated.'
      : targets.some(row => row.status === 'calculated') ? 'No targets fit the tick size.'
      : 'Enter a valid ATR for any timeframe.';
  }
  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', render);
  form.addEventListener('change', render);
  byId('atrClear').addEventListener('click', () => { form.reset(); render(); });
  const open = () => { panel.open = true; };
  const openHash = () => { if (location.hash === '#atr-targets') open(); };
  document.querySelector('a[href="#atr-targets"]')?.addEventListener('click', open);
  window.addEventListener('hashchange', openHash);
  openHash();
  render();
}
