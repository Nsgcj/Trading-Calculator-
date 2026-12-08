import { getHeadroom, resolveSizingSpec, sizePosition } from './engine.mjs';
import { decimal, decimalNumber, snap } from './decimal-grid.mjs';

export const comparisonTiers = Object.freeze([
  { key: 'low', label: 'Low', initial: 2 },
  { key: 'medium', label: 'Medium', initial: 5 },
  { key: 'high', label: 'High', initial: 15 },
]);

const positive = value => Number.isFinite(value) && value > 0;

export function compareCompoundRisk({
  account, instrument, percentages = {}, averageStop, averageTarget, entry, side = 'long',
  slippageTicks = 0, spreadTicks = 0, feePerUnit = 0,
} = {}) {
  const usable = account ? getHeadroom(account)?.usable : undefined;
  const problem = !account ? 'Choose a saved account.'
    : !Number.isFinite(usable) ? 'Set this account’s current equity and failure floor in Risk Calculator.'
    : usable <= 0 ? 'No usable drawdown remains.'
    : !instrument || instrument.platform !== account.platform ? 'Choose a matching execution instrument.'
    : !positive(averageStop) || !positive(averageTarget) ? 'Enter the average stop and target distances for this instrument.'
    : entry !== undefined && !positive(entry) ? 'Enter a positive reference price or leave it blank.'
    : [slippageTicks, spreadTicks, feePerUnit].some(value => !Number.isFinite(value) || value < 0) ? 'Costs cannot be negative.'
    : null;
  if (problem) return { problem, usable, rows: [] };
  const spec = resolveSizingSpec(instrument, entry);
  if (!positive(spec.tickSize)) return { problem: 'The instrument is missing its tick size.', usable, rows: [] };
  const stopDistance = decimalNumber(snap(decimal(averageStop), decimal(spec.tickSize), 'up'));
  const targetDistance = decimalNumber(snap(decimal(averageTarget), decimal(spec.tickSize), 'down'));
  if (!positive(targetDistance)) return { problem: 'Average target must be at least one price tick.', usable, rows: [] };
  if (positive(entry) && (side === 'long' ? stopDistance >= entry : targetDistance >= entry)) {
    return { problem: 'The modeled stop or target would reach a nonpositive price.', usable, rows: [] };
  }
  const rows = comparisonTiers.map(tier => {
    const percent = percentages[tier.key];
    if (!positive(percent) || percent > 100) return { ...tier, percent, problem: 'Enter risk above 0% and up to 100%.' };
    const run = sizePosition({ account, instrument, side, entry, riskFraction: percent / 100, distanceOnly: true,
      stopMode: 'points', stopInput: averageStop, targetMode: 'none', slippageTicks, spreadTicks, feePerUnit });
    const base = { ...tier, percent, budget: run.budget, stopDistance, targetDistance };
    if (!positive(run.quantity)) return { ...base, problem: run.errors?.[0] ?? 'No size fits.' };
    const reward = targetDistance * run.pointValueUSD * run.quantity - run.roundTripCosts;
    return { ...base, unit: spec.unit, quantity: run.quantity, loss: run.risk, reward,
      rr: reward / run.risk, status: run.status, warnings: run.warnings };
  });
  return { usable, rows };
}
