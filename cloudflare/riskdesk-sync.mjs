import { createRiskDeskSyncHandler, postgresRepository } from '../netlify/lib/riskdesk-sync.mjs';

const IDENTITY_USER = 'https://chicken-man-calculator.netlify.app/.netlify/identity/user';
const isJWT = (value) => typeof value === 'string' && value.length <= 8192 && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(value);

export function createWorker({ fetchIdentity = fetch, openDatabase = connect, log = (event) => console.warn(event) } = {}) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if (url.pathname !== '/sync') return new Response(null, { status: 404 });
      const handler = createRiskDeskSyncHandler({
        enabled: () => Boolean(env.RISKDESK_DB?.connectionString && env.RISKDESK_IDENTITY_USER_ID),
        origin: () => url.origin,
        getUser: async () => {
          const token = request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
          if (!isJWT(token)) return null;
          // Auth diagnostics contain no request, token, response body or account values.
          const reject = (reason, status) => {
            if (env.RISKDESK_SYNC_DIAGNOSTICS === 'true') {
              log({ event: 'riskdesk_identity_rejected', reason, ...(status == null ? {} : { status }) });
            }
            return null;
          };
          let result;
          try {
            result = await fetchIdentity(IDENTITY_USER, {
              headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
              redirect: 'error',
              cache: 'no-store',
              signal: AbortSignal.timeout(5000)
            });
          } catch (error) {
            reject('identity_request_failed');
            throw error;
          }
          if (!result.ok) return reject('identity_http_error', result.status);
          let user;
          try { user = await result.json(); }
          catch (error) {
            reject('identity_invalid_response');
            throw error;
          }
          if (user?.id !== env.RISKDESK_IDENTITY_USER_ID) return reject('owner_mismatch');
          if (!user.confirmed_at) return reject('confirmation_missing');
          return { id: user.id };
          const result = await fetchIdentity(IDENTITY_USER, {
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
            // Workers rejects redirect:'error' at runtime on older compatibility dates.
            // Never follow redirects from the pinned Identity endpoint; !result.ok rejects 3xx.
            redirect: 'manual',
            cache: 'no-store',
            signal: AbortSignal.timeout(5000)
          });
          if (!result.ok) return null;
          const user = await result.json();
          return user.id === env.RISKDESK_IDENTITY_USER_ID && user.confirmed_at ? { id: user.id } : null;
        },
        openRepository: () => openDatabase(env.RISKDESK_DB)
      });
      return handler(request);
    }
  };
}

async function connect(hyperdrive) {
  const { default: postgres } = await import('postgres');
  const sql = postgres(hyperdrive.connectionString, {
    max: 1,
    prepare: false,
    connect_timeout: 5,
    idle_timeout: 5,
    connection: { statement_timeout: 5000 }
  });
  const db = postgresRepository(sql);
  const after = async (task) => {
    try { return await task(); } finally { await sql.end({ timeout: 1 }).catch(() => {}); }
  };
  return {
    read: (...args) => after(() => db.read(...args)),
    compareAndSet: (...args) => after(() => db.compareAndSet(...args))
  };
}

export default createWorker();
