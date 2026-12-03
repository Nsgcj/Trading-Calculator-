# Private Risk Desk sync storage

The Trade Reviewer and other app tools can keep working in browser-local mode without a database. The authenticated sync endpoint is disabled by default. Do not give deploy previews production credentials.

1. Select an existing private PostgreSQL service or provision one with owner approval. Use HTTPS for the site and PostgreSQL on a verified TLS endpoint. Apply `migrations/202612030001_riskdesk_sync.sql` to that private database with a separate migration owner. It does not auto-provision Netlify Database.
2. Use a dedicated app database login with only `SELECT, INSERT, UPDATE` access to `riskdesk_sync_v1` (plus the schema access needed by PostgreSQL); do not run the application as a database admin. Store the connection string securely, not in Git or a browser.
3. Enable [Netlify Identity](https://docs.netlify.com/manage/security/secure-access-to-sites/identity/overview/) for the production site with invite-only registration. The sync endpoint uses the authenticated Identity user ID as namespace; callers cannot choose a user ID. Each account stores only its own data.
4. Set `RISKDESK_SYNC_DATABASE_URL` and `RISKDESK_SYNC_ENABLED=true` in [Netlify's environment variables](https://docs.netlify.com/build/functions/environment-variables/) for **Production only**, with **Functions** runtime access, then redeploy. Do not put these in `netlify.toml`. The function accepts requests only on Netlify's canonical HTTPS site address (`URL`), not a deploy preview or branch address.
5. Verify sign-in and sync on two real browsers using a private test account before enabling routine use. Do not paste credentials, account data, or a recovery link into public logs.

The same-origin endpoint is `/.netlify/functions/riskdesk-sync`. It returns a revision and an allowlisted browser-data document. A stale revision yields a 409 rather than silently overwriting newer records. Auth failures return 401; missing sync configuration, non-production hosts, and storage failures return 503. Responses are private and not cached.

## Free Cloudflare runtime alternative

If your Netlify plan cannot scope a database secret to Functions, leave
`RISKDESK_SYNC_DATABASE_URL` unset. Keep the site and invite-only Identity in
Netlify; deploy `cloudflare/riskdesk-sync.mjs` as a separate Cloudflare Worker
instead (see `cloudflare/wrangler.example.toml`). Use a Worker on the Free plan,
with no previews or access logs, and a Hyperdrive binding named `RISKDESK_DB`.
Set up Hyperdrive with the existing restricted Neon role and disable its query
cache so read-after-write never uses stale data. Add the exact confirmed Netlify
Identity user ID to the Worker's runtime settings; it fails closed for every
other user. Do not use an administrator connection string.

Set the *non-secret* Worker address `RISKDESK_SYNC_WORKER_URL` (HTTPS
`workers.dev`, path `/sync`) and `RISKDESK_SYNC_ENABLED=true` for the production
Netlify site after testing the Worker. The same-origin Netlify function forwards
only the current access token (not the refresh token) to that Worker. The Worker
checks the token with this app's live Identity service before accessing Neon;
the token isn't accepted on trust and the caller can't specify an owner.
The browser still calls the same Netlify endpoint and will never receive the
Neon credential. Verify anonymous calls fail and try a fake setup on two
browsers before syncing any of your real setups. To turn it off, remove the
enable variable and redeploy. The direct, Functions-only option is unchanged.
