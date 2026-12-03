# Private Risk Desk sync storage

The Trade Reviewer and other app tools can keep working in browser-local mode without a database. The authenticated sync endpoint is disabled by default. Do not give deploy previews production credentials.

1. Select an existing private PostgreSQL service or provision one with owner approval. Use HTTPS for the site and PostgreSQL on a verified TLS endpoint. Apply `migrations/202612030001_riskdesk_sync.sql` to that private database with a separate migration owner. It does not auto-provision Netlify Database.
2. Use a dedicated app database login with only `SELECT, INSERT, UPDATE` access to `riskdesk_sync_v1` (plus the schema access needed by PostgreSQL); do not run the application as a database admin. Store the connection string securely, not in Git or a browser.
3. Enable [Netlify Identity](https://docs.netlify.com/manage/security/secure-access-to-sites/identity/overview/) for the production site with invite-only registration. The sync endpoint uses the authenticated Identity user ID as namespace; callers cannot choose a user ID. Each account stores only its own data.
4. Set `RISKDESK_SYNC_DATABASE_URL` and `RISKDESK_SYNC_ENABLED=true` in [Netlify's environment variables](https://docs.netlify.com/build/functions/environment-variables/) for **Production only**, with **Functions** runtime access, then redeploy. Do not put these in `netlify.toml`. The function accepts requests only on Netlify's canonical HTTPS site address (`URL`), not a deploy preview or branch address.
5. Verify sign-in and sync on two real browsers using a private test account before enabling routine use. Do not paste credentials, account data, or a recovery link into public logs.

The same-origin endpoint is `/.netlify/functions/riskdesk-sync`. It returns a revision and an allowlisted browser-data document. A stale revision yields a 409 rather than silently overwriting newer records. Auth failures return 401; missing sync configuration, non-production hosts, and storage failures return 503. Responses are private and not cached.
