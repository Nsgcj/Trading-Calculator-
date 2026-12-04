import test from 'node:test';
import assert from 'node:assert/strict';
import { createRiskDeskSyncHandler, MAX_BODY_BYTES } from '../netlify/lib/riskdesk-sync.mjs';
import disabledEntrypoint from '../netlify/functions/riskdesk-sync.mjs';

const home = 'https://risk-desk.example';
const endpoint = home + '/.netlify/functions/riskdesk-sync';
const journalKey = 'risk-desk-zone-setup-journal-v1';
const testData = {
  version: 1, records: {
    [journalKey]: JSON.stringify([{ id: 'setup' }]),
    ['risk-desk-zone-entries-v1:' + JSON.stringify(['mes', 'zone', 100])]: JSON.stringify(['2026-12-03T04:00:00.000Z'])
  }
};
const empty = { revision: 0, data: { version: 1, records: {} } };

function harness(overrides = {}) {
  let user = { id: 'first' };
  let opens = 0;
  const rows = new Map();
  const handle = createRiskDeskSyncHandler({
    getUser: () => user,
    origin: () => home,
    openRepository: () => {
      opens += 1;
      return {
        read: (id) => rows.get(id),
        compareAndSet: (id, expected, data) => {
          if ((rows.get(id)?.revision ?? 0) !== expected) return null;
          const revision = expected + 1;
          rows.set(id, { revision, data });
          return revision;
        }
      };
    },
    ...overrides
  });
  return { handle, rows, switchUser: (next) => { user = next; }, opens: () => opens };
}
const read = (headers = {}) => new Request(endpoint, { headers });
const submit = (body, headers = {}, url = endpoint) => new Request(url, {
  method: 'PUT', headers: { Origin: home, 'Content-Type': 'application/json', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body)
});
const payload = (revision = 0, data = testData) => ({ revision, data });

test('disabled backend and preview origin never load auth or storage', async () => {
  const off = harness({ enabled: () => false, getUser() { assert.fail('getUser should not be called'); } });
  const result = await off.handle(read());
  assert.equal(result.status, 503);
  assert.equal(off.opens(), 0);
  assert.equal((await off.handle(submit(payload(), {}, 'https://deploy-preview.example/.netlify/functions/riskdesk-sync'))).status, 503);
  const guard = harness({ getUser() { assert.fail('mis-scoped auth'); } });
  assert.equal((await guard.handle(new Request(endpoint.replace(home, 'https://wrong.example')))).status, 503);
  // This assertion covers the disabled state even when CI inherits the production setting.
  const prior = process.env.RISKDESK_SYNC_ENABLED;
  try {
    process.env.RISKDESK_SYNC_ENABLED = 'false';
    assert.equal((await disabledEntrypoint(read())).status, 503);
  } finally {
    if (prior === undefined) delete process.env.RISKDESK_SYNC_ENABLED;
    else process.env.RISKDESK_SYNC_ENABLED = prior;
  }
});
test('authenticated users read and overwrite only their own documents with atomic revision matching', async () => {
  const { handle, switchUser, rows } = harness();
  const initial = await handle(read());
  assert.deepEqual(await initial.json(), empty);
  assert.match(initial.headers.get('cache-control'), /private.*no-store/);
  assert.equal(initial.headers.get('netlify-cdn-cache-control'), 'no-store');
  assert.deepEqual(await (await handle(submit(payload()))).json(), { revision: 1 });
  const stale = await handle(submit(payload()));
  assert.equal(stale.status, 409);
  assert.deepEqual(await stale.json(), { error: 'revision_conflict' });
  assert.equal((await handle(submit({ ...payload(1), userId: 'second' }))).status, 400);
  switchUser({ id: 'second', email: 'example@example.com' });
  assert.deepEqual(await (await handle(read())).json(), empty);
  assert.equal((await handle(submit(payload(1)))).status, 409);
  assert.deepEqual(await (await handle(submit(payload(0, { version: 1, records: {} })))).json(), { revision: 1 });
  switchUser({ id: 'first', email: 'other@example.com' });
  assert.deepEqual(await (await handle(read())).json(), { revision: 1, data: testData });
  assert.equal(rows.size, 2);
});
test('no unsigned access, cross-origin writes, CORS preflight, or non-JSON payloads', async () => {
  const { handle, switchUser, opens } = harness();
  switchUser(null);
  assert.equal((await handle(read())).status, 401);
  assert.equal((await handle(submit(payload()))).status, 401);
  assert.equal(opens(), 0);
  switchUser({ id: 'first' });
  assert.equal((await handle(submit(payload(), { Origin: 'https://evil.example' }))).status, 403);
  assert.equal((await handle(new Request(endpoint, { method: 'PUT', body: '{}' }))).status, 403);
  assert.equal((await handle(read({ 'Sec-Fetch-Site': 'same-site' }))).status, 403);
  assert.equal((await handle(new Request(endpoint, { method: 'OPTIONS' }))).status, 405);
  assert.equal((await handle(submit(payload(), { 'Content-Type': 'text/plain' }))).status, 415);
  assert.equal((await handle(submit('unparseable'))).status, 400);
  assert.equal(opens(), 0);
});
test('rejects unsupported records and body sizes before opening storage', async () => {
  const { handle, opens } = harness();
  for (const records of [
    { 'arbitrary-site-session': '{}' },
    { [journalKey]: '{}' },
    { [journalKey]: [{}] },
    { 'risk-desk-zone-entries-v1:["mes","zone",-7]': '[]' },
    { 'risk-desk-zone-entries-v1:["mes","zone",100]': '["not a date"]' }
  ]) assert.equal((await handle(submit(payload(0, { version: 1, records })))).status, 400);
  assert.equal((await handle(submit(payload(), { 'Content-Length': MAX_BODY_BYTES + 1 }))).status, 413);
  assert.equal((await handle(submit(' '.repeat(MAX_BODY_BYTES + 1)))).status, 413);
  assert.equal(opens(), 0);
});
test('storage failure returns a private generic error without exposing credentials or SQL', async () => {
  const { handle } = harness({ openRepository() { throw Error('postgres://password@privatehostname'); } });
  const r = await handle(read());
  assert.equal(r.status, 503);
  assert.deepEqual(await r.json(), { error: 'sync_unavailable' });
});
