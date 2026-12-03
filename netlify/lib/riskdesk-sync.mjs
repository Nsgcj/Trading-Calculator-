const RECORD_TYPES = new Map([
  ['chicken-man-riskdesk-v1', 'object'],
  ['chicken-man-vest-roster-v1', 'object'],
  ['chicken-man-compound-sheets-v2', 'object'],
  ['risk-desk-one-setup-accounts-v1', 'object'],
  ['risk-desk-zone-setup-journal-v1', 'journal']
]);
const ENTRY_PREFIX = 'risk-desk-zone-entries-v1:';
export const MAX_BODY_BYTES = 500 * 1024;
const MAX_REVISION = 2147483647;
const object = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const empty = () => ({ version: 1, records: {} });

function isEntryKey(key) {
  if (!key.startsWith(ENTRY_PREFIX) || key.length > 1024) return false;
  try {
    const tuple = JSON.parse(key.slice(ENTRY_PREFIX.length));
    return Array.isArray(tuple) && tuple.length === 3 && tuple.slice(0, 2).every(value =>
      typeof value === 'string' && value.length > 0 && value.length <= 256 && !!value.trim()
    ) && typeof tuple[2] === 'number' && Number.isFinite(tuple[2]) && tuple[2] > 0
      && ENTRY_PREFIX + JSON.stringify(tuple) === key;
  } catch { return false; }
}

export function validDocument(data) {
  if (!object(data) || data.version !== 1 || !object(data.records)
      || Object.keys(data).some(key => key !== 'version' && key !== 'records')) return false;
  return Object.entries(data.records).every(([key, value]) => {
    if (typeof value !== 'string') return false;
    const type = RECORD_TYPES.get(key) ?? (isEntryKey(key) ? 'entries' : null);
    if (!type) return false;
    try {
      const parsed = JSON.parse(value);
      if (type === 'entries') return Array.isArray(parsed) && parsed.every(time =>
        typeof time === 'string' && time.length <= 64 && Number.isFinite(Date.parse(time)));
      // The deployed journal writes the list directly (not a wrapper object).
      return type === 'journal' ? Array.isArray(parsed) : object(parsed);
    } catch { return false; }
  });
}

function respond(status, body, otherHeaders) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, max-age=0, no-store',
      'Netlify-CDN-Cache-Control': 'no-store',
      'Vary': 'Cookie, Authorization',
      'X-Content-Type-Options': 'nosniff',
      ...otherHeaders
    }
  });
}

class InvalidBody extends Error {
  constructor(status) { super('Invalid sync request body'); this.status = status; }
}

async function limitedJSON(request) {
  const declared = request.headers.get('content-length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > MAX_BODY_BYTES)) {
    throw new InvalidBody(/^\d+$/.test(declared) ? 413 : 400);
  }
  if (!request.body) throw new InvalidBody(400);

  const reader = request.body.getReader();
  const decode = new TextDecoder('utf-8', { fatal: true });
  const parts = [];
  let count = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      count += value.byteLength;
      if (count > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => {});
        throw new InvalidBody(413);
      }
      parts.push(decode.decode(value, { stream: true }));
    }
    parts.push(decode.decode());
    return JSON.parse(parts.join(''));
  } catch (error) {
    throw error instanceof InvalidBody ? error : new InvalidBody(400);
  } finally {
    reader.releaseLock();
  }
}

export function createRiskDeskSyncHandler({ getUser, openRepository, enabled = () => true, origin = () => null }) {
  return async function riskDeskSync(request) {
    if (!['GET', 'PUT'].includes(request.method)) return respond(405, { error: 'method_not_allowed' }, { Allow: 'GET, PUT' });
    const requestOrigin = new URL(request.url).origin;
    const siteOrigin = origin();
    if (!enabled() || !siteOrigin || requestOrigin !== siteOrigin) return respond(503, { error: 'sync_unavailable' });
    const callerOrigin = request.headers.get('origin');
    const fetchSite = request.headers.get('sec-fetch-site');
    if ((callerOrigin === null && request.method === 'PUT') || (callerOrigin !== null && callerOrigin !== requestOrigin)
        || (fetchSite && !['same-origin', 'none'].includes(fetchSite))) {
      return respond(403, { error: 'origin_forbidden' });
    }
    let user;
    try { user = await getUser(); } catch { return respond(401, { error: 'authentication_required' }); }
    if (!user || typeof user.id !== 'string' || !user.id.trim() || user.id.length > 256) {
      return respond(401, { error: 'authentication_required' });
    }
    if (request.method === 'GET') {
      try {
        const repository = await openRepository();
        return respond(200, await repository.read(user.id) ?? { revision: 0, data: empty() });
      } catch { return respond(503, { error: 'sync_unavailable' }); }
    }
    if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
      return respond(415, { error: 'json_required' });
    }
    let payload;
    try { payload = await limitedJSON(request); } catch (error) {
      return respond(error.status ?? 400, { error: error.status === 413 ? 'body_too_large' : 'invalid_payload' });
    }
    if (!object(payload) || Object.keys(payload).some(key => key !== 'revision' && key !== 'data')
        || !Number.isInteger(payload.revision) || payload.revision < 0 || payload.revision >= MAX_REVISION
        || !validDocument(payload.data)) return respond(400, { error: 'invalid_payload' });
    try {
      const repository = await openRepository();
      const revision = await repository.compareAndSet(user.id, payload.revision, payload.data);
      return revision === null
        ? respond(409, { error: 'revision_conflict' })
        : respond(200, { revision });
    } catch { return respond(503, { error: 'sync_unavailable' }); }
  };
}

export function postgresRepository(sql) {
  return {
    async read(userId) {
      const [row] = await sql`
        SELECT revision, data FROM riskdesk_sync_v1 WHERE user_id = ${userId}
      `;
      return row ?? null;
    },
    async compareAndSet(userId, expected, data) {
      // INSERT and UPDATE are independently atomic even across warm function instances.
      const rows = expected === 0
        ? await sql`
            INSERT INTO riskdesk_sync_v1 (user_id, revision, data)
            VALUES (${userId}, 1, ${sql.json(data)})
            ON CONFLICT (user_id) DO NOTHING
            RETURNING revision
          `
        : await sql`
            UPDATE riskdesk_sync_v1
            SET data = ${sql.json(data)}, revision = revision + 1, updated_at = CURRENT_TIMESTAMP
            WHERE user_id = ${userId} AND revision = ${expected}
            RETURNING revision
          `;
      return rows[0]?.revision ?? null;
    },
  };
}
