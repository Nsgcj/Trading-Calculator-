const fail = (status, message) => ({ status, message });

export function calculateRiskReward({ entry, stop, target, direction = 'auto' } = {}) {
  const prices = [entry, stop, target];
  if (prices.some(price => price !== undefined && !Number.isFinite(price))) {
    return fail('invalid', 'Enter valid numbers for entry, stop, and target.');
  }
  if (prices.some(price => price === undefined)) {
    return fail('incomplete', 'Enter entry, stop, and target prices.');
  }
  if (stop === entry) return fail('invalid', 'Stop cannot equal entry. Risk would be zero.');
  if (!['auto', 'long', 'short'].includes(direction)) {
    return fail('invalid', 'Select Auto, Long, or Short.');
  }
  const side = direction === 'auto' ? (stop < entry ? 'long' : 'short') : direction;
  if (side === 'long' && !(stop < entry && target > entry)) {
    return fail('invalid', 'For a long, stop must be below entry and target above entry.');
  }
  if (side === 'short' && !(stop > entry && target < entry)) {
    return fail('invalid', 'For a short, stop must be above entry and target below entry.');
  }
  const risk = Math.abs(entry - stop);
  const reward = Math.abs(target - entry);
  const rMultiple = reward / risk;
  if (![risk, reward, rMultiple].every(value => Number.isFinite(value) && value > 0)) {
    return fail('invalid', 'These price differences are too large or small to calculate.');
  }
  return { status: 'calculated', side, risk, reward, rMultiple };
}
