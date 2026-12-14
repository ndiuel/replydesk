// End-to-end API smoke test for a deployed ReplyDesk instance.
// Usage: BASE_URL=https://your-site.netlify.app node scripts/smoke-test.mjs
// It tests the demo workspace (read + AI analysis), then creates an isolated
// throwaway workspace for mutating flows, public live chat, invites, roles and
// workspace isolation. Finally it runs the background AI scan on the demo data.

const BASE = (process.env.BASE_URL || "https://replydesk-819.netlify.app").replace(/\/$/, "");
const results = [];
let failed = 0;

function record(name, pass, detail = "") {
  results.push({ name, pass, detail });
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}
function check(name, condition, detail = "") {
  record(name, Boolean(condition), detail);
}
function section(title) {
  console.log(`\n— ${title} —`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function fetchRetry(url, opts = {}, attempts = 4) {
  let lastErr;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fetch(url, opts);
    } catch (err) {
      lastErr = err;
      if (attempt < attempts) await sleep(600 * attempt);
    }
  }
  throw lastErr;
}

class Client {
  constructor(label = "client") {
    this.cookie = "";
    this.label = label;
  }
  async call(method, path, { body, ws, headers = {}, expectJson = true } = {}) {
    const h = { ...headers };
    if (body !== undefined) h["content-type"] = "application/json";
    if (this.cookie) h.cookie = this.cookie;
    if (ws) h["x-workspace-id"] = ws;
    let res;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        res = await fetch(BASE + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: "manual" });
        break;
      } catch (err) {
        // Retry idempotent GETs on transient socket resets from the edge.
        if (method !== "GET" || attempt === 3) throw err;
        await sleep(700 * attempt);
      }
    }
    const setCookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
    for (const c of setCookies) {
      const m = /(?:^|,\s*)(rd_session=[^;]+)/.exec(c);
      if (m) this.cookie = m[1];
    }
    const text = await res.text();
    let data = null;
    if (text && expectJson) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    return { status: res.status, data, text, headers: res.headers };
  }
  get(path, opts) { return this.call("GET", path, opts); }
  post(path, body, opts = {}) { return this.call("POST", path, { ...opts, body: body ?? {} }); }
  patch(path, body, opts = {}) { return this.call("PATCH", path, { ...opts, body: body ?? {} }); }
  del(path, opts) { return this.call("DELETE", path, opts); }
}

async function main() {
  const startedAt = new Date().toISOString();
  const stamp = Date.now();
  console.log(`ReplyDesk smoke test · ${BASE} · ${startedAt}`);

  section("Health & public pages");
  const healthRes = await fetchRetry(`${BASE}/api/health`);
  const health = await healthRes.json();
  check("GET /api/health returns 200", healthRes.status === 200, `status ${healthRes.status}`);
  check("Netlify Database is connected", health.database === true);
  check("Netlify AI Gateway is configured", health.aiGateway?.configured === true, `model ${health.aiGateway?.model}`);
  const landing = await fetchRetry(`${BASE}/`);
  const landingHtml = await landing.text();
  check("Landing page is served", landing.status === 200 && landingHtml.includes("Every customer message is a clue"));
  const embed = await fetchRetry(`${BASE}/embed.js`);
  check("Popup widget embed.js is served", embed.status === 200 && (await embed.text()).includes("replydesk-chat-launcher"));

  section("Demo workspace · read models");
  const demo = new Client("demo owner");
  const demoLogin = await demo.post("/api/auth/demo");
  check("POST /api/auth/demo signs in owner", demoLogin.status === 200 && demoLogin.data?.user?.email === "demo@replydesk.app");
  const demoWs = demoLogin.data?.workspaces?.find((w) => w.slug === "hearth-and-home")?.id;
  check("Demo workspace exists with owner role", Boolean(demoWs) && demoLogin.data.workspaces.find((w) => w.id === demoWs)?.role === "owner");
  const me = await demo.get("/api/auth/me", { ws: demoWs });
  check("GET /api/auth/me returns user + workspaces", me.status === 200 && me.data?.workspaces?.length >= 1);

  const overview = await demo.get("/api/overview?range=30d", { ws: demoWs });
  check("Overview loads aggregated metrics", overview.status === 200 && overview.data?.stats?.total === 30, `total ${overview.data?.stats?.total}, open ${overview.data?.stats?.open}`);
  check("Overview includes top complaints and channel mix", overview.data?.topComplaints?.length >= 4 && overview.data?.channels?.length === 3, overview.data?.topComplaints?.map((c) => `${c.title}:${c.count}`).join(" | "));
  check("Overview deltas and recent conversations present", overview.data?.recentConversations?.length === 6 && overview.data?.series?.length >= 7);

  const analytics = await demo.get("/api/analytics?range=30d", { ws: demoWs });
  check("Analytics loads KPIs, team and heatmap", analytics.status === 200 && analytics.data?.kpis?.total === 30 && analytics.data?.team?.length >= 3 && analytics.data?.heatmap?.matrix?.length === 7);
  check("Analytics channel performance present", analytics.data?.channelPerformance?.length === 3);
  check("Analytics CSAT distribution present", analytics.data?.csatDistribution?.length === 5);

  const listAll = await demo.get("/api/conversations?limit=80", { ws: demoWs });
  check("Inbox lists all 36 seeded conversations", listAll.status === 200 && listAll.data?.conversations?.length === 36, `count ${listAll.data?.conversations?.length}`);
  const whatsappList = await demo.get("/api/conversations?channel=whatsapp", { ws: demoWs });
  check("Inbox channel filter works", whatsappList.status === 200 && whatsappList.data.conversations.length > 0 && whatsappList.data.conversations.every((c) => c.channel_type === "whatsapp"), `${whatsappList.data?.conversations?.length} WhatsApp`);
  const searchList = await demo.get("/api/conversations?q=wardrobe", { ws: demoWs });
  check("Inbox message/customer search works", searchList.status === 200 && searchList.data.conversations.length >= 2, `${searchList.data?.conversations?.length} matches`);
  const unreadList = await demo.get("/api/conversations?unread=1", { ws: demoWs });
  check("Unread view returns only unread threads", unreadList.status === 200 && unreadList.data.conversations.length > 0 && unreadList.data.conversations.every((c) => c.unread_count > 0));
  check("Inbox counts are consistent", listAll.data?.counts?.all === 36 && listAll.data?.counts?.byChannel?.email + listAll.data.counts.byChannel.whatsapp + listAll.data.counts.byChannel.website === 36, JSON.stringify(listAll.data?.counts?.byChannel));

  const radarBaselineRes = await demo.get("/api/pain-radar?range=30d", { ws: demoWs });
  const baseline = radarBaselineRes.data;
  check("Pain Radar returns 30d analytics", radarBaselineRes.status === 200 && baseline?.analytics?.conversationCount === 30 && baseline?.analytics?.previousConversationCount === 6);
  check("Pain Radar has pain points (baseline or AI)", Array.isArray(baseline?.painPoints) && baseline.painPoints.length >= 4, `${baseline?.painPoints?.length} issues, mode ${baseline?.mode}`);
  const topIssue = baseline.painPoints[0];
  check("Every pain point carries anonymized evidence", baseline.painPoints.every((p) => p.evidence?.length >= 1 && p.evidence[0].quote && p.occurrenceCount >= 1), topIssue?.title);
  if (baseline.mode === "baseline") {
    check("Baseline top issue is delivery delay (5 conversations, 1 previous)", /delivery/i.test(topIssue?.title || "") && topIssue?.occurrenceCount === 5 && topIssue?.previousCount === 1, `${topIssue?.title} × ${topIssue?.occurrenceCount}`);
  } else {
    const delivery = baseline.painPoints.find((p) => /delivery/i.test(p.title));
    check("AI report captures delivery delays", Boolean(delivery) && delivery.occurrenceCount >= 3, delivery ? `${delivery.title} × ${delivery.occurrenceCount}` : "missing");
    const covered = baseline.painPoints.reduce((sum, p) => sum + p.occurrenceCount, 0);
    check("AI pain points account for issue conversations in the period (general enquiries excluded)", covered > 0 && covered <= baseline.analytics.conversationCount && covered >= Math.max(1, baseline.analytics.conversationCount - 3), `${covered}/${baseline.analytics.conversationCount} conversations in issue groups`);
  }
  check("Trends are computed against the previous period", baseline.painPoints.every((p) => ["rising", "falling", "stable", "new"].includes(p.trend) && p.previousCount >= 0) && baseline.painPoints.some((p) => p.previousCount > 0));
  check("Requested products and common questions derived", baseline?.requestedItems?.length >= 1 && baseline?.commonQuestions?.length >= 3, baseline?.requestedItems?.slice(0, 3).map((r) => `${r.name}:${r.count}`).join(", "));
  check("Range 7d differs from 30d", (await demo.get("/api/pain-radar?range=7d", { ws: demoWs })).data?.analytics?.conversationCount < 30);

  const customersRes = await demo.get("/api/customers", { ws: demoWs });
  check("Customers list has 16 profiles with channels", customersRes.status === 200 && customersRes.data?.customers?.length === 16 && customersRes.data.customers.some((c) => c.channels.length >= 2));
  const adaeze = customersRes.data.customers.find((c) => c.name === "Adaeze Okafor");
  const customerDetail = await demo.get(`/api/customers/${adaeze.id}`, { ws: demoWs });
  check("Customer profile includes history", customerDetail.status === 200 && customerDetail.data?.conversations?.length >= 3 && customerDetail.data.customer.tags.includes("VIP"));

  const sofaConv = listAll.data.conversations.find((c) => c.subject.includes("Where is my sofa delivery"));
  const sofaDetail = await demo.get(`/api/conversations/${sofaConv.id}`, { ws: demoWs });
  check("Conversation detail returns thread, notes and agents", sofaDetail.status === 200 && sofaDetail.data?.messages?.length === 4 && sofaDetail.data?.notes?.length >= 1 && sofaDetail.data?.agents?.length >= 4);
  check(
    "Conversation detail exposes an insight (baseline or AI)",
    ["baseline", "ai"].includes(sofaDetail.data?.insight?.analyzed_by) && (sofaDetail.data.insight.suggested_reply || "").length > 20,
    `${sofaDetail.data?.insight?.analyzed_by} · ${sofaDetail.data?.insight?.category}`,
  );

  section("Netlify AI Gateway · conversation analysis, reply & rewrite");
  const analyze = await demo.post(`/api/conversations/${sofaConv.id}/analyze`, {}, { ws: demoWs });
  const ai = analyze.data?.insight;
  check("POST analyze succeeds via AI Gateway", analyze.status === 200 && ai?.analyzed_by === "ai", `${analyze.status} · model ${analyze.data?.model || "?"}`);
  check("Classifies the sofa example as Delivery + negative", ai?.category === "Delivery" && ["negative", "mixed"].includes(ai?.sentiment), `${ai?.category} / ${ai?.sentiment} / ${ai?.urgency}`);
  check("Detects order status intent and order ID", /order|delivery/i.test(ai?.intent || "") && JSON.stringify(ai?.extracted_info || {}).includes("HH-10482"), ai?.intent);
  check("Returns grounded summary and suggested reply", (ai?.summary || "").length > 20 && (ai?.suggested_reply || "").length > 40, (ai?.suggested_reply || "").slice(0, 100));
  const detailAfterAi = await demo.get(`/api/conversations/${sofaConv.id}`, { ws: demoWs });
  check("AI insight persisted and priority updated", detailAfterAi.data?.insight?.analyzed_by === "ai" && ["high", "urgent"].includes(detailAfterAi.data?.conversation?.priority));

  const suggest = await demo.post(`/api/conversations/${sofaConv.id}/suggest`, { tone: "empathetic", instruction: "Apologise and ask for a preferred delivery window." }, { ws: demoWs });
  check("POST suggest returns a tone-adjusted reply", suggest.status === 200 && (suggest.data?.reply || "").length > 40, (suggest.data?.reply || "").slice(0, 90));
  const rewrite = await demo.post("/api/ai/rewrite", { text: "Hi Adaeze, we are checking your order with dispatch and will confirm the delivery window shortly.", tone: "formal", conversationId: sofaConv.id }, { ws: demoWs });
  check("POST ai/rewrite returns rewritten draft", rewrite.status === 200 && (rewrite.data?.text || "").length > 20, (rewrite.data?.text || "").slice(0, 90));
  const missing = await demo.post("/api/conversations/00000000-0000-4000-8000-000000000000/analyze", {}, { ws: demoWs });
  check("Unknown conversation returns 404", missing.status === 404);

  section("Isolated workspace · registration, live chat & full workflow");
  const owner = new Client("smoke owner");
  const reg = await owner.post("/api/auth/register", { name: "Smoke Owner", email: `smoke.owner.${stamp}@example.com`, password: "SmokePass123!", workspaceName: `Smoke Test ${stamp}` });
  check("POST register creates user + workspace", reg.status === 201 && reg.data?.workspaces?.length === 1 && reg.data.workspaces[0].role === "owner");
  const ws = reg.data.workspaces[0].id;
  const ownerId = reg.data.user.id;
  const integrations = await owner.get("/api/integrations", { ws });
  const webChannel = integrations.data?.channels?.find((c) => c.channel_type === "website");
  check("New workspace gets a live website channel", integrations.status === 200 && webChannel?.connection_status === "connected" && Boolean(webChannel?.public_url));
  check("Email & WhatsApp start as honest demo connectors", integrations.data.channels.filter((c) => c.channel_type !== "website").every((c) => c.connection_status === "demo"));
  check("No integration secrets are returned", !JSON.stringify(integrations.data).match(/WHATSAPP_ACCESS_TOKEN=|RESEND_API_KEY=|re_[A-Za-z0-9]{10}/));
  const chatPath = new URL(webChannel.public_url).pathname;
  const key = chatPath.split("/").pop();
  const pubInfo = await new Client().get(`/api/public/chat/${key}`);
  check("Public live chat info loads without auth", pubInfo.status === 200 && pubInfo.data?.workspace_name?.includes("Smoke Test"));
  const customerEmail = `smoke.customer.${stamp}@example.com`;
  const session = await new Client().post(`/api/public/chat/${key}/session`, { name: "Smoke Customer", email: customerEmail, message: "I ordered a sofa two weeks ago and nobody has contacted me about delivery." });
  check("Customer starts a live chat session", session.status === 201 && Boolean(session.data?.token) && session.data?.messages?.[0]?.sender_type === "customer");
  const threadToken = session.data.token;

  const newList = await owner.get("/api/conversations", { ws });
  check("Live chat appears in workspace inbox", newList.status === 200 && newList.data.conversations.length === 1 && newList.data.conversations[0].customer_name === "Smoke Customer" && newList.data.conversations[0].channel_type === "website" && newList.data.conversations[0].unread_count === 1 && newList.data.conversations[0].is_demo_data === false);
  const newConv = newList.data.conversations[0];
  const readRes = await owner.post(`/api/conversations/${newConv.id}/read`, {}, { ws });
  check("Mark-as-read clears unread count", readRes.status === 200 && readRes.data?.unread_count === 0);
  const newAnalyze = await owner.post(`/api/conversations/${newConv.id}/analyze`, {}, { ws });
  check("New conversation can be analysed with AI", newAnalyze.status === 200 && newAnalyze.data?.insight?.analyzed_by === "ai", `${newAnalyze.data?.insight?.category} / ${newAnalyze.data?.insight?.sentiment}`);
  const replyText = "Hi Smoke Customer, I'm sorry about the wait for your sofa. I'm checking the delivery status with our dispatch team now and will confirm a delivery window shortly.";
  const reply = await owner.post(`/api/conversations/${newConv.id}/messages`, { content: replyText }, { ws });
  check("Agent reply is delivered live to website chat", reply.status === 201 && reply.data?.delivery?.mode === "live" && reply.data?.message?.delivery_mode === "live");
  const pubThread = await new Client().get(`/api/public/chat/${key}/thread/${threadToken}`);
  check("Customer sees the agent reply in live chat", pubThread.status === 200 && pubThread.data.messages.length === 2 && pubThread.data.messages[1].sender_type === "agent" && pubThread.data.messages[1].content === replyText);
  const customerMsg = await new Client().post(`/api/public/chat/${key}/thread/${threadToken}/messages`, { content: "Thank you, I'll wait for your update." });
  check("Customer can reply in the same thread", customerMsg.status === 201 && customerMsg.data?.message?.sender_type === "customer");
  const note = await owner.post(`/api/conversations/${newConv.id}/notes`, { content: "Smoke test note — visible to the team only." }, { ws });
  check("Internal note is added", note.status === 201 && note.data?.note?.content.includes("Smoke test"));
  const resolved = await owner.patch(`/api/conversations/${newConv.id}`, { status: "resolved" }, { ws });
  check("Conversation status can be resolved", resolved.status === 200 && resolved.data?.conversation?.status === "resolved" && Boolean(resolved.data?.conversation?.resolved_at));
  const assigned = await owner.patch(`/api/conversations/${newConv.id}`, { assigned_agent_id: ownerId, priority: "high" }, { ws });
  check("Conversation can be assigned and prioritised", assigned.status === 200 && assigned.data?.conversation?.assigned_agent_id === ownerId && assigned.data.conversation.priority === "high");
  const detailAfter = await owner.get(`/api/conversations/${newConv.id}`, { ws });
  check("Thread contains reply, inbound messages, note and system event", detailAfter.data?.messages?.length >= 4 && detailAfter.data?.notes?.length === 1 && detailAfter.data.messages.some((m) => m.sender_type === "system"), `${detailAfter.data?.messages?.length} messages`);
  check("Public thread excludes internal notes", !JSON.stringify(pubThread.data).includes("Smoke test note"));

  const pubResolveInfo = await new Client().get(`/api/public/chat/${key}/thread/${threadToken}`);
  check("Resolved state is shown to customer", pubResolveInfo.data?.closed === true);

  const newCust = await owner.get(`/api/customers?q=${encodeURIComponent("Smoke Customer")}`, { ws });
  check("Live chat creates a customer profile", newCust.status === 200 && newCust.data.customers.length === 1 && newCust.data.customers[0].channels.includes("website"));
  const custId = newCust.data.customers[0].id;
  const tagRes = await owner.patch(`/api/customers/${custId}`, { tags: ["Smoke", "Follow up"] }, { ws });
  check("Customer tags can be updated", tagRes.status === 200 && tagRes.data?.customer?.tags?.length === 2);
  const custDetail = await owner.get(`/api/customers/${custId}`, { ws });
  check("Customer profile shows conversation + extracted info", custDetail.data?.conversations?.length === 1 && custDetail.data?.extracted?.length === 1);

  section("Pain Radar AI refresh on the new workspace (background function)");
  check("Synchronous AI refresh is refused in favour of the background job", (await owner.post("/api/pain-radar/refresh", { range: "30d" }, { ws })).status === 409);
  const smallScanStart = Date.now();
  const smallScan = await owner.post("/jobs/scan", { ranges: ["30d"] }, { ws, expectJson: false });
  check("POST /jobs/scan accepted for the new workspace", smallScan.status === 202);
  let smallJob = null;
  const smallDeadline = Date.now() + 4 * 60 * 1000;
  while (Date.now() < smallDeadline) {
    await sleep(2000);
    const statusRes = await owner.get("/api/pain-radar/scan", { ws });
    smallJob = statusRes.data?.job;
    if (smallJob && new Date(smallJob.created_at).getTime() >= smallScanStart - 5000 && (smallJob.status === "completed" || smallJob.status === "failed")) break;
  }
  check("Background scan completes for the new workspace", smallJob?.status === "completed", smallJob ? `${smallJob.processed}/${smallJob.total} in ${Math.round((Date.now() - smallScanStart) / 1000)}s · ${smallJob.message}` : "no job");
  if (smallJob?.error) console.log(`      scan error: ${smallJob.error}`);
  const radarAi = await owner.get("/api/pain-radar?range=30d", { ws });
  check("Pain Radar returns an AI-grouped report", radarAi.status === 200 && radarAi.data?.mode === "ai" && radarAi.data?.source === "ai", `${radarAi.data?.model}`);
  check("AI report has grounded pain points + evidence", radarAi.data?.painPoints?.length >= 1 && radarAi.data.painPoints[0].evidence?.length >= 1 && radarAi.data.painPoints[0].occurrenceCount >= 1, radarAi.data?.painPoints?.[0]?.title);
  check("AI report includes actions and questions", radarAi.data?.recommendedActions?.length >= 1 && radarAi.data?.commonQuestions?.length >= 1);
  check("AI report is persisted and read back", Boolean(radarAi.data?.generatedAt));

  section("Team, invitations, roles & workspace isolation");
  const teamRes = await owner.get("/api/team", { ws });
  check("Team lists owner with workload fields", teamRes.status === 200 && teamRes.data?.members?.length === 1 && teamRes.data.members[0].role === "owner");
  const invite = await owner.post("/api/team/invite", { email: `smoke.agent.${stamp}@example.com`, role: "agent" }, { ws });
  check("Owner creates a team invitation", invite.status === 201 && Boolean(invite.data?.invitation?.invite_url), invite.data?.invitation?.invite_url);
  const inviteToken = invite.data.invitation.invite_url.split("/").pop();
  const inviteInfo = await new Client().get(`/api/invites/${inviteToken}`);
  check("Invite link shows workspace and role", inviteInfo.status === 200 && inviteInfo.data?.invite?.role === "agent");
  const agentUser = new Client("smoke agent");
  const accept = await agentUser.post(`/api/invites/${inviteToken}/accept`, { name: "Smoke Agent", password: "SmokePass123!" });
  check("Invitee accepts and receives a session", accept.status === 200 && accept.data?.workspaceId === ws && accept.data?.newUser === true);
  const agentTeam = await agentUser.get("/api/team", { ws });
  check("Invitee is a workspace member", agentTeam.status === 200 && agentTeam.data.members.length === 2 && agentTeam.data.members.some((m) => m.role === "agent" && m.email.includes("smoke.agent")));
  check("Agents cannot invite team members", (await agentUser.post("/api/team/invite", { email: `nope.${stamp}@example.com`, role: "viewer" }, { ws })).status === 403);
  check("Agents cannot see invite tokens", agentTeam.data.canManage === false && agentTeam.data.invitations.every((i) => !i.invite_url));
  check("Agent can work conversations", (await agentUser.get(`/api/conversations/${newConv.id}`, { ws })).status === 200);
  const ownerMember = teamRes.data.members[0];
  check("Owner cannot be demoted", (await agentUser.patch(`/api/team/members/${ownerMember.membership_id}`, { role: "viewer" }, { ws })).status === 403);
  check("Invite cannot be reused", (await new Client().post(`/api/invites/${inviteToken}/accept`, { name: "Again", password: "SmokePass123!" })).status === 410);

  // Cross-workspace isolation
  check("Demo owner cannot read the throwaway workspace", (await demo.get("/api/conversations", { ws })).status === 403);
  check("Smoke owner cannot read the demo workspace", (await owner.get("/api/conversations", { ws: demoWs })).status === 403);
  check("Smoke agent cannot read the demo workspace", (await agentUser.get("/api/conversations", { ws: demoWs })).status === 403);
  check("Cross-workspace conversation detail is blocked", (await owner.get(`/api/conversations/${sofaConv.id}`, { ws })).status === 404);
  check("Cross-workspace customer detail is blocked", (await owner.get(`/api/customers/${adaeze.id}`, { ws })).status === 404);

  // Viewer role on demo workspace
  const viewer = new Client("demo viewer");
  const viewerLogin = await viewer.post("/api/auth/login", { email: "viewer@replydesk.app", password: "demo1234" });
  check("Seeded viewer can sign in", viewerLogin.status === 200 && viewerLogin.data?.workspaces?.find((w) => w.id === demoWs)?.role === "viewer");
  check("Viewer can read conversations", (await viewer.get("/api/conversations?limit=5", { ws: demoWs })).status === 200);
  check("Viewer cannot send replies", (await viewer.post(`/api/conversations/${sofaConv.id}/messages`, { content: "Should be blocked" }, { ws: demoWs })).status === 403);
  check("Viewer cannot run AI analysis", (await viewer.post(`/api/conversations/${sofaConv.id}/analyze`, {}, { ws: demoWs })).status === 403);
  check("Viewer cannot invite members", (await viewer.post("/api/team/invite", { email: `viewer.${stamp}@example.com`, role: "viewer" }, { ws: demoWs })).status === 403);
  check("Viewer cannot refresh Pain Radar", (await viewer.post("/api/pain-radar/refresh", { range: "7d" }, { ws: demoWs })).status === 403);

  // Remove agent
  const agentMember = agentTeam.data.members.find((m) => m.role === "agent");
  const removeRes = await owner.del(`/api/team/members/${agentMember.membership_id}`, { ws });
  check("Owner removes agent from workspace", removeRes.status === 200);
  check("Removed agent loses workspace access", (await agentUser.get("/api/team", { ws })).status === 403);

  section("Background AI scan on demo workspace (Netlify Background Function)");
  const scanStart = Date.now();
  const scanTrigger = await demo.post("/jobs/scan", { ranges: ["30d", "7d"] }, { ws: demoWs, expectJson: false });
  check("POST /jobs/scan is accepted with 202", scanTrigger.status === 202, `status ${scanTrigger.status}`);
  if (scanTrigger.status === 202) {
    let job = null;
    const deadline = Date.now() + 5 * 60 * 1000;
    let lastLine = "";
    while (Date.now() < deadline) {
      await sleep(2500);
      const statusRes = await demo.get("/api/pain-radar/scan", { ws: demoWs });
      job = statusRes.data?.job;
      if (job && new Date(job.created_at).getTime() >= scanStart - 5000) {
        const line = `${job.status} · ${job.stage} · ${job.processed + job.failed}/${job.total} · ${job.message}`;
        if (line !== lastLine) {
          console.log(`      scan: ${line}`);
          lastLine = line;
        }
        if (job.status === "completed" || job.status === "failed") break;
      }
    }
    check("Background scan completes", job?.status === "completed", job ? `${job.processed} processed, ${job.failed} failed in ${Math.round((Date.now() - scanStart) / 1000)}s` : "no job row");
    if (job?.failed) console.log(`      scan error: ${job.error}`);
    const aiRadar = await demo.get("/api/pain-radar?range=30d", { ws: demoWs });
    check("Pain Radar 30d is now AI-grouped", aiRadar.data?.mode === "ai" && aiRadar.data?.source === "ai", `${aiRadar.data?.model}`);
    check("AI grouped issues include delivery with evidence", aiRadar.data?.painPoints?.some((p) => /delivery/i.test(p.title) && p.occurrenceCount >= 3 && p.evidence?.length >= 1), aiRadar.data?.painPoints?.slice(0, 4).map((p) => `${p.title}:${p.occurrenceCount}`).join(" | "));
    check("AI Radar includes requested items, emerging needs and actions", aiRadar.data?.requestedItems?.length >= 2 && aiRadar.data?.emergingNeeds?.length >= 1 && aiRadar.data?.recommendedActions?.length >= 3);
    check("AI analysis coverage is high for 30d", (aiRadar.data?.analytics?.aiAnalyzedCount ?? 0) >= 28, `${aiRadar.data?.analytics?.aiAnalyzedCount} of ${aiRadar.data?.analytics?.conversationCount} conversations`);
    const aiRadar7 = await demo.get("/api/pain-radar?range=7d", { ws: demoWs });
    check("Pain Radar 7d also has an AI report", aiRadar7.data?.mode === "ai");
    const overviewAi = await demo.get("/api/overview?range=30d", { ws: demoWs });
    check("Overview now uses AI Radar insights", overviewAi.data?.radar?.mode === "ai" && overviewAi.data.radar.insights.length >= 1);
    const listAi = await demo.get("/api/conversations?category=Delivery", { ws: demoWs });
    check("Inbox category filter unlocks with AI insights", listAi.status === 200 && listAi.data.conversations.length >= 3, `${listAi.data?.conversations?.length} Delivery threads`);
  }

  section("Summary");
  const passed = results.filter((r) => r.pass).length;
  console.log(`\n${passed}/${results.length} checks passed${failed ? `, ${failed} FAILED` : " — all good"}`);
  if (failed) {
    console.log("Failures:");
    for (const r of results.filter((x) => !x.pass)) console.log(` - ${r.name}${r.detail ? ` (${r.detail})` : ""}`);
  }
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => {
  console.error("Smoke test crashed:", err);
  process.exitCode = 1;
});
