import { atrTimeframes, calculateAtrTargets } from './atr-targets.mjs';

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
  function render() {
    const anchor = read('atrAnchor');
    const direction = byId('atrDirection').value;
    const atr = Object.fromEntries(atrTimeframes.map(tf => [tf, read('atrValue-' + tf)]));
    const { anchorValid, directionValid, targets } = calculateAtrTargets({ anchor, direction, atr });
    for (const row of targets) {
      const output = byId('atrOutput-' + row.timeframe);
      output.textContent = row.status === 'calculated' ? format(row.target) : descriptions[row.status];
      output.dataset.atrStatus = row.status;
      byId('atrValue-' + row.timeframe).setAttribute('aria-invalid', String(row.status === 'invalid'));
    }
    const ready = targets.filter(row => row.status === 'calculated').length;
    status.textContent = !anchorValid || !directionValid
      ? 'Enter the held level and choose long or short.'
      : ready ? ready + ' of 3 targets calculated.' : 'Enter an ATR value for any timeframe.';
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
