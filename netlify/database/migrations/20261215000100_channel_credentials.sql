-- Per-workspace encrypted connector credentials.
-- Secrets are encrypted in the Netlify Function with AES-256-GCM before reaching Postgres.
-- No API endpoint returns encrypted_payload; channels.config holds only non-secret routing metadata.

CREATE TABLE channel_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  channel_id UUID NOT NULL UNIQUE REFERENCES channels(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  encrypted_payload TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX channel_credentials_workspace_idx ON channel_credentials (workspace_id);
CREATE INDEX channel_credentials_provider_idx ON channel_credentials (provider);
