export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(message: string, status = 0, code = "request_failed", details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const WORKSPACE_KEY = "rd_workspace";
let memoryWorkspaceId: string | null = null;

export function getStoredWorkspaceId(): string | null {
  if (memoryWorkspaceId) return memoryWorkspaceId;
  try {
    memoryWorkspaceId = localStorage.getItem(WORKSPACE_KEY);
    return memoryWorkspaceId;
  } catch {
    return null;
  }
}

export function storeWorkspaceId(id: string | null): void {
  memoryWorkspaceId = id;
  try {
    if (id) localStorage.setItem(WORKSPACE_KEY, id);
    else localStorage.removeItem(WORKSPACE_KEY);
  } catch {
    /* ignore */
  }
}

interface ApiOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  workspaceId?: string | null;
  signal?: AbortSignal;
}

async function parseResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined") window.dispatchEvent(new Event("rd:unauthorized"));
    throw new ApiError(data?.error?.message || "Something went wrong. Please try again.", res.status, data?.error?.code || "request_failed", data?.error?.details);
  }
  return data as T;
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { method = "GET", body, workspaceId, signal } = options;
  const ws = workspaceId === undefined ? getStoredWorkspaceId() : workspaceId;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (ws) headers["x-workspace-id"] = ws;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: "include",
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if ((err as any)?.name === "AbortError") throw err;
    throw new ApiError("We couldn't reach ReplyDesk. Check your connection and try again.", 0, "network_error");
  }
  return parseResponse<T>(res);
}

/** Trigger the Netlify Background Function that runs the AI scan. */
export async function triggerScan(ranges: string[] = ["30d", "7d"]): Promise<void> {
  const ws = getStoredWorkspaceId();
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (ws) headers["x-workspace-id"] = ws;
  let res: Response;
  try {
    res = await fetch("/jobs/scan", { method: "POST", credentials: "include", headers, body: JSON.stringify({ ranges }) });
  } catch {
    throw new ApiError("Couldn't start the AI scan. Check your connection and try again.", 0, "network_error");
  }
  if (res.status === 401) {
    window.dispatchEvent(new Event("rd:unauthorized"));
    throw new ApiError("Your session expired. Please sign in again.", 401, "unauthenticated");
  }
  if (!res.ok && res.status !== 202) {
    let message = "Couldn't start the AI scan. Please try again.";
    try {
      const data = await res.json();
      if (data?.error?.message) message = data.error.message;
    } catch {
      /* ignore */
    }
    throw new ApiError(message, res.status);
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Something went wrong. Please try again.";
}
