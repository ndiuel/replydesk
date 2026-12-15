import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { ApiError } from "./http.mts";

/**
 * Per-workspace connector secrets are encrypted with AES-256-GCM before storage.
 * The master key lives only in the Netlify Functions environment (`CONNECTOR_ENCRYPTION_KEY`).
 * Format: v1.<iv base64url>.<auth tag base64url>.<ciphertext base64url>
 */

let cachedKey: Buffer | null = null;

function masterKey(): Buffer {
  if (cachedKey) return cachedKey;
  const raw = (process.env.CONNECTOR_ENCRYPTION_KEY || "").trim();
  if (!raw) {
    throw new ApiError(503, "connector_vault_unavailable", "Secure connector storage is not configured on this deployment yet.");
  }
  let key: Buffer;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) key = Buffer.from(raw, "hex");
  else {
    const decoded = Buffer.from(raw, "base64");
    key = decoded.length === 32 ? decoded : createHash("sha256").update(raw).digest();
  }
  cachedKey = key;
  return key;
}

export function isConnectorVaultConfigured(): boolean {
  try {
    masterKey();
    return true;
  } catch {
    return false;
  }
}

export function encryptSecrets(payload: Record<string, unknown>): string {
  const key = masterKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function decryptSecrets<T = Record<string, any>>(token: string): T {
  const key = masterKey();
  const parts = String(token || "").split(".");
  if (parts.length !== 4 || parts[0] !== "v1") throw new ApiError(500, "connector_vault_error", "Stored connector credentials are unreadable.");
  const iv = Buffer.from(parts[1], "base64url");
  const tag = Buffer.from(parts[2], "base64url");
  const ciphertext = Buffer.from(parts[3], "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  try {
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    return JSON.parse(plaintext) as T;
  } catch {
    throw new ApiError(500, "connector_vault_error", "Stored connector credentials could not be decrypted. Reconnect the channel.");
  }
}
