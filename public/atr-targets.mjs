export const atrTimeframes = Object.freeze(['15m', '1h', '4h']);

// Raw ATR is a price distance. The same confirmed level anchors every timeframe.
export function calculateAtrTargets({ anchor, direction, atr = {} } = {}) {
  const sign = direction === 'long' ? 1 : direction === 'short' ? -1 : 0;
  const anchorValid = Number.isFinite(anchor);
  const targets = atrTimeframes.map(timeframe => {
    const distance = atr[timeframe];
    const result = { timeframe, target: null };
    if (distance === undefined) return { ...result, status: 'missing' };
    if (!Number.isFinite(distance) || distance <= 0) return { ...result, status: 'invalid' };
    if (!anchorValid || !sign) return { ...result, status: 'waiting' };
    const target = anchor + sign * distance;
    if (!Number.isFinite(target) || target === anchor) return { ...result, status: 'out-of-range' };
    return { timeframe, target, status: 'calculated' };
  });
  return { anchorValid, directionValid: !!sign, targets };
}

// TradingView's linear scale with 0 at the opening-range low and 1 at its high.
export function calculateFibRatio({ anchor, direction, opposite, target } = {}) {
  if (![anchor, opposite, target].every(Number.isFinite)) return null;
  const low = direction === 'short' ? anchor : opposite;
  const high = direction === 'long' ? anchor : opposite;
  if (!['long', 'short'].includes(direction) || !(high > low)) return null;
  const width = high - low;
  const ratio = (target - low) / width;
  return Number.isFinite(width) && Number.isFinite(ratio) ? ratio : null;
}

// Only the optional chart display is rounded; the ATR calculation stays raw.
export function roundAtrChartPrice(price, tick) {
  if (!Number.isFinite(price) || !Number.isFinite(tick) || tick <= 0) return null;
  const ticks = Math.round(price / tick);
  if (!Number.isSafeInteger(ticks)) return null;
  return Number((ticks * tick).toPrecision(15));
}
