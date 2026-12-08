import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateAtrTargets, calculateFibRatio, roundAtrChartPrice } from '../public/atr-targets.mjs';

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

test('gold chart targets and custom ratios reproduce the tick-rounded example', () => {
  const anchor = 3809.60;
  const opposite = 3815.80;
  const direction = 'short';
  const atr = {'15m':8.3276088710,'1h':19.1132011509,'4h':42.1410806638};
  const plotted = prices(calculateAtrTargets({ anchor, direction, atr })).map(price => roundAtrChartPrice(price, 0.10));
  assert.deepEqual(plotted, [3801.3, 3790.5, 3767.5]);
  const ratios = plotted.map(target => calculateFibRatio({ anchor, direction, opposite, target }));
  assert.deepEqual(ratios.map(ratio => ratio.toFixed(5)), ['-1.33871', '-3.08065', '-6.79032']);
  for (const [i, ratio] of ratios.entries()) assert.ok(Math.abs(anchor + ratio * (opposite - anchor) - plotted[i]) < 1e-8);
});

test('long uses the held high as 1; missing or reversed Fib anchors never change ATR math', () => {
  assert.equal(calculateFibRatio({ anchor:110, opposite:100, direction:'long', target:115 }), 1.5);
  for (const opposite of [undefined, 110, 120, Infinity]) {
    assert.equal(calculateFibRatio({ anchor:110, opposite, direction:'long', target:115 }), null);
  }
  assert.equal(calculateFibRatio({ anchor:100, opposite:90, direction:'short', target:95 }), null);
  assert.equal(calculateFibRatio({ anchor:100, opposite:110, target:95 }), null);
});

test('tick rounding supports fractional instruments without carrying binary float noise', () => {
  assert.equal(roundAtrChartPrice(1.1357, 0.00005), 1.1357);
  assert.equal(roundAtrChartPrice(7451.88, 0.25), 7452);
  assert.equal(roundAtrChartPrice(1, 0), null);
  assert.equal(roundAtrChartPrice(Infinity, 0.01), null);
});
