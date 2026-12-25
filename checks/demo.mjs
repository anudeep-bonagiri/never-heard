// demo: the whole loop by clicks a stranger would make, with no key typed.
// Ask about parking with one button, say yes on the card and in the runtime's dialog, see
// the owner's count go up by one, add a one-line answer, ask again and get it, open the ledger.
// Run: BASE_URL=http://localhost:5173/ node checks/demo.mjs
import { BASE, launch, finish, openPage, text, waitText } from "./_page.mjs";

const ANSWER = "Free parking behind the shop, enter from Tanner Lane.";
const started = Date.now();
const browser = await launch();
let ok = false, line = "";
const fail = (expected, saw) => { throw new Error(`expected ${expected}; saw ${saw}`); };
try {
  const { page, model } = await openPage(browser);
  const count = async () => Number((/park[^:\n]*: (\d+) visitor/.exec(await text(page, "#owner-weeks")) || [0, 0])[1]);
  const main = page.getByRole("button", { name: /parking/i }).first();
  if (!(await main.isVisible().catch(() => false))) fail("one visible button that asks about parking", "none");
  const before = await count();

  await main.click();
  const card = await waitText(page, ".never-heard-card", /Topic: [^\n]*park/, 30000);
  if (!card) fail("a card with a park topic line after one click on the parking button, no key typed", `no card, ${model.sent} model requests, status "${await text(page, "#assistant-status")}"`);

  await page.locator(".never-heard-card .never-heard-yes").click();
  const dialog = page.locator("dialog[open]");
  await dialog.waitFor({ timeout: 5000 }).catch(() => fail("the runtime's own dialog before anything is sent", "no dialog"));
  const shown = await dialog.innerText();
  if (!/Topic: [^\n]*park/.test(shown)) fail("the runtime dialog to show the park line", JSON.stringify(shown.slice(0, 200)));
  await dialog.getByRole("button", { name: /confirm/i }).click();

  const after = await waitText(page, "#owner-weeks", new RegExp(`park[^:\\n]*: ${before + 1} visitor`), 8000);
  if (!after) fail(`the owner's count for park to go from ${before} to ${before + 1}`, `card "${await text(page, ".never-heard-card")}", owner pane "${await text(page, "#owner-weeks")}", storage "${await text(page, "#store-status")}"`);

  const item = page.locator("#owner-weeks li").filter({ hasText: /park/ }).first();
  await item.locator("input").fill(ANSWER);
  await item.getByRole("button", { name: /add answer/i }).click();
  await page.waitForTimeout(1500);
  const sentBefore = model.sent;
  await main.click();
  const reply = await waitText(page, "#agent-app", /Tanner/, 30000);
  if (!reply) fail("the same question to now get the owner's line (Tanner Lane) from the assistant", `${model.sent - sentBefore} new model requests and no such reply`);

  await page.getByRole("link", { name: /ledger/i }).first().click();
  const ledger = await waitText(page, "table", /park/, 8000);
  if (!ledger) fail("the public ledger to list a park row", "no such row");
  const rows = await page.locator("tbody tr").count();
  ok = true;
  line = `no key typed on ${BASE}: one click asked about parking, card and runtime dialog showed the park line, owner count ${before} to ${before + 1}, second ask answered with Tanner Lane, ledger lists ${rows} rows, ${Math.round((Date.now() - started) / 1000)} s`;
} catch (error) {
  line = error.message.split("\n")[0];
}
await browser.close();
finish(ok, line);
