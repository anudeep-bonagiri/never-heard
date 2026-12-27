// Spike: proves what Never Heard rests on, against the organisers' real browser runtime.
// Run: npm run spike            (every check; exits 1 if OTARI_API_KEY is missing)
//      npm run spike -- --no-key (only the checks that need no key; exits 0 if they pass)
// It serves spike/page with the runtime from the organisers' repo, opens it in headless
// Chrome, and prints what it saw. No values are simulated. The one MOCK step is the
// runtime's own built-in mock model and is labelled as such.
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, normalize, extname } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const VENDOR = join(HERE, "vendor", "agentic-web");
const RUNTIME = join(VENDOR, "skills", "agentify-website", "runtime");
const PAGE = join(HERE, "page");
const REPO = "https://github.com/cognizant-ai-labs/agentic-web";
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
if (!existsSync(CHROME)) { console.error(`Google Chrome was not found at ${CHROME}. Set CHROME_PATH to your Chrome or Chromium binary and run this again.`); process.exit(1); }
const NO_KEY_MODE = process.argv.includes("--no-key");
const KEY = process.env.OTARI_API_KEY || "";
const QUESTION = "Do you have gluten-free options?";
const LINES = ["Topic: gluten-free. No answer found.", "Week: 2026-W52."];
const results = [];
const say = (ok, name, detail) => { results.push({ ok, name }); console.log(`${ok === true ? "PASS" : ok === false ? "FAIL" : "NOTE"}  ${name}\n      ${detail}`); };

if (!existsSync(RUNTIME)) {
  console.log(`Cloning ${REPO} ...`);
  execFileSync("git", ["clone", "--depth", "1", REPO, VENDOR], { stdio: "inherit" });
}
const commit = execFileSync("git", ["-C", VENDOR, "log", "-1", "--format=%h %cs"]).toString().trim();
console.log(`Organisers' repo at ${commit}. Conformance script present: ${existsSync(join(VENDOR, "conformance", "check_site.mjs"))}`);

// The network is built on each request, to show the runtime takes a dynamic endpoint.
let networkHits = 0;
const network = () => ({
  metadata: { description: "Spike shop assistant", served_at: new Date().toISOString() },
  llm_config: { model_name: "alibaba/qwen3.8-flash" },
  tools: [{
    name: "shop_assistant",
    function: { description: "Answers questions about the shop." },
    instructions: "You answer for a small shop. The only fact you have: Open Tuesday to Sunday, 12 pm to 9 pm. If the visitor asks anything else, say exactly: I do not know.",
    tools: [],
  }],
});
const manifest = (mock) => ({
  brand: "Spike",
  networks: [{ name: "spike_shop", front_man: "shop_assistant", hocon: "./api/network", description: "Spike" }],
  llm_router: mock
    ? { base_url: "browser://mock", mock: true, byok_router: "https://api.otari.ai/api/v1" }
    : { base_url: "https://api.otari.ai/api/v1", mock: false, byok_router: "https://api.otari.ai/api/v1" },
  allowed_peers: [],
  peer_policy: { mode: "closed", deny_origins: [] },
  deployment: { mode: "static" },
});
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".css": "text/css" };
const posts = [];
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  // /real/... and /mock/... are the same page with a different manifest.
  const m = url.pathname.match(/^\/(real|mock)(\/.*)$/);
  if (!m) { res.writeHead(404).end(); return; }
  const [, mode, path] = m;
  if (req.method === "POST" && path === "/never-heard-test") {
    let body = ""; for await (const chunk of req) body += chunk;
    posts.push(body);
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true, stored: JSON.parse(body).lines.length }));
    return;
  }
  if (path === "/agent-manifest.json") { res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(manifest(mode === "mock"))); return; }
  if (path === "/api/network") { networkHits++; res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(network())); return; }
  const rel = normalize(path === "/" ? "/index.html" : path);
  const file = rel.startsWith("/runtime/") ? join(RUNTIME, rel.slice("/runtime/".length)) : join(PAGE, rel);
  if (!file.startsWith(RUNTIME) && !file.startsWith(PAGE)) { res.writeHead(403).end(); return; }
  let data;
  try { data = await readFile(file); } catch { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" }).end(data);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;

// Headless Chrome over the DevTools protocol, with Node's own WebSocket. No packages.
const profile = await mkdtemp(join(tmpdir(), "never-heard-spike-"));
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--use-mock-keychain", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl = await new Promise((resolve, reject) => {
  let err = "";
  chrome.stderr.on("data", (d) => { err += d; const hit = err.match(/DevTools listening on (ws:\/\/\S+)/); if (hit) resolve(hit[1]); });
  chrome.on("exit", () => reject(new Error("Chrome did not start: " + err.slice(0, 300))));
  setTimeout(() => reject(new Error("Chrome did not start in 20 s")), 20000);
});
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r));
let seq = 0; const waiting = new Map();
ws.addEventListener("message", (e) => { const msg = JSON.parse(e.data); const w = waiting.get(msg.id); if (w) { waiting.delete(msg.id); msg.error ? w.reject(new Error(msg.error.message)) : w.resolve(msg.result); } });
const cdp = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
async function openPage(path) {
  const { targetId } = await cdp("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
  await cdp("Page.enable", {}, sessionId);
  // The key reaches the page in memory only. It is never printed or written to disk.
  if (KEY) await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `window.__SPIKE_KEY = ${JSON.stringify(KEY)};` }, sessionId);
  await cdp("Page.navigate", { url: origin + path }, sessionId);
  const run = async (expression) => {
    const out = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (out.exceptionDetails) throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text);
    return out.result.value;
  };
  for (let i = 0; i < 100 && !(await run("!!window.__spike")); i++) await new Promise((r) => setTimeout(r, 100));
  if (!(await run("!!window.__spike"))) throw new Error("The runtime did not boot on " + path);
  return run;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let exitCode = 0;
try {
  const started = Date.now();
  const page = await openPage("/real/");
  say(true, "Runtime boots on a blank page from a dynamic network endpoint", `network served ${networkHits} time(s) from /api/network, built per request. Boot took ${Date.now() - started} ms.`);

  const catalog = await page("JSON.stringify(__spike.booted.engine.actions.catalog({base: __spike.booted.engine.top.base, network: 'spike_shop'}).map(a => [a.name, a.effect]))");
  say(catalog.includes('"irreversible"'), "Page script registers a site action marked irreversible", `runtime catalog: ${catalog}`);

  const text = await page("JSON.stringify(__spike.booted.engine.top.network.config ?? null).slice(0, 4000)");
  const networkText = text !== "null" ? text : await page("fetch(new URL(__spike.booted.engine.top.manifest.networks[0].hocon, __spike.booted.engine.top.base + '/')).then(r => r.text())");
  say(networkText.includes("Open Tuesday to Sunday"), "Page code can read the loaded network text", `${networkText.length} characters, contains the opening hours line: ${networkText.includes("Open Tuesday to Sunday")}`);

  // Decline first: nothing may leave.
  await page(`void (window.__r1 = __spike.trigger(${JSON.stringify(LINES)}))`);
  await sleep(300);
  const dialog1 = await page("document.querySelector('dialog')?.innerText || ''");
  const before = posts.length;
  const shows = dialog1.includes(origin) && LINES.every((l) => dialog1.includes(l));
  say(shows, "The runtime's own dialog shows the destination and both lines", JSON.stringify(dialog1.replace(/\s+/g, " ").slice(0, 420)));
  say(before === 0, "No request before the visitor answers", `POSTs received by the server while the dialog was open: ${before}`);
  const removable = await page("document.querySelectorAll('dialog input, dialog [type=checkbox]').length");
  const buttons = await page("JSON.stringify([...document.querySelectorAll('dialog button')].map(b => b.textContent))");
  say(null, "Can the visitor remove single lines in the runtime dialog?", `No. Dialog controls: ${buttons}, inputs: ${removable}. Line removal must live on the Never Heard card.`);
  await page("[...document.querySelectorAll('dialog button')].find(b => b.textContent === 'Cancel').click()");
  const declined = await page("window.__r1.then(r => JSON.stringify(r))");
  await sleep(200);
  say(declined === "null" && posts.length === 0, "Cancel sends nothing", `runtime returned ${declined}; POSTs: ${posts.length}`);

  // Then confirm: exactly one request with exactly the lines shown.
  await page(`void (window.__r2 = __spike.trigger(${JSON.stringify(LINES)}))`);
  await sleep(300);
  await page("[...document.querySelectorAll('dialog button')].find(b => b.textContent === 'Confirm actions').click()");
  const receipt = await page("window.__r2.then(r => JSON.stringify(r))");
  say(posts.length === 1 && posts[0] === JSON.stringify({ lines: LINES }), "Confirm sends one request with exactly the lines shown", `POSTs: ${posts.length}; body: ${posts[0]}; receipt status: ${JSON.parse(receipt)[0].status}`);

  // A payload the schema refuses never reaches the dialog.
  const refused = await page("(async () => { try { await __spike.trigger([1]); return 'ran'; } catch (e) { return e.message; } })()");
  say(refused !== "ran" && posts.length === 1, "The runtime refuses a payload outside the schema", `error: ${refused}`);

  // Without a key the runtime must stop the model call. Page code still sees the question.
  if (!KEY) {
    const noKey = await page(`(async () => { try { await __spike.booted.engine.runTurn(${JSON.stringify(QUESTION)}); return 'ran'; } catch (e) { return e.message; } })()`);
    const sawQuestion = await page(`__spike.seen.some(e => e.kind === 'run' && e.phase === 'start' && e.input === ${JSON.stringify(QUESTION)})`);
    say(noKey !== "ran" && sawQuestion, "With no key the runtime stops, and page code still sees the question", `runtime said: ${noKey.slice(0, 160)}`);
  }

  // The event path for answers, on the runtime's built-in mock model. Not a real answer.
  const mock = await openPage("/mock/");
  await mock(`__spike.booted.engine.runTurn(${JSON.stringify(QUESTION)}).then(r => r.text)`);
  const events = JSON.parse(await mock("JSON.stringify(__spike.seen.filter(e => e.kind === 'run' || e.kind === 'agent_result').map(e => ({kind: e.kind, phase: e.phase, input: e.input, text: e.text, answerPreview: e.answerPreview})))"));
  const q = events.find((e) => e.kind === "run" && e.phase === "start");
  const a = events.find((e) => e.kind === "agent_result");
  say(q?.input === QUESTION && typeof a?.text === "string", "Trace events give page code the question and the answer text (MOCK MODEL: the runtime's built-in mock, event path only)", `question: ${JSON.stringify(q?.input)}; answer event text: ${JSON.stringify(a?.text)}`);

  // Otari from a browser: a real preflight from this page's origin. Needs no key.
  const cors = await page("fetch('https://api.otari.ai/api/v1/models').then(async r => r.status + ' ' + (await r.text()).slice(0, 80).replace(/\\s+/g, ' '), e => 'BLOCKED: ' + e.message)");
  say(!cors.startsWith("BLOCKED"), "Hosted Otari answers a fetch from the browser (CORS)", `GET https://api.otari.ai/api/v1/models from ${origin} -> ${cors}`);

  if (KEY) {
    const t0 = Date.now();
    const answer = await page(`(async () => { try { return (await __spike.booted.engine.runTurn(${JSON.stringify(QUESTION)})).text; } catch (e) { return 'ERROR: ' + e.message; } })()`);
    const real = JSON.parse(await page("JSON.stringify(__spike.seen.filter(e => e.kind === 'agent_result').map(e => e.text))"));
    say(!answer.startsWith("ERROR") && real.includes(answer), "A real model answer reaches page code through the trace", `${Date.now() - t0} ms; answer: ${JSON.stringify(answer.slice(0, 200))}`);
  } else {
    say(NO_KEY_MODE ? null : false, "A real model answer reaches page code", "NOT RUN. OTARI_API_KEY is missing. Set the OTARI_API_KEY environment variable and run `npm run spike` again.");
  }
  if (results.some((r) => r.ok === false)) exitCode = 1;
} catch (error) {
  console.log(`FAIL  spike stopped: ${error.message}`);
  exitCode = 1;
} finally {
  ws.close(); chrome.kill(); server.close();
  await sleep(300); await rm(profile, { recursive: true, force: true }).catch(() => {});
}
const passed = results.filter((r) => r.ok === true).length;
console.log(`\n${passed} passed, ${results.filter((r) => r.ok === false).length} failed, ${results.filter((r) => r.ok === null).length} notes.${NO_KEY_MODE ? " Ran without a key on purpose: the real model step is not proven." : ""}`);
process.exit(exitCode);
