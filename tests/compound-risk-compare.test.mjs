import test from 'node:test';
import assert from 'node:assert/strict';
import { compareCompoundRisk } from '../public/compound-risk-compare.mjs';
import { readCompoundComparisonSource } from '../public/compound-accounts.mjs';
const account = { id: 'eval', name: 'Vest Custom Eval', stage: 'evaluation', platform: 'vest', equity: 1000, floor: 940 };
const instrument = { id: 'test', platform: 'vest', tickSize: .25, pointValueQuote: 1, quoteToUSD: 1,
  minQuantity: .01, quantityStep: .01, unit: 'units' };
const input = { account, instrument, averageStop: 20, averageTarget: 40, percentages: { low: 2, medium: 5, high: 15 } };
test('models the three drawdown percentages and preserves native fractional units', () => {
  const result = compareCompoundRisk(input);
  assert.equal(result.usable, 60);
  assert.deepEqual(result.rows.map(row => row.quantity), [.06, .15, .45]);
  assert.deepEqual(result.rows.map(row => row.budget), [1.2, 3, 9]);
  assert.deepEqual(result.rows.map(row => row.reward), [2.4, 6, 18]);
});
test('uses reserve, daily limit, quantity limit and estimated costs', () => {
  const result = compareCompoundRisk({ ...input, averageStop: 20.1, averageTarget: 40.1, feePerUnit: 1,
    account: { ...account, dailyRemaining: 3, reserve: 10, maxQuantity: .1 } });
  const high = result.rows[2];
  assert.equal(result.usable, 50);
  assert.equal(high.budget, 3);
  assert.equal(high.quantity, .1);
  assert.equal(high.stopDistance, 20.25);
  assert.equal(high.targetDistance, 40);
  assert.equal(high.loss, 2.125);
  assert.equal(high.reward, 3.9);
});
test('does not guess missing prices, incompatible markets, or quantity below a minimum', () => {
  assert.match(compareCompoundRisk({ ...input, averageStop: undefined }).problem, /average stop/);
  assert.match(compareCompoundRisk({ ...input, instrument: { ...instrument, platform: 'futures' } }).problem, /matching/);
  assert.match(compareCompoundRisk({ ...input, entry: 30, side: 'short' }).problem, /nonpositive/);
  assert.match(compareCompoundRisk({ ...input, instrument: { ...instrument, minNotionalQuote: 10 } }).rows[0].problem, /reference price/);
  const result = compareCompoundRisk({ ...input, instrument: { ...instrument, minQuantity: 1, quantityStep: 1 } });
  assert.equal(result.rows[0].quantity, undefined);
  assert.match(result.rows[0].problem, /smallest order/);
});
test('invalid tiers stay blocked and 100% cannot size to the account floor', () => {
  const result = compareCompoundRisk({ ...input, percentages: { low: Number.NaN, medium: 101, high: 100 } });
  assert.match(result.rows[0].problem, /0%/);
  assert.match(result.rows[1].problem, /100%/);
  assert.ok(result.rows[2].loss < 60);
});
test('full profile risk limits and saved instrument overrides are read without including demos', () => {
  const data = { accounts: [{ id: 'vest', platform: 'vest', name: 'Demo' }, { ...account, dailyRemaining: 12 }], instruments: [instrument] };
  const result = readCompoundComparisonSource({ getItem: key => key === 'chicken-man-riskdesk-v1' ? JSON.stringify(data) : null });
  assert.deepEqual(result.accounts.map(item => item.id), ['eval']);
  assert.equal(result.accounts[0].dailyRemaining, 12);
  assert.deepEqual(result.instruments.find(item => item.id === 'test'), instrument);
});
