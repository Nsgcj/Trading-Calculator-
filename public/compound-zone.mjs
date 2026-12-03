// A tab-local, explicit planning snapshot. No budget data goes in the URL.
const prefix = 'risk-desk-compound-zone-v1:';
const validMoney = value => Number.isFinite(value) && value >= 0;
const safeToken = token => typeof token === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(token);
const platforms = new Set(['vest', 'futures', 'perp-custom', 'custom']);

export function normalizeHandoff(input) {
  if (typeof input?.sheet !== 'string' || !Array.isArray(input.accounts) || !input.accounts.length) return null;
  const used = new Set();
  const accounts = [];
  for (const row of input.accounts) {
    if (typeof row?.id !== 'string' || !row.id.trim() || used.has(row.id) || typeof row.name !== 'string' || !row.name.trim()
      || typeof row.saved !== 'boolean' || !validMoney(row.room) || !validMoney(row.risk) || row.risk > row.room) return null;
    used.add(row.id);
    accounts.push({id:row.id, name:row.name, saved:row.saved, room:row.room, risk:row.risk,
      platform:platforms.has(row.platform) ? row.platform : ''});
  }
  return {sheet:input.sheet, accounts};
}

export function writeZoneHandoff(storage, token, payload) {
  const normalized = normalizeHandoff(payload);
  if (!normalized || !safeToken(token)) return false;
  try { storage.setItem(prefix + token, JSON.stringify(normalized)); return true; } catch { return false; }
}

export function readZoneHandoff(storage, token) {
  if (!safeToken(token)) return null;
  try { return normalizeHandoff(JSON.parse(storage.getItem(prefix + token))); } catch { return null; }
}

export function importedIdeaLimit(row, room, userDraw, userRisk) {
  if (!validMoney(room) || !row) return null;
  const newRoom = Math.min(row.room, room, validMoney(userDraw) ? userDraw : Infinity);
  const ratio = row.room > 0 ? newRoom / row.room : 0;
  const risk = Math.min(row.risk * ratio, validMoney(userRisk) ? userRisk : Infinity);
  return { drawdown: newRoom, risk: Math.floor(risk * 100 + 1e-8) / 100 };
}
