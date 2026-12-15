# ReplyDesk — Testing Report

**Target:** https://replydesk-819.netlify.app (production deploy, Netlify Functions + Netlify Database + Netlify AI Gateway)
**Last API smoke run:** 2026-12-15T01:20:35Z · **99 / 99 checks passed**
**Self-serve connector tests:** **19 / 19 checks passed**
**Total automated checks:** **118 / 118 passed** — 0 failed

## 1. Automated end-to-end API test

Script: [`scripts/smoke-test.mjs`](../scripts/smoke-test.mjs)

```bash
BASE_URL=https://replydesk-819.netlify.app node scripts/smoke-test.mjs
```

The test uses real HTTP requests against the deployed site, real session cookies, real Netlify Database rows and real Netlify AI Gateway calls. Mutating flows run in a freshly registered throwaway workspace so the demo workspace stays representative. A final Background Function scan refreshes the demo workspace’s 30-day and 7-day AI Pain Radar reports.

### Results by section

| Section | Checks | Result | Notes |
|---|---:|---|---|
| Health & public pages | 5 | 5 / 5 | `/api/health` 200; Database connected; AI Gateway configured (`gpt-4.1-mini`); landing page; `embed.js` |
| Demo workspace · read models | 24 | 24 / 24 | Overview 30d metrics, deltas, recent threads; analytics KPIs/team/heatmap/CSAT/channel performance; 36 seeded threads; channel/priority/search/unread filters; counts 13 email / 13 WhatsApp / 10 live chat; 16 customers; profile history; thread + notes + agents + insight; baseline/AI Pain Radar; trends; requested items |
| Netlify AI Gateway · analysis, reply & rewrite | 8 | 8 / 8 | Sofa-delay example classified **Delivery / negative / high**, order `HH-10482` extracted, grounded summary + suggested reply; tone-adjusted suggestion; draft rewrite; 404 case |
| Isolated workspace · live chat & workflow | 24 | 24 / 24 | Registration; live website channel; honest demo connectors; no secrets returned; public chat start; appears in Inbox; read; AI analysis; **live** agent reply visible to customer; customer follow-up; internal note hidden from public thread; resolve → system event; assign + priority; customer tags; extracted insight; resolved state |
| Pain Radar AI refresh on new workspace | 8 | 8 / 8 | Sync refresh refused with 409 in favour of background job; `POST /jobs/scan` 202; job completes; AI-grouped report with grounded evidence, actions and questions; persisted and read back |
| Team, invitations, roles & isolation | 20 | 20 / 20 | Invite create/accept; single-use token; agent cannot invite; agent cannot see invite tokens; owner protected; member removal + access loss; cross-workspace 403/404 in both directions; viewer read-only (reply, analyze, invite, refresh blocked) |
| Background AI scan on demo (30d + 7d) | 10 | 10 / 10 | 202 accepted; progress polling; completed in 27 s; 30d/7d mode `ai`; delivery delays issue ×6 with evidence; requested items, emerging needs, actions; overview AI insights; Inbox AI category filter |
| **Total** | **99** | **99 / 99** | |

### Selected evidence from the final run

```
PASS  Netlify Database is connected
PASS  Netlify AI Gateway is configured — model gpt-4.1-mini
PASS  Overview loads aggregated metrics — total 30, open 14
PASS  Inbox lists all 36 seeded conversations — count 36
PASS  Inbox counts are consistent — {"email":13,"whatsapp":13,"website":10}
PASS  AI report captures delivery delays — Delivery delays & missed windows × 6
PASS  AI pain points account for issue conversations in the period (general enquiries excluded) — 28/30 conversations in issue groups
PASS  Classifies the sofa example as Delivery + negative — Delivery / negative / high
PASS  Detects order status intent and order ID — Request for delivery status update
PASS  Agent reply is delivered live to website chat
PASS  Customer sees the agent reply in live chat
PASS  Public thread excludes internal notes
PASS  Background scan completes for the new workspace — 2/2 in 14s
PASS  Demo owner cannot read the throwaway workspace
PASS  Viewer cannot send replies
PASS  POST /jobs/scan is accepted with 202 — status 202
      scan: running · clustering · 0/2 · Grouping complaints and drafting recommendations…
      scan: running · clustering · 1/2 · Built 1 of 2 Pain Radar reports…
      scan: completed · done · 2/2 · 0 conversations checked · 2 Pain Radar reports refreshed.
PASS  Background scan completes — 2 processed, 0 failed in 27s
PASS  Pain Radar 30d is now AI-grouped — gpt-4o-mini
PASS  Overview now uses AI Radar insights
PASS  Inbox category filter unlocks with AI insights — 7 Delivery threads
99/99 checks passed — all good
```

### What the final AI Pain Radar report contained (30 days)

- **Delivery delays & missed windows** — 6 conversations, previous period 1, rising (+500 %), high severity; evidence included “Where is my sofa delivery?”, “Replacement sofa still not delivered” and “Delivery delayed again”.
- **Checkout & payment failures** — 3 conversations, previous 1, rising.
- **Payment options & instalments** — 3 conversations, previous 1, rising.
- **Slow refunds & unclear return status** — 3 conversations, previous 2, rising.
- **Assembly & missing parts** — 2 conversations, new.
- **Damaged, defective or wrong items** — 2 conversations, previous 1, rising.
- **Duplicate charges & invoice requests** — 2 conversations, new.
- **Product specs, finishes & swatches** — 2 conversations.
- **Stock availability & restock dates** — 2 conversations.
- **Bulk orders & discount requests**, **Order changes & address updates**, **Warranty claims & repairs** — 1 conversation each.
- Requested items (re-counted from stored messages server-side): Dining table ×4, Oslo wardrobe ×2, Sahara 3-seater sofa ×1, Rattan armchair ×1.

General enquiries (e.g. gift wrapping, return-policy question) are excluded from issue groups; the summary narrative is recomputed from the validated counts.

## 2. Self-serve connector tests

Script: [`scripts/connector-test.mjs`](../scripts/connector-test.mjs) — **19 / 19 passed**

```bash
BASE_URL=https://replydesk-819.netlify.app node scripts/connector-test.mjs
```

These tests cover the non-technical client connection experience without requiring real Meta or Gmail credentials:

- New workspace starts with WhatsApp + email channels in demo mode.
- Encrypted connector vault is ready in production (`CONNECTOR_ENCRYPTION_KEY` configured in Netlify; AES-256-GCM roundtrip + tamper rejection verified locally).
- WhatsApp verify token is generated per workspace, returned only to Owners/Admins, stripped from channel config, and stable across requests.
- Meta webhook handshake echoes the challenge with the workspace’s per-channel verify token; invalid token returns 403; unknown/unsigned webhooks are acknowledged with 200 and create no data.
- Invalid WhatsApp input rejected with 400 before any network call.
- Fake WhatsApp credentials rejected by Meta cleanly (`400 whatsapp_verification_failed`); channel stays in demo mode and secrets are not returned.
- Fake Gmail App Password rejected by Gmail cleanly (`400 gmail_auth_failed`) with an explanation about 2-Step Verification / App Passwords; channel stays in demo mode.
- No submitted secrets appear anywhere in the Integrations API response.
- Gmail background sync endpoint accepts a trigger with `202`.
- Agents (non-admin role) receive `403` when trying to change connector settings.
- `settings/profile/theme`, onboarding checklist deep links (`?connect=whatsapp|gmail`) and the mobile layouts are covered by browser QA below.

**Not live-tested:** successful Meta Graph API verification/message delivery with real WhatsApp credentials, and successful Gmail IMAP login/import/SMTP send with a real Google App Password. Those require real provider accounts. Failure paths, vault encryption, verification-token handshake, webhook signature logic, role restrictions, job triggers and the full UI flow were tested.

## 3. Browser / visual QA

Script: [`scripts/visual-qa.mjs`](../scripts/visual-qa.mjs) (`playwright-core`, Chromium headless)

| View | Result |
|---|---|
| Desktop light (1440 × 960) — landing, login, overview, inbox empty/list + thread + copilot, Pain Radar, customers + profile, analytics, team, integrations, settings, public chat | Rendered; **no console errors, page errors or failed requests** |
| Desktop dark (prefers-color-scheme: dark) — landing, overview, Pain Radar, inbox | Rendered correctly with dark tokens; no errors |
| Mobile (390 × 844, touch, DPR 2) — landing, login, overview, inbox list, thread + composer, Pain Radar | Rendered correctly; three-panel Inbox switches to list ↔ thread; mobile drawer/copilot; composer clears the Netlify badge |

Additional browser check — **first-run client onboarding & self-serve connectors** (1440 × 960, Playwright):

- Register a brand-new client account → Overview shows the 3-step “Get connected” checklist (live chat live, Connect WhatsApp, Connect Gmail) with no Netlify or developer instructions.
- Clicking **Connect WhatsApp** deep-links to Integrations and auto-opens the guided modal with the workspace Callback URL, Verify token (copy buttons), credentials fields and “Verify & go live”; helper copy is plain-language.
- Clicking **Connect Gmail** opens the 3-step Google App Password guide with links, email/App Password fields and a plain security note.
- Verified no browser console errors, page errors or failed requests; screenshots: `docs/screenshots/onboarding.jpg`, `connect-whatsapp.jpg`, `connect-gmail.jpg`, `integrations.jpg`.
- Modal portal fix verified: dialogs are now centered in the viewport with footer actions visible even on tall pages.

Issues found during QA and fixed before the final run:
- Auth session race after one-click demo/sign-in could bounce the first navigation back to `/login`; fixed with immediate session state in `AuthProvider` (and `/api/auth/me` now returns `{ user: null, workspaces: [] }` when signed out).
- Pain Radar AI clustering under-covered conversations and could produce an oversized “Other” group; redesigned to ground membership in AI-assigned canonical issue keys, with deterministic per-period counts, verified evidence and server-recomputed narrative/counts.
- Analytics team table overflow (CSAT column clipped), customer table overflow when the profile panel is open, long model names wrapping in Settings, integrations code snippet clipping, email wrapping in Team and the mobile composer sitting under Netlify’s free-plan badge were all corrected.
- Large Pain Radar reports exceeded the synchronous Function window; all AI Radar refreshes now run in the Netlify Background Function with persisted progress and polling.
- New-client connectors originally required Netlify environment variables (developer-facing). Replaced with per-workspace encrypted credential storage, guided in-app Connect modals, client-friendly onboarding and automatic Gmail import/scheduled sync.
- Modal dialogs opened inside animated page containers could be centered relative to the whole page instead of the viewport; fixed by rendering modals through a React portal to `document.body`.

## 4. Continuous deployment check

- Netlify project `replydesk-819` linked to GitHub `ndiuel/replydesk` (branch `main`, build `npm run build`, publish `dist`, functions `netlify/functions`) via the Netlify GitHub App.
- Pushing `f0386dd` and `242d4bd` to `main` triggered automatic Netlify production builds. The latest (`6b207e14a735b7b01f4223d5`, commit `242d4bd`, title “Add gitattributes for consistent line endings”) reached `state: ready` and became the published deploy.
- `GET https://replydesk-819.netlify.app/api/health` after the Git-triggered deploy: `200`, `database: true`, `aiGateway.configured: true`, `runtime: netlify-functions`.

## 5. Manual checks performed

- Health and root page after each deploy.
- Demo one-click login and email/password login for owner, admin, agent and viewer.
- Invite link open → accept as new user → agent role limits → remove member → access revoked.
- Public live chat: start session, see live agent reply, send follow-up, reopen resolved thread, start a new chat.
- Background scan UI: start → progress banner → completion toast → AI report updates without reloading manually.
- Cross-workspace direct API attempts (403 for lists, 404 for scoped records).
- AI failure path: prior to switching the Radar workload to the Background Function with a fast model, failures surfaced as a clear error and the baseline report stayed available (no fake AI data).

## 6. Not verified live (declared limitations)

- **Successful live Meta WhatsApp connection/delivery** (no real Meta credentials available). The in-app connect modal, Graph API verification call, error handling, per-channel verify-token handshake, signature-verification logic, encrypted vault and role restrictions were exercised; a real business number was not connected.
- **Successful live Gmail IMAP login/import and SMTP send** (no real Gmail credentials available). The App Password guide, IMAP verification call and friendly failure handling, vault encryption, background sync trigger and role restrictions were exercised; a real mailbox was not connected. Gmail sync reads the INBOX (latest 30 on first import, re-checked every 5 minutes) rather than full Gmail history/all labels.
- **Legacy Resend adapter** (env-based outbound/inbound generic webhook) was not verified against a live Resend account and is not the primary client flow.
- **Scheduled Functions** (`weekly-radar-scheduled`, `email-sync-scheduled`) deployed successfully in the 5-function bundle; their cron invocations were not waited for in production. Logic is covered by type-check/build and shared sync functions.
- No load/stress testing was performed; public chat rate limiting and Gmail polling are intentionally lightweight.
