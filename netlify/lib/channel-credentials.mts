import { query, queryOne } from "./db.mts";
import { decryptSecrets, encryptSecrets, isConnectorVaultConfigured } from "./crypto.mts";

export interface StoredCredentials {
  channel_id: string;
  workspace_id: string;
  provider: string;
  encrypted_payload: string;
}

export async function saveChannelCredentials(workspaceId: string, channelId: string, provider: string, payload: Record<string, unknown>): Promise<void> {
  const encrypted = encryptSecrets(payload);
  await query(
    `INSERT INTO channel_credentials (workspace_id, channel_id, provider, encrypted_payload, created_at, updated_at)
     VALUES ($1, $2, $3, $4, NOW(), NOW())
     ON CONFLICT (channel_id) DO UPDATE SET
       provider = EXCLUDED.provider, encrypted_payload = EXCLUDED.encrypted_payload, updated_at = NOW()`,
    [workspaceId, channelId, provider, encrypted],
  );
}

export async function deleteChannelCredentials(workspaceId: string, channelId: string): Promise<void> {
  await query(`DELETE FROM channel_credentials WHERE workspace_id = $1 AND channel_id = $2`, [workspaceId, channelId]);
}

export async function loadChannelCredentials<T = Record<string, any>>(workspaceId: string, channelId: string): Promise<T | null> {
  const row = await queryOne<StoredCredentials>(
    `SELECT channel_id, workspace_id, provider, encrypted_payload FROM channel_credentials WHERE workspace_id = $1 AND channel_id = $2`,
    [workspaceId, channelId],
  );
  if (!row) return null;
  return decryptSecrets<T>(row.encrypted_payload);
}

export function connectorVaultReady(): boolean {
  return isConnectorVaultConfigured();
}
