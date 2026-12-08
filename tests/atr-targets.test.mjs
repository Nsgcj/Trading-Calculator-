import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateAtrTargets } from '../public/atr-targets.mjs';

const atr = {'15m': 8, '1h': 24, '4h': 52};
const prices = result => result.targets.map(row => row.target);
test('all timeframes use the same held price and their own raw ATR distance', () => {
  assert.deepEqual(prices(calculateAtrTargets({anchor:7400, direction:'long', atr})), [7408,7424,7452]);
  assert.deepEqual(prices(calculateAtrTargets({anchor:7400, direction:'short', atr})), [7392,7376,7348]);
});
test('requires a price and explicit direction; does not infer a break or carry targets over', () => {
  assert.deepEqual(prices(calculateAtrTargets({anchor:7400, atr})), [null,null,null]);
  assert.deepEqual(prices(calculateAtrTargets({direction:'long', atr})), [null,null,null]);
});
test('calculates partial inputs; rejects zero, negatives, non-finite values, and lost precision', () => {
  const result = calculateAtrTargets({anchor:100, direction:'short', atr:{'15m':0.5, '4h':-2}});
  assert.deepEqual(prices(result), [99.5,null,null]);
  assert.deepEqual(result.targets.map(row=>row.status), ['calculated','missing','invalid']);
  assert.equal(calculateAtrTargets({anchor:100,direction:'long',atr:{'15m':0}}).targets[0].status,'invalid');
  assert.equal(calculateAtrTargets({anchor:100,direction:'long',atr:{'15m':Infinity}}).targets[0].status,'invalid');
  assert.equal(calculateAtrTargets({anchor:100,direction:'long',atr:{'15m':Number.MIN_VALUE}}).targets[0].status,'out-of-range');
  assert.equal(calculateAtrTargets({anchor:Number.MAX_VALUE,direction:'long',atr:{'15m':Number.MAX_VALUE}}).targets[0].status,'out-of-range');
});
