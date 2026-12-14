import { renderGoalRoadmap } from '../../goal-roadmap-view.mjs';
import { enhanceNumericInputs } from '../../numeric-clipboard.mjs';
import { compoundHorizonDays, modelCompoundOdds, profitNeeded } from '../../compound-odds.mjs';
import { batchFamily, indexCompoundBatches } from '../../compound-batches.mjs';
import { writeZoneHandoff } from '../../compound-zone.mjs';
import { compoundPresets, computeSheet, positionCompoundKey, positionCompoundAccount } from '../../compound-sheet.mjs';
import { projectCompound } from '../../compound.mjs';
import { readCompoundProfiles } from '../../compound-accounts.mjs';

const field = id => document.getElementById(id);
const form = field('compoundForm');
const results = field('compoundResults');
const status = field('compoundStatus');
const rows = field('compoundIndividualRows');
const savedVest = field('vestProfiles');
const mode = field('compoundMode');
const source = field('vestSource');
const legacyKey = 'chicken-man-compound-v1';
const storageKey = 'chicken-man-compound-sheets-v2';
const sheetPicker = field('sheetPicker');
const resultPicker = field('resultPicker');
const sheetName = field('sheetName');

const profiles = readCompoundProfiles();
const selectableProfiles = [...profiles.vest, ...profiles.individual];
const settingsFields = [
  'compoundMode', 'vestSource', 'vestCount', 'vestRoom', 'vestGoal', 'vestEarned', 'vestMinimum', 'compoundRisk',
  'sheetLosses', 'sheetKeep', 'compoundStreak', 'compoundKeep', 'compoundWins', 'compoundLosses', 'compoundWinR', 'compoundPace',
];
const cash = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const count = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const detail = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 });
const usd = value => Number.isFinite(value) ? cash.format(value || 0) : '—';
const percentage = value => Number.isFinite(value) ? `${detail.format(value * 100)}%` : '—';
let nextRowId = 1;
let library;
let legacy = null;
try {
  library = JSON.parse(localStorage.getItem(storageKey));
  legacy = JSON.parse(localStorage.getItem(legacyKey));
} catch {}
if (!Array.isArray(library?.sheets) || !library.sheets.length) {
  const initial = { id: 'first', name: 'My compound sheet' };
  if (legacy?.values) {
    initial.values = { ...legacy.values, sheetLosses: legacy.values.compoundStreak, sheetKeep: legacy.values.compoundKeep };
    initial.accounts = Array.isArray(legacy.accounts) ? legacy.accounts.map(account => ({
      ...account, basis: 'room', risk: legacy.values.compoundRisk,
    })) : [];
    initial.selectedVest = legacy.selectedVest;
    initial.vestRooms = legacy.vestRooms;
  }
  library = { active: initial.id, sheets: [initial] };
}
const activeSheet = () => library.sheets.find(sheet => sheet.id === library.active) ?? library.sheets[0];
const defaults = Object.fromEntries(settingsFields.map(id => [id, field(id).value]));

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function number(node) {
  if (node.validity.badInput) return NaN;
  return node.value === '' ? undefined : node.valueAsNumber;
}

const read = id => number(field(id));
const rowField = (row, key) => row.querySelector(`[data-field="${key}"]`);
const rowList = () => [...rows.querySelectorAll('[data-compound-account]')];
const savedRows = () => [...savedVest.querySelectorAll('[data-vest-profile]')];
const checkedVestRows = () => savedRows().filter(row => row.querySelector('input[type="checkbox"]').checked);

function metrics(items) {
  const list = element('dl', '', 'hedge-metrics');
  for (const [label, value] of items) {
    const item = element('div');
    item.append(element('dt', label), element('dd', value));
    list.append(item);
  }
  return list;
}

function table(caption, headings, entries) {
  const grid = element('table', '', 'hedge-result-table compound-table');
  grid.createCaption().textContent = caption;
  const head = grid.createTHead().insertRow();
  for (const title of headings) {
    const column = element('th', title);
    column.scope = 'col';
    head.append(column);
  }
  const body = grid.createTBody();
  for (const values of entries) {
    const row = body.insertRow();
    const label = element('th', values[0]);
    label.scope = 'row';
    row.append(label);
    for (const value of values.slice(1)) row.insertCell().textContent = value;
  }
  const scroll = element('div', '', 'table-wrap');
  scroll.append(grid);
  return scroll;
}

function notes(messages) {
  const list = element('ul', '', 'hedge-lines');
  list.append(...messages.map(message => element('li', message)));
  return list;
}

function settings() {
  return {
    riskFraction: read('compoundRisk') / 100, lossStreak: read('compoundStreak'), keepFraction: read('compoundKeep') / 100,
    wins: read('compoundWins'), losses: read('compoundLosses'), avgWinR: read('compoundWinR'), tradesPerWeek: read('compoundPace'),
  };
}

function evaluate(accounts, goal, earned, parameters) {
  if (!Number.isFinite(goal) || goal <= 0 || !Number.isFinite(earned)) {
    return { errors: ['Enter a positive profit goal and a valid booked P&L amount.'] };
  }
  const remaining = Math.max(0, goal - earned);
  const missingSample = remaining > 0 && [parameters.wins, parameters.losses, parameters.avgWinR, parameters.tradesPerWeek].some(value => value === undefined);
  const report = projectCompound({ ...parameters, accounts, target: missingSample ? 0 : remaining });
  return { goal, earned, remaining, missingSample, report, errors: report.errors };
}

function horizon(scenario, missingSample) {
  if (missingSample) return 'Trade data needed';
  if (scenario.status === 'projected') {
    const weeks = scenario.weeks < 0.1 ? '<0.1' : count.format(scenario.weeks);
    return `${count.format(scenario.trades)} trades · ${weeks} wks`;
  }
  return {
    reached: 'Goal reached', 'no-growth': 'No positive growth', 'minimum-risk-blocked': 'Minimum order blocks estimate',
    'out-of-range': 'Outside model range',
  }[scenario.status] ?? 'No estimate';
}

function reportCard(title, run, parameters) {
  const card = element('section', '', 'compound-result-section');
  card.append(element('h3', title));
  if (run.errors.length) {
    card.append(notes(run.errors));
    return card;
  }
  const { report, remaining, earned, goal, missingSample } = run;
  const { scenarios, sample } = report;
  const values = [
    ['Profit goal', usd(goal)], ['Booked P&L', usd(earned)], ['Profit still needed', usd(remaining)],
    ['Usable drawdown today', usd(report.totalRoom)], ['Starting risk per opportunity', usd(report.firstRisk)],
    [`Room after ${parameters.lossStreak} modeled losses`, usd(report.postStreakRoom)],
  ];
  if (report.rows.length > 1) values.push(['Average profit still needed per account', usd(remaining / report.rows.length)]);
  card.append(metrics(values));
  card.append(element('p', `Entered risk ${percentage(report.enteredFraction)} · Streak ceiling ${percentage(report.guardFraction)} · Modeled risk ${percentage(report.effectiveFraction)} of usable room.`, 'hedge-callout'));
  if (report.rows.length > 1 || report.rows[0]?.minimumRisk != null) {
    card.append(table('Account risk per opportunity', ['Account', 'Usable room', 'Starting risk', 'Risk after streak'],
      report.rows.map(row => [row.name, usd(row.room), usd(row.firstRisk), usd(row.postStreakRisk)])));
  }
  const blocked = report.rows.filter(row => row.initialGate === 'blocked' || row.postStreakGate === 'blocked');
  if (blocked.length && remaining > 0) {
    card.append(notes(blocked.map(row => `${row.name} needs ${usd(row.minimumRisk)} for its smallest order, above modeled risk ${row.initialGate === 'blocked' ? 'at the start' : 'after the loss streak'}.`)));
  }

  if (remaining === 0) {
    card.append(element('p', 'Booked P&L meets the goal.', 'hedge-callout'));
    return card;
  }
  if (missingSample) {
    card.append(element('p', 'Enter comparable wins, losses, average win in R, and completed trade pace to estimate the time remaining.', 'hedge-callout'));
  } else {
    card.append(table('Modeled time at your trade pace', ['Scenario', 'Win rate', 'Net geometric growth', 'Horizon'], [
      ['Observed sample', percentage(scenarios.base.winRate), percentage(Math.expm1(scenarios.base.logGrowth)), horizon(scenarios.base)],
      ['Lower win-rate estimate', percentage(scenarios.cautious.winRate), percentage(Math.expm1(scenarios.cautious.logGrowth)), horizon(scenarios.cautious)],
    ]));
    card.append(element('p', `${count.format(sample.count)} comparable trades · ${detail.format(sample.expectedR)}R average expectancy at the observed win rate. The cautious path uses the lower 95% Wilson bound for the win rate.`, 'hedge-help'));
    if (scenarios.base.status === 'projected') {
      card.append(table('When to update risk after booking gains', ['Checkpoint', 'New booked profit', 'Usable room', 'Modeled risk'], report.milestones.map(point => [
        percentage(point.fraction), usd(point.netProfit), usd(point.room), usd(point.risk),
      ])));
      if (report.rows.length > 1) {
        const limits = element('details', '', 'compound-risk-details');
        limits.append(element('summary', 'Modeled risk per Vest account at each checkpoint'), table('Risk per opportunity',
          ['Account', ...report.milestones.map(point => percentage(point.fraction))],
          report.rows.map((row, index) => [row.name, ...report.milestones.map(point => usd(point.accounts[index].risk))])));
        card.append(limits);
      }
    }
  }
  if (report.warnings.length && !blocked.length) card.append(notes(report.warnings));
  return card;
}

function exampleAccounts(amount) {
  const room = read('vestRoom');
  const minimumRisk = read('vestMinimum');
  return Array.from({ length: amount }, (_, index) => ({ id: `example-${index}`, name: `Vest ${index + 1}`, room, minimumRisk }));
}

function vestPlan(parameters) {
  const goal = read('vestGoal');
  const earned = read('vestEarned') ?? 0;
  const amount = read('vestCount');
  const example = source.value === 'example';
  const selected = checkedVestRows();
  if (example && (!Number.isInteger(amount) || amount < 1 || amount > 10)) {
    return { sections: [notes(['Choose a count from 1 to 10 for the Vest example.'])], ready: false };
  }
  if (!example && (!selected.length || selected.length > 10)) {
    return { sections: [notes(['Select 1 to 10 of your tracked Vest accounts.'])], ready: false };
  }
  const minimumRisk = read('vestMinimum');
  const accounts = example ? exampleAccounts(amount) : selected.map(row => ({
    id: row.dataset.vestProfile, name: row.querySelector('[data-vest-name]').textContent,
    room: number(row.querySelector('[data-vest-room]')), minimumRisk,
  }));
  const run = evaluate(accounts, goal, earned, parameters);
  const sections = [reportCard(example ? 'Vest shared goal · example' : 'Vest shared goal · saved profiles', run, parameters)];
  if (example && !run.errors.length && run.remaining > 0) {
    sections.push(table('Compare the same goal at different Vest account counts', ['Accounts', 'Profit per account', 'Starting group risk', 'Observed horizon', 'Cautious horizon'],
      [...new Set([3, 6, 10, amount])].sort((a, b) => a - b).map(size => {
        const comparison = evaluate(exampleAccounts(size), goal, earned, parameters);
        if (comparison.errors.length) return [String(size), usd(run.remaining / size), '—', 'Outside model range', 'Outside model range'];
        return [String(size), usd(run.remaining / size), usd(comparison.report.firstRisk),
          horizon(comparison.report.scenarios.base, run.missingSample), horizon(comparison.report.scenarios.cautious, run.missingSample)];
      })));
  }
  sections.push(element('p', 'Vest accounts can contribute toward the shared target. Their drawdown floors stay separate. A copied same-direction trade counts as one market opportunity for the group.', 'hedge-help'));
  return { sections, ready: !run.errors.length && !run.missingSample && ['projected', 'reached'].includes(run.report.scenarios.base.status) };
}

function individualPlans() {
  const sections = [];
  const budgetRows = [];
  let ready = false;
  const usedProfiles = new Set();
  for (const [index, row] of rowList().entries()) {
    const get = key => number(rowField(row, key));
    const basis = rowField(row, 'basis').value;
    const profile = rowField(row, 'profile').value;
    const equity = get('equity'), room = get('room'), goal = get('target'), amount = get('risk');
    const earned = get('earned') ?? 0;
    const minimum = get('minimum');
    const losses = read('sheetLosses'), keep = read('sheetKeep');
    const report = computeSheet({ equity, room, goal, earned, basis, amount, minimum, losses, keep });
    const inline = row.querySelector('[data-inline-risk]');
    row.querySelector('[data-risk-label]').textContent = basis === 'dollars' ? 'Risk per trade (USD)' : 'Risk per trade (%)';
    const title = rowField(row, 'name').value.trim() || `Account ${index + 1}`;
    let note = '';
    const duplicate = profile && usedProfiles.has(profile);
    if (duplicate) note = 'This saved account is already on this sheet.';
    else if (report.risk === null) {
      const custom = row.querySelector('[data-manual-risk]').open;
      if (!custom && amount === undefined) {
        note = !(room > 0) ? 'Start with remaining drawdown.'
          : !(goal > 0) ? 'Next, enter your profit goal.' : 'Ready to generate. No risk percentage needed.';
      }
      else if (!(Number.isFinite(room) && room >= 0)) note = 'Enter remaining drawdown to calculate the risk cap.';
      else if (basis === 'equity' && !(equity > 0)) note = 'Enter account equity to turn your percentage into dollars.';
      else if (report.requested === null) note = basis === 'dollars' ? 'Enter a dollar amount of $0 or more.' : 'Enter a risk percentage from 0 to 100.';
      else note = 'Check loss-streak settings: use a whole number above zero and a reserve from 0% to 100%.';
    } else {
      note = `Modeled risk: ${usd(report.risk)} per trade`;
      if (report.riskPctEquity !== null) note += ` · ${percentage(report.riskPctEquity)} of equity`;
      if (report.riskPctRoom !== null) note += ` · ${percentage(report.riskPctRoom)} of drawdown`;
      if (report.requested - report.risk >= 0.009) note += `. You entered ${usd(report.requested)}; the loss-streak cap lowers it.`;
      if (report.risk === 0) note += ' No risk available.';
      else if (report.blocked) note += ` Smallest order needs ${usd(minimum)} and does not fit.`;
      ready = true;
    }
    if (profile) usedProfiles.add(profile);
    budgetRows.push(!duplicate && report.risk !== null ? {
      id: profile || `compound-manual-${row.dataset.sheetRowId}`, name: title, saved: !!profile,
      room, risk: report.risk,
    } : null);
    if (report.risk === null && row.querySelector('[data-manual-risk]').open && report.roomPctEquity !== null) note += ` Drawdown: ${percentage(report.roomPctEquity)} of equity.`;
    inline.textContent = note;
    const card = element('section', '', 'compound-result-section');
    card.append(element('h3', title), element('p', note, 'hedge-callout'));
    if (!duplicate) {
      card.append(metrics([
        ['Account equity', usd(equity)], ['Remaining drawdown', usd(room)],
        ['Drawdown as % of equity', percentage(report.roomPctEquity)], ['Profit still needed', usd(report.remaining)],
        [`Drawdown after ${losses ?? 'modeled'} losses`, usd(report.afterStreak)],
      ]));
      if (report.steps.length) {
        card.append(table('Profit checkpoints, not time forecasts', ['Share of remaining goal', 'Additional closed profit', 'Equity', 'Drawdown', 'Risk per trade'], report.steps.map(point => [
          percentage(point.fraction), usd(point.added), usd(point.equity), usd(point.room),
          point.risk !== null && minimum > point.risk ? `${usd(point.risk)} · below minimum` : usd(point.risk),
        ])), element('p', 'Assumes gains stay in the account and the failure floor and reserve stay fixed. Update this sheet after payouts or floor changes.', 'hedge-help'));
      } else if (report.remaining === 0) card.append(element('p', 'Booked P&L meets the goal.', 'hedge-help'));
      else if (report.remaining === null) card.append(element('p', 'Enter a positive profit goal to show your checkpoints.', 'hedge-help'));
    }
    sections.push(card);
  }
  return { sections, ready, budgetRows };
}

function todayOddsAccounts() {
  return rowList().map((row,index)=>({
    name:rowField(row,'name').value.trim() || `Account ${index + 1}`,
    room:number(rowField(row,'room')), goal:number(rowField(row,'target')),
    earned:number(rowField(row,'earned')) ?? 0,
    minimum:number(rowField(row,'minimum')),
  }));
}
let oddsSnapshot = '';
function resetOdds(message='') {
  field('oddsResults').replaceChildren();
  field('oddsNotice').textContent = message;
  drawHorizonCheckpoints();
}
function syncOdds() {
  const input = JSON.stringify([activeSheet().id, todayOddsAccounts(), read('sheetLosses')]);
  if (input === oddsSnapshot) return;
  oddsSnapshot = input;
  const picker=field('oddsAccount'), selected=picker.value;
  picker.replaceChildren(...todayOddsAccounts().map((row,index)=>new Option(row.name,String(index))));
  if ([...picker.options].some(option=>option.value===selected)) picker.value=selected;
  resetOdds();
}
function update() {
  field('compoundVestFields').hidden = mode.value !== 'vest';
  field('compoundIndividualFields').hidden = mode.value === 'vest';
  field('vestExampleFields').hidden = source.value !== 'example';
  savedVest.hidden = source.value === 'example';
  const individualRows = rowList();
  for (const [index, row] of individualRows.entries()) {
    row.querySelector('[data-compound-title]').textContent = rowField(row, 'name').value.trim() || `Account ${index + 1}`;
    row.querySelector('[data-action="remove"]').disabled = individualRows.length === 1;
  }
  for (const row of savedRows()) {
    row.querySelector('[data-vest-room]').disabled = !row.querySelector('input[type="checkbox"]').checked;
  }
  field('compoundVestAssumptions').hidden = mode.value !== 'vest';
  field('compoundSingleGuard').hidden = mode.value === 'vest';
  field('scenarioControls').hidden = mode.value === 'vest';
  const plan = mode.value === 'vest' ? vestPlan(settings()) : individualPlans();
  field('sendToZones').hidden = mode.value === 'vest';
  field('compoundOdds').hidden = mode.value === 'vest';
  if (mode.value !== 'vest') syncOdds();
  field('viewVestPlan').hidden = mode.value !== 'vest';
  for (const id of ['compoundEarnedHelp', 'compoundMinimumHelp']) field(id).hidden = mode.value !== 'vest';
  if (mode.value === 'vest') field('compoundPlanOptions').open = true;
  results.replaceChildren(...plan.sections);
  results.hidden = false;
  status.dataset.state = plan.ready ? 'ready' : 'attention';
  status.textContent = mode.value === 'vest' ? (plan.ready ? 'Projection calculated from your inputs.' : 'See current risk below. Trade history is only needed for a time estimate.')
    : plan.ready ? 'Updates as you type. These are planning limits, not position sizes.' : 'Enter your account numbers to see a preview as you type.';
}

function addIndividual(saved) {
  const row = field('compoundIndividualTemplate').content.firstElementChild.cloneNode(true);
  row.dataset.compoundAccount = `manual-${nextRowId++}`;
  row.dataset.sheetRowId = saved?.rowId ?? crypto.randomUUID();
  const picker = rowField(row, 'profile');
  picker.replaceChildren(new Option('Manual account', ''), ...selectableProfiles.map(profile => new Option(profile.name, profile.id)));
  for (const input of row.querySelectorAll('[data-field]')) {
    if (typeof saved?.[input.dataset.field] !== 'string') continue;
    if (input !== picker || [...picker.options].some(option => option.value === saved.profile)) input.value = saved[input.dataset.field];
  }
  if (saved?.equity === undefined && picker.value) rowField(row, 'equity').value = selectableProfiles.find(profile => profile.id === picker.value)?.equity ?? '';
  rows.append(row);
  enhanceNumericInputs(row);
  return row;
}

function showPicker() {
  const groups = new Map();
  const options = [];
  const { aliases, visible } = indexCompoundBatches(library.sheets);
  for (const [index, sheet] of visible.entries()) {
    const option = new Option(sheet.name.trim() || `Sheet ${index + 1}`, sheet.id);
    if (!sheet.batch) { options.push(option); continue; }
    if (!groups.has(sheet.batch.id)) {
      const group = document.createElement('optgroup');
      group.label = sheet.batch.name;
      groups.set(sheet.batch.id, group);
      options.push(group);
    }
    groups.get(sheet.batch.id).append(option);
  }
  resultPicker.replaceChildren(...options.map(option => option.cloneNode(true)));
  sheetPicker.replaceChildren(...options);
  sheetPicker.value = resultPicker.value = activeSheet().id;
  field('resultPickerField').hidden = visible.length < 2;
  field('batchDuplicates').textContent = aliases.size
    ? `${aliases.size / 9} identical extra ${aliases.size === 9 ? 'set hidden' : 'sets hidden'}. Sheets with different settings or edits are still shown.` : '';
  field('sheetRemove').hidden = library.sheets.length < 2;
  field('sheetRemove').textContent = 'Delete sheet';
  delete field('sheetRemove').dataset.confirm;
}

function saveLibrary() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(library));
    field('sheetStatus').textContent = 'Saved in this browser. Cross-device updates require Account & Sync.';
    return true;
  } catch {
    field('sheetStatus').textContent = 'Could not save in this browser. Keep this page open to retain changes.';
    return false;
  }
}

function remember() {
  const values = Object.fromEntries(settingsFields.map(id => [id, field(id).value]));
  const accounts = rowList().map(row => ({ rowId: row.dataset.sheetRowId, ...Object.fromEntries([...row.querySelectorAll('[data-field]')].map(input => [input.dataset.field, input.value])) }));
  const selectedVest = checkedVestRows().map(row => row.dataset.vestProfile);
  const vestRooms = Object.fromEntries(savedRows().flatMap(row => {
    const room = row.querySelector('[data-vest-room]');
    return room.value !== room.defaultValue ? [[row.dataset.vestProfile, room.value]] : [];
  }));
  Object.assign(activeSheet(), { values, accounts, selectedVest, vestRooms });
  saveLibrary();
}

function loadSheet() {
  field('zoneSendNotice').textContent = '';
  const { aliases } = indexCompoundBatches(library.sheets);
  if (aliases.has(library.active)) library.active = aliases.get(library.active);
  const draft = activeSheet();
  const position=draft.positionTicket ? positionCompoundAccount(draft.positionTicket) : null;
  renderGoalRoadmap(field('ticketRoadmap'), position ?
    {goal:position.goal,reward:position.ticket?.reward,loss:position.ticket?.loss,room:position.room} : {},{costsIncluded:position?.ticket?.costsIncluded});
  const existingReward=draft.ticketAssumption??'';
  field('oddsReward').value=existingReward;
  sheetName.value = draft.name;
  for (const id of settingsFields) {
    const value = draft.values?.[id];
    const input = field(id);
    input.value = typeof value === 'string' && (input.tagName !== 'SELECT' || [...input.options].some(option => option.value === value)) ? value : defaults[id];
  }
  rows.replaceChildren();
  const restored = Array.isArray(draft.accounts) && draft.accounts.length ? draft.accounts : [{}];
  for (const row of restored) addIndividual(row);
  for (const row of savedRows()) {
    const id = row.dataset.vestProfile;
    row.querySelector('input[type="checkbox"]').checked = draft.selectedVest?.includes(id) ?? false;
    const input = row.querySelector('[data-vest-room]');
    input.value = Object.hasOwn(draft.vestRooms ?? {}, id) ? draft.vestRooms[id] : input.defaultValue;
  }
  showPicker();
  const scenario = activeSheet().batch;
  if (mode.value !== 'vest') field('compoundPlanOptions').open = false;
  field('scenarioNotice').textContent = scenario
    ? `${scenario.label} scenario. These are modeled loss budgets, not market-tested strategies or order sizes. High risk is not a flip plan.`
    : '';
  update();
}

if (profiles.vest.length) {
  savedVest.append(element('p', 'Saved room starts from your Risk Calculator snapshot. Adjust it to reflect closed equity.', 'hedge-help'));
  for (const profile of profiles.vest) {
    const row = element('div', '', 'compound-account compound-saved-profile');
    row.dataset.vestProfile = profile.id;
    const label = element('label', '', 'check-row');
    const checkbox = element('input');
    checkbox.type = 'checkbox';
    const name = element('span', profile.name);
    name.setAttribute('data-vest-name', '');
    label.append(checkbox, name);
    const roomLabel = element('label', '', 'field compound-field');
    const room = element('input');
    room.type = 'number';
    room.min = '0';
    room.step = 'any';
    room.inputMode = 'decimal';
    room.defaultValue = profile.room === null ? '' : String(profile.room);
    room.setAttribute('data-vest-room', '');
    roomLabel.append(element('span', 'Usable room from closed equity · USD', 'compound-field-caption'), room);
    row.append(label, roomLabel);
    savedVest.append(row);
  }
} else {
  const link = element('a', 'Open Vest Accounts', 'link-button');
  link.href = '../vest/';
  savedVest.append(element('p', 'Track your Vest accounts to select them here.', 'hedge-help'), link);
}

form.addEventListener('input', event => {
  const row = event.target.closest('[data-compound-account]');
  if (row && event.target.dataset.field === 'profile') {
    const profile = selectableProfiles.find(item => item.id === event.target.value);
    rowField(row, 'name').value = profile?.name ?? '';
    rowField(row, 'room').value = profile?.room ?? '';
    rowField(row, 'equity').value = profile?.equity ?? '';
    rowField(row, 'earned').value = '';
    rowField(row, 'minimum').value = '';
  }
  remember();
  update();
});
field('compoundAddIndividual').addEventListener('click', () => {
  const row = addIndividual();
  remember();
  update();
  rowField(row, 'profile').focus();
});
rows.addEventListener('click', event => {
  const button = event.target.closest('[data-action="remove"]');
  if (!button || rowList().length < 2) return;
  button.closest('[data-compound-account]').remove();
  remember();
  update();
  field('compoundAddIndividual').focus();
});
form.addEventListener('submit', event => {
  event.preventDefault();
  if (mode.value === 'individual') { field('makeScenarios').click(); return; }
  remember();
  update();
  field('compoundResultsTitle').focus();
});
for (const picker of [sheetPicker, resultPicker]) picker.addEventListener('change', () => {
  library.active = picker.value;
  loadSheet();
  saveLibrary();
});
form.addEventListener('toggle', event => {
  if (event.target.matches('[data-manual-risk]')) update();
}, true);
sheetName.addEventListener('input', () => {
  activeSheet().name = sheetName.value;
  showPicker();
  saveLibrary();
});
field('sheetNew').addEventListener('click', () => {
  const newSheet = { id: globalThis.crypto.randomUUID(), name: `Sheet ${library.sheets.length + 1}` };
  library.sheets.push(newSheet);
  library.active = newSheet.id;
  loadSheet();
  saveLibrary();
  sheetName.focus();
  sheetName.select();
});
field('sheetRemove').addEventListener('click', event => {
  const button = event.currentTarget;
  if (library.sheets.length < 2) return;
  if (button.dataset.confirm !== activeSheet().id) {
    button.dataset.confirm = activeSheet().id;
    button.textContent = 'Confirm delete sheet';
    return;
  }
  library.sheets = library.sheets.filter(sheet => sheet.id !== library.active);
  library.active = library.sheets[0].id;
  loadSheet();
  saveLibrary();
  sheetPicker.focus();
});
field('sendToZones').addEventListener('click', () => {
  if (mode.value !== 'individual') return;
  const notice = field('zoneSendNotice');
  const { budgetRows } = individualPlans();
  const missing = budgetRows.findIndex(row => row === null);
  if (missing >= 0) {
    notice.textContent = 'Finish the risk inputs for every account you want to send.';
    rowList()[missing]?.querySelector('[data-inline-risk]')?.scrollIntoView({ block: 'center' });
    return;
  }
  const token = crypto.randomUUID();
  const sheet = activeSheet();
  const title = (sheet.batch ? `${sheet.batch.name} · ` : '') + (sheet.name.trim() || 'Compound sheet');
  let session;
  try { session = sessionStorage; } catch {}
  if (!writeZoneHandoff(session, token, { sheet:title, accounts:budgetRows })) {
    notice.textContent = 'This browser blocked the handoff. You can still enter these amounts in the Zone Planner manually.';
    return;
  }
  remember();
  const target = new URL('../../guide/zones/', location.href);
  target.searchParams.set('sheet', token);
  location.assign(target);
});
field('makeScenarios').addEventListener('click', () => {
  const notice = field('scenarioNotice');
  const names = new Set();
  for (const [index, row] of rowList().entries()) {
    const name = rowField(row, 'name').value.trim() || `Account ${index + 1}`;
    const drawdown = rowField(row, 'room');
    const goal = rowField(row, 'target');
    const booked = number(rowField(row, 'earned')) ?? 0;
    const profile = rowField(row, 'profile').value;
    let invalid = null;
    let message = '';
    if (!(number(drawdown) > 0)) {
      invalid = drawdown; message = 'Enter a positive remaining drawdown';
    } else if (!(number(goal) > 0) || !Number.isFinite(number(goal) - booked)) {
      invalid = !Number.isFinite(booked) ? rowField(row, 'earned') : goal;
      message = 'Check the profit goal and closed P&L';
    } else if (profile && names.has(profile)) {
      invalid = rowField(row, 'profile'); message = 'Choose a different saved account';
    }
    if (invalid) {
      const details = invalid.closest('details');
      if (details) details.open = true;
      const prompt = `${name}: ${message} before generating sheets.`;
      notice.textContent = prompt;
      row.querySelector('[data-inline-risk]').textContent = prompt;
      invalid.focus();
      return;
    }
    if (profile) names.add(profile);
  }
  const lossInput = read('sheetLosses');
  const losses = Math.max(5, Number.isSafeInteger(lossInput) ? lossInput : 5);
  const presets = compoundPresets(losses);
  remember();
  const source = activeSheet();
  const groupName = source.batch?.name ?? (source.name.trim() || source.accounts[0]?.name.trim() || 'Account');
  const batchName = batchFamily(groupName);
  const used = new Set(library.sheets.map(sheet => sheet.batch?.name));
  let uniqueName = batchName;
  for (let i = 2; used.has(uniqueName); i++) uniqueName = `${batchName} · Batch ${i}`;
  const batchId = globalThis.crypto.randomUUID();
  const sheets = presets.map(({ label, keep, riskPercent }) => ({
    id: globalThis.crypto.randomUUID(), name: label,
    batch: { id: batchId, name: uniqueName, label },
    values: { ...source.values, compoundMode: 'individual', sheetLosses: String(losses), sheetKeep: String(keep) },
    accounts: source.accounts.map(account => ({ ...account, basis: 'room', risk: String(riskPercent) })),
    selectedVest: source.selectedVest, vestRooms: source.vestRooms,
  }));
  const existing = indexCompoundBatches(library.sheets).matching(sheets);
  if (!existing) library.sheets.push(...sheets);
  library.active = (existing ?? sheets).find(sheet => sheet.batch.label === 'Normal 2').id;
  loadSheet();
  saveLibrary();
  notice.textContent = (existing ? 'Opened your existing nine sheets. ' : `Saved 9 sheets under ${uniqueName}. `)
    + `Normal 2 models keeping 50% of drawdown after ${losses} losses. Switch sheets here.`;
  field('compoundResultsTitle').focus();
});
const showOdds = (p) => p > 0 && p < .0001 ? '<0.01%' : percentage(p);

function horizonTarget() {
  const account=todayOddsAccounts()[Number(field('oddsAccount').value)];
  return {account, target:profitNeeded({
    ...account, split:read('oddsSplit')/100, reserve:read('oddsReserve')??0, cutoff:read('oddsCutoff'),
  })};
}
function drawHorizonCheckpoints(report) {
  const {account,target}=horizonTarget();
  const checkpoints=element('div','','compound-horizon-cards');
  const pace=read('oddsPace');
  for (const days of compoundHorizonDays) {
    const trades=Number.isInteger(pace)&&pace>=1&&pace<=21 ? Math.floor(days*pace/7) : null;
    const card=element('article','','compound-horizon-card');
    card.append(element('h3',days+' days'),metrics([
      ['Booked P&L entered',account?.goal > 0 ? usd(account.earned) : '—'],
      ['Additional profit needed',usd(target)],
      ['Required per calendar day',usd(target === null ? null : target/days)],
      ['Planned trades',trades === null ? '—' : String(trades)],
      ['Required average per trade',usd(target !== null && trades > 0 ? target/trades : null)],
    ]));
    checkpoints.append(card);
  }
  const outlet=field('compoundHorizonCheckpoints');
  outlet.replaceChildren(checkpoints);
  if (!report) return;
  const windows=report.windows.filter(window=>compoundHorizonDays.includes(window.days));
  const sheetLabel=activeSheet().batch?.label;
  const compare=table('All nine risk scenarios at 30, 60, and 90 days',
    ['Scenario · starting risk',...windows.map(window=>window.days+' days')],windows[0].rows.map((row,index)=>[
      row.label+(row.label===sheetLabel?' (this sheet)':'')+' · '+usd(row.risk),
      ...windows.map(window=>{
        const result=window.rows[index];
        if(result.blocked) return 'Starting risk below minimum or zero';
        return [
          'Goal + active: '+showOdds(result.joint), 'Touched goal: '+showOdds(result.hit),
          'Still active: '+showOdds(result.active),
          'Minimum wins: '+(result.need===null ? 'Unreachable' : result.need+' / '+window.trades),
        ].join('\n');
      }),
    ]));
  compare.classList.add('compound-horizon-matrix');
  outlet.append(compare);
}
field('oddsForm').addEventListener('input', (event)=>{
  if(event.target===field('oddsReward')&&activeSheet().positionTicket){
    activeSheet().ticketAssumption=field('oddsReward').value;
    saveLibrary();
  }
  resetOdds('Run the comparison to apply your new assumptions.');
});
field('oddsForm').addEventListener('submit', event=>{
  event.preventDefault();
  const {account,target}=horizonTarget();
  if (target === null) {resetOdds('Enter valid drawdown, profit goal and payout settings for this account.');return;}
  if (target === 0) {resetOdds('The entered goal already fits your modeled profit and reserve. Check eligibility and actual balance before claiming.');return;}
  const report=modelCompoundOdds({
    room:account.room,goal:target,win:read('oddsWin')/100,reward:read('oddsReward'),pace:read('oddsPace'),
    streak:read('sheetLosses'),cutoff:read('oddsCutoff'),survival:read('oddsSurvival')/100, minimum:account.minimum,
    capStyle:field('oddsStyle').value,customDays:read('oddsCustom'),
  });
  if (!report) {resetOdds('Enter win rate, net winner in R, and a pace of 1–21 trades per week. The stop threshold must be below current drawdown.');return;}
  const targetText=`${account.name}: ${usd(target)} additional trading profit needed under these assumptions. `
    + 'Staying active means never reaching the drawdown cutoff in this model. No withdrawals until the deadline.';
  field('oddsNotice').textContent=targetText;
  drawHorizonCheckpoints(report);
  const methodology=element('p',
    'Required pace divides additional profit by days or planned trades. Planned trades = floor(days × trades/week ÷ 7). For each risk scenario, a win returns starting risk × net winner in R; a loss uses the full risk. Percentage mode instead recalculates risk as the same share of remaining drawdown. Goal + active means the profit goal is still met at the deadline without hitting the cutoff; touched goal counts reaching it any time before the deadline, even if it is lost later. Minimum wins is closing math only and does not guarantee a path avoids the cutoff. Risk is rounded down to cents.', 'hedge-help');
  const limits=element('p',
    'These are model probabilities, not real odds or payout eligibility. Trades are independent with a fixed win rate, one net winner size and one full-risk loss, no extra slippage, and a fixed floor. The smallest modeled order is checked at the start only, not after every trade. Trailing floors and changing market conditions are not modeled.', 'hedge-help');
  const extra=element('details','','compound-risk-details');
  extra.append(element('summary','Other deadlines and threshold comparison'),table(
    'Highest modeled goal rate among the nine above your active threshold',
    ['Days','Trades','Required avg per trade','Risk sheet','Goal + active','Still active'],report.windows.map(w=>[
      String(w.days),String(w.trades),usd(w.requiredAverage),w.best ? w.best.label+' · '+usd(w.best.risk) : 'No fit',
      w.best ? showOdds(w.best.joint) : '—',w.best ? showOdds(w.best.active) : '—',
    ])));
  field('oddsResults').replaceChildren(methodology,limits,extra);
});
if (new URLSearchParams(location.search).get('from')==='position') {
  let data;
  try {
    data=positionCompoundAccount(JSON.parse(sessionStorage.getItem(positionCompoundKey)));
    sessionStorage.removeItem(positionCompoundKey);
  } catch {}
  const age=data?Date.now()-data.createdAt:Infinity;
  if (age>=0&&age<600000) {
    const type={prop:'Prop',perp:'Perp',personal:'Live'}[data.ticket?.type];
    const label=type && data.ticket?.instrument ? type+' · '+data.ticket.instrument+' · '+data.ticket.tier : 'Position ticket';
    const modeledR=data.ticket?.costsIncluded ? data.ticket.reward/data.ticket.loss : 0;
    const newSheet={id:crypto.randomUUID(),name:label+' plan',
      positionTicket:data,ticketAssumption:modeledR>=.01&&modeledR<=100?String(Number(modeledR.toPrecision(10))):'',
      values:{compoundMode:'individual',sheetLosses:defaults.sheetLosses,sheetKeep:defaults.sheetKeep},
      accounts:[{name:label,basis:'dollars',equity:String(data.equity),
        room:String(data.room),risk:String(data.risk),target:data.goal===null?'':String(data.goal),
        minimum:data.minimum===null?'':String(data.minimum)}]};
    library.sheets.push(newSheet);library.active=newSheet.id;
    const saved=saveLibrary();
    field('positionImportNotice').textContent=(saved?'New sheet created':'New sheet prepared, but this browser could not save it')+' from your position ticket. Existing sheets were not changed. The ticket goal chart keeps the original size and levels. Compound scenarios may further tighten risk; enter observed win rate and trade frequency. No win was booked.';
  } else field('positionImportNotice').textContent='No current position ticket was found in this tab. You can still enter your plan manually.';
  history.replaceState(null,'',location.pathname+location.hash);
}
loadSheet();
