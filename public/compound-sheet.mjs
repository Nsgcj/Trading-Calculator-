// Account snapshots and fixed-dollar stress checks. This never selects a trade size.
const valid = value => typeof value === 'number' && Number.isFinite(value);
const positive = value => valid(value) && value > 0;
const downToCent = value => Math.floor((value + Number.EPSILON * Math.max(1, value)) * 100) / 100;

export function computeSheet({ equity, room, goal, earned = 0, basis, amount, losses, keep, minimum } = {}) {
  const hasRoom = valid(room) && room >= 0;
  const denominator = basis === 'equity' ? equity : room;
  const hasRisk = valid(amount) && amount >= 0 && (basis === 'dollars' || amount <= 100);
  const guard = Number.isSafeInteger(losses) && losses > 0 && valid(keep) && keep >= 0 && keep <= 100;
  const validGoal = positive(goal) && valid(earned) && valid(goal - earned);
  const remaining = validGoal ? Math.max(0, goal - earned) : null;
  const budget = (roomAtStep, equityAtStep) => {
    const base = basis === 'equity' ? equityAtStep : roomAtStep;
    const requested = hasRisk && (basis === 'dollars' || valid(base) && base >= 0)
      ? basis === 'dollars' ? amount : base * (amount / 100) : null;
    const ceiling = guard && valid(roomAtStep) && roomAtStep >= 0 ? roomAtStep * ((100 - keep) / 100) / losses : null;
    if (requested === null || ceiling === null) return { requested, ceiling, risk: null };
    // If no reserve is requested, stay at least a cent above the floor even after the full streak.
    const floorCap = Math.max(0, (roomAtStep - 0.01) / losses);
    const risk = downToCent(Math.min(ceiling, requested, floorCap));
    return { requested, ceiling, risk };
  };
  const starting = budget(hasRoom ? room : null, positive(equity) ? equity : null);
  const afterStreak = starting.risk === null ? null : Math.max(0, room - starting.risk * losses);
  const blocked = positive(minimum) && starting.risk !== null && minimum - starting.risk > 1e-9;
  const steps = remaining > 0 && hasRoom ? [0.25, 0.5, 0.75, 1].flatMap(fraction => {
    const added = remaining * fraction;
    const nextRoom = room + added;
    const nextEquity = positive(equity) ? equity + added : null;
    if (!valid(nextRoom) || (nextEquity !== null && !valid(nextEquity))) return [];
    return [{ fraction, added, room: nextRoom, equity: nextEquity, ...budget(nextRoom, nextEquity) }];
  }) : [];
  return {
    ...starting, remaining, afterStreak, blocked, steps,
    roomPctEquity: hasRoom && positive(equity) ? room / equity : null,
    riskPctEquity: starting.risk !== null && positive(equity) ? starting.risk / equity : null,
    riskPctRoom: starting.risk !== null && room > 0 ? starting.risk / room : null,
  };
}

// Illustrative stress scenarios, not a prediction of the best risk for a firm or strategy.
const scenarioTiers = [
  ['Low', [85, 80, 75]],
  ['Normal', [65, 50, 40]],
  ['High', [30, 20, 10]],
];
export function compoundPresets(losses = 5) {
  if (!Number.isSafeInteger(losses) || losses < 5) return [];
  return scenarioTiers.flatMap(([tier, reserves]) => reserves.map((keep, i) => ({
    label: `${tier} ${i + 1}`,
    keep,
    // Round the percentage up infinitesimally when needed; computeSheet's reserve cap
    // still governs the actual, cent-denominated dollar result.
    riskPercent: Math.ceil(((100 - keep) / losses) * 1e8) / 1e8,
  })));
}

// Explicit same-tab handoff. No price levels or account identifiers are shared.
export const positionCompoundKey='riskdesk-position-to-compound-v1';
export function positionCompoundAccount(input) {
  const {equity,room,risk,goal,minimum,createdAt}=input??{};
  if (!positive(equity)||!positive(room)||room>equity||!positive(risk)||risk>room
    || !Number.isFinite(createdAt) || createdAt<=0) return null;
  const base={createdAt,equity,room,risk,goal:positive(goal)?goal:null,minimum:positive(minimum)?minimum:null};
  if(!input.ticket)return base;
  const {type,instrument,tier,loss,reward,costsIncluded}=input.ticket;
  if(!['prop','perp','personal'].includes(type)||!['low','medium','high','custom'].includes(tier)
    || typeof instrument!=='string'||!instrument.trim()||instrument.length>90
    || !positive(loss)||loss>risk+1e-7||(reward!==null&&!Number.isFinite(reward)))return null;
  return {...base,ticket:{type,instrument,tier,loss,reward,costsIncluded:costsIncluded===true}};
}
