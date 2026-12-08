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
