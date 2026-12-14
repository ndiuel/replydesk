// Visual QA helper: captures screenshots of the deployed app for manual review.
// Usage: BASE_URL=https://your-site.netlify.app SHOTS_DIR=... node scripts/visual-qa.mjs
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const BASE = (process.env.BASE_URL || "https://replydesk-819.netlify.app").replace(/\/$/, "");
const OUT = process.env.SHOTS_DIR || "C:\\Users\\USER\\AppData\\Local\\Temp\\opencode\\replydesk-shots";
const EXE = process.env.CHROME_PATH || "C:\\Users\\USER\\AppData\\Local\\ms-playwright\\chromium-1223\\chrome-win64\\chrome.exe";
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function newPage(context, label, errors) {
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`[${label}] console: ${msg.text()}`);
  });
  page.on("pageerror", (err) => errors.push(`[${label}] pageerror: ${err.message}`));
  page.on("requestfailed", (req) => {
    const failure = req.failure()?.errorText || "";
    if (!failure.includes("ERR_ABORTED")) errors.push(`[${label}] requestfailed: ${req.url()} ${failure}`);
  });
  return page;
}

async function shot(page, name, { fullPage = false } = {}) {
  await page.screenshot({ path: resolve(OUT, name), fullPage });
  console.log("saved", name);
}

async function loginDemo(page) {
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".demo-access-card");
  await page.click(".demo-access-card");
  await page.waitForURL("**/app/overview", { timeout: 30000 });
  await sleep(1500);
}

const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const errors = [];

// Desktop light
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  const page = await newPage(ctx, "desktop", errors);
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await sleep(1200);
  await shot(page, "01-landing.png");
  await shot(page, "01-landing-full.png", { fullPage: true });
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await sleep(700);
  await shot(page, "02-login.png");

  await page.click(".demo-access-card");
  await page.waitForURL("**/app/overview", { timeout: 30000 });
  await sleep(3200);
  await shot(page, "03-overview.png", { fullPage: true });

  await page.goto(`${BASE}/app/inbox`, { waitUntil: "domcontentloaded" });
  await sleep(1800);
  await shot(page, "04-inbox-empty.png");
  const firstConv = page.locator(".conv-item").first();
  if (await firstConv.count()) {
    await firstConv.click();
    await sleep(2000);
    await shot(page, "05-inbox-thread.png");
  } else {
    errors.push("[desktop] no conversation items in inbox");
  }

  await page.goto(`${BASE}/app/pain-radar?range=30d`, { waitUntil: "domcontentloaded" });
  await sleep(3200);
  await shot(page, "06-pain-radar.png", { fullPage: true });
  await shot(page, "06-pain-radar-top.png");

  await page.goto(`${BASE}/app/customers`, { waitUntil: "domcontentloaded" });
  await sleep(1500);
  const firstCustomer = page.locator(".customers-table tbody tr").first();
  if (await firstCustomer.count()) {
    await firstCustomer.click();
    await sleep(1300);
  }
  await shot(page, "07-customers.png", { fullPage: true });

  await page.goto(`${BASE}/app/analytics`, { waitUntil: "domcontentloaded" });
  await sleep(3200);
  await shot(page, "08-analytics.png", { fullPage: true });

  await page.goto(`${BASE}/app/team`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".team-table", { timeout: 15000 }).catch(() => {});
  await sleep(1500);
  await shot(page, "09-team.png", { fullPage: true });

  await page.goto(`${BASE}/app/integrations`, { waitUntil: "domcontentloaded" });
  await sleep(1400);
  await shot(page, "10-integrations.png", { fullPage: true });

  await page.goto(`${BASE}/app/settings`, { waitUntil: "domcontentloaded" });
  await sleep(1400);
  await shot(page, "11-settings.png", { fullPage: true });

  await page.goto(`${BASE}/chat/hh-demo-web-chat`, { waitUntil: "domcontentloaded" });
  await sleep(1200);
  await shot(page, "12-public-chat.png");
  await ctx.close();
}

// Desktop dark
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 960 }, colorScheme: "dark", deviceScaleFactor: 1 });
  const page = await newPage(ctx, "dark", errors);
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await sleep(1100);
  await shot(page, "13-landing-dark.png");
  await loginDemo(page);
  await shot(page, "14-overview-dark.png", { fullPage: true });
  await page.goto(`${BASE}/app/pain-radar?range=30d`, { waitUntil: "domcontentloaded" });
  await sleep(1900);
  await shot(page, "15-radar-dark.png");
  await page.goto(`${BASE}/app/inbox`, { waitUntil: "domcontentloaded" });
  await sleep(1600);
  const first = page.locator(".conv-item").first();
  if (await first.count()) {
    await first.click();
    await sleep(1800);
    await shot(page, "16-inbox-dark.png");
  }
  await ctx.close();
}

// Mobile
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await newPage(ctx, "mobile", errors);
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await sleep(1100);
  await shot(page, "20-mobile-landing.png");
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await sleep(600);
  await shot(page, "21-mobile-login.png");
  await page.click(".demo-access-card");
  await page.waitForURL("**/app/overview", { timeout: 30000 });
  await sleep(1600);
  await shot(page, "22-mobile-overview.png", { fullPage: true });
  await page.goto(`${BASE}/app/inbox`, { waitUntil: "domcontentloaded" });
  await sleep(1600);
  await shot(page, "23-mobile-inbox.png");
  const first = page.locator(".conv-item").first();
  if (await first.count()) {
    await first.click();
    await sleep(1800);
    await shot(page, "24-mobile-thread.png");
  }
  await page.goto(`${BASE}/app/pain-radar?range=30d`, { waitUntil: "domcontentloaded" });
  await sleep(1800);
  await shot(page, "25-mobile-radar.png", { fullPage: true });
  await ctx.close();
}

await browser.close();
if (errors.length) {
  console.log("\nBrowser issues captured:");
  for (const e of [...new Set(errors)]) console.log(" -", e.slice(0, 300));
} else {
  console.log("\nNo browser console/page errors captured.");
}
