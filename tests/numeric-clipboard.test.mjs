import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseClipboardNumber, setNumericCopyValue} from '../public/numeric-clipboard.mjs';

test('normalizes one chart quote or signed Fib ratio without losing decimal precision', () => {
  assert.equal(parseClipboardNumber('  3,809.60\n'), '3809.60');
  assert.equal(parseClipboardNumber('−1.338709677'), '-1.338709677');
  assert.equal(parseClipboardNumber('$1,234.00'), '1234.00');
  assert.equal(parseClipboardNumber('$−12.25'), '-12.25');
  assert.equal(parseClipboardNumber('+.500'), '0.500');
  assert.equal(parseClipboardNumber('-.500'), '-0.500');
  assert.equal(parseClipboardNumber('0.00000000007'), '0.00000000007');
});

test('does not guess at lists, alternate grouping, malformed numbers, or non-finite values', () => {
  for (const text of ['', '1,2', '1,2,3', '1.234,56', '2 500', '2\n500', '1:2', '1.2R', '3.1 lots', '0x10', 'Infinity', '1e999', '$ 20', '--12', '<$0.01']) {
    assert.equal(parseClipboardNumber(text), null, text);
  }
});

test('copy dataset precisely represents current output and clears invalid/stale results', () => {
  const output = {dataset: {}};
  setNumericCopyValue(output, '3,790.50');
  assert.equal(output.dataset.copyValue, '3790.50');
  setNumericCopyValue(output, undefined);
  assert.equal(Object.hasOwn(output.dataset, 'copyValue'), false);
  setNumericCopyValue(output, 0);
  assert.equal(output.dataset.copyValue, '0');
  setNumericCopyValue(output, NaN);
  assert.equal(Object.hasOwn(output.dataset, 'copyValue'), false);
});
