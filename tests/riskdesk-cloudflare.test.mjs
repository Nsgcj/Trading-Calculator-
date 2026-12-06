import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorker } from '../cloudflare/riskdesk-sync.mjs';
import { proxyRiskDeskSync } from '../netlify/lib/riskdesk-sync-worker-proxy.mjs';

const origin = 'https://chicken-man-calculator.netlify.app';
const worker = 'https://riskdesk-sync.example.workers.dev/sync';
const endpoint = origin + '/.netlify/functions/riskdesk-sync';
const jwt = 'header.payload.sig';
const env = { RISKDESK_DB: { connectionString: 'fake' }, RISKDESK_IDENTITY_USER_ID: 'owner-1' };

test('same-origin proxy and Worker round trip checks Identity and preserves revision conflicts', async () => {
  let saved;
  const identity = async (url, options) => {
    assert.equal(url, origin + '/.netlify/identity/user');
    assert.equal(options.headers.Authorization, 'Bearer ' + jwt);
    assert.equal(options.redirect, 'manual');
    return Response.json({ id: 'owner-1', confirmed_at: '2026-12-03' });
  };
  const service = createWorker({ fetchIdentity: identity, openDatabase: () => ({
    read: async (id) => { assert.equal(id, 'owner-1'); return saved; },
    compareAndSet: async (id, rev, data) => {
      assert.equal(id, 'owner-1');
      if ((saved?.revision ?? 0) !== rev) return null;
      saved = { revision: rev + 1, data };
      return saved.revision;
    }
  }) });
  const fetchWorker = async (url, options) => {
    assert.equal(options.headers.Cookie, undefined);
    assert.equal(options.headers.Authorization, 'Bearer ' + jwt);
    assert.equal(options.redirect, 'error');
    return service.fetch(new Request(url, options), env);
  };
  const make = (method, payload) => new Request(endpoint, {
    method, body: payload && JSON.stringify(payload),
    headers: { cookie: 'nf_refresh=never-forward; nf_jwt=' + jwt, origin, 'Content-Type': 'application/json' }
  });
  const run = (method, payload) => proxyRiskDeskSync(make(method, payload), worker, origin, fetchWorker);
  const example = { revision: 0, data: { version: 1, records: { 'risk-desk-zone-setup-journal-v1': '[]' } } };
  assert.equal((await run('PUT', example)).status, 200);
  const found = await run('GET');
  assert.match(found.headers.get('cache-control'), /no-store/);
  assert.deepEqual(await found.json(), { revision: 1, data: example.data });
  assert.equal((await run('PUT', example)).status, 409);
});

test('preview, cross-site, forged identity, unconfirmed and non-owner sessions cannot access storage', async () => {
  const never = () => assert.fail('external request or database call should not occur');
  assert.equal((await proxyRiskDeskSync(new Request('https://deploy-preview--demo.netlify.app/'), worker, origin, never)).status, 503);
  assert.equal((await proxyRiskDeskSync(new Request(endpoint, { method: 'PUT', headers: { origin: 'https://other.test' } }), worker, origin, never)).status, 403);
  assert.equal((await proxyRiskDeskSync(new Request(endpoint), worker, origin, never)).status, 401);
  for (const identityResponse of [
    new Response(null, { status: 302, headers: { Location: 'https://must-not-contact.invalid/' } }),
    new Response(null, { status: 401 }), Response.json({ id: 'other-user', confirmed_at: '2026-12-03' }),
    Response.json({ id: 'owner-1' })
  ]) {
    const service = createWorker({ fetchIdentity: () => identityResponse, openDatabase: never });
    const result = await service.fetch(new Request(worker, { headers: { Authorization: 'Bearer ' + jwt } }), env);
    assert.equal(result.status, 401);
  }
});

test('Netlify runtime session cookies preserve the owner-verification boundary', async () => {
  const request = new Request(endpoint);
  const cookieNames = [];
  const cookies = {get(name) {cookieNames.push(name); return name === 'nf_jwt' ? jwt : 'unused';}};
  let requests = 0;
  const forward = async (url, {headers}) => {
    requests++;
    assert.equal(String(url), worker);
    assert.equal(headers.Authorization, 'Bearer ' + jwt);
    assert.equal(headers.Cookie, undefined);
    return Response.json({revision:0,data:{version:1,records:{}}});
  };
  assert.equal((await proxyRiskDeskSync(request, worker, origin, forward, cookies)).status, 200);
  assert.deepEqual(cookieNames,['nf_jwt']);
  const explicit=new Request(endpoint,{headers:{Authorization:'Bearer '+jwt}});
  assert.equal((await proxyRiskDeskSync(explicit,worker,origin,forward)).status,200);
  assert.equal(requests,2);
  assert.deepEqual(await (await proxyRiskDeskSync(request, worker, origin, forward)).json(),{error:'session_required'});
  assert.equal(requests,2);
});

test('optional worker diagnostics log only the failing check and preserve rejection', async () => {
  for (const [response, reason, status] of [
    [new Response('sensitive body', {status: 403}), 'identity_http_error', 403],
    [Response.json({id:'different', confirmed_at:'2026-12-03'}), 'owner_mismatch'],
    [Response.json({id:'owner-1'}), 'confirmation_missing']
  ]) {
    const messages=[];
    const workerRequest = new Request(worker, {headers:{Authorization:'Bearer '+jwt}});
    const svc = createWorker({fetchIdentity:async () => response.clone(), openDatabase:() => assert.fail('must reject'), log:event=>messages.push(event)});
    assert.equal((await svc.fetch(workerRequest,env)).status,401);
    assert.deepEqual(messages,[]);
    const result=await svc.fetch(workerRequest,{...env,RISKDESK_SYNC_DIAGNOSTICS:'true'});
    assert.equal(result.status,401);
    assert.deepEqual(await result.json(),{error:'authentication_required'});
    assert.deepEqual(messages,[{event:'riskdesk_identity_rejected',reason,...(status ? {status}:{})}]);
  }
});
