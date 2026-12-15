// Renders hackathon submission screenshots that explain each featured Netlify primitive.
import { chromium } from "playwright-core";
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const EXE = process.env.CHROME_PATH || "C:\\Users\\USER\\AppData\\Local\\ms-playwright\\chromium-1223\\chrome-win64\\chrome.exe";
const OUT = resolve("docs/submission");
mkdirSync(OUT, { recursive: true });
const fontSans = "file:///" + resolve("node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2").replace(/\\/g, "/");
const fontDisplay = "file:///" + resolve("node_modules/@fontsource-variable/fraunces/files/fraunces-latin-wght-normal.woff2").replace(/\\/g, "/");
const shot = (name) => "file:///" + resolve("docs/screenshots", name).replace(/\\/g, "/");

const logo = `<svg width="38" height="38" viewBox="0 0 40 40" fill="none"><rect width="40" height="40" rx="12" fill="#16362E"/><path d="M12.5 28.5C12.5 20.8 17.8 15 26.5 14.2" stroke="#F5EFE3" stroke-width="2.6" stroke-linecap="round"/><path d="M12.5 28.5C12.5 16.4 21 8.4 33.2 8" stroke="#F5EFE3" stroke-opacity="0.42" stroke-width="2.6" stroke-linecap="round"/><circle cx="12.5" cy="28.5" r="3.6" fill="#EE7A55"/><circle cx="12.5" cy="28.5" r="1.4" fill="#FFF4EA"/></svg>`;

function pageHtml({ eyebrow, title, subtitle, image, url, caption, cards, footerLeft, footerMetric, footerLabel, accent = "#E4613E" }) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @font-face { font-family: 'DM Sans'; src: url('${fontSans}') format('woff2'); font-weight: 100 1000; font-display: block; }
  @font-face { font-family: 'Fraunces'; src: url('${fontDisplay}') format('woff2'); font-weight: 100 900; font-display: block; }
  * { box-sizing: border-box; }
  html, body { margin: 0; width: 1600px; height: 1000px; overflow: hidden; }
  body { font-family: 'DM Sans', system-ui, sans-serif; color: #17211e; background:
    radial-gradient(720px 480px at 96% -8%, rgba(232, 110, 75, .22), transparent 65%),
    radial-gradient(680px 520px at -6% 105%, rgba(47, 125, 107, .2), transparent 66%),
    #f4f0e7; position: relative; }
  body::before { content: ""; position: absolute; inset: 0; background-image: linear-gradient(rgba(29,90,77,.05) 1px, transparent 1px), linear-gradient(90deg, rgba(29,90,77,.05) 1px, transparent 1px); background-size: 56px 56px; mask-image: radial-gradient(ellipse 80% 70% at 50% 25%, #000 10%, transparent 78%); -webkit-mask-image: radial-gradient(ellipse 80% 70% at 50% 25%, #000 10%, transparent 78%); }
  .wrap { position: relative; padding: 38px 50px 28px; height: 1000px; display: flex; flex-direction: column; }
  header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 18px; }
  .brand { display: flex; align-items: center; gap: 11px; font-size: 23px; font-weight: 800; letter-spacing: -0.035em; }
  .brand span { color: ${accent}; font-weight: 600; }
  .pill { display: inline-flex; align-items: center; gap: 8px; height: 34px; padding: 0 14px; border-radius: 999px; background: #fffdf9; border: 1px solid #e0d7ca; box-shadow: 0 4px 14px rgba(23,33,30,.05); font-size: 12.5px; font-weight: 700; letter-spacing: .04em; color: #45524d; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: #2f8a63; box-shadow: 0 0 0 4px rgba(47,138,99,.16); }
  .eyebrow { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: #a84327; margin-bottom: 10px; }
  h1 { font-family: 'Fraunces', Georgia, serif; font-weight: 540; font-size: 43px; line-height: 1.04; letter-spacing: -0.032em; margin: 0; max-width: 1320px; color: #17211e; }
  .sub { margin: 10px 0 0; font-size: 15px; line-height: 1.5; color: #596660; max-width: 1120px; }
  .content { display: grid; grid-template-columns: 790px 1fr; gap: 30px; margin-top: 20px; min-height: 0; align-items: start; }
  .browser { background: #fffdf9; border: 1px solid #dcd3c5; border-radius: 20px; box-shadow: 0 26px 60px rgba(17, 38, 32, .16), 0 4px 12px rgba(17, 38, 32, .06); overflow: hidden; transform: rotate(-0.55deg); }
  .browser-bar { height: 38px; display: flex; align-items: center; gap: 7px; padding: 0 14px; border-bottom: 1px solid #e5ded2; background: #fbf8f2; }
  .browser-bar i { width: 9px; height: 9px; border-radius: 50%; background: #d9cfc1; display: block; }
  .browser-url { margin-left: 10px; height: 22px; flex: 1; border-radius: 7px; background: #f1ece2; display: flex; align-items: center; padding: 0 10px; font-size: 11px; font-weight: 600; color: #78837d; letter-spacing: .01em; }
  .browser img { width: 100%; display: block; aspect-ratio: 1440 / 830; object-fit: cover; object-position: top center; }
  .caption { margin-top: 12px; display: flex; align-items: flex-start; gap: 8px; font-size: 12.5px; line-height: 1.48; color: #5c6862; padding: 0 4px; }
  .caption b { color: #17211e; font-weight: 700; }
  .cards { display: flex; flex-direction: column; gap: 9px; }
  .card { background: #fffdf9; border: 1px solid #e1d9cc; border-radius: 16px; padding: 12px 14px 11px; box-shadow: 0 6px 18px rgba(23, 33, 30, .05); display: flex; gap: 10px; align-items: flex-start; }
  .num { width: 27px; height: 27px; border-radius: 9px; background: #e1efe8; color: #154238; display: flex; align-items: center; justify-content: center; font-size: 12.5px; font-weight: 800; flex: none; margin-top: 1px; }
  .card:nth-child(2n) .num { background: #fbe5dc; color: #a54025; }
  .card h3 { margin: 0 0 3px; font-size: 13.8px; font-weight: 760; letter-spacing: -0.01em; color: #17211e; }
  .card p { margin: 0; font-size: 11.9px; line-height: 1.48; color: #5e6b65; }
  .card code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 10.5px; background: #f0ebe2; padding: 1px 5px; border-radius: 5px; color: #34433d; }
  footer { margin-top: 16px; display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; }
  .foot-left { display: flex; flex-direction: column; gap: 3px; }
  .foot-left b { font-size: 13px; font-weight: 700; color: #26332e; }
  .foot-left span { font-size: 12px; color: #7a8680; }
  .metric { display: flex; align-items: center; gap: 12px; background: #16342d; color: #f7f2e8; border-radius: 15px; padding: 10px 14px; box-shadow: 0 12px 28px rgba(13, 35, 29, .22); }
  .metric strong { font-family: 'Fraunces', Georgia, serif; font-weight: 560; font-size: 23px; line-height: 1; letter-spacing: -0.02em; color: #fffaf2; white-space: nowrap; }
  .metric span { font-size: 11.5px; line-height: 1.4; color: #bfd1c8; max-width: 270px; }
  .metric .bar { width: 1px; height: 30px; background: rgba(255,255,255,.16); }
  </style></head><body><div class="wrap">
    <header>
      <div class="brand">${logo}<div>Reply<span>Desk</span></div></div>
      <div class="pill"><span class="dot"></span> Netlify Unwrapped 2026 · Work Tools</div>
    </header>
    <div>
      <div class="eyebrow">${eyebrow}</div>
      <h1>${title}</h1>
      <p class="sub">${subtitle}</p>
    </div>
    <div class="content">
      <div>
        <div class="browser">
          <div class="browser-bar"><i></i><i></i><i></i><div class="browser-url">${url}</div></div>
          <img src="${image}" alt="ReplyDesk production screenshot">
        </div>
        <div class="caption"><span>◆</span><span>${caption}</span></div>
      </div>
      <div class="cards">
        ${cards.map((c, i) => `<div class="card"><div class="num">${i + 1}</div><div><h3>${c[0]}</h3><p>${c[1]}</p></div></div>`).join("")}
      </div>
    </div>
    <footer>
      <div class="foot-left"><b>${footerLeft}</b><span>Live at replydesk-819.netlify.app · github.com/ndiuel/replydesk</span></div>
      <div class="metric"><strong>${footerMetric}</strong><div class="bar"></div><span>${footerLabel}</span></div>
    </footer>
  </div></body></html>`;
}

const designs = [
  {
    file: "netlify-ai-gateway.png",
    data: {
      eyebrow: "Featured primitive · Netlify AI Gateway",
      title: "Every AI feature in ReplyDesk runs through Netlify AI Gateway.",
      subtitle: "Netlify Functions call the OpenAI SDK using Gateway-injected credentials — no provider accounts, no API keys in the browser, and no AI calls from the client.",
      image: shot("pain-radar.jpg"),
      url: "replydesk-819.netlify.app/app/pain-radar",
      caption: "<b>Live production:</b> 30 customer conversations analysed through the Gateway, grouped into 12 business issues with anonymized evidence, trends and recommended actions.",
      cards: [
        ["Server-side inference only", "Functions create <code>new OpenAI()</code> with Gateway-injected credentials. The browser never contacts an AI provider and never sees a key."],
        ["Reads the full conversation", "Each thread gets category, intent, sentiment, urgency, a summary, extracted order/product details and an editable reply draft."],
        ["Customer Pain Radar", "AI turns stored conversations into grouped business issues, evidence quotes, requested products, common questions and prioritized fixes."],
        ["Production-grade pipeline", "Strict JSON schema + zod validation, timeout/rate-limit handling, <code>ai_runs</code> logging, and a Background Function for long reports."],
      ],
      footerLeft: "ReplyDesk · AI reply assistant + Customer Pain Radar",
      footerMetric: "6 conversations",
      footerLabel: "Top live signal: “Delivery delays & missed windows” — rising 500% vs the previous period.",
      accent: "#E4613E",
    },
  },
  {
    file: "netlify-database.png",
    data: {
      eyebrow: "Featured primitive · Netlify Database",
      title: "Every conversation, insight and AI report lives in Netlify Database.",
      subtitle: "ReplyDesk persists its entire multi-tenant application in managed Postgres — no external database, no local files, no in-memory state.",
      image: shot("inbox.jpg"),
      url: "replydesk-819.netlify.app/app/inbox",
      caption: "<b>One source of truth:</b> the Inbox, Customers, Analytics and Pain Radar all read and write the same Netlify Database through Netlify Functions.",
      cards: [
        ["SQL migrations as code", "Committed migrations create 17 tables: users, workspaces, members, channels, credentials, customers, conversations, messages, insights, notes, pain points, radar reports, audit logs and job state."],
        ["Workspace isolation everywhere", "Every tenant table carries <code>workspace_id</code>; Functions verify membership and role (Owner / Admin / Agent / Viewer) on each request. Cross-workspace access returns 403/404."],
        ["Transactions, indexes & constraints", "Pool transactions keep replies, notes, resolutions and radar refreshes consistent; indexes power inbox filters, analytics and customer history."],
        ["Ready for real teams", "Per-workspace connector secrets are encrypted before storage, AI scan progress is persisted for polling, and every Netlify Deploy Preview gets its own database branch."],
      ],
      footerLeft: "ReplyDesk · Unified inbox, AI assistant and Customer Pain Radar",
      footerMetric: "36 conversations · 16 customers",
      footerLabel: "60+ messages, 12 Pain Radar issues and 2 AI reports — all stored, queried and isolated in Netlify Database.",
      accent: "#1D5A4D",
    },
  },
];

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ["--no-sandbox"] });
for (const design of designs) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  const tmpHtml = resolve("docs/submission", `_${design.file}.html`);
  writeFileSync(tmpHtml, pageHtml(design.data), "utf8");
  await page.goto("file:///" + tmpHtml.replace(/\\/g, "/"), { waitUntil: "load" });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images).map((img) => (img.complete ? Promise.resolve() : new Promise((res) => { img.onload = res; img.onerror = res; }))));
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: resolve(OUT, design.file), type: "png" });
  console.log("saved", resolve(OUT, design.file));
  await page.close();
  try { unlinkSync(tmpHtml); } catch { /* ignore cleanup errors */ }
}
await browser.close();
