import { getDatabase } from "@netlify/database";

let cached: ReturnType<typeof getDatabase> | null = null;

/** Lazily resolve the branch-aware Netlify Database client for the current runtime. */
export function database(): ReturnType<typeof getDatabase> {
  if (!cached) cached = getDatabase();
  return cached;
}

/**
 * Run a parameterized SQL statement against Netlify Database.
 * All dynamic values MUST be passed through `params`; never interpolate user input into `text`.
 */
export async function query<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const result = await database().pool.query(text, params as any[]);
  return result.rows as T[];
}

export async function queryOne<T = any>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

export async function transaction<T>(fn: (client: any) => Promise<T>): Promise<T> {
  const client = await database().pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore rollback errors */
    }
    throw err;
  } finally {
    client.release();
  }
}

export function isDatabaseError(err: unknown): boolean {
  return Boolean(err && typeof err === "object" && "code" in err && typeof (err as any).code === "string");
}
