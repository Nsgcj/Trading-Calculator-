import { readCompoundComparisonSource } from '../../compound-accounts.mjs';
import { compareCompoundRisk, comparisonTiers } from '../../compound-risk-compare.mjs';
import { getHeadroom } from '../../engine.mjs';

const $ = id => document.getElementById(id);
const pane = $('risk-comparison');
const account = $('compareAccount');
const instrument = $('compareInstrument');
const prev = $('comparePrevious');
const next = $('compareNext');
const fields = {
  averageStop: $('compareStop'), averageTarget: $('compareTarget'), entry: $('compareEntry'),
  side: $('compareSide'), feePerUnit: $('compareFees'), spreadTicks: $('compareSpread'),
  slippageTicks: $('compareSlippage'),
};
const risk = Object.fromEntries(comparisonTiers.map(({ key, label }) => [key, $('compare' + label)]));
const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: 10 });
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const show = (value, formatter = format) => Number.isFinite(value) ? formatter.format(value) : '—';
const key = 'chicken-man-compound-comparison-v1';
let preferences;
try { preferences = JSON.parse(localStorage.getItem(key)); } catch {}
if (!Array.isArray(preferences?.accounts)) preferences = { accounts: [], selected: null };
let source;
const profile = () => source.accounts.find(item => item.id === account.value);
const selectedSpec = () => source.instruments.find(item => item.id === instrument.value);
const settings = () => preferences.accounts.find(item => item.id === account.value);
const valueOf = input => input.validity.badInput ? NaN : input.value === '' ? undefined : input.valueAsNumber;
function put(tag, text, cls) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function render() {
  const selected = profile();
  const usable = selected && getHeadroom(selected)?.usable;
  $('compareRoom').textContent = selected ? 'Usable drawdown: ' + show(usable, money) : 'No saved accounts available. Create one in Risk Calculator.';
  const result = compareCompoundRisk({
    account: selected, instrument: selectedSpec(), percentages: Object.fromEntries(Object.entries(risk).map(([id, el]) => [id, valueOf(el)])),
    ...Object.fromEntries(Object.entries(fields).map(([id, el]) => [id, id === 'side' ? el.value : valueOf(el)])),
  });
  $('compareStatus').textContent = result.problem ?? (result.rows.some(row => row.status === 'VERIFY') ? 'Verify account rules and venue specifications before relying on these numbers.' : '');
  const output = $('compareOutput');
  output.replaceChildren();
  if (!result.rows.length) return;
  const table = put('table', '', 'hedge-result-table compound-table');
  table.createCaption().textContent = 'Modeled size at your average stop and target';
  const header = table.createTHead().insertRow();
  for (const title of ['Risk tier', 'Risk budget', 'Position size', 'Stop (pts / loss)', 'Target (pts / net P&L)', 'Net R']) {
    const th = put('th', title);
    th.scope = 'col';
    header.append(th);
  }
  const body = table.createTBody();
  const chart = put('div', '', 'compound-compare-chart');
  chart.setAttribute('aria-hidden', 'true');
  const scale = Math.max(0, ...result.rows.flatMap(row => [row.loss || 0, Math.abs(row.reward || 0)]));
  for (const row of result.rows) {
    const tr = body.insertRow();
    const th = put('th', row.label);
    th.scope = 'row';
    tr.append(th);
    tr.insertCell().textContent = show(row.budget, money);
    if (row.problem) {
      const msg = tr.insertCell();
      msg.colSpan = 4;
      msg.textContent = row.problem;
      continue;
    }
    for (const text of [
      show(row.quantity) + ' ' + (row.unit || 'units'),
      show(row.stopDistance) + ' pts / ' + show(row.loss, money),
      show(row.targetDistance) + ' pts / ' + show(row.reward, money),
      show(row.rr, new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })) + 'R',
    ]) tr.insertCell().textContent = text;
    const item = put('div', '', 'compound-compare-bar-group');
    item.append(put('strong', row.label));
    for (const [label, amount, cls] of [['Loss at stop', row.loss, 'loss'], ['Net at target', row.reward, row.reward < 0 ? 'loss' : 'gain']]) {
      const line = put('div', '', 'compound-compare-bar-line');
      const track = put('div', '', 'compound-compare-track');
      const bar = put('span', '', cls);
      bar.style.width = (scale ? Math.abs(amount) / scale * 100 : 0) + '%';
      track.append(bar);
      line.append(put('span', label), track, put('span', show(amount, money)));
      item.append(line);
    }
    chart.append(item);
  }
  const scroll = put('div', '', 'compound-compare-scroll');
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', 'Scrollable risk comparison table');
  scroll.append(table);
  output.append(chart, scroll);
}

function remember() {
  if (!profile()) return;
  let data = settings();
  if (!data) {
    data = { id: account.value, instruments: [] };
    preferences.accounts.push(data);
  }
  preferences.selected = account.value;
  data.selected = instrument.value;
  data.tiers = Object.fromEntries(Object.entries(risk).map(([id, el]) => [id, el.value]));
  if (selectedSpec()) {
    data.instruments = data.instruments.filter(item => item.id !== instrument.value);
    data.instruments.push({ id: instrument.value, ...Object.fromEntries(Object.entries(fields).map(([id, el]) => [id, el.value])) });
  }
  try { localStorage.setItem(key, JSON.stringify(preferences)); } catch {}
}
function loadInstrument() {
  const saved = settings()?.instruments?.find(item => item.id === instrument.value);
  for (const [id, el] of Object.entries(fields)) el.value = saved?.[id] ?? (id === 'side' ? 'long' : '');
}
function loadAccount() {
  const saved = settings();
  for (const tier of comparisonTiers) risk[tier.key].value = saved?.tiers?.[tier.key] ?? tier.initial;
  const selected = profile();
  const specs = selected ? source.instruments.filter(spec => spec.platform === selected.platform) : [];
  instrument.replaceChildren(new Option('Choose instrument', ''), ...specs.map(spec => new Option(spec.symbol + ' · ' + (spec.name || spec.platform), spec.id)));
  if (specs.some(spec => spec.id === (saved?.selected ?? selected?.instrumentId))) instrument.value = saved?.selected ?? selected.instrumentId;
  instrument.disabled = !specs.length;
  loadInstrument();
  render();
}
function refresh() {
  const current = account.value || preferences.selected;
  source = readCompoundComparisonSource();
  account.replaceChildren(...source.accounts.map(item => new Option(item.name, item.id)));
  if (source.accounts.some(item => item.id === current)) account.value = current;
  account.disabled = !source.accounts.length;
  prev.disabled = next.disabled = source.accounts.length < 2;
  loadAccount();
}
function cycle(offset) {
  const total = account.options.length;
  if (total < 2) return;
  account.selectedIndex = (account.selectedIndex + offset + total) % total;
  loadAccount();
  remember();
}
prev.addEventListener('click', () => cycle(-1));
next.addEventListener('click', () => cycle(1));
account.addEventListener('change', () => { loadAccount(); remember(); });
instrument.addEventListener('change', () => { loadInstrument(); remember(); render(); });
pane.addEventListener('input', event => {
  if (event.target === account || event.target === instrument) return;
  remember();
  render();
});
window.addEventListener('riskdesk:sync-applied', refresh);
window.addEventListener('storage', event => {
  if (['chicken-man-riskdesk-v1','chicken-man-vest-roster-v1'].includes(event.key)) refresh();
});
refresh();
