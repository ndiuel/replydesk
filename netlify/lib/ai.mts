import OpenAI from "openai";
import { z } from "zod";
import { ApiError } from "./http.mts";
import { query } from "./db.mts";
import { CATEGORIES, PAIN_KEYS, type ConversationLite, type RangeKey, maskName, RANGE_LABEL, classifyByRules, resonanceFor } from "./baseline.mts";

/**
 * All AI inference goes through Netlify AI Gateway.
 * On Netlify's credit-based plans the gateway injects OPENAI_API_KEY and OPENAI_BASE_URL
 * into Functions automatically, so `new OpenAI()` needs no extra configuration.
 * Credentials are runtime-only and never reach the browser.
 */

const DEFAULT_ANALYSIS_MODEL = "gpt-4.1-mini";
const DEFAULT_RADAR_MODEL = "gpt-4o-mini";

/**
 * Model selection per workload:
 * - conversation analysis / reply drafting favour quality with small outputs.
 * - Pain Radar produces a large structured report and runs inside a Background Function,
 *   so it uses a faster model and a longer timeout.
 * Set AI_MODEL to override both, or AI_ANALYSIS_MODEL / AI_RADAR_MODEL individually.
 */
export function aiModel(feature?: string): string {
  const global = process.env.AI_MODEL?.trim();
  if (global) return global;
  if (feature === "pain_radar") return process.env.AI_RADAR_MODEL?.trim() || DEFAULT_RADAR_MODEL;
  return process.env.AI_ANALYSIS_MODEL?.trim() || DEFAULT_ANALYSIS_MODEL;
}

export function isAiConfigured(): boolean {
  return Boolean(process.env.OPENAI_BASE_URL && process.env.OPENAI_API_KEY);
}

function aiClient(timeoutMs: number, maxRetries: number): OpenAI {
  return new OpenAI({ timeout: timeoutMs, maxRetries });
}

async function logRun(entry: {
  workspaceId?: string | null;
  feature: string;
  model?: string | null;
  status: "success" | "error";
  durationMs?: number;
  inputTokens?: number | null;
  outputTokens?: number | null;
  errorMessage?: string | null;
}): Promise<void> {
  try {
    await query(
      `INSERT INTO ai_runs (workspace_id, feature, model, status, duration_ms, input_tokens, output_tokens, error_message)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        entry.workspaceId ?? null,
        entry.feature,
        entry.model ?? aiModel(entry.feature),
        entry.status,
        entry.durationMs ?? null,
        entry.inputTokens ?? null,
        entry.outputTokens ?? null,
        entry.errorMessage ? String(entry.errorMessage).slice(0, 300) : null,
      ],
    );
  } catch (err) {
    console.error("[replydesk] ai_runs log failed", err);
  }
}

function mapAiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const e = err as any;
  const status = typeof e?.status === "number" ? e.status : null;
  const name = String(e?.name || "");
  if (status === 429) {
    return new ApiError(429, "ai_rate_limited", "The AI assistant is handling a lot of requests right now. Please try again in a moment.");
  }
  if (/timeout|timed out/i.test(`${name} ${e?.code || ""} ${e?.message || ""}`) || e?.code === "ETIMEDOUT" || e?.code === "ECONNABORTED") {
    return new ApiError(504, "ai_timeout", "The AI request took too long. Please try again.");
  }
  if (status === 401 || status === 403) {
    return new ApiError(503, "ai_unavailable", "Netlify AI Gateway is not available yet. A fresh production deploy can take a moment to activate it.");
  }
  if (status === 404 || (status === 400 && /model/i.test(String(e?.message || "")))) {
    return new ApiError(502, "ai_model_unavailable", "The configured AI model is not available through Netlify AI Gateway. Choose another model in AI_MODEL.");
  }
  return new ApiError(502, "ai_upstream_error", "The AI service could not complete the request. Please try again.");
}

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1] : trimmed;
}

async function callStructured<T>(opts: {
  feature: string;
  workspaceId?: string | null;
  schemaName: string;
  jsonSchema: Record<string, unknown>;
  zodSchema: z.ZodType<T>;
  system: string;
  user: string;
  maxTokens: number;
  temperature?: number;
  timeoutMs?: number;
  maxRetries?: number;
}): Promise<{ data: T; model: string }> {
  const started = Date.now();
  const model = aiModel(opts.feature);

  if (!isAiConfigured()) {
    await logRun({ workspaceId: opts.workspaceId, feature: opts.feature, model, status: "error", durationMs: 0, errorMessage: "AI Gateway env vars not present" });
    throw new ApiError(
      503,
      "ai_unavailable",
      "Netlify AI Gateway is not configured in this environment. Deploy to Netlify on a credit-based plan, then try again.",
    );
  }

  const client = aiClient(opts.timeoutMs ?? 24_000, opts.maxRetries ?? 1);
  let lastError: unknown = null;
  let lastUsage: { input?: number | null; output?: number | null } = {};

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const completion = await client.chat.completions.create({
        model,
        messages: [
          { role: "system", content: opts.system },
          {
            role: "user",
            content: attempt === 1 ? opts.user : `${opts.user}\n\nIMPORTANT: Return ONLY valid JSON that strictly matches the requested schema.`,
          },
        ],
        response_format: {
          type: "json_schema",
          json_schema: { name: opts.schemaName, strict: true, schema: opts.jsonSchema as any },
        },
        temperature: opts.temperature ?? 0.2,
        max_tokens: opts.maxTokens,
      });

      lastUsage = { input: completion.usage?.prompt_tokens ?? null, output: completion.usage?.completion_tokens ?? null };
      const content = completion.choices?.[0]?.message?.content;
      if (!content) throw new Error("Empty AI response");
      let parsed: unknown;
      try {
        parsed = JSON.parse(stripJsonFences(content));
      } catch {
        throw new Error("AI response was not valid JSON");
      }
      const validated = opts.zodSchema.safeParse(parsed);
      if (!validated.success) {
        const issue = validated.error.issues[0];
        throw new Error(`AI response failed validation: ${issue?.path?.join(".") || "root"} ${issue?.message || ""}`);
      }
      await logRun({
        workspaceId: opts.workspaceId,
        feature: opts.feature,
        model,
        status: "success",
        durationMs: Date.now() - started,
        inputTokens: lastUsage.input,
        outputTokens: lastUsage.output,
      });
      return { data: validated.data, model };
    } catch (err) {
      lastError = err;
      const message = err instanceof Error ? err.message : String(err);
      const invalid = /Empty AI response|not valid JSON|failed validation/.test(message);
      if (invalid && attempt === 1) continue;
      break;
    }
  }

  const mapped = mapAiError(lastError);
  console.error("[replydesk] AI call failed", opts.feature, lastError instanceof Error ? lastError.message : String(lastError));
  await logRun({
    workspaceId: opts.workspaceId,
    feature: opts.feature,
    model,
    status: "error",
    durationMs: Date.now() - started,
    inputTokens: lastUsage.input ?? null,
    outputTokens: lastUsage.output ?? null,
    errorMessage: lastError instanceof Error ? lastError.message : String(lastError),
  });
  throw mapped;
}

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

const extractedInfoZod = z.object({
  order_id: z.string(),
  product: z.string(),
  issue_detail: z.string(),
  preferred_resolution: z.string(),
  contact_preference: z.string(),
});

const extractedInfoJson = {
  type: "object",
  additionalProperties: false,
  properties: {
    order_id: { type: "string" },
    product: { type: "string" },
    issue_detail: { type: "string" },
    preferred_resolution: { type: "string" },
    contact_preference: { type: "string" },
  },
  required: ["order_id", "product", "issue_detail", "preferred_resolution", "contact_preference"],
};

const analysisZod = z.object({
  category: z.enum(CATEGORIES),
  intent: z.string().min(2).max(120),
  sentiment: z.enum(["positive", "neutral", "negative", "mixed"]),
  urgency: z.enum(["low", "medium", "high", "urgent"]),
  summary: z.string().min(5).max(700),
  suggested_reply: z.string().min(10).max(2000),
  pain_key: z.enum(PAIN_KEYS),
  pain_label: z.string().min(2).max(80),
  extracted_info: extractedInfoZod,
  tags: z.array(z.string().min(1).max(30)).max(8),
});

const analysisJson = {
  type: "object",
  additionalProperties: false,
  properties: {
    category: { type: "string", enum: [...CATEGORIES] },
    intent: { type: "string" },
    sentiment: { type: "string", enum: ["positive", "neutral", "negative", "mixed"] },
    urgency: { type: "string", enum: ["low", "medium", "high", "urgent"] },
    summary: { type: "string" },
    suggested_reply: { type: "string" },
    pain_key: { type: "string", enum: [...PAIN_KEYS] },
    pain_label: { type: "string" },
    extracted_info: extractedInfoJson,
    tags: { type: "array", items: { type: "string" } },
  },
  required: ["category", "intent", "sentiment", "urgency", "summary", "suggested_reply", "pain_key", "pain_label", "extracted_info", "tags"],
};

export type AiAnalysis = z.infer<typeof analysisZod>;

const replyZod = z.object({ reply: z.string().min(10).max(2400) });
const replyJson = {
  type: "object",
  additionalProperties: false,
  properties: { reply: { type: "string" } },
  required: ["reply"],
};

const rewriteZod = z.object({ text: z.string().min(1).max(2400) });
const rewriteJson = {
  type: "object",
  additionalProperties: false,
  properties: { text: { type: "string" } },
  required: ["text"],
};

const radarZod = z.object({
  headline: z.string().min(8).max(160),
  summary: z.string().min(20).max(1000),
  pain_points: z
    .array(
      z.object({
        canonical_key: z.enum(PAIN_KEYS),
        title: z.string().min(3).max(90),
        description: z.string().min(10).max(400),
        category: z.enum(CATEGORIES),
        severity: z.enum(["low", "medium", "high", "critical"]),
        evidence: z
          .array(z.object({ conversation_id: z.string(), quote: z.string().max(280) }))
          .min(1)
          .max(4),
        recommended_action: z.string().min(10).max(400),
      }),
    )
    .min(1)
    .max(13),
  requested_items: z
    .array(z.object({ name: z.string().min(2).max(80), count: z.number().int().min(0).max(1000), note: z.string().max(140) }))
    .max(8),
  emerging_needs: z.array(z.object({ title: z.string().min(3).max(90), description: z.string().min(5).max(360) })).min(1).max(5),
  common_questions: z.array(z.object({ question: z.string().min(5).max(180), count: z.number().int().min(0).max(1000) })).min(1).max(8),
  recommended_actions: z
    .array(
      z.object({
        title: z.string().min(3).max(120),
        rationale: z.string().min(10).max(400),
        impact: z.enum(["high", "medium", "low"]),
        effort: z.enum(["high", "medium", "low"]),
        owner: z.string().min(2).max(40),
      }),
    )
    .min(1)
    .max(6),
});

export type AiRadar = z.infer<typeof radarZod>;

const radarJson = {
  type: "object",
  additionalProperties: false,
  properties: {
    headline: { type: "string" },
    summary: { type: "string" },
    pain_points: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          canonical_key: { type: "string", enum: [...PAIN_KEYS] },
          title: { type: "string" },
          description: { type: "string" },
          category: { type: "string", enum: [...CATEGORIES] },
          severity: { type: "string", enum: ["low", "medium", "high", "critical"] },
          evidence: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: { conversation_id: { type: "string" }, quote: { type: "string" } },
              required: ["conversation_id", "quote"],
            },
          },
          recommended_action: { type: "string" },
        },
        required: ["canonical_key", "title", "description", "category", "severity", "evidence", "recommended_action"],
      },
    },
    requested_items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: { name: { type: "string" }, count: { type: "integer" }, note: { type: "string" } },
        required: ["name", "count", "note"],
      },
    },
    emerging_needs: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: { title: { type: "string" }, description: { type: "string" } },
        required: ["title", "description"],
      },
    },
    common_questions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: { question: { type: "string" }, count: { type: "integer" } },
        required: ["question", "count"],
      },
    },
    recommended_actions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          title: { type: "string" },
          rationale: { type: "string" },
          impact: { type: "string", enum: ["high", "medium", "low"] },
          effort: { type: "string", enum: ["high", "medium", "low"] },
          owner: { type: "string" },
        },
        required: ["title", "rationale", "impact", "effort", "owner"],
      },
    },
  },
  required: ["headline", "summary", "pain_points", "requested_items", "emerging_needs", "common_questions", "recommended_actions"],
};

// ---------------------------------------------------------------------------
// Service functions
// ---------------------------------------------------------------------------

export interface ThreadMessage {
  sender_type: "customer" | "agent" | "system";
  content: string;
  sent_at: string | Date;
  sender_name?: string | null;
}

function threadForPrompt(messages: ThreadMessage[]) {
  return messages
    .filter((m) => m.sender_type !== "system")
    .slice(-24)
    .map((m) => ({
      from: m.sender_type === "customer" ? "customer" : "agent",
      at: new Date(m.sent_at).toISOString(),
      text: m.content.slice(0, 1800),
    }));
}

const PAIN_KEY_GUIDE = `
Pain keys and their canonical labels:
- delivery_delay → "Delivery delays & missed windows"
- payment_options → "Payment options & instalments"
- checkout_issue → "Checkout & payment failures"
- product_quality → "Damaged, defective or wrong items"
- refund_delay → "Slow refunds & unclear return status"
- assembly_support → "Assembly & missing parts"
- order_change → "Order changes & delivery address updates"
- stock_availability → "Stock availability & restock dates"
- warranty_claim → "Warranty claims & repairs"
- discount_pricing → "Bulk orders & discount requests"
- product_information → "Product specs, finishes & swatches"
- billing_invoice → "Duplicate charges & invoice requests"
- general_enquiry → "General enquiries & gifting"
Use exactly these spellings. Pick the single best primary pain_key for the conversation.`;

export async function analyzeConversation(input: {
  workspaceId: string;
  workspaceName: string;
  customerName: string;
  channelType: string;
  subject: string;
  messages: ThreadMessage[];
}): Promise<{ analysis: AiAnalysis; model: string }> {
  const thread = threadForPrompt(input.messages);
  if (thread.length === 0) throw new ApiError(400, "empty_conversation", "This conversation has no messages to analyse yet.");

  const system = `You are ReplyDesk's senior customer-support analyst for "${input.workspaceName}". You read the full conversation thread and return one accurate, structured analysis.
${PAIN_KEY_GUIDE}
Guidelines:
- Ground every field in the thread. Latest customer messages describe the current state; earlier messages and agent replies give context.
- category, sentiment, urgency and pain_key must be consistent with each other.
- summary: 1–2 neutral sentences describing the customer's situation and what they want, in third person.
- suggested_reply: a ready-to-edit next reply for the agent. Acknowledge the specific issue and emotion, give a concrete next step, and ask for missing order/product details when needed. Never claim an action was already completed unless the thread shows it. Never invent prices, dates, refunds or policies. No bracketed placeholders. Keep it 2–4 sentences. For email, end with "— ${input.workspaceName} Customer Care"; for chat/WhatsApp, omit the sign-off.
- extracted_info: copy only facts the customer actually provided; use "" for anything unknown. order_id like "HH-10482".
- tags: 2–5 short lowercase labels describing topic or customer state.
Return only JSON.`;

  const user = JSON.stringify({
    conversation: { customer: input.customerName, channel: input.channelType, subject: input.subject },
    messages: thread,
  });

  const { data, model } = await callStructured({
    feature: "analyze_conversation",
    workspaceId: input.workspaceId,
    schemaName: "conversation_analysis",
    jsonSchema: analysisJson,
    zodSchema: analysisZod,
    system,
    user,
    maxTokens: 1100,
  });
  return { analysis: data, model };
}

const TONES: Record<string, string> = {
  friendly: "warm, natural and conversational",
  formal: "polished, formal and precise",
  concise: "concise and direct without sounding abrupt",
  empathetic: "empathetic, patient and reassuring",
};

export async function suggestReply(input: {
  workspaceId: string;
  workspaceName: string;
  customerName: string;
  channelType: string;
  subject: string;
  messages: ThreadMessage[];
  insight?: { summary?: string | null; category?: string | null; intent?: string | null; sentiment?: string | null } | null;
  tone?: string;
  instruction?: string;
}): Promise<{ reply: string; model: string }> {
  const thread = threadForPrompt(input.messages);
  if (thread.length === 0) throw new ApiError(400, "empty_conversation", "There are no messages to reply to yet.");
  const tone = TONES[String(input.tone || "friendly").toLowerCase()] || TONES.friendly;

  const system = `You are ReplyDesk's AI reply assistant for "${input.workspaceName}". Draft the next reply a customer-care agent could edit and send.
Rules:
- Write in a ${tone} tone.
- Address the customer's latest message and the whole thread. Never repeat a question they already answered.
- Acknowledge the issue specifically, give a clear next step, and ask only for information that is genuinely missing (e.g. order number, photos).
- Never claim an action has been completed unless it is visible in the thread. Never invent prices, delivery dates, refunds or policies.
- No bracketed placeholders. Do not mention that you are an AI.
- For email, end with "— ${input.workspaceName} Customer Care". For live chat or WhatsApp, keep it shorter and omit the sign-off.
${input.instruction ? `- Extra agent instruction: ${String(input.instruction).slice(0, 500)}` : ""}
Return only JSON: {"reply": "..."}.`;

  const user = JSON.stringify({
    conversation: {
      customer: input.customerName,
      channel: input.channelType,
      subject: input.subject,
      analyst_summary: input.insight?.summary ?? null,
      category: input.insight?.category ?? null,
      intent: input.insight?.intent ?? null,
      sentiment: input.insight?.sentiment ?? null,
    },
    messages: thread,
    tone_requested: input.tone || "friendly",
  });

  const { data, model } = await callStructured({
    feature: "suggest_reply",
    workspaceId: input.workspaceId,
    schemaName: "suggested_reply",
    jsonSchema: replyJson,
    zodSchema: replyZod,
    system,
    user,
    maxTokens: 900,
    temperature: 0.35,
  });
  return { reply: data.reply.trim(), model };
}

export async function rewriteReply(input: {
  workspaceId: string;
  workspaceName: string;
  text: string;
  tone?: string;
  customerName?: string;
  channelType?: string;
}): Promise<{ text: string; model: string }> {
  const text = input.text.trim();
  if (!text) throw new ApiError(400, "empty_text", "Write a draft before asking AI to improve it.");
  if (text.length > 4000) throw new ApiError(400, "too_long", "Draft is too long to rewrite.");
  const tone = TONES[String(input.tone || "friendly").toLowerCase()] || TONES.friendly;

  const system = `You are ReplyDesk's reply editor for "${input.workspaceName}". Rewrite the agent's draft so it is ${tone}, clear and ready to send.
Rules: preserve every fact, commitment, price, date and question in the draft. Do not invent new promises. Do not add placeholders. Keep the same language as the draft. If it is an email draft, keep a sign-off if present. Return only JSON: {"text": "..."}.`;

  const user = JSON.stringify({
    channel: input.channelType || "email",
    customer: input.customerName || null,
    draft: text.slice(0, 3000),
  });

  const { data, model } = await callStructured({
    feature: "rewrite_reply",
    workspaceId: input.workspaceId,
    schemaName: "rewritten_reply",
    jsonSchema: rewriteJson,
    zodSchema: rewriteZod,
    system,
    user,
    maxTokens: 900,
    temperature: 0.3,
  });
  return { text: data.text.trim(), model };
}

export async function generateRadar(input: {
  workspaceId: string;
  workspaceName: string;
  rangeKey: RangeKey;
  industry?: string;
  current: ConversationLite[];
  previous: ConversationLite[];
}): Promise<{ radar: AiRadar; model: string }> {
  if (input.current.length === 0) throw new ApiError(400, "no_conversations", "There are no conversations in this period to analyse.");

  const issueKeyCounts: Record<string, number> = {};
  const currentForPrompt = input.current.slice(0, 80).map((c) => {
    const rules = c.insight?.summary ? null : classifyByRules(c.customer_text, c.subject);
    const resonance = resonanceFor(c);
    issueKeyCounts[resonance.key] = (issueKeyCounts[resonance.key] || 0) + 1;
    return {
      id: c.id,
      issue_key: resonance.key,
      issue_label: resonance.label,
      date: new Date(c.created_at).toISOString().slice(0, 10),
      channel: c.channel_type,
      customer: maskName(c.customer_name),
      subject: c.subject,
      analyst_summary: c.insight?.summary || rules?.summary || c.customer_text.slice(0, 220),
      customer_messages: c.customer_text
        .split("\n")
        .filter(Boolean)
        .slice(-3)
        .map((m) => (m.length > 260 ? `${m.slice(0, 257)}…` : m)),
    };
  });

  const system = `You are ReplyDesk's Customer Pain Radar analyst for "${input.workspaceName}" (${input.industry || "customer-facing business"}). Each conversation has already been read and assigned a canonical issue_key by ReplyDesk's conversation analysis. Your job is to turn those grouped issues into a concise, evidence-grounded intelligence report for the business owner.
Rules:
1. Grouping is by issue_key: conversations with the same issue_key — however differently worded — belong to one pain point. Return EXACTLY ONE pain point for every distinct issue_key present in issue_key_counts, EXCEPT general_enquiry (skip general enquiries). Set pain_point.canonical_key to that issue_key. Never split one issue_key into two pain points, never merge two different issue_keys, and never invent an issue_key that is not in issue_key_counts.
2. Order pain points by importance (conversation count × severity). Each needs a clear business-language title (3–7 words) describing the shared problem — never a customer name — a 1–2 sentence description, a category from ${CATEGORIES.join(", ")}, a severity (low/medium/high/critical), a concrete recommended_action (1–2 sentences, under 320 chars), and evidence.
3. Evidence: 1–4 entries per pain point. evidence.conversation_id MUST be the id of a conversation whose issue_key equals this pain point's canonical_key. Quotes must be short (under 160 chars), verbatim or lightly trimmed from that customer's messages. Prefer varied, vivid examples that help the owner understand the issue.
4. Write titles as business issues, e.g. "Delivery delays & missed windows", "Checkout & payment failures", "Slow refunds & unclear return status", "Damaged, defective or wrong items", "Flexible payment options", "Assembly & missing parts", "Duplicate charges & invoice requests", "Stock availability & restock dates", "Product specs, finishes & swatches", "Warranty claims & repairs", "Order changes & address updates", "Bulk orders & discount requests".
5. requested_items: products or services customers asked about in current_conversations, with count = number of current conversations mentioning each and a short note (e.g. "4 of ${input.current.length} conversations"). Only include items that actually appear in the data. The system re-verifies counts.
6. emerging_needs: 1–4 forward-looking needs suggested by the current data (expectation gaps, rising requests). Always return at least one, grounded in the conversations (for a single conversation, describe the forward-looking need it implies).
7. common_questions: 1–6 of the most common customer questions, phrased as customers ask them, with count = number of current conversations asking it. Always return at least one question (for a single conversation, use that customer's main question).
8. recommended_actions: 3–5 concrete business actions (distinct from the per-issue actions). Each needs a short imperative title, evidence-based rationale, impact (high/medium/low), effort (high/medium/low), and owner from: Operations, Support, Sales, Finance, Engineering, Merchandising, Quality, Marketing.
9. headline: punchy, specific, under 90 chars. summary: 2 sentences describing the most important signals. The system recomputes exact counts, so keep the summary qualitative and never invent metrics.
10. No fluff, no generic advice. Return only JSON.`;

  const user = JSON.stringify({
    workspace: input.workspaceName,
    period: RANGE_LABEL[input.rangeKey],
    current_conversation_count: input.current.length,
    issue_key_counts: issueKeyCounts,
    current_conversations: currentForPrompt,
  });

  const { data, model } = await callStructured({
    feature: "pain_radar",
    workspaceId: input.workspaceId,
    schemaName: "pain_radar_report",
    jsonSchema: radarJson,
    zodSchema: radarZod,
    system,
    user,
    maxTokens: 3000,
    temperature: 0.15,
    // Pain Radar only runs inside the Netlify Background Function (15-minute budget),
    // so it can safely wait for a longer structured generation.
    timeoutMs: 85_000,
    maxRetries: 1,
  });
  return { radar: data, model };
}
