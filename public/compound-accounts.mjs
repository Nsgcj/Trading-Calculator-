import { DEFAULT_ACCOUNTS, DEFAULT_INSTRUMENTS, getHeadroom } from './engine.mjs';
import { isTrackedVestAccount, mergeVestAccounts, readVestRoster } from './vest-accounts.mjs';

const riskDeskStorageKey = 'chicken-man-riskdesk-v1';
const demoIds = new Set(['vest', 'mff', 'custom']);
const presetIds = new Set(DEFAULT_ACCOUNTS.map(account => account.id));

export function getCompoundProfiles(riskDesk, roster) {
  const profiles = { vest: [], individual: [] };
  const accounts = mergeVestAccounts(riskDesk?.accounts, roster);

  for (const account of accounts) {
    if (typeof account?.id !== 'string' || !account.id.trim() || typeof account.name !== 'string' || !account.name.trim()
      || demoIds.has(account.id) || account.stage === 'contest' || account.contestId) continue;
    const room = getHeadroom(account)?.usable ?? null;
    const equity = account.equity == null || String(account.equity).trim() === '' ? null : Number(account.equity);
    const profile = { id: account.id, name: account.name, room, equity: Number.isFinite(equity) ? equity : null };
    if (account.platform === 'vest') {
      if (isTrackedVestAccount(account) && roster?.plans?.[account.id]?.inactive !== true) profiles.vest.push(profile);
    } else if (typeof account.platform === 'string' && account.platform && (!presetIds.has(account.id) || room !== null)) {
      profiles.individual.push(profile);
    }
  }

  return profiles;
}

export function readCompoundProfiles(storage) {
  let riskDesk = null;
  try {
    riskDesk = JSON.parse((storage ?? globalThis.localStorage).getItem(riskDeskStorageKey));
  } catch {}
  return getCompoundProfiles(riskDesk, readVestRoster(storage));
}

export function readCompoundComparisonSource(storage = globalThis.localStorage) {
  let saved;
  try { saved = JSON.parse(storage.getItem(riskDeskStorageKey)); } catch {}
  const roster = readVestRoster(storage);
  const profiles = getCompoundProfiles(saved, roster);
  const ids = new Set([...profiles.vest, ...profiles.individual].map(profile => profile.id));
  const instruments = new Map(DEFAULT_INSTRUMENTS.map(spec => [spec.id, spec]));
  if (Array.isArray(saved?.instruments)) {
    for (const spec of saved.instruments) if (typeof spec?.id === 'string') instruments.set(spec.id, spec);
  }
  return {
    accounts: mergeVestAccounts(saved?.accounts, roster).filter(account => ids.has(account?.id)),
    instruments: [...instruments.values()],
  };
}
