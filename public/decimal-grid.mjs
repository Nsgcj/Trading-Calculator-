// Represent each finite Number by the decimal visible in its canonical string.
export function decimal(value) {
  const [mantissa, exponent = '0'] = String(value).split('e');
  const [whole, fraction = ''] = mantissa.split('.');
  return { coefficient: BigInt(whole + fraction), exponent: Number(exponent) - fraction.length };
}

export function decimalNumber({ coefficient, exponent }) {
  return Number(coefficient + 'e' + exponent);
}

function align(left, right) {
  const exponent = Math.min(left.exponent, right.exponent);
  const scale = value => value.coefficient * 10n ** BigInt(value.exponent - exponent);
  return [scale(left), scale(right), exponent];
}

export function add(left, right) {
  const [a, b, exponent] = align(left, right);
  return { coefficient: a + b, exponent };
}

export function negate(value) {
  return { ...value, coefficient: -value.coefficient };
}

export function multiply(left, right) {
  return { coefficient: left.coefficient * right.coefficient, exponent: left.exponent + right.exponent };
}

export function compare(left, right) {
  const [a, b] = align(left, right);
  return a < b ? -1 : a > b ? 1 : 0;
}

export function snap(value, step, direction) {
  const [numerator, denominator] = align(value, step);
  let increments = numerator / denominator;
  const remainder = numerator % denominator;
  if (direction === 'down' && remainder < 0n) increments -= 1n;
  if (direction === 'up' && remainder > 0n) increments += 1n;
  return { ...step, coefficient: increments * step.coefficient };
}

// Floor budget / (loss per native unit × quantity step), without a floating quotient.
export function affordableQuantity(budget, loss, step) {
  const [numerator, denominator] = align(budget, multiply(loss, step));
  return { ...step, coefficient: (numerator / denominator) * step.coefficient };
}
