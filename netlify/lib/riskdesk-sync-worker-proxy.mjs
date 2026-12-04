import { MAX_BODY_BYTES } from './riskdesk-sync.mjs';

const response = (status, error) => Response.json({ error }, {
  status,
  headers: { 'Cache-Control': 'private, no-store', 'Netlify-CDN-Cache-Control': 'no-store' }
});
function workerURL(config) {
  try {
    const url = new URL(config);
    if (url.protocol === 'https:' && !url.port && !url.username && !url.password && !url.search && !url.hash
        && /^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(url.hostname) && url.pathname === '/sync') return url;
  } catch {}
  return null;
}
function accessToken(request, cookies) {
  // Netlify may handle its Identity cookies in the Functions runtime context.
  const cookie = cookies?.get('nf_jwt') ?? request.headers.get('cookie')?.match(/(?:^|;\s*)nf_jwt=([^;]*)/)?.[1];
  const authorization=request.headers.get('authorization')?.match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/)?.[1];
  const value=authorization ?? cookie;
  return value && value.length <= 8192 && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(value) ? value : null;
}
export async function proxyRiskDeskSync(request, worker, productionOrigin, fetchWorker = fetch, cookies) {
  const upstream = workerURL(worker);
  const origin = new URL(request.url).origin;
  if (!upstream || !productionOrigin || origin !== productionOrigin) return response(503, 'sync_unavailable');
  if (!['GET', 'PUT'].includes(request.method)) return response(405, 'method_not_allowed');
  const caller = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if ((caller !== null && caller !== origin) || (!caller && request.method === 'PUT')
      || (site && !['same-origin', 'none'].includes(site))) return response(403, 'origin_forbidden');
  const token = accessToken(request, cookies);
  if (!token) return response(401, 'session_required');
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
  const options = { method: request.method, headers, redirect: 'error', signal: AbortSignal.timeout(14000) };
  if (request.method === 'PUT') {
    if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
      return response(415, 'json_required');
    }
    if (!request.body) return response(400, 'invalid_payload');
    const reader = request.body.getReader();
    const parts = [];
    let size = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BODY_BYTES) {
          await reader.cancel().catch(() => {});
          return response(413, 'body_too_large');
        }
        parts.push(value);
      }
    } catch { return response(400, 'invalid_payload'); }
    finally { reader.releaseLock(); }
    options.body = new Blob(parts, { type: 'application/json' });
    headers['Content-Type'] = 'application/json';
    headers.Origin = upstream.origin;
  }
  try {
    const result = await fetchWorker(upstream, options);
    if (!result.headers.get('content-type')?.includes('application/json')) return response(503, 'sync_unavailable');
    return new Response(result.body, {
      status: result.status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'private, max-age=0, no-store',
        'Netlify-CDN-Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Vary': 'Cookie, Authorization'
      }
    });
  } catch { return response(503, 'sync_unavailable'); }
}
