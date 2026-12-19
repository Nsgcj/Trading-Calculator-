import { MODES, fmt, usd, resolveSizingSpec, executionCopyAllowed } from './engine.mjs';
import { buildQuickSizeGrid, sizeQuickDollars } from './quick-size.mjs';

const byId = id => document.getElementById(id);
const stopUnits = ['points', 'ticks', 'pips'];
const tickWidths = [5, 10, 20, 40, 80];
const pipWidths = [5, 10, 15, 20, 30];
const pointWidths = {
  NQ: [5, 10, 20, 30, 50],
  ES: [2, 4, 6, 10, 15],
  RTY: [2, 4, 6, 10, 15],
  YM: [10, 20, 40, 60, 100],
  GC: [1, 2, 4, 6, 10],
  CL: [0.1, 0.2, 0.3, 0.5, 1],
  SI: [0.025, 0.05, 0.1, 0.2, 0.4],
  NG: [0.01, 0.02, 0.04, 0.08, 0.12],
  BTC: [25, 50, 100, 200, 400],
  ETH: [2, 4, 8, 12, 20],
  SOL: [0.1, 0.25, 0.5, 1, 2],
  STOCK: [0.25, 0.5, 1, 2, 3],
};

function make(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function defaultsFor(instrument, stopUnit) {
  if (stopUnit === 'pips') return pipWidths;
  if (stopUnit === 'ticks') return tickWidths;
  const width = Number(instrument.tickSize);
  return pointWidths[instrument.reference] ?? (width > 0
    ? tickWidths.map(ticks => Number((ticks * width).toPrecision(12)))
    : [0.1, 0.25, 0.5, 1, 2]);
}

function readOptional(input) {
  if (input.validity.badInput) return NaN;
  return input.value === '' ? undefined : input.valueAsNumber;
}

function money(value) {
  return value > 0 && value < 0.01 ? '<$0.01' : usd(value);
}

function copyOptions(from, to) {
  to.replaceChildren(...[...from.children].map(node => node.cloneNode(true)));
  to.value = from.value;
}

function resultLabel(result, unit) {
  if (result.quantity === undefined) return 'No size';
  return `${fmt(result.quantity, 12)} ${unit}`;
}

export function createQuickSize({ settings, save, selectAccount, selectInstrument, selectMode }) {
  const section = byId('quick-size');
  const account = byId('quickAccount');
  const instrument = byId('quickInstrument');
  const riskMode = byId('quickRiskMode');
  const basis = byId('quickBasis');
  const stopUnit = byId('quickStopUnit');
  const stops = byId('quickStops');
  const entry = byId('quickEntry');
  const comparison = byId('quickComparison');
  const equity = byId('quickEquity');
  const drawdown = byId('quickDrawdown');
  const grid = byId('quickGrid');
  const status = byId('quickStatus');
  const selection = byId('quickSelection');
  const dollars = byId('quickDollars');
  const distance = byId('quickDistance');
  const dollarResult = byId('quickDollarResult');
  const view = byId('quickView');
  let comparing = false;
  let current;
  let selected = null;
  let selectedButton;

  basis.value = settings.basis === 'capital' ? 'capital' : 'drawdown';
  settings.stopUnitByInstrument ??= {};
  settings.stopsByInstrument ??= {};
  riskMode.replaceChildren(...Object.entries(MODES).map(([key, mode]) => new Option(mode.label, key)));

  const stopsKey = () => `${stopUnit.value}|${current.instrument.id}`;
  function updateStopInput() {
    stops.value = typeof settings.stopsByInstrument[stopsKey()] === 'string' ? settings.stopsByInstrument[stopsKey()] : '';
    stops.placeholder = defaultsFor(current.instrument, stopUnit.value).join(', ');
  }

  function appendCopy(container, quantity) {
    const copy = make('button', 'Copy size', 'quick-copy');
    copy.type = 'button';
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(String(quantity));
        copy.textContent = 'Size copied';
      } catch {
        copy.textContent = 'Clipboard unavailable';
      }
    });
    container.append(copy);
  }

  function renderDollars(referencePrice) {
    const requested = readOptional(dollars);
    const width = readOptional(distance);
    const panel = make('div');
    if (requested === undefined || width === undefined) {
      panel.append(make('p', 'Enter your dollar risk and stop distance for one position size.', 'quick-selection-meta'));
      dollarResult.replaceChildren(panel);
      return;
    }
    const result = sizeQuickDollars({...current, dollars: requested,
      stopDistance: width, stopUnit: stopUnit.value, entry: referencePrice});
    const unit = current.instrument.unit || 'units';
    const quantityLabel = result.quantity === undefined ? 'No size' : resultLabel(result, unit);
    const suffix = result.planOnly ? ' · Planning only' : current.specPending ? ' · Refreshing specs'
      : result.status === 'VERIFY' ? ' · Verify settings' : '';
    panel.append(make('strong', quantityLabel + suffix, 'quick-selection-quantity'));
    const info = [];
    if (Number.isFinite(result.risk)) info.push(money(result.risk) + ' modeled loss incl. entered costs');
    if (Number.isFinite(result.budget) && result.budget < requested) info.push(
      'Current risk mode or account limits cap this at ' + money(result.budget));
    if (Number.isFinite(result.minimumUnitRisk)) info.push(money(result.minimumUnitRisk) + ' risk at the minimum size');
    if (info.length) panel.append(make('p', info.join(' · '), 'quick-selection-meta'));
    const messages = result.errors?.length ? result.errors : result.warnings;
    if (messages?.length) {
      const list = make('ul', '', result.errors?.length ? 'quick-error' : 'quick-selection-notes');
      list.append(...messages.map(message => make('li', message)));
      panel.append(list);
    }
    dollarResult.replaceChildren(panel);
    if (executionCopyAllowed(result,{pending:current.specPending})) appendCopy(dollarResult, result.quantity);
  }

  function showCell(row, column, result, unit, button) {
    selectedButton?.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
    selectedButton = button;
    selected = { row: row.id, distance: column.distance };
    const heading = make('strong', resultLabel(result, unit), 'quick-selection-quantity');
    const info = [
      row.isHypothetical ? `Scenario · ${row.label}` : row.label,
      column.label,
      `${money(row.budget)} risk budget`,
    ];
    if (result.quantity !== undefined) {
      info.push(`${money(result.risk)} modeled loss`);
      if (Number.isFinite(result.roundTripCosts)) info.push(`${money(result.roundTripCosts)} modeled costs`);
      if (Number.isFinite(result.stopTicks)) info.push(`${fmt(result.stopTicks, 8)} price ticks after rounding`);
    } else if (Number.isFinite(result.minimumUnitRisk)) {
      info.push(`${money(result.minimumUnitRisk)} risk at the minimum size`);
    }
    const text = make('div');
    text.append(heading, make('p', info.join(' · '), 'quick-selection-meta'));
    const messages = result.errors?.length ? result.errors : result.warnings;
    if (messages?.length) {
      const list = make('ul', '', result.errors?.length ? 'quick-error' : 'quick-selection-notes');
      list.append(...messages.map(message => make('li', message)));
      text.append(list);
    }
    selection.replaceChildren(text);
    if (!row.isHypothetical && executionCopyAllowed(result,{pending:current.specPending})) {
      appendCopy(selection, result.quantity);
    }
  }

  function renderTable(report, unit) {
    const table = make('table', '', 'quick-table');
    table.setAttribute('aria-label', 'Maximum position sizes and modeled losses');
    const head = table.createTHead().insertRow();
    const first = make('th', 'Loss allowance');
    first.scope = 'col';
    head.append(first);
    for (const column of report.columns) {
      const th = make('th', column.label);
      th.scope = 'col';
      head.append(th);
    }
    const body = table.createTBody();
    let activeCell;
    for (const row of report.rows) {
      const line = body.insertRow();
      if (row.id === 'current') line.className = 'quick-current-row';
      const rowTitle = make('th', row.isHypothetical ? `Scenario · ${row.label}` : row.label);
      rowTitle.scope = 'row';
      rowTitle.append(make('small', `${money(row.equity)} equity · ${money(row.allowance)} room`, 'quick-row-meta'),
        make('small', `${money(row.budget)} risk budget`, 'quick-row-meta'));
      line.append(rowTitle);
      row.cells.forEach((result, index) => {
        const column = report.columns[index];
        const button = make('button', '', 'quick-cell');
        button.type = 'button';
        button.dataset.status = result.status.toLowerCase();
        button.setAttribute('aria-pressed', 'false');
        const detail = result.quantity === undefined ? (result.errors?.[0]||'Check limits')
          : `${result.status === 'VERIFY' ? 'Est. ' : ''}${money(result.risk)} loss`;
        const quantity = resultLabel(result, unit);
        button.append(make('strong', quantity), make('small', result.planOnly ? 'Planning only' : detail));
        button.setAttribute('aria-label', `${rowTitle.firstChild.textContent}, ${column.label}, ${quantity}, ${result.planOnly ? 'planning only' : detail}`);
        button.addEventListener('click', () => showCell(row, column, result, unit, button));
        line.insertCell().append(button);
        if (selected?.row === row.id && selected.distance === column.distance) activeCell = [row, column, result, unit, button];
      });
    }
    const restoreFocus = Boolean(grid.contains(document.activeElement) && document.activeElement.matches('.quick-cell'));
    grid.replaceChildren(table);
    if (activeCell) {
      showCell(...activeCell);
      if (restoreFocus) activeCell[4].focus({ preventScroll: true });
    } else {
      selected = null;
      selectedButton = undefined;
      selection.replaceChildren(make('p', 'Select a size for its modeled loss and sizing details.', 'quick-selection-meta'));
    }
  }

  function update() {
    if (!current || !section.open) return;
    const contract = current.instrument;
    const requiredEntry = Number(resolveSizingSpec(contract,current.entry).minNotionalQuote) > 0;
    const inheritedPrice = Number.isFinite(current.entry) && current.entry > 0 ? current.entry : undefined;
    const referencePrice = readOptional(entry) ?? inheritedPrice;
    entry.placeholder = inheritedPrice === undefined ? '' : String(inheritedPrice);
    byId('quickEntryField').hidden = !requiredEntry;
    if (!comparing) return renderDollars(referencePrice);
    const customStops = stops.value.trim();
    const stopDistances = customStops ? customStops.split(',').map(value => Number(value.trim())) : defaultsFor(contract, stopUnit.value);
    const report = buildQuickSizeGrid({
      ...current,
      mode: basis.value,
      stopUnit: stopUnit.value,
      stopDistances,
      accountEquity: readOptional(equity),
      drawdownRoom: readOptional(drawdown),
      entry: requiredEntry ? referencePrice : undefined,
    });
    comparison.hidden = report.isContest;
    const issues = [...report.errors, ...report.scenarioErrors];
    const messages = issues.slice();
    if (current.specPending) messages.push('Refreshing exchange rules. Sizes update when the lookup finishes.');
    if (requiredEntry && !(referencePrice > 0)) messages.push('Enter a positive price to check this instrument’s minimum order value.');
    if (!issues.length && !messages.length) {
      const fraction = Number.isFinite(current.riskFraction) ? `${fmt(current.riskFraction * 100, 4)}%` : 'an unset fraction';
      messages.push(`This mode risks ${fraction} of each row’s loss allowance, subject to the account’s daily cap.`);
    }
    status.classList.toggle('quick-error', Boolean(issues.length));
    status.textContent = messages.join(' ');
    byId('quickEarly').textContent = Number.isFinite(report.currentBudget)
      ? 'Current idea budget: '+money(report.currentBudget)+' per account, before choosing a stop width.'
      : 'To estimate a dollar budget, enter current account equity, failure floor and reserve.';
    grid.hidden = !report.rows.length;
    selection.hidden = grid.hidden;
    if (grid.hidden) {
      grid.replaceChildren();
      selection.replaceChildren();
      selectedButton = undefined;
    } else renderTable(report, contract.unit || 'units');
    return report;
  }

  function render(params, mode) {
    const instrumentChanged = current?.instrument.id !== params.instrument.id;
    const accountChanged = current?.account.id !== params.account.id;
    current = params;
    account.value = params.account.id;
    instrument.value = params.instrument.id;
    riskMode.value = mode;
    const hasPips = Number(params.instrument.pipSize) > 0;
    stopUnit.querySelector('[value="pips"]').disabled = !hasPips;
    if (instrumentChanged) {
      entry.value = '';
      distance.value = '';
    }
    if (instrumentChanged || (stopUnit.value === 'pips' && !hasPips)) {
      const savedUnit = settings.stopUnitByInstrument[params.instrument.id];
      stopUnit.value = stopUnits.includes(savedUnit) && (savedUnit !== 'pips' || hasPips) ? savedUnit : hasPips ? 'pips' : 'points';
      updateStopInput();
    }
    if (accountChanged) {
      equity.value = '';
      drawdown.value = '';
      comparison.open = false;
    }
    if (accountChanged || instrumentChanged) selected = null;
    update();
  }

  account.addEventListener('change', () => selectAccount(account.value));
  instrument.addEventListener('change', () => selectInstrument(instrument.value));
  riskMode.addEventListener('change', () => selectMode(riskMode.value));
  basis.addEventListener('change', () => {
    settings.basis = basis.value;
    save();
    update();
  });
  stopUnit.addEventListener('change', () => {
    settings.stopUnitByInstrument[current.instrument.id] = stopUnit.value;
    distance.value = '';
    updateStopInput();
    selected = null;
    save();
    update();
  });
  stops.addEventListener('input', () => {
    const report = update();
    if (!report || report.errors.length) return;
    settings.stopsByInstrument[stopsKey()] = stops.value;
    save();
  });
  view.addEventListener('click', () => {
    comparing = !comparing;
    view.setAttribute('aria-pressed', String(comparing));
    view.textContent = comparing ? 'Back to dollar sizing' : 'Compare sizes across stops';
    for (const field of section.querySelectorAll('[data-quick-single]')) field.hidden = comparing;
    for (const field of section.querySelectorAll('[data-quick-grid]')) field.hidden = !comparing;
    dollarResult.hidden = comparing;
    byId('quickGridView').hidden = !comparing;
    update();
  });
  for (const input of [entry, equity, drawdown, dollars, distance]) input.addEventListener('input', update);
  section.addEventListener('toggle', update);
  const openFromLink = () => { section.open = true; };
  document.querySelector('a[href="#quick-size"]').addEventListener('click', () => {
    openFromLink();
    section.querySelector('summary').focus({ preventScroll: true });
  });
  if (window.location.hash === '#quick-size') openFromLink();
  window.addEventListener('hashchange', () => {
    if (window.location.hash === '#quick-size') openFromLink();
  });

  return {
    syncAccounts: source => copyOptions(source, account),
    syncInstruments: source => copyOptions(source, instrument),
    render,
  };
}
