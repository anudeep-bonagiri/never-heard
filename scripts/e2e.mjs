// End-to-end check of the demo screen in headless Chrome, on the in-memory dev store.
// Run: npm run e2e. No model is called: the miss is fed through the test hook
// window.__neverHeard.check(question, answer), the same function the trace listener
// calls. Everything after that (card, runtime dialog, request, owner list, network) is real.
import assert from "node:assert/strict";
import { startChrome } from "./chrome.mjs";
delete process.env.SUPABASE_URL;
process.env.OWNER_TOKEN = "e2e-owner-token";
const { server } = await import("./dev.mjs");
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = await startChrome();
const open = (path, ready) => chrome.open(origin + path, ready);
const rows = async () => (await (await fetch(origin + "/api/rows")).json()).rows;
const click = (text, scope = "document") => `[...${scope}.querySelectorAll('button')].find(b => b.textContent === ${JSON.stringify(text)}).click()`;
let failed = false;
try {
  const page = await open("/", "!!window.__neverHeard");
  console.log("status:", await page("document.querySelector('#assistant-status').textContent"));
  console.log("store :", await page("document.querySelector('#store-status').textContent"));
  assert.equal(await page("__neverHeard.check('Which pizzas are vegan?', 'Roasted Veg is vegan.')"), null);
  assert.deepEqual(await page("__neverHeard.check('Do you have parking?', 'I do not know.')"), { kind: "no_answer", topic: "parking" });
  assert.deepEqual(await page("__neverHeard.check('Can I bring my dog?', 'Yes, dogs are welcome.')"), { kind: "not_in_site", topic: "dogs" });
  const card = () => page("document.querySelector('.never-heard-card').innerText");
  console.log("card  :", JSON.stringify(await card()));
  await page("document.querySelector('[aria-label=\"Remove line: Topic: dogs. Not in the site\\'s published facts.\"]').click()");
  assert.ok(!(await card()).includes("dogs"));
  await page(click("Review and send"));
  await sleep(300);
  const dialog = await page("document.querySelector('dialog').innerText");
  console.log("runtime dialog:", JSON.stringify(dialog.replace(/\s+/g, " ")));
  assert.ok(dialog.includes(origin) && dialog.includes("Topic: parking. No answer found.") && !dialog.includes("dog"));
  assert.equal((await rows()).length, 0, "nothing stored before the visitor confirms");
  // Cancel there sends nothing and keeps the lines, so the visitor can think again.
  await page(click("Cancel", "document.querySelector('dialog')"));
  await sleep(300);
  assert.equal((await rows()).length, 0);
  assert.match(await card(), /Topic: parking\. No answer found\.[\s\S]*Nothing was sent\. Your lines are still here\./);
  // Nine topics: the card holds the eight a report can carry.
  await page("(async () => { for (const q of ['wifi', 'halal food', 'kosher food', 'catering', 'jobs', 'toilets', 'smoking', 'refunds']) await __neverHeard.check('Do you have ' + q + '?', 'I do not know.'); })()");
  assert.equal(await page("document.querySelectorAll('.never-heard-card li').length"), 8);
  for (let i = 0; i < 7; i++) await page("document.querySelector('.never-heard-card li:last-child button').click()");
  await page(click("Review and send"));
  await sleep(300);
  await page(click("Confirm actions", "document.querySelector('dialog')"));
  await sleep(500);
  assert.deepEqual((await rows()).map((r) => [r.topic, r.kind, r.line]), [["parking", "no_answer", null]]);
  console.log("card after:", JSON.stringify(await card()));
  console.log("owner :", JSON.stringify(await page("document.querySelector('#owner-weeks').innerText")));
  assert.match(await page("document.querySelector('#owner-weeks').innerText"), /parking: 1 visitor report \(/);
  const addAnswer = (line) => page(`(() => { const f = document.querySelector('#owner-weeks form'); f.querySelector('input').value = ${JSON.stringify(line)}; f.requestSubmit(); })()`);
  const published = async () => (await fetch(origin + "/api/network")).text();
  // No owner token: the answer stays in this tab. Nothing reaches the shared network or the ledger.
  await addAnswer("Free parking behind the shop on Ropewalk.");
  await sleep(800);
  assert.ok(!(await published()).includes("Free parking"), "a visitor's answer stays out of the published network");
  assert.equal((await rows()).length, 1, "a visitor's answer stays out of the ledger");
  assert.match(await page("document.querySelector('#owner-weeks').innerText"), /in this tab only: Free parking behind the shop on Ropewalk\./);
  assert.match(await page("(() => { const net = window.__engine.top.network; return net.getAgentSpec(net.findFrontMan()).instructions; })()"), /About parking: Free parking behind the shop on Ropewalk\./, "this tab's assistant gets the line");
  assert.equal(await page("__neverHeard.check('Do you have parking?', 'Yes. Free parking behind the shop on Ropewalk.')"), null, "the same question is no longer a miss in this tab");
  // With the owner's token the answer is shared.
  await page(`sessionStorage.setItem('never-heard-owner-token', ${JSON.stringify(process.env.OWNER_TOKEN)})`);
  await addAnswer("Enter the car park from Tanner Lane.");
  await sleep(800);
  assert.ok((await published()).includes("About parking: Enter the car park from Tanner Lane."));
  // A second line corrects the first, here and in the published network. Remove takes it down.
  await addAnswer("There is no parking.");
  await sleep(800);
  assert.ok((await published()).includes("There is no parking.") && !(await published()).includes("Tanner Lane"));
  assert.equal(await page("[...document.querySelectorAll('.jar.added')].length"), 1, "one jar per topic");
  await page("document.querySelector('.take-down').click()");
  await sleep(800);
  assert.ok(!(await published()).includes("There is no parking."));
  await addAnswer("Enter the car park from Tanner Lane.");
  await sleep(800);
  console.log("owner after answer:", JSON.stringify(await page("document.querySelector('#owner-weeks').innerText")));
  const ledger = await open("/ledger.html", "document.querySelectorAll('#ledger-rows tr').length > 0");
  console.log("ledger:", JSON.stringify(await ledger("document.querySelector('main').innerText")));
  assert.equal(await ledger("document.querySelectorAll('#ledger-rows tr').length"), 5, "the ledger keeps every change");
  console.log("E2E PASS");
} catch (error) {
  failed = true;
  console.log("E2E FAIL:", error.message);
} finally {
  await chrome.close(); server.close();
}
process.exit(failed ? 1 : 0);
