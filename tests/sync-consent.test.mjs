import test from 'node:test';
import assert from 'node:assert/strict';
import sync from '../netlify/functions/riskdesk-sync.mjs';
import {LEGACY_SYNC_OWNER_KEY, SYNC_OWNER_KEY, SYNC_CONSENT_HEADER, SYNC_CONSENT_VERSION} from '../public/sync-consent.mjs';

test('stale clients cannot read or upload through either sync backend', async () => {
  const old = {...process.env};
  const URL = 'https://desk.example/.netlify/functions/riskdesk-sync';
  const origin = new globalThis.URL(URL).origin;
  try {
    process.env.URL = origin;
    process.env.RISKDESK_SYNC_ENABLED = 'true';
    assert.notEqual(SYNC_OWNER_KEY, LEGACY_SYNC_OWNER_KEY);
    for (const useWorker of [true,false]) {
      if (useWorker) process.env.RISKDESK_SYNC_WORKER_URL = 'https://riskdesk-test.fake.workers.dev/sync';
      else delete process.env.RISKDESK_SYNC_WORKER_URL;
      for (const method of ['GET','PUT']) {
        for (const headers of [{},{[SYNC_CONSENT_HEADER]:'1'}]) {
          const response = await sync(new Request(URL,{method,headers}));
          assert.equal(response.status,428);
          assert.deepEqual(await response.json(),{error:'renew_sync_consent'});
        }
      }
    }
    process.env.RISKDESK_SYNC_WORKER_URL = 'https://riskdesk-test.fake.workers.dev/sync';
    // Current clients can proceed to the existing authentication gate.
    assert.equal((await sync(new Request(URL,{headers:{[SYNC_CONSENT_HEADER]:SYNC_CONSENT_VERSION}}))).status,401);
  } finally {
    for (const key of ['URL','RISKDESK_SYNC_ENABLED','RISKDESK_SYNC_WORKER_URL']) {
      if (old[key]===undefined) delete process.env[key]; else process.env[key]=old[key];
    }
  }
});
