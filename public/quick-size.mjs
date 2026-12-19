import { PHIDIAS_ADVENT_2026 } from './contests.mjs';
import { getHeadroom, sizePosition, resolveSizingSpec } from './engine.mjs';

const drawdownPercents = [100, 75, 50, 25];
const capitalPercents = [0.25, 0.5, 1, 2, 5];
const singularUnits = { points: 'point', ticks: 'tick', pips: 'pip' };
const numberFormat = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 15 });

function number(value) {
  if (value == null || (typeof value === 'string' && !value.trim())) return null;
  return typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
}

function nonnegative(value) {
  return Number.isFinite(value) && value >= 0;
}

/** Model a saved account and alternative loss allowances at independently entered stop widths. */
export function buildQuickSizeGrid({
  account = {}, instrument = {}, mode = 'drawdown', stopUnit = 'points', stopDistances = [],
  accountEquity, drawdownRoom, entry, side = 'long', riskFraction, slippageTicks, spreadTicks,
  feePerUnit, stressExtraTicks, now, enforceSetupCap, paperOnly,
} = {}) {
  const errors = [];
  const scenarioErrors = [];
  const minimumOrder = Number(resolveSizingSpec(instrument,entry).minNotionalQuote);
  const requiresEntry = Number.isFinite(minimumOrder) && minimumOrder > 0;
  const contestId = PHIDIAS_ADVENT_2026.id;
  const isContest = account.id === contestId || account.contestId === contestId;
  const output = { rows: [], columns: [], errors, scenarioErrors, requiresEntry, isContest };
  const widths = Array.isArray(stopDistances) ? stopDistances.map(number) : [];

  if (mode !== 'drawdown' && mode !== 'capital') errors.push('Choose a drawdown or equity comparison.');
  if (!Object.hasOwn(singularUnits, stopUnit)) errors.push('Use points, ticks or pips for the stop width.');
  if (!widths.length || widths.length > 6 || widths.some(width => !Number.isFinite(width) || width <= 0)) {
    errors.push('Enter one to six positive stop widths, separated by commas.');
  }
  // The account budget is independent of the stop widths. Reuse engine clamps even if the widths are unfinished.
  output.currentBudget = sizePosition({account,instrument,side,riskFraction,slippageTicks,spreadTicks,
    feePerUnit,stressExtraTicks,now,enforceSetupCap,paperOnly,distanceOnly:true,stopMode:'points',stopInput:NaN,targetMode:'none'}).budget;
  if (errors.length) return output;

  output.columns = [...new Set(widths)].map((distance, index) => ({
    id: `stop-${index + 1}`,
    label: `${numberFormat.format(distance)} ${distance === 1 ? singularUnits[stopUnit] : stopUnit}`,
    distance,
  }));
  const currentEquity = number(account.equity);
  const currentRoom = getHeadroom(account)?.usable ?? null;
  const alternativeEquity = isContest ? null : number(accountEquity);
  const alternativeRoom = isContest ? null : number(drawdownRoom);
  const isHypothetical = alternativeEquity !== null || alternativeRoom !== null;
  const scenarioEquity = alternativeEquity ?? currentEquity;
  const scenarioRoom = alternativeRoom ?? currentRoom;

  function appendRow(id, label, equity, allowance, sizingAccount, hypothetical = false) {
    const cells = output.columns.map(({ distance }) => sizePosition({
      account: sizingAccount, instrument, entry, side, riskFraction, slippageTicks, spreadTicks, feePerUnit,
      stressExtraTicks, now, enforceSetupCap, paperOnly, distanceOnly: true, stopMode: stopUnit, stopInput: distance,
      targetMode: 'none', usableDrawdownLimit: allowance ?? undefined,
    }));
    output.rows.push({
      id, label, equity: Number.isFinite(equity) ? equity : null, allowance, budget: cells[0].budget,
      cells, isHypothetical: hypothetical,
    });
  }

  appendRow('current', 'Current account', currentEquity, currentRoom, account);

  if (isHypothetical && (!nonnegative(scenarioEquity) || !nonnegative(scenarioRoom) || scenarioRoom > scenarioEquity)) {
    scenarioErrors.push('Enter nonnegative example equity and usable drawdown. Usable drawdown must fit within that equity.');
    return output;
  }
  if (scenarioRoom === null || (mode === 'capital' && !nonnegative(scenarioEquity))) return output;

  const referenceAccount = isHypothetical ? {
    ...account, equity: scenarioEquity, floor: scenarioEquity - scenarioRoom, reserve: 0, committedRisk: 0, verified: false,
  } : account;
  const isCapital = mode === 'capital';
  for (const percent of isCapital ? capitalPercents : drawdownPercents) {
    const allowance = Math.min(scenarioRoom, (isCapital ? scenarioEquity : scenarioRoom) * (percent / 100));
    appendRow(`${mode}-${percent}`, `${percent}% of ${isCapital ? 'equity' : 'drawdown'}`, scenarioEquity, allowance, referenceAccount, isHypothetical);
  }
  return output;
}

/** Convert a dollar loss ceiling and stop width to the selected venue's native quantity. */
export function sizeQuickDollars({account, instrument, side = 'long', riskFraction, slippageTicks,
  spreadTicks, feePerUnit, stressExtraTicks, now, enforceSetupCap, paperOnly, dollars, stopUnit, stopDistance, entry} = {}) {
  return sizePosition({account, instrument, side, riskFraction, slippageTicks, spreadTicks, feePerUnit,
    stressExtraTicks, now, enforceSetupCap, paperOnly, entry, dollarCap: number(dollars) ?? NaN,
    distanceOnly: true, stopMode: stopUnit, stopInput: stopDistance, targetMode: 'none'});
}
