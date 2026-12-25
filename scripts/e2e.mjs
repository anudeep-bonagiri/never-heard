// End-to-end check of the demo screen in headless Chrome, on the in-memory dev store.
// Run: npm run e2e. No model is called: the miss is fed through the test hook
// window.__neverHeard.check(question, answer), the same function the trace listener
// calls. Everything after that (card, runtime dialog, request, owner list, network) is real.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
delete process.env.SUPABASE_URL;
process.env.OWNER_TOKEN = "e2e-owner-token";
const { server } = await import("./dev.mjs");
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
if (!existsSync(CHROME)) { console.error(`Google Chrome was not found at ${CHROME}. Set CHROME_PATH to your Chrome or Chromium binary and run this again.`); process.exit(1); }
const profile = await mkdtemp(join(tmpdir(), "never-heard-e2e-"));
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl = await new Promise((resolve, reject) => {
  let err = "";
  chrome.stderr.on("data", (d) => { err += d; const hit = err.match(/DevTools listening on (ws:\/\/\S+)/); if (hit) resolve(hit[1]); });
  setTimeout(() => reject(new Error("Chrome did not start in 20 s")), 20000);
});
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r));
let seq = 0; const waiting = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); const w = waiting.get(m.id); if (w) { waiting.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); } });
const cdp = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(path, ready) {
  const { targetId } = await cdp("Target.createTarget", { url: origin + path });
  const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
  const run = async (expression) => {
    const out = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (out.exceptionDetails) throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text);
    return out.result.value;
  };
  for (let i = 0; i < 100; i++) { try { if (await run(ready)) return run; } catch {} await sleep(100); }
  throw new Error(`${path} was not ready`);
}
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
  console.log("owner after answer:", JSON.stringify(await page("document.querySelector('#owner-weeks').innerText")));
  const ledger = await open("/ledger.html", "document.querySelectorAll('#ledger-rows tr').length > 0");
  console.log("ledger:", JSON.stringify(await ledger("document.querySelector('main').innerText")));
  assert.equal(await ledger("document.querySelectorAll('#ledger-rows tr').length"), 2);
  console.log("E2E PASS");
} catch (error) {
  failed = true;
  console.log("E2E FAIL:", error.message);
} finally {
  ws.close(); chrome.kill(); server.close(); await sleep(300);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
process.exit(failed ? 1 : 0);
