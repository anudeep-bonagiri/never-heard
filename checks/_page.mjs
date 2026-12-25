// Shared by the checks in this folder. Each check opens the page at BASE_URL in Chrome,
// acts as a visitor would, and prints one line: PASS or FAIL, with what it saw.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

export const BASE = (process.env.BASE_URL || "http://localhost:5173/").replace(/\/*$/, "/");
export const at = (path) => new URL(path, BASE).href;
// A request that asks a model: the visitor's router, or the site's own paid proxy.
export const MODEL_URL = /chat\/completions|\/api\/ask|otari\.ai/;

export async function launch() {
  const { chromium } = require(process.env.PLAYWRIGHT || "playwright");
  return chromium.launch({ channel: "chrome" });
}

export function finish(ok, line) {
  console.log(`${ok ? "PASS" : "FAIL"} ${String(line).replace(/\s+/g, " ").trim()}`);
  process.exit(ok ? 0 : 1);
}

export const text = (page, selector) => page.evaluate((s) => document.querySelector(s)?.innerText || "", selector);

export async function waitText(page, selector, pattern, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const seen = await text(page, selector).catch(() => "");
    if (pattern.test(seen)) return seen;
    await page.waitForTimeout(250);
  }
  return "";
}

/** Open the page as a stranger. options.block cuts every model request, as if the service were down. */
export async function openPage(browser, options = {}) {
  const context = await browser.newContext({ viewport: options.viewport || { width: 1280, height: 900 } });
  const page = await context.newPage();
  const model = { sent: 0, open: 0, bodies: [] };
  const isModel = (r) => r.method() === "POST" && MODEL_URL.test(r.url());
  page.on("request", (r) => { if (isModel(r)) { model.sent++; model.open++; model.bodies.push(r.postData() || ""); } });
  const closed = (r) => { if (isModel(r)) model.open--; };
  page.on("requestfinished", closed);
  page.on("requestfailed", closed);
  if (options.block) await page.route(MODEL_URL, (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await page.goto(BASE, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__neverHeard, null, { timeout: 15000 }).catch(() => {});
  return { page, model, context };
}

export async function needsKey(page) {
  return /needs an AI provider key/i.test(await text(page, "#assistant-status"));
}

/** Type OTARI_API_KEY into the runtime's own settings, as a visitor with a key would. Never printed. */
export async function giveKey(page) {
  const key = process.env.OTARI_API_KEY;
  if (!key) return false;
  await page.evaluate(() => { for (const d of document.querySelectorAll("details")) d.open = true; });
  await page.fill("#ns-key", key);
  await page.getByRole("button", { name: /save and start/i }).first().click();
  await page.waitForTimeout(1500);
  return true;
}

/** Type a question and wait until the model requests it caused have gone quiet. */
export async function ask(page, model, question, wait = 40000) {
  const before = model.sent;
  await page.fill("#ns-input", question);
  await page.press("#ns-input", "Enter");
  const end = Date.now() + wait;
  let quiet = 0;
  while (Date.now() < end) {
    await page.waitForTimeout(250);
    if (model.sent > before && model.open <= 0) { quiet += 250; if (quiet >= 2000) return true; } else quiet = 0;
  }
  return model.sent > before;
}
