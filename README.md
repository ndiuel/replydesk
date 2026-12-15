# ReplyDesk

**Never lose a customer conversation. Never miss a recurring customer problem.**

ReplyDesk is an AI-powered unified customer communication and intelligence platform for real businesses — e-commerce stores, furniture retailers, restaurants, agencies, service providers and SMBs. It combines a shared inbox for email, WhatsApp and website live chat with an AI reply assistant and **Customer Pain Radar**, which turns recurring complaints into evidence-backed business decisions.

Built for **Netlify Unwrapped 2026 — Week 2: Work Tools**.

| | |
|---|---|
| **Live app** | https://replydesk-819.netlify.app |
| **Demo login** | `demo@replydesk.app` / `demo1234` (one-click “Explore the demo workspace” on `/login`) |
| **GitHub** | https://github.com/ndiuel/replydesk |
| **Stack** | React + Vite frontend · Netlify Functions (TypeScript) · Netlify Database (managed Postgres) · Netlify AI Gateway · Netlify Background & Scheduled Functions |

> **Demo access:** open the live URL, click **Try live demo** or **Explore the demo workspace**, or sign in with the credentials above. No external accounts, API keys or integrations are required to experience the product.
>
> Additional demo roles share the same password `demo1234`: `admin@replydesk.app` (Admin), `agent@replydesk.app` (Agent), `viewer@replydesk.app` (Viewer).

![ReplyDesk landing page](docs/screenshots/landing.jpg)

---

## 1. What ReplyDesk does

### Unified Inbox
- One queue for **Email**, **WhatsApp** and **Website live chat**, normalized into a common conversation model.
- Three-panel workbench plus a context/copilot panel: filters on the left, conversation list in the middle, thread + composer + AI Copilot/customer profile on the right.
- Views and filters: All, Unread, Assigned to me, Unresolved, Resolved, channel, priority, AI category, free-text search across customers and message bodies.
- Assign conversations to agents, change status (open / pending / resolved / snoozed), resolve or reopen, add **internal notes** that customers never see, see unread counts and customer details.
- `Demo data` badges clearly distinguish seeded conversations from real live-chat threads.

### AI Reply Assistant (Netlify AI Gateway)
- Full-thread **classification, intent, sentiment, urgency and priority** detection.
- Conversation **summary** and **extracted customer information** (order ID, product, issue details, preferred resolution, contact preference, tags).
- **Suggested replies** that use the whole conversation context, not just the last message.
- **Tone adjustment** (Friendly, Empathetic, Formal, Concise), optional agent guidance, regenerate, and **rewrite my draft**.
- Every draft is editable. **Nothing is ever sent automatically** — an agent must review and click **Send reply**.

### Customer Pain Radar (signature feature)
- Groups differently worded complaints into common business issues, e.g. “My order hasn’t arrived”, “Where is my delivery?” and “Delivery is taking too long” become one delivery-delay issue.
- Displays complaint frequency, period-over-period trends, emerging signals, sentiment mix and trend over time, most requested products/services, common customer questions and recommended business actions with owner, impact and effort.
- Every issue opens an **Issue deep dive** with anonymized customer quotes, channel, date and a link to the original conversation.
- Time filters: **7 days, 30 days, 90 days, all time**.
- **Baseline clustering** gives an instant, deterministic view before any AI call. **Run AI scan** (a Netlify Background Function) analyses every unanalysed conversation with AI and rebuilds the AI-grouped report in the background, with live progress in the UI.
- Reported metrics are computed from stored conversations. Nothing on Pain Radar is a hardcoded analytics result.

### Customers
- Automatic profiles with name, email, phone, company, location, channels used, tags, conversation history, total conversations, open threads, last interaction, average CSAT, profile metadata and AI-extracted insights.
- Editable tags; conversation history links directly into the Inbox.

### Analytics
- Conversation volume by channel, first-response-time distribution, sentiment trend, CSAT distribution, team performance, customer-message heatmap by weekday and 4-hour block (workspace timezone), channel performance (resolution, response time, CSAT), and period deltas computed from stored data.

### Workspace, team & security
- Multi-tenant workspaces with **Owner / Admin / Agent / Viewer** roles enforced in every Netlify Function.
- Invite teammates with secure, expiring invite links (copy-and-share; no email is sent).
- Role management, member removal (assigned conversations become unassigned), pending invitation revocation.
- Every tenant-owned table carries `workspace_id`; every query filters by the authenticated user’s verified membership. Cross-workspace access returns `403`/`404`.
- Passwords hashed with **scrypt** + per-user salt. Sessions use random 256-bit tokens stored hashed in Netlify Database and delivered in `HttpOnly`, `SameSite=Lax`, `Secure` cookies. Same-origin checks on mutating requests.
- Integration secrets are never stored in the database or returned by the API — only Netlify environment variable names are referenced.

### Integrations & channels — built for non-technical clients
- **Website live chat — genuinely working live channel.** Shareable link (`/chat/:key`) and a dependency-free popup widget (`/embed.js`). A customer message creates a real conversation, customer and inbound message in Netlify Database; an agent reply appears in the customer’s chat via polling.
- **Self-serve WhatsApp and Gmail setup inside ReplyDesk.** New signups never see Netlify or environment variables. A first-run checklist on Overview offers three steps: copy the live chat link, **Connect WhatsApp**, **Connect Gmail**. Each opens a guided modal with copy buttons and plain-language instructions:
  - **WhatsApp Business:** ReplyDesk shows the workspace’s unique Callback URL and Verify token for Meta, collects the Phone number ID, permanent access token and App secret, **verifies them with Meta before saving**, encrypts them (AES-256-GCM) per workspace, and switches the connector live. Inbound webhooks are signature-verified with that workspace’s app secret; replies use its token.
  - **Gmail / Google Workspace:** a 3-step guide helps the client create a Google App Password; ReplyDesk checks the mailbox over IMAP before saving it encrypted, imports up to 30 recent inbox messages through a Netlify Background Function, keeps syncing every 5 minutes via a Netlify Scheduled Function, and sends replies through Gmail SMTP in the same thread.
- **Demo mode until connected.** Seeded and new-workspace connectors start clearly labelled **Demo mode** with simulated delivery. No fake “connected” state exists: seeded conversations are marked `Demo data`; simulated replies carry a `Simulated delivery` label in the thread, composer and API metadata. Legacy environment-variable connectors remain supported server-side for existing deployments.
- See [§7](#7-integrations-what-genuinely-works) for exact provider requirements and what is verified live.

---

## 2. Screenshots

| Unified Inbox with AI Copilot | Customer Pain Radar |
|---|---|
| ![Inbox](docs/screenshots/inbox.jpg) | ![Pain Radar](docs/screenshots/pain-radar.jpg) |

| Overview | Public website live chat |
|---|---|
| ![Overview](docs/screenshots/overview.jpg) | ![Live chat](docs/screenshots/public-chat.jpg) |

| First-run client onboarding | Guided Gmail connection |
|---|---|
| ![Onboarding](docs/screenshots/onboarding.jpg) | ![Connect Gmail](docs/screenshots/connect-gmail.jpg) |

Additional visual QA captures were taken in light mode, dark mode and mobile viewports (390 × 844). Submission-ready primitive explainers are in [`docs/submission/netlify-ai-gateway.png`](docs/submission/netlify-ai-gateway.png) and [`docs/submission/netlify-database.png`](docs/submission/netlify-database.png).

---

## 3. Demo workspace

The production database is seeded by a committed migration (`netlify/database/migrations/20261214000200_seed_demo_workspace.sql`) with:

- **Workspace:** Hearth & Home Living (home & furniture retailer, Lagos, Nigeria; timezone `Africa/Lagos`).
- **Team:** 4 users — Owner (Amara Okoye), Admin (Tobi Adebayo), Agent (Chinedu Ilo), Viewer (Ifeoma Eze).
- **Channels:** Email (demo connector), WhatsApp Business (demo connector), Website live chat (live — `https://replydesk-819.netlify.app/chat/hh-demo-web-chat`).
- **36 realistic conversations** dated relative to migration time: 30 inside the last 30 days, 6 in the previous 30-day period, so period-over-period trends are meaningful.
- **16 customers** with repeat buyers, VIPs and prospects; 60+ messages; internal notes; resolved, open, pending and snoozed threads; CSAT ratings on resolved threads.
- Topics include delivery delays/reschedules, damaged items, checkout/payment failures, refund delays, payment options/instalments, assembly help, missing parts, warranty claims, invoice requests, stock availability, product specs, bulk discounts and address changes.

The demo workspace has already been analysed with AI (30d and 7d AI Pain Radar reports) so judges see the full experience immediately. Running **Run AI scan** again re-checks changed threads and rebuilds the report via the Netlify Background Function. All seeded rows have `is_demo_data = true`; new live-chat conversations do not.

---

## 4. Architecture

```
Browser (React + Vite SPA, hosted on Netlify)
   │  same-origin /api/*  and  /jobs/scan
   ▼
Netlify Functions  (netlify/functions/*.mts, TypeScript, esbuild)
   ├─ api.mts                  → /api/*   sync REST API + webhooks
   ├─ scan-background.mts      → /jobs/scan  Background Function (up to 15 min)
   └─ weekly-radar-scheduled.mts → cron "0 5 * * 1"  Scheduled Function
   │
   ├──► Netlify Database  (@netlify/database → getDatabase().pool, managed Postgres)
   │       migrations in netlify/database/migrations, auto-applied per deploy branch
   │
   └──► Netlify AI Gateway  (OpenAI SDK, injected OPENAI_API_KEY / OPENAI_BASE_URL)
           conversation analysis · reply suggestion · rewriting · Pain Radar reports

External providers (optional, when credentials exist)
   WhatsApp Cloud API / Resend  ◄──►  Netlify Function webhooks + outbound adapters
```

No other backend, database, hosting or AI provider is used. There is no Vercel, Supabase, Firebase, Railway, Render, Cloudflare Workers or AWS dependency. The only external calls are optional channel provider APIs (Meta Graph API, Resend) and AI inference made **through Netlify AI Gateway**.

### Repository layout

```
src/                           React 18 + TypeScript + Vite frontend
  pages/                       Landing, Login, Register, Invite, PublicChat, Overview, Inbox, PainRadar, Customers, Analytics, Team, Integrations, Settings
  components/                  AppShell, Logo, UI primitives, chart helpers
  context/                     Auth (session/workspace), Theme (light/dark), Toast
  lib/                         API client, formatters
  styles/                      Design tokens + responsive CSS (warm editorial light / deep-ink dark)
netlify/
  functions/
    api.mts                    Sync API router (/api/*)
    scan-background.mts        Background AI scan (/jobs/scan)
    email-sync-background.mts  Background Gmail import/sync (/jobs/email-sync)
    weekly-radar-scheduled.mts Monday 05:00 UTC scheduled maintenance + digest
    email-sync-scheduled.mts   Every-5-minutes incremental Gmail sync
  lib/
    router.mts                 Route dispatch, health, CSRF/origin guard, webhooks
    routes/                    auth, overview/analytics, conversations, customers, radar, team, integrations, settings, public chat
    auth.mts                   scrypt password hashing, hashed sessions, workspace membership/roles
    db.mts                     Netlify Database wrapper (pool queries + transactions)
    ai.mts                     All AI Gateway calls with zod validation, structured output, logs, timeouts
    baseline.mts               Deterministic classifier, canonical issue taxonomy, baseline radar
    radar.mts                  Radar loading, baseline analytics, AI report grounding/persistence
    analysis.mts               Analyze one conversation + persist insight
    channels.mts               Channel delivery adapters + WhatsApp/email webhook handlers
    inbound.mts                Normalizes inbound messages into conversations/customers
    gmail.mts                  Gmail App Password verification, IMAP import, SMTP replies
    crypto.mts                 AES-256-GCM credential vault (CONNECTOR_ENCRYPTION_KEY)
    channel-credentials.mts    Per-workspace encrypted credential store helpers
    email-sync-job.mts         Background Gmail sync job
    scan.mts                   Background scan orchestration + scan_jobs progress
  database/migrations/
    20261214000100_init_schema.sql
    20261214000200_seed_demo_workspace.sql
    20261215000100_channel_credentials.sql
public/
  favicon.svg, embed.js        Popup chat launcher widget
scripts/
  generate-seed.mjs            Deterministic generator for the demo migration
  smoke-test.mjs               99-check end-to-end API test against a deployed URL
  visual-qa.mjs                Playwright screenshot QA (desktop light/dark + mobile)
netlify.toml                   Build, functions bundler, headers, SPA redirect
```

### Data model (Netlify Database / PostgreSQL)

`users`, `workspaces`, `workspace_members`, `sessions`, `invitations`, `channels`, `channel_credentials`, `customers`, `conversations`, `messages`, `conversation_insights`, `internal_notes`, `pain_points`, `radar_reports`, `audit_logs`, `ai_runs`, `scan_jobs`.

Highlights:
- Foreign keys, check constraints (status, priority, role, sentiment, urgency, severity, trend), unique constraints (membership, invite token, conversation insight, radar report per workspace/range, pain point per workspace/range/key).
- Indexes for workspace/date inbox queries, customer lookups, unread/status filters, insight lookups by pain key and `scan_jobs` by workspace.
- `conversations.public_token` (random UUID) authorizes only the corresponding public live-chat thread — internal notes and other conversations are never exposed.
- `channel_credentials` stores per-workspace connector secrets as AES-256-GCM ciphertext (`v1.<iv>.<tag>.<ciphertext>`), keyed by `channel_id` and scoped by `workspace_id`. The key exists only in the Netlify Functions environment; no API returns the ciphertext or plaintext. `channels.config` holds routing metadata only (phone number ID, Gmail address, sync timestamps, encrypted-at-rest status).
- Migrations are plain SQL under `netlify/database/migrations` and are applied automatically by Netlify on production deploys and deploy previews (each preview gets its own database branch).
- Schema changes are made only through new migration files. Never run `drizzle-kit push` or ad-hoc DDL against hosted databases.

---

## 5. Netlify primitives — what depends on what

### Netlify AI Gateway — every AI feature
- **Calls live only in Netlify Functions.** The browser never contacts an AI provider and never receives AI credentials.
- Uses the official `openai` SDK constructed with no explicit keys/base URL (`new OpenAI()`), so it consumes the Gateway-injected `OPENAI_API_KEY` and `OPENAI_BASE_URL` on credit-based plans. No raw hand-rolled gateway fetch, no hardcoded keys.
- Features powered:
  - `POST /api/conversations/:id/analyze` → category, intent, sentiment, urgency, summary, suggested reply, extracted info, tags, canonical pain key.
  - `POST /api/conversations/:id/suggest` → fresh suggested reply with tone + optional agent guidance.
  - `POST /api/ai/rewrite` → tone-aware rewrite of the agent’s draft.
  - Pain Radar AI refresh inside the Background Function → issue titles/descriptions, per-issue actions, evidence quotes, requested items, emerging needs, common questions and top actions.
- Structured outputs: every AI call uses `response_format: json_schema` (strict) and is then validated with **zod** before saving. Invalid responses are retried once; failures map to friendly `429`, `503` or `504` errors and are logged to `ai_runs` (feature, model, status, duration, token counts, error — never customer message content).
- Models:
  - Conversation analysis / suggestions / rewriting: `gpt-4.1-mini` (fast, high-quality short outputs).
  - Pain Radar report (long structured JSON, large input): `gpt-4o-mini` with an 85 s timeout, running only inside the 15-minute Background Function.
  - Override with `AI_MODEL` (both) or `AI_ANALYSIS_MODEL` / `AI_RADAR_MODEL` in Netlify environment variables.
- Failure handling: timeouts, rate limits, upstream errors, invalid JSON/schema and empty conversations are handled. If the Gateway is unavailable, the UI keeps the deterministic baseline and explains the failure; no fake AI result is shown.
- AI Gateway only activates after a project has at least one production deploy and requires a credit-based plan; this project runs on Netlify’s credit-based Free plan (300 credits/month). AI calls consume credits; the whole demo dataset scan uses a small fraction of one dollar in inference.

### Netlify Database — all application persistence
- `@netlify/database` (`getDatabase()`) resolves the correct branch-aware connection in Functions; `db.pool` is used for parameterized queries and transactions.
- Stores users, sessions, invitations, workspaces, members, channels (non-secret config only), customers, conversations, messages, AI insights, Pain Radar issues and reports, notes, scan jobs, AI call log and audit log.
- No JSON files, browser storage, in-memory state or external database are used for application data.
- Deploy previews receive their own database branch from Netlify.

### Netlify Functions
- **Synchronous API:** one v2 function (`netlify/functions/api.mts`) with `config.path = "/api/*"`, plus explicit webhook routes (`/api/webhooks/whatsapp`, `/api/webhooks/email`) that read the raw body for signature verification.
- **Background Functions:** enabled by the documented legacy `-background` filename suffix.
  - `scan-background.mts` → `/jobs/scan`: Netlify returns `202` immediately; analyses conversations in batches of 3, rebuilds Pain Radar, writes progress to `scan_jobs` (UI polls `/api/pain-radar/scan`). 15-minute budget; errors are caught and recorded so the platform does not retry a completed failure.
  - `email-sync-background.mts` → `/jobs/email-sync`: imports/syncs up to 30 recent inbox messages for a connected Gmail mailbox after the client connects it or clicks “Sync now”.
- **Scheduled Functions:**
  - `weekly-radar-scheduled.mts` (`"0 5 * * 1"`, Mondays 05:00 UTC): cleans expired sessions and stale invitations and records a weekly baseline Pain Radar digest snapshot in `audit_logs` for every workspace with conversations. Never spends AI credits and never sends messages.
  - `email-sync-scheduled.mts` (`"*/5 * * * *"`, every 5 minutes on published deploys): incrementally syncs connected Gmail mailboxes over IMAP, deduplicating by RFC Message-ID, up to 6 channels per run.
- **Frontend hosting:** static Vite build on Netlify CDN, SPA fallback redirect, security headers in `netlify.toml`.
- **Git-connected continuous deployment:** the Netlify project is linked to `ndiuel/replydesk` (`main`) through the Netlify GitHub App. Pushes to `main` trigger automatic production builds (verified live: commit `242d4bd` was built and published by Netlify as deploy `6b207e14…`, state `ready`). Branches and pull requests get Netlify Deploy Previews with isolated database branches; environment variables are managed in Netlify and scoped to Functions where needed.

### File / object storage
- ReplyDesk currently has **no user file uploads or generated media**, so Netlify Blobs is not required. If attachments or exports are added, **Netlify Blobs** (`@netlify/blobs`) is the intended Netlify-native storage; uploaded files should be stored there and referenced by key from Netlify Database, with downloads proxied through a Netlify Function (Blobs has no built-in access control).

### Authentication
- Auth is implemented inside Netlify Functions against Netlify Database (email + password, scrypt hashes, server-side session tokens, HttpOnly cookies) behind a small auth module (`netlify/lib/auth.mts`). This avoids relying on a separate identity provider, keeps every authorization decision in our own Functions, and supports the demo credentials and role model directly. There is no OAuth/SSO or password-reset email flow in this version (see Limitations).

---

## 6. Customer Pain Radar methodology

1. **Per-conversation analysis** — each conversation gets a canonical issue key (13-key taxonomy, e.g. `delivery_delay`, `checkout_issue`, `refund_delay`, `product_quality`, `payment_options`, …) from AI conversation analysis (`POST /api/conversations/:id/analyze`), with a deterministic keyword baseline used until a thread has been AI-analysed. This is how differently worded complaints end up in the same group.
2. **Deep scan** — `Run AI scan` starts the Background Function. It finds conversations with no AI insight or with new activity since the last analysis, analyses up to 60 threads (3 at a time), then rebuilds AI Pain Radar for the requested ranges.
3. **AI grouping & recommendations** — the Pain Radar prompt receives every conversation with its canonical `issue_key` and asks for **exactly one business-language pain point per non-general issue**, with title, description, category, severity, concrete action and verbatim evidence quotes, plus requested products, emerging needs, common questions and top business actions. The schema is strict JSON validated by zod.
4. **Server-side grounding (no fabricated analytics)** — before saving, the server:
   - Attaches all conversations sharing an issue key to that pain point; no model-provided counts are trusted.
   - Rejects evidence conversation IDs outside the group and replaces invalid quotes with actual customer text; names are anonymized (e.g. “Adaeze O.”).
   - Computes occurrence counts, previous-period counts (from previous-period conversations’ issue keys), trends (`new` when previous = 0, rising ≥ +15 %, falling ≤ −15 %, else stable) and growth percentages.
   - Recomputes requested-item counts by scanning stored customer messages and recomputes the narrative summary from validated counts.
   - Fills any missing canonical issue groups so the report covers the period; general enquiries are excluded from “pain points”.
5. **Persistence** — results are stored in `pain_points` and `radar_reports` (`source = 'ai'`, model, timestamps) and read back via `GET /api/pain-radar?range=…`. If new conversations arrive after a report, the UI shows a “N new conversations since this report” notice and a refresh button.
6. **Baseline view** — before an AI report exists for a range, Pain Radar shows deterministic baseline clustering from stored messages and clearly labels it “Baseline clustering”, so the feature is useful immediately and never fakes AI.

---

## 7. Integrations: what genuinely works

| Channel | Current state | What works / what is required |
|---|---|---|
| **Website live chat** | **Live / working** on the demo workspace and every new workspace | Public chat page `/chat/:key`; popup widget `/embed.js`; inbound customer messages create/update conversations and customers in Netlify Database; agent replies are saved with `delivery_mode = 'live'` and appear in the customer thread via polling. Resolved threads reopen automatically when the customer writes again. |
| **WhatsApp Business** | **Demo mode until connected; self-serve connect inside ReplyDesk** on the demo workspace and every new workspace | Owner/Admin clicks **Connect WhatsApp** in Integrations (or the onboarding checklist). The modal provides the workspace’s unique Callback URL and Verify token to paste into the client’s Meta app webhook, then collects Phone number ID, permanent access token and App secret. ReplyDesk calls Meta Graph API to **verify the credentials before saving them encrypted per workspace**, registers the number and subscribes the channel; inbound webhooks are verified with that workspace’s app secret and outbound replies use its token. One WhatsApp number cannot be claimed by two workspaces. Free-form replies are subject to Meta’s 24-hour customer-service window. Requires the client to have a Meta Business account and a WhatsApp app. Live success against Meta was not tested because no real Meta credentials were available; invalid-credential, verification-token, handshake and vault paths were tested. |
| **Gmail / Google Workspace** | **Demo mode until connected; self-serve connect inside ReplyDesk** on the demo workspace and every new workspace | Owner/Admin clicks **Connect Gmail**, follows a 3-step in-app guide (2-Step Verification → create Google App Password → paste address + App Password). ReplyDesk verifies the mailbox over IMAP before saving the App Password encrypted per workspace. A Background Function imports up to 30 recent INBOX messages; a Scheduled Function syncs every 5 minutes; replies are sent over Gmail SMTP with `In-Reply-To` headers so they stay in the Gmail thread; Disconnect deletes credentials. App Passwords require 2-Step Verification and may be disabled by some Workspace admins. No real Gmail credentials were available, so successful live IMAP/SMTP delivery was not tested; invalid-credential handling, UI flow, vault roundtrip and background-job trigger were tested. |
| **Legacy email (Resend / signed JSON webhook)** | Optional server-side adapter for self-hosted deployments | Still supported via `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_WEBHOOK_SECRET`, `EMAIL_INBOUND_ADDRESS` env vars, with signed generic JSON inbound contract; no longer shown as the primary client flow. |
| **Team invitations** | Working in-app | Creates a secure token link that Owners/Admins copy and share; no email is sent by ReplyDesk. |
| **AI** | Working via Netlify AI Gateway | Verified live on the production deployment (analysis, suggestion, rewriting, 30d/7d Pain Radar). |

If a provider rejects a live send, the API returns a clear error and the message is not saved as delivered. In demo mode the thread and composer openly display **Simulated delivery**. Connector secrets are never returned by any API and are never stored in plaintext in Netlify Database.

**Client onboarding flow:** sign up → Overview shows a three-step checklist (live chat link, Connect WhatsApp, Connect Gmail) → clicking Connect opens the guided modal directly on Integrations → after verification the card switches to Live and the workspace starts receiving messages. Owners/Admins manage connections; Agents and Viewers see status only (API returns `403` for connector changes).

---

## 8. Roles & permissions

| Capability | Owner | Admin | Agent | Viewer |
|---|:---:|:---:|:---:|:---:|
| View inbox, customers, analytics, Pain Radar | ✓ | ✓ | ✓ | ✓ |
| Reply, assign, change status, mark read, add notes | ✓ | ✓ | ✓ | — |
| Analyze conversations / use AI reply tools / run AI scans | ✓ | ✓ | ✓ | — |
| Invite & manage team members | ✓ | ✓ | — | — |
| Manage channels & workspace settings | ✓ | ✓ | — | — |
| Change admin roles / remove admins | ✓ | — | — | — |

Owner accounts cannot be demoted or removed; admins cannot modify other admins or grant the admin role. All restrictions are enforced server-side (`requireRole`, membership checks) and covered by the smoke test.

---

## 9. API summary

All routes are served by `netlify/functions/api.mts` under `/api`. Authenticated requests use the `rd_session` cookie (or `Authorization: Bearer <session-token>`) and send `x-workspace-id`; membership is always verified against that workspace.

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/register`, `/login`, `/demo`, `/logout`; `GET /api/auth/me` |
| Invites (public) | `GET /api/invites/:token`, `POST /api/invites/:token/accept` |
| Overview / analytics | `GET /api/overview?range=`, `GET /api/analytics?range=` |
| Inbox | `GET /api/conversations` (filters: `status,channel,priority,assignee,category,unread,q,limit,offset`), `GET/PATCH /api/conversations/:id`, `POST …/read`, `…/messages`, `…/notes`, `…/analyze`, `…/suggest` |
| AI | `POST /api/ai/rewrite` |
| Customers | `GET /api/customers`, `GET/PATCH /api/customers/:id` |
| Pain Radar | `GET /api/pain-radar?range=`, `GET /api/pain-radar/scan` (job status), `POST /api/pain-radar/refresh` (returns `409 use_background_scan` — refreshes run through the Background Function) |
| Background job | `POST /jobs/scan` `{ ranges: ["30d","7d", …] }` → `202`, progress via `GET /api/pain-radar/scan` |
| Team | `GET /api/team`, `POST /api/team/invite`, `PATCH/DELETE /api/team/members/:membershipId`, `DELETE /api/team/invitations/:id` |
| Integrations | `GET /api/integrations`, `POST /api/integrations/channels`, `PATCH /api/integrations/channels/:id` (`action: verify_connect` for WhatsApp, `connect_gmail`, `use_demo`, or website name/greeting) |
| Connector/background jobs | `POST /jobs/email-sync` `{ channelId }` → `202` (Background Function, Gmail import/sync) |
| Settings | `GET /api/settings`, `PATCH /api/settings/workspace`, `PATCH /api/settings/profile`, `POST /api/settings/password`, `GET /api/system/status` |
| Public chat | `GET /api/public/chat/:key`, `POST /api/public/chat/:key/session`, `GET /api/public/chat/:key/thread/:token`, `POST …/messages` |
| Webhooks | `GET/POST /api/webhooks/whatsapp`, `POST /api/webhooks/email` |
| Health | `GET /api/health` |

**Webhook details**
- WhatsApp verification: `GET /api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=…&hub.challenge=…`.
- WhatsApp inbound: requires `X-Hub-Signature-256` HMAC-SHA256 of the raw body using `WHATSAPP_APP_SECRET`; routes messages by `metadata.phone_number_id` matching a connected WhatsApp channel’s `config.phone_number_id`.
- Email inbound: requires `x-replydesk-secret` matching `EMAIL_WEBHOOK_SECRET`; matches the recipient against a connected email channel’s `config.inbound_address` (or `EMAIL_INBOUND_ADDRESS`).

---

## 10. Local development

Requirements: Node 20.12.2+ (Node 22 recommended) and Netlify CLI 26+ (for local Functions, Netlify Database and AI Gateway). Netlify AI Gateway calls work locally when run through the Netlify dev environment on a credit-based team and after the project has had a production deploy.

```bash
npm install
npx netlify-cli@latest link          # link to your Netlify project
npx netlify-cli@latest dev           # Vite + Functions + local Netlify Database
npx netlify-cli@latest database migrations apply   # apply migrations to the local DB
```

Frontend-only dev server (no Functions/DB/AI):

```bash
npm run dev        # Vite on :5173, proxies /api and /jobs to http://localhost:8888
npm run build      # tsc -b + vite build → dist/
```

Other scripts:

```bash
node scripts/generate-seed.mjs       # regenerate the seed migration (do not edit an applied migration)
BASE_URL=https://your-site.netlify.app node scripts/smoke-test.mjs
node scripts/visual-qa.mjs           # requires playwright-core + a local Chromium/Chrome (CHROME_PATH optional)
```

### Environment variables (platform-level only — clients never touch these)

Nothing is required to run the demo or website live chat. Netlify’s AI Gateway injects AI credentials automatically in Functions on credit-based plans. Clients connect WhatsApp and Gmail from inside ReplyDesk; their connector secrets are encrypted and stored per workspace, not in these variables.

| Variable | Purpose |
|---|---|
| `CONNECTOR_ENCRYPTION_KEY` | **Required for self-serve connectors.** 32-byte hex or base64 key used for AES-256-GCM encryption of per-workspace WhatsApp/Gmail credentials. Set in the Netlify project environment (Functions scope). Losing or changing this key makes existing connector credentials unreadable until clients reconnect. |
| `AI_MODEL` / `AI_ANALYSIS_MODEL` / `AI_RADAR_MODEL` | Optional AI model overrides (defaults: `gpt-4.1-mini` / `gpt-4o-mini`) |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_API_VERSION` | Legacy single-tenant fallback only; not needed when clients connect in-app. `WHATSAPP_API_VERSION` (default `v21.0`) is still used for in-app verification and sending. |
| `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_WEBHOOK_SECRET`, `EMAIL_INBOUND_ADDRESS` | Legacy Resend forwarding adapter only; new clients use the in-app Gmail connector. |

Set platform variables in **Netlify → Project configuration → Environment variables** with the **Functions** scope, then redeploy. Never commit secrets. See `.env.example`.

---

## 11. Testing

The production deployment at `https://replydesk-819.netlify.app` was tested end-to-end with `scripts/smoke-test.mjs` (real HTTP requests, real cookies, real Netlify Database, real AI Gateway, real Background Function).

Final run: **99/99 API checks passed** plus **19/19 self-serve connector checks passed** (118 total) — see [docs/TESTING.md](docs/TESTING.md) for the full breakdown. Coverage includes:

- Health: Database connected, AI Gateway configured, landing page and `embed.js` served.
- Demo read models: overview (30d metrics, deltas, recent threads), analytics (KPIs, team, heatmap, CSAT, channel performance), 36 seeded conversations, channel/priority/search/unread filters, counts, 16 customers and profile history, conversation detail with notes/agents/insight.
- Baseline Pain Radar: time ranges, top issue delivery delay ×5 with previous count 1, evidence, requested items, common questions.
- AI Gateway: analyse the sofa-delay example (Delivery / negative / high, order `HH-10482` extracted, grounded summary + suggested reply), regenerate suggestion with tone/instruction, rewrite draft, 404 handling.
- Isolated new workspace: registration, live website channel, honest demo connectors, public chat session → Inbox → mark read → AI analysis → live agent reply visible in public thread → customer reply → internal note → resolve → assign → priority → customer tags/profile.
- Background Function on a new workspace: 202 accepted, job completes, AI Radar report persisted with grounded evidence, actions and questions.
- Team, invites & isolation: invite creation/acceptance, single-use token, agent limits, agent cannot access invite tokens, owner protection, member removal and access loss, cross-workspace 403/404 checks, viewer read-only checks.
- Background AI scan on demo data: 202 accepted, progress polling, completion, AI-grouped Pain Radar for 30d & 7d, delivery issue with evidence, requested items, emerging needs, actions, overview AI insights, Inbox category filter.
- Connector suite: encrypted vault readiness, WhatsApp per-workspace verify-token handshake (200 challenge / 403 invalid), invalid-credential handling for Meta and Gmail over the real provider endpoints, secrets never returned, failed connections stay in demo mode, Gmail sync job trigger accepted, agent role receives 403 for connector changes.

Additional QA:
- Playwright visual QA on desktop (1440×960), dark mode and mobile (390×844): all pages and public chat rendered with **no browser console errors, page errors or failed requests**.
- Manual responsive review of landing, login, overview, inbox (list + thread + copilot), Pain Radar, customers, analytics, team, integrations, settings and public chat.
- Continuous deployment check: after linking the Netlify project to `ndiuel/replydesk`, pushing commit `242d4bd` to `main` automatically triggered a Netlify production build that reached `state: ready` and published; `/api/health` on the published URL returned 200 with Database connected and AI Gateway configured.

---

## 12. Known limitations & honest notes

- **WhatsApp and Gmail connect flows are built in-app, but successful live provider delivery is unverified** because no real Meta or Gmail credentials were available during the build. Invalid credentials are rejected cleanly and tested; the encrypted vault, verify-token handshake, role restrictions and job triggers are tested. In demo mode both connectors are labelled as such throughout the product.
- **WhatsApp is guided setup, not yet Meta Embedded Signup.** A client still needs a Meta Business account and a WhatsApp app in Meta for Developers, and must paste three values (ReplyDesk supplies the callback URL and verify token). True one-click Embedded Signup requires ReplyDesk to operate a Meta Tech Provider app with app review/business verification.
- **Gmail uses an App Password (IMAP + SMTP), not Google OAuth.** It works with consumer Gmail and most Google Workspace accounts after turning on 2-Step Verification, but Google App Passwords may be blocked by Workspace admins or Advanced Protection. Replies are sent through Gmail SMTP and threaded with `In-Reply-To`; imported messages are read from the INBOX (latest 30 on first import, then re-checked every 5 minutes) rather than full Gmail history or labels. Google OAuth with `gmail.readonly` / `gmail.send` and Pub/Sub push would be the next upgrade for true one-click consent and full-folder sync.
- **AI relies on Netlify AI Gateway credits.** On the credit-based Free plan the team has 300 credits/month with a hard limit; heavy scanning or many AI calls could exhaust credits and pause the project until the next cycle. The UI reports AI failures instead of faking results, and the deterministic baseline remains available.
- **AI outputs can be imperfect.** Conversation classification and recommended actions are model-generated suggestions; response validation, grounding and human review (nothing is auto-sent) reduce the risk but do not eliminate it. The Pain Radar AI enrichment runs through the Background Function for reliability.
- **No file attachments / uploads.** Email attachments, chat files and media messages are not supported. Netlify Blobs is the recommended next step for file storage.
- **No real-time websockets.** Inbox counts refresh on navigation/mutation/polling (45 s), the public chat polls the thread every 3.5 s, and Gmail mailboxes are checked every 5 minutes or via “Sync now”. WhatsApp webhooks and website chat messages arrive immediately. This keeps the app inside Netlify Functions with no extra realtime service.
- **CSAT is seeded for demo resolved conversations**; there is no customer-facing rating prompt after a live chat is resolved yet.
- **Basic abuse protection only.** Public chat endpoints use per-instance burst limiting plus database caps (sessions per email per 10 minutes, messages per minute per thread). For production scale, add Netlify rate-limiting rules or a durable limiter. AI-calling endpoints require authenticated non-viewer workspace membership.
- **Authentication scope.** Email/password sessions only — no OAuth/SSO, email verification or self-service password reset. Invite links are copied manually because ReplyDesk does not send email.
- **No billing, custom domains, multi-workspace creation UI after registration, or data export.** Each registered user gets one new workspace; workspace switching UI is present for users who belong to more than one workspace.
- **Demo data dates are relative to the seed migration time** (applied Dec 14, 2026), so the “last 30 days” window stays populated only around that period. Run `node scripts/generate-seed.mjs` and add a new migration if you need freshly dated seed data.
- **Netlify badge:** the credit-based Free plan injects a “Powered by Netlify” badge; UI spacing accounts for it on mobile.
- **Deployment & plan note:** the site was initially deployed with the Netlify CLI; the team plan was switched from legacy Free to Netlify’s credit-based Free plan so Netlify Database and AI Gateway could be provisioned. Netlify docs state that switching from legacy to credit-based plans is irreversible.

---

## 13. Hackathon submission description

> **ReplyDesk** is an AI-powered unified customer inbox with a Customer Pain Radar. Email, WhatsApp and website live chat land in one calm workbench where agents get full-thread analysis, editable AI reply drafts and customer context. Then Pain Radar does what ordinary inboxes don’t: it groups differently worded complaints into recurring business problems, shows evidence and period-over-period trends, and recommends what to fix next. Built end to end on Netlify — AI Gateway for inference, Database for persistence, Functions, Background Functions for deep AI scans, and Scheduled Functions for weekly housekeeping.

**Deliverables checklist**

- [x] Fully working ReplyDesk application
- [x] Public Netlify deployment URL — https://replydesk-819.netlify.app
- [x] Demo credentials & one-click demo access — `demo@replydesk.app` / `demo1234`
- [x] GitHub repository URL — https://github.com/ndiuel/replydesk
- [x] Implemented features listed (§1)
- [x] Netlify primitive usage explained (§5)
- [x] Integrations that genuinely work listed (§7)
- [x] Known limitations (§12)
- [x] Testing results (§11 and `docs/TESTING.md`)
- [x] Concise hackathon submission description (§13)
