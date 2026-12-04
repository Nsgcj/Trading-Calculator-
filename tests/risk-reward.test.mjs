import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateRiskReward as calc } from '../public/risk-reward.mjs';

test('infers long and returns price distances and reward per 1 unit risk', () => {
  assert.deepEqual(calc({entry: 7400, stop: 7395, target: 7410}),
    {status: 'calculated', side: 'long', risk: 5, reward: 10, rMultiple: 2});
});

test('infers short and accepts explicitly selected short direction', () => {
  const prices = {entry: 100, stop: 104, target: 94};
  const result = {status: 'calculated', side: 'short', risk: 4, reward: 6, rMultiple: 1.5};
  assert.deepEqual(calc(prices), result);
  assert.deepEqual(calc({...prices, direction: 'short'}), result);
});

test('handles small decimal moves without rounding away risk', () => {
  const result = calc({entry: 0.00102, stop: 0.00101, target: 0.001045});
  assert.equal(result.status, 'calculated');
  assert.ok(Math.abs(result.rMultiple - 2.5) < 1e-12);
  assert.ok(Math.abs(result.risk - 0.00001) < 1e-12);
});

test('rejects levels on the wrong side, an entry-level target, and zero-distance stops', () => {
  for (const prices of [
    {entry: 100, stop: 102, target: 104, direction: 'long'},
    {entry: 100, stop: 102, target: 104},
    {entry: 100, stop: 98, target: 103, direction: 'short'},
    {entry: 100, stop: 98, target: 100},
    {entry: 100, stop: 100, target: 105},
    {entry: 100, stop: 98, target: 105, direction: 'sideways'},
  ]) assert.equal(calc(prices).status, 'invalid');
});

test('incomplete and non-finite inputs do not produce a ratio', () => {
  assert.equal(calc({entry: 100, stop: 98}).status, 'incomplete');
  assert.equal(calc({entry: null, stop: 98, target: 104}).status, 'invalid');
  assert.equal(calc({entry: Infinity, stop: 98, target: 104}).status, 'invalid');
  assert.equal(calc({entry: 0, stop: -Number.MIN_VALUE, target: Number.MAX_VALUE}).status, 'invalid');
});
