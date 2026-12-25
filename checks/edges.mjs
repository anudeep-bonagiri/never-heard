// edges: what a judge tries next. Seven small trials, no model key needed.
// The miss in trials 3 and 7 is fed through window.__neverHeard.check, a test tool, so the
// trial does not wait on a model. Everything after it is the real page and the real runtime.
// Run: BASE_URL=http://localhost:5173/ node checks/edges.mjs
import { BASE, at, launch, finish, openPage, text, waitText } from "./_page.mjs";

const bad = [];
const good = [];
const trial = async (name, run) => {
  try { const saw = await run(); saw ? bad.push(`${name}: ${saw}`) : good.push(name); } catch (error) { bad.push(`${name}: stopped, ${error.message.split("\n")[0]}`); }
};
const post = (path, body) => fetch(at(path), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

// 1. A stranger with no owner token cannot put text into the shared network or ledger.
await trial("planted answer", async () => {
  const marker = `zq${Date.now()}`;
  const response = await post("api/answer", { topic: "park", line: `Planted ${marker}` });
  const network = await (await fetch(at("api/network"))).text();
  const rows = await (await fetch(at("api/rows"))).text();
  if (network.includes(marker) || rows.includes(marker)) return `expected a tokenless answer to stay out of the shared network and ledger; saw it in ${network.includes(marker) ? "/api/network" : "/api/rows"} (answer returned ${response.status})`;
});

// 2. The report address slows a flood. The lines are not topic lines, so none can be stored.
await trial("report flood", async () => {
  const codes = [];
  for (let i = 0; i < 30; i++) codes.push((await post("api/report", { lines: ["not a topic line"] })).status);
  if (!codes.includes(429)) return `expected a 429 within 30 quick posts to /api/report; saw only ${[...new Set(codes)].join(", ")}`;
});

const browser = await launch();

// 3. A name and a phone number in the question never reach the card, and the runtime dialog makes no false promise.
await trial("names and digits", async () => {
  const { page, context } = await openPage(browser);
  await page.evaluate(() => window.__neverHeard.check("Can Michael Okafor bring a dog? Call me on 555-0142.", "Yes, dogs are welcome."));
  const card = await waitText(page, ".never-heard-card", /Topic:/, 5000);
  const leak = /michael|okafor|555|0142/i.exec(card);
  let saw = !card ? "expected a card with a topic line; saw none" : leak ? `expected no name or digits in the topic; saw "${(/Topic: [^\n]*/.exec(card) || [""])[0]}"` : "";
  if (card) {
    await page.locator(".never-heard-card .never-heard-yes").click();
    const dialog = page.locator("dialog[open]");
    await dialog.waitFor({ timeout: 5000 });
    const shown = (await dialog.innerText()).replace(/\s+/g, " ");
    if (!/Only the words you see here are sent/i.test(shown) || /no visitor details/i.test(shown)) saw += `${saw ? "; " : ""}expected the runtime dialog to say "Only the words you see here are sent" and not "no visitor details"; saw "${shown.slice(0, 260)}"`;
    await dialog.getByRole("button", { name: /cancel/i }).click();
  }
  await context.close();
  return saw;
});

// 4. Nothing typed: no model request and no card.
await trial("nothing typed", async () => {
  const { page, model, context } = await openPage(browser);
  await page.fill("#ns-input", "");
  await page.press("#ns-input", "Enter");
  await page.waitForTimeout(1500);
  const card = await text(page, ".never-heard-card");
  await context.close();
  if (model.sent || card) return `expected no model request and no card; saw ${model.sent} requests, card "${card.slice(0, 80)}"`;
});

// 5. The model is down: one plain line, no card, no false miss.
await trial("model down", async () => {
  const { page, context } = await openPage(browser, { block: true });
  await page.fill("#ns-input", "Do you have parking?");
  await page.press("#ns-input", "Enter");
  const status = await waitText(page, "#assistant-status", /could not (answer|reach)/i, 12000);
  const card = await text(page, ".never-heard-card");
  const last = await text(page, "#assistant-status");
  await context.close();
  if (!status || card) return `expected the status line to say the assistant could not answer, and no card; saw status "${last}", card "${card.slice(0, 80)}"`;
});

// 6. A phone 390 px wide: no sideways scroll, at most 60 words on the first screen, the parking button in view.
await trial("phone 390 px", async () => {
  const { page, context } = await openPage(browser, { viewport: { width: 390, height: 844 } });
  const seen = await page.evaluate(() => {
    let words = 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const value = node.textContent.trim();
      if (!value || !node.parentElement.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (box.width && box.top < innerHeight && box.bottom > 0) words += value.split(/\s+/).length;
    }
    const button = [...document.querySelectorAll("button")].find((b) => /parking/i.test(b.textContent));
    const box = button?.getBoundingClientRect();
    return { words, wide: document.scrollingElement.scrollWidth, button: !!box && box.width > 0 && box.top >= 0 && box.bottom <= innerHeight };
  });
  await context.close();
  if (seen.wide > 390 || seen.words > 60 || !seen.button) return `expected width 390 or less, 60 words or fewer and the parking button on the first screen; saw width ${seen.wide}, ${seen.words} words, button in view: ${seen.button}`;
});

// 7. The same miss twice in a row is one line on one card.
await trial("twice in a row", async () => {
  const { page, context } = await openPage(browser);
  for (let i = 0; i < 2; i++) await page.evaluate(() => window.__neverHeard.check("Do you have parking?", "I do not know."));
  const lines = await page.locator(".never-heard-card li").count();
  const cards = await page.locator(".never-heard-card").count();
  await context.close();
  if (lines !== 1 || cards !== 1) return `expected one card with one line; saw ${cards} cards, ${lines} lines`;
});

await browser.close();
finish(!bad.length, bad.length
  ? `${good.length} of 7 edges hold on ${BASE} (${good.join(", ") || "none"}). Not yet: ${bad.join(" | ")}`
  : `7 of 7 edges hold on ${BASE}: ${good.join(", ")}`);
