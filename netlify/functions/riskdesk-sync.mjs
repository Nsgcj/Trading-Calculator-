import { proxyRiskDeskSync } from '../lib/riskdesk-sync-worker-proxy.mjs';
import { createRiskDeskSyncHandler, postgresRepository } from '../lib/riskdesk-sync.mjs';

// Netlify documents URL as the production site's canonical address at function runtime.
// CONTEXT is not available there. Pin the request to the production origin as a backstop
// even if an operator mistakenly assigns the database settings to a deploy preview.
function productionOrigin() {
  try {
    const url = new URL(process.env.URL ?? '');
    return url.protocol === 'https:' ? url.origin : null;
  } catch { return null; }
}

let repositoryPromise;
async function openRepository() {
  if (!repositoryPromise) repositoryPromise = import('postgres').then(({ default: postgres }) =>
    postgresRepository(postgres(process.env.RISKDESK_SYNC_DATABASE_URL, {
      ssl: 'verify-full',
      max: 2,
      connect_timeout: 5,
      idle_timeout: 20,
      // Safe with a transaction-mode pooled endpoint as well as a direct connection.
      prepare: false,
      connection: { statement_timeout: 5000 }
    }))).catch(error => {
      repositoryPromise = undefined;
      throw error;
    });
  return repositoryPromise;
}

const directHandler = createRiskDeskSyncHandler({
  enabled: () => process.env.RISKDESK_SYNC_ENABLED === 'true' && !!process.env.RISKDESK_SYNC_DATABASE_URL,
  origin: productionOrigin,
  getUser: async () => (await import('@netlify/identity')).getUser(),
  openRepository
});

export default (request) => {
  const worker = process.env.RISKDESK_SYNC_WORKER_URL;
  return worker && process.env.RISKDESK_SYNC_ENABLED === 'true'
    ? proxyRiskDeskSync(request, worker, productionOrigin())
    : directHandler(request);
};
