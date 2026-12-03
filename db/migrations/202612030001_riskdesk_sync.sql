-- Apply manually to the private PostgreSQL database selected for Risk Desk Sync.
-- This is not a Netlify Database auto-provisioning migration.
CREATE TABLE riskdesk_sync_v1 (
  user_id text PRIMARY KEY CHECK (length(user_id) BETWEEN 1 AND 256),
  revision integer NOT NULL CHECK (revision > 0),
  data jsonb NOT NULL CHECK (jsonb_typeof(data) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

REVOKE ALL ON TABLE riskdesk_sync_v1 FROM PUBLIC;
