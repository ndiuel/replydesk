import { ApiError, errorResponse, json, safeEqual } from "./http.mts";
import { queryOne } from "./db.mts";
import { handleAuthRoutes } from "./routes/auth.mts";
import { handleOverviewRoutes } from "./routes/overview.mts";
import { handleConversationRoutes } from "./routes/conversations.mts";
import { handleCustomerRoutes } from "./routes/customers.mts";
import { handleRadarRoutes } from "./routes/radar.mts";
import { handleTeamRoutes } from "./routes/team.mts";
import { handleIntegrationRoutes } from "./routes/integrations.mts";
import { handleSettingsRoutes } from "./routes/settings.mts";
import { handlePublicRoutes } from "./routes/public.mts";
import { handleEmailWebhook, handleWhatsAppWebhook } from "./channels.mts";
import { isAiConfigured, aiModel } from "./ai.mts";
import type { RouteInput } from "./routes/types.mts";

function apiPath(pathname: string): string | null {
  if (pathname === "/api" || pathname === "/api/") return "/";
  if (!pathname.startsWith("/api/")) return null;
  return pathname.slice(4) || "/";
}

async function route(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const method = req.method.toUpperCase();
  const path = apiPath(url.pathname);
  if (path === null) throw new ApiError(404, "not_found", "Endpoint not found.");
  const origin = url.origin;

  if (method === "OPTIONS") return new Response(null, { status: 204, headers: { Allow: "GET, POST, PATCH, DELETE, OPTIONS" } });

  // CSRF hardening: cookie-authenticated writes must come from the same origin.
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const requestOrigin = req.headers.get("origin");
    if (requestOrigin && requestOrigin !== origin) {
      throw new ApiError(403, "cross_origin", "Cross-origin request blocked.");
    }
  }

  if (method === "GET" && path === "/health") {
    let database = false;
    try {
      const row = await queryOne(`SELECT 1 AS ok`);
      database = Boolean(row?.ok);
    } catch (err) {
      console.error("[replydesk] health database check failed", err);
    }
    return json(
      {
        ok: database,
        service: "replydesk",
        time: new Date().toISOString(),
        database,
        aiGateway: { configured: isAiConfigured(), model: aiModel() },
        runtime: "netlify-functions",
      },
      database ? 200 : 503,
    );
  }

  // WhatsApp webhook verification handshake (Meta Cloud API)
  if (method === "GET" && path === "/webhooks/whatsapp") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token") || "";
    const challenge = url.searchParams.get("hub.challenge") || "";
    if (mode !== "subscribe" || token.length < 8) throw new ApiError(403, "verification_failed", "Webhook verification failed.");
    const expected = process.env.WHATSAPP_VERIFY_TOKEN || "";
    let verified = Boolean(expected) && safeEqual(token, expected);
    if (!verified) {
      // Self-serve channels get a unique verification token shown in Integrations → WhatsApp.
      const channel = await queryOne(
        `SELECT id FROM channels WHERE channel_type = 'whatsapp' AND config->>'webhook_verify_token' = $1 LIMIT 1`,
        [token],
      );
      verified = Boolean(channel);
    }
    if (verified) {
      return new Response(challenge, { status: 200, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    }
    throw new ApiError(403, "verification_failed", "Webhook verification failed.");
  }

  // Webhooks must read the raw request body for signature verification.
  if (method === "POST" && path === "/webhooks/whatsapp") {
    const raw = await req.text();
    if (raw.length > 1_000_000) throw new ApiError(413, "payload_too_large", "Webhook payload too large.");
    return handleWhatsAppWebhook(req, raw);
  }
  if (method === "POST" && path === "/webhooks/email") {
    const raw = await req.text();
    if (raw.length > 1_000_000) throw new ApiError(413, "payload_too_large", "Webhook payload too large.");
    return handleEmailWebhook(req, raw);
  }

  const input: RouteInput = { req, url, method, path, seg: path.split("/").filter(Boolean), origin };

  const handlers = [
    handleAuthRoutes,
    handleOverviewRoutes,
    handleConversationRoutes,
    handleCustomerRoutes,
    handleRadarRoutes,
    handleTeamRoutes,
    handleIntegrationRoutes,
    handleSettingsRoutes,
    handlePublicRoutes,
  ];

  for (const handler of handlers) {
    const response = await handler(input);
    if (response) return response;
  }
  throw new ApiError(404, "not_found", "Endpoint not found.");
}

export async function handleApi(req: Request): Promise<Response> {
  const started = Date.now();
  const url = new URL(req.url);
  let response: Response;
  try {
    response = await route(req);
  } catch (err: any) {
    if (err && typeof err === "object" && err.code === "23505") {
      response = errorResponse(new ApiError(409, "conflict", "That record already exists."));
    } else if (err && typeof err === "object" && (err.code === "23503" || err.code === "22P02")) {
      response = errorResponse(new ApiError(400, "invalid_reference", "One of the referenced records is invalid."));
    } else {
      response = errorResponse(err);
    }
  }
  const ms = Date.now() - started;
  if (response.status >= 500) console.error(`[replydesk] ${req.method} ${url.pathname} -> ${response.status} (${ms}ms)`);
  return response;
}
