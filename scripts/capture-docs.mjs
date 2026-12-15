// Captures README screenshots (JPEG) from the deployed app.
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const BASE = (process.env.BASE_URL || "https://replydesk-819.netlify.app").replace(/\/$/, "");
const OUT = resolve("docs/screenshots");
const EXE = process.env.CHROME_PATH || "C:\\Users\\USER\\AppData\\Local\\ms-playwright\\chromium-1223\\chrome-win64\\chrome.exe";
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ["--no-sandbox"] });

async function snap(page, name, { fullPage = false } = {}) {
  await page.screenshot({ path: resolve(OUT, name), type: "jpeg", quality: 82, fullPage });
  console.log("saved", name);
}

{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await sleep(1500);
  await snap(page, "landing.jpg");

  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.click(".demo-access-card");
  await page.waitForURL("**/app/overview", { timeout: 30000 });
  await sleep(4200);
  await snap(page, "overview.jpg");

  await page.goto(`${BASE}/app/inbox`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".conv-item");
  await sleep(800);
  await page.locator(".conv-item").first().click();
  await page.waitForSelector(".thread-head");
  await sleep(2200);
  await snap(page, "inbox.jpg");

  await page.goto(`${BASE}/app/pain-radar?range=30d`, { waitUntil: "domcontentloaded" });
  await sleep(3600);
  await snap(page, "pain-radar.jpg");

  await page.goto(`${BASE}/app/customers`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".customers-table tbody tr");
  await sleep(900);
  await page.locator(".customers-table tbody tr").first().click();
  await sleep(1400);
  await snap(page, "customers.jpg", { fullPage: true });

  await page.goto(`${BASE}/app/analytics`, { waitUntil: "domcontentloaded" });
  await sleep(3800);
  await snap(page, "analytics.jpg", { fullPage: true });

  await page.goto(`${BASE}/app/team`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".team-table");
  await sleep(1300);
  await snap(page, "team.jpg", { fullPage: true });

  await page.goto(`${BASE}/app/integrations`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".website-channel-box");
  await sleep(1300);
  await snap(page, "integrations.jpg", { fullPage: true });

  await page.goto(`${BASE}/chat/hh-demo-web-chat`, { waitUntil: "domcontentloaded" });
  await sleep(1300);
  await snap(page, "public-chat.jpg");
  await ctx.close();
}

{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.click(".demo-access-card");
  await page.waitForURL("**/app/overview", { timeout: 30000 });
  await page.goto(`${BASE}/app/inbox`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".conv-item");
  await sleep(900);
  await page.locator(".conv-item").first().click();
  await page.waitForSelector(".thread-head");
  await sleep(1600);
  await snap(page, "mobile-thread.jpg");
  await page.goto(`${BASE}/app/pain-radar?range=30d`, { waitUntil: "domcontentloaded" });
  await sleep(3200);
  await snap(page, "mobile-radar.jpg", { fullPage: true });
  await ctx.close();
}

// First-run client onboarding & self-serve connector modals (throwaway signup)
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const stamp = Date.now();
  await page.goto(`${BASE}/register`, { waitUntil: "domcontentloaded" });
  await page.fill('input[autocomplete="name"]', "Ada Client");
  await page.fill('input[autocomplete="organization"]', "Ada's Furniture");
  await page.fill('input[type="email"]', `ada.client.${stamp}@example.com`);
  await page.fill('input[type="password"]', "ClientPass123!");
  await page.click('button[type="submit"]');
  await page.waitForURL("**/app/overview", { timeout: 30000 });
  await sleep(2600);
  await snap(page, "onboarding.jpg");
  await page.locator('.onboarding-step a[href*="connect=whatsapp"]').first().click();
  await page.waitForSelector(".modal-card");
  await sleep(700);
  await snap(page, "connect-whatsapp.jpg");
  await page.locator(".modal-head .icon-btn").click();
  await sleep(350);
  await page.getByRole("button", { name: /Connect Gmail/i }).first().click();
  await page.waitForSelector(".modal-card");
  await sleep(500);
  await snap(page, "connect-gmail.jpg");
  await ctx.close();
}

await browser.close();
