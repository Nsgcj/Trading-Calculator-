import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_ACCOUNTS, DEFAULT_INSTRUMENTS } from '../public/engine.mjs';
import { DEFAULT_CONTEST_ACCOUNT } from '../public/contests.mjs';
import { buildQuickSizeGrid, sizeQuickDollars } from '../public/quick-size.mjs';

const mnq = DEFAULT_INSTRUMENTS.find(spec => spec.id === 'f-mnq');
const account = { ...DEFAULT_ACCOUNTS.find(profile => profile.id === 'mff'), reserve: 100, verified: true, noDailyLimit: true };
const setup = { account, instrument: mnq, riskFraction: 0.05, stopDistances: [10, 10.12], slippageTicks: 2, spreadTicks: 1, feePerUnit: 0.5 };

test('quick sizing uses stop widths without a ticket price and rounds outward before sizing', () => {
  const grid = buildQuickSizeGrid(setup);
  assert.equal(grid.requiresEntry, false);
  assert.deepEqual(grid.rows.map(row => row.id), ['current', 'drawdown-100', 'drawdown-75', 'drawdown-50', 'drawdown-25']);
  const [current, , upper, half, lower] = grid.rows;
  assert.equal(current.equity, 25000);
  assert.equal(current.allowance, 900);
  assert.equal(current.budget, 45);
  assert.equal(current.cells[0].risk, 44);
  assert.equal(current.cells[0].status, 'CALCULATED');
  assert.equal(current.cells[0].entry, undefined);
  assert.equal(current.cells[0].stop, undefined);
  assert.equal(current.cells[0].target, undefined);
  assert.equal(current.cells[0].notionalUSD, undefined);
  assert.equal(current.cells[1].stopDistance, 10.25);
  assert.equal(current.cells[1].quantity, 2);
  assert.equal(current.cells[1].risk, 45);
  assert.equal(upper.cells[0].quantity, 1);
  assert.equal(half.cells[0].quantity, 1);
  assert.match(lower.cells[0].errors[0], /smallest order/);
});

test('equity percentages are allowances capped by drawdown before applying mode and daily limits', () => {
  const grid = buildQuickSizeGrid({
    ...setup, account: { ...account, noDailyLimit: false, dailyRemaining: 18, maxQuantity: 1 },
    mode: 'capital', stopUnit: 'ticks', stopDistances: [2],
  });
  assert.deepEqual(grid.rows.map(row => row.allowance), [900, 62.5, 125, 250, 500, 900]);
  assert.deepEqual(grid.rows.map(row => row.budget), [18, 3.125, 6.25, 12.5, 18, 18]);
  assert.equal(grid.columns[0].label, '2 ticks');
  assert.equal(grid.rows[0].cells[0].quantity, 1);
  assert.equal(grid.rows[0].cells[0].risk, 3);
});

test('hypothetical overrides keep the current account and its limits intact', () => {
  const grid = buildQuickSizeGrid({ ...setup, accountEquity: 50000, drawdownRoom: 1400, mode: 'capital' });
  const [current, , , , , last] = grid.rows;
  assert.deepEqual([current.equity, current.allowance, current.budget, current.isHypothetical], [25000, 900, 45, false]);
  assert.deepEqual([last.equity, last.allowance, last.budget, last.isHypothetical], [50000, 1400, 70, true]);
  assert.equal(last.cells[0].status, 'VERIFY');
  assert.equal(account.equity, 25000);
  const independent = buildQuickSizeGrid({ ...setup, drawdownRoom: 1400 });
  assert.deepEqual([independent.rows[1].equity, independent.rows[1].allowance], [25000, 1400]);
  const missingProfile = buildQuickSizeGrid({ ...setup, account: { platform: 'futures' }, accountEquity: 50000, drawdownRoom: 1400 });
  assert.equal(missingProfile.rows[0].cells[0].status, 'BLOCKED');
  assert.equal(missingProfile.rows[1].cells[0].quantity, 3);
  const invalid = buildQuickSizeGrid({ ...setup, accountEquity: 100, drawdownRoom: 101 });
  assert.equal(invalid.rows.length, 1);
  assert.equal(invalid.rows[0].cells[0].quantity, 2);
  assert.match(invalid.scenarioErrors[0], /within that equity/);
});

test('quick sizing uses FX pip values and fractional quantity steps', () => {
  const instrument = { ...DEFAULT_INSTRUMENTS.find(spec => spec.id === 'fx-eur'), verified: true };
  const grid = buildQuickSizeGrid({ ...setup, account: { ...account, platform: 'custom' }, instrument, stopUnit: 'pips', stopDistances: [15] });
  const [cell] = grid.rows[0].cells;
  assert.equal(cell.status, 'CALCULATED');
  assert.equal(cell.quantity, 0.29);
  assert.equal(cell.stopTicks, 150);
  assert.ok(Math.abs(cell.risk - 44.515) < 1e-10);
});

test('a positive venue order value needs a reference price and checks quote-currency notional', () => {
  const instrument = { ...mnq, quoteToUSD: 2, minNotionalQuote: 400 };
  const input = { ...setup, instrument, stopDistances: [2] };
  const missing = buildQuickSizeGrid(input);
  assert.equal(missing.requiresEntry, true);
  assert.match(missing.rows[0].cells[0].errors[0], /positive reference price/);
  const low = buildQuickSizeGrid({ ...input, entry: 40 });
  assert.match(low.rows[0].cells[0].errors[0], /below the entered venue minimum/);
  const meets = buildQuickSizeGrid({ ...input, entry: 100 });
  assert.equal(meets.rows[0].cells[0].quantity, 3);
  assert.equal(meets.rows[0].cells[0].notionalUSD, 1200);
  const invalid = buildQuickSizeGrid({ ...input, stopDistances: [0] });
  assert.equal(invalid.requiresEntry, true);
  assert.equal(invalid.rows.length, 0);
  assert.match(invalid.errors[0], /positive stop widths/);
});

test('contest scenarios retain the fixed floor, caps and inactive-session state', () => {
  const grid = buildQuickSizeGrid({
    ...setup, account: { ...DEFAULT_CONTEST_ACCOUNT, verified: true }, instrument: DEFAULT_INSTRUMENTS.find(spec => spec.id === 'f-nq'),
    riskFraction: 0.6, stopDistances: [1], accountEquity: 50000, drawdownRoom: 1400, now: '2026-11-30T16:00:00-05:00',
  });
  assert.equal(grid.isContest, true);
  assert.ok(grid.rows.every(row => row.equity === 10000 && !row.isHypothetical));
  assert.equal(grid.rows[0].cells[0].quantity, 25);
  assert.equal(grid.rows[0].cells[0].effectiveQuantityLimit, 25);
  assert.equal(grid.rows[0].cells[0].status, 'VERIFY');
  assert.equal(grid.rows[0].cells[0].planOnly, true);
});

test('quick sizing stays above the failure floor at a custom 100% risk setting', () => {
  const grid = buildQuickSizeGrid({
    ...setup, account: { ...account, equity: 100, floor: 80, reserve: 0 },
    riskFraction: 1, stopDistances: [5, 10], slippageTicks: 0, spreadTicks: 0, feePerUnit: 0,
  });
  const [smaller, larger] = grid.rows[0].cells;
  assert.equal(smaller.quantity, 1);
  assert.equal(smaller.postStopEquity, 90);
  assert.match(larger.errors[0], /smallest order would reach the account floor/);
});

const vestAccount = { platform: 'vest', equity: 500, floor: 490, reserve: 0, verified: true, noDailyLimit: true };
const vestExample = { ...DEFAULT_INSTRUMENTS.find(spec => spec.id === 'vest-es'), verified: true,
  quantityStep: 0.0001, minQuantity: 0.0001 };
const dollarsInput = { account: vestAccount, instrument: vestExample, dollars: 1, riskFraction: 0.2,
  stopUnit: 'points', stopDistance: 20.5, spreadTicks: 1, slippageTicks: 1, feePerUnit: 0.05 };

test('direct dollar sizing models costs and rounds down to the Vest order increment', () => {
  const result = sizeQuickDollars(dollarsInput);
  assert.equal(result.budget, 1);
  assert.equal(result.quantity, 0.0475);
  assert.ok(result.risk <= 1 && (result.quantity + vestExample.quantityStep) * result.perUnitLoss > 1);
});

test('direct dollar sizing never bypasses risk mode, daily loss, drawdown or minimum size', () => {
  const input = { ...dollarsInput, dollars: 3 };
  assert.equal(sizeQuickDollars(input).budget, 2);
  assert.equal(sizeQuickDollars({ ...input, account: { ...vestAccount, noDailyLimit: false, dailyRemaining: 0.75 } }).budget, 0.75);
  assert.equal(sizeQuickDollars({ ...input, account: { ...vestAccount, reserve: 9 } }).budget, 0.2);
  const minimum = sizeQuickDollars({ ...input, dollars: 0.1, instrument: { ...vestExample, minQuantity: 0.01 } });
  assert.equal(minimum.status, 'BLOCKED');
  assert.ok(minimum.minimumUnitRisk > 0.1);
  assert.equal(sizeQuickDollars({ ...input, dollars: '' }).status, 'BLOCKED');
});

test('direct dollar sizing retains native lots, venue minimum value and illustrative spec warnings', () => {
  const fx = DEFAULT_INSTRUMENTS.find(spec => spec.id === 'fx-eur');
  const result = sizeQuickDollars({ ...setup, instrument: fx, account: { ...account, platform: 'custom' }, dollars: 5,
    stopUnit: 'pips', stopDistance: 15 });
  assert.equal(result.quantity, 0.03);
  const spec = { ...vestExample, verified: false, minNotionalQuote: 10 };
  assert.equal(sizeQuickDollars({ ...dollarsInput, instrument: spec }).status, 'BLOCKED');
  assert.equal(sizeQuickDollars({ ...dollarsInput, instrument: spec, entry: 7401 }).status, 'VERIFY');
});

test('original Quick Size shares Hyperliquid BTC rules and requires an order reference price', () => {
 const instrument=DEFAULT_INSTRUMENTS.find(item=>item.id==='hyperliquid-btc');
 const input={account:{equity:500,floor:480,reserve:0,verified:true},instrument,
   riskFraction:1,dollars:5,stopUnit:'points',stopDistance:1500};
 assert.match(sizeQuickDollars(input).errors.join(' '),/reference price/);
 assert.equal(sizeQuickDollars({...input,entry:44000}).quantity,0.00333);
 assert.equal(buildQuickSizeGrid({...input,stopDistances:[1500]}).requiresEntry,true);
});
