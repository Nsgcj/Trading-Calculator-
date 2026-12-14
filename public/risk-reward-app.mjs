import { atrTradeDirection } from './atr-targets.mjs';
import { calculateRiskReward } from './risk-reward.mjs';
import { setNumericCopyValue } from './numeric-clipboard.mjs';

const byId = id => document.getElementById(id);
const section = byId('risk-reward');

if (section) {
  const input = id => {
    const field = byId(id);
    return field.validity.badInput ? NaN : field.value === '' ? undefined : field.valueAsNumber;
  };
  const format = value => Number(value.toPrecision(12)).toString();
  const form = byId('rrForm');
  const status = byId('rrStatus');
  const result = byId('rrResult');
  const render = () => {
    const value = calculateRiskReward({
      entry: input('rrEntry'), stop: input('rrStop'), target: input('rrTarget'),
      direction: byId('rrSide').value,
    });
    const calculated = value.status === 'calculated';
    result.hidden = !calculated;
    status.dataset.state = value.status;
    const side=atrTradeDirection({entry:input('rrEntry'),stop:input('rrStop'),side:byId('rrSide').value});
    status.textContent = calculated
      ? (value.side === 'long' ? 'Long setup' : 'Short setup')
      : value.status==='incomplete'&&input('rrTarget')===undefined
        ? side ? (side==='long'?'Long':'Short')+' · '+format(Math.abs(input('rrEntry')-input('rrStop')))+' price units to stop. Use an ATR target below or enter a manual target for R/R.'
          : 'Enter entry and stop once. Then add the ATR readings below.'
        : value.message;
    setNumericCopyValue(byId('rrRisk'), calculated ? format(value.risk) : null);
    setNumericCopyValue(byId('rrReward'), calculated ? format(value.reward) : null);
    setNumericCopyValue(byId('rrRatio'), calculated ? format(value.rMultiple) : null);
    if (!calculated) return;
    byId('rrRisk').textContent = format(value.risk);
    byId('rrReward').textContent = format(value.reward);
    byId('rrRatio').textContent = '1 : ' + (value.rMultiple < .01 ? '<0.01' : new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(value.rMultiple));
  };
  form.addEventListener('input', render);
  form.addEventListener('submit', event => event.preventDefault());
  byId('rrClear').addEventListener('click', () => { form.reset(); render(); });
  const open = () => { section.open = true; };
  document.querySelector('a[href="#risk-reward"]')?.addEventListener('click', open);
  const openHash = () => { if (window.location.hash === '#risk-reward') open(); };
  window.addEventListener('hashchange', openHash);
  openHash();
  render();
}
