// Browser-local chart snapshots. Never store account IDs, risk limits or broker state.
export const SETUP_JOURNAL_KEY = 'risk-desk-zone-setup-journal-v1';
export const SETUP_OUTCOMES = Object.freeze(['open', 'played-out', 'invalidated']);

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value, max) => typeof value === 'string' ? value.slice(0, max) : '';
const input = value => typeof value === 'number' && Number.isFinite(value) ? String(value) : text(value, 80);
const safeKey = key => /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/.test(key) && !['constructor', 'prototype'].includes(key);
const mapOf = (value, fn) => Object.fromEntries(object(value)
  ? Object.entries(value).filter(([key]) => safeKey(key)).map(([key, item]) => [key, fn(item)])
  : []);

function normalizePlan(plan) {
  if (!object(plan)) return null;
  return {
    chart: text(plan.chart, 160),
    mainTimeframe: text(plan.mainTimeframe, 32),
    anchor: input(plan.anchor),
    invalidation: input(plan.invalidation),
    buffer: input(plan.buffer),
    wick: input(plan.wick),
    zones: (Array.isArray(plan.zones) ? plan.zones : []).filter(object).slice(0, 12).map(zone => ({
      ...(text(zone.zoneId,180).trim()?{zoneId:text(zone.zoneId,180)}:{}),
      entry: input(zone.entry), local: input(zone.local), target: input(zone.target), open: zone.open === true,
      ...Object.fromEntries(['pattern','frame','parent','low','high'].filter(key=>input(zone[key])!=='')
        .map(key=>[key,['low','high'].includes(key)?input(zone[key]):text(zone[key],32)])),
      ...(zone.zoneOpen===true?{zoneOpen:true}:{}),
    })),
    contexts: mapOf(plan.contexts, item => ({
      direction: item?.direction === 'long' || item?.direction === 'short' ? item.direction : '',
      status: item?.status === 'confirmed' ? 'confirmed' : 'forming',
      anchor: input(item?.anchor),
      invalidation: input(item?.invalidation),
      open: item?.open === true,
      ...(item?.liquidity===true?{liquidity:true,liquidityType:text(item.liquidityType,32),
        liquidityPrice:input(item.liquidityPrice),liquidityExtreme:input(item.liquidityExtreme)}:{}),
    })),
    references: mapOf(plan.references, input),
  };
}

function normalizeRecord(record) {
  if (!object(record)) return null;
  const id = text(record.id, 128).trim();
  const name = text(record.name, 120).trim();
  const createdAt = record.createdAt;
  const plan = normalizePlan(record.plan);
  if (!id || !name || !plan ||
    (typeof createdAt !== 'string' && typeof createdAt !== 'number') ||
    !Number.isFinite(new Date(createdAt).getTime())) return null;
  return {
    id, name, createdAt, plan,
    outcome: SETUP_OUTCOMES.includes(record.outcome) ? record.outcome : 'open',
    notes: text(record.notes, 4000),
  };
}

export function readSetupJournal(storage) {
  try {
    const stored = JSON.parse(storage.getItem(SETUP_JOURNAL_KEY));
    if (!Array.isArray(stored)) return [];
    const seen = new Set();
    return stored.map(normalizeRecord).filter(record => {
      if (!record || seen.has(record.id)) return false;
      seen.add(record.id);
      return true;
    });
  } catch {
    return [];
  }
}

export function writeSetupJournal(storage, records) {
  if (!Array.isArray(records)) return false;
  try {
    const normalized = records.map(normalizeRecord);
    if (normalized.some(record => !record) || new Set(normalized.map(record => record.id)).size !== records.length) return false;
    storage.setItem(SETUP_JOURNAL_KEY, JSON.stringify(normalized));
    return true;
  } catch {
    return false;
  }
}
