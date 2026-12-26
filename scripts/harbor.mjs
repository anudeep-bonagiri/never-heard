// never-heard.js on a site it was not written for. Run: npm run harbor
// Copies the organisers' Harbor Tours example (spike/vendor, cloned by `npm run spike`)
// to a temp folder, adds site/never-heard.js and the README's lines to its site.js, and
// asks it two questions in headless Chrome on a real model. The example's own files in
// spike/vendor are not touched.
//
// The site's facts are on two pages, so the attach line passes both. The gap is the first
// subject in TOPICS that the site never mentions (wifi). The script checks that against the
// site's own files first.
//
// Two things here are test tools, not part of the drop-in: the example's router is
// pointed at a small Gemini proxy in this script (the example expects a visitor's Otari
// key), and reports go to api/report.js with rows in memory. Needs GEMINI_API_KEY.
import { createServer } from "node:http";
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { startChrome } from "./chrome.mjs";

const at = (path) => new URL(`../${path}`, import.meta.url).pathname;
try { process.loadEnvFile(at(".env.local")); } catch {}
if (!process.env.GEMINI_API_KEY) { console.error("Set the GEMINI_API_KEY environment variable, then run this again."); process.exit(1); }
delete process.env.SUPABASE_URL; // rows stay in memory: a test never writes to the public ledger
const EXAMPLE = at("spike/vendor/agentic-web/examples/harbor_tours_agentified");
if (!existsSync(EXAMPLE)) { console.error("The organisers' repo is not here yet. Run `npm run spike -- --no-key` once, then this again."); process.exit(1); }

const dir = await mkdtemp(join(tmpdir(), "never-heard-harbor-"));
await cp(EXAMPLE, dir, { recursive: true });
await cp(at("site/never-heard.js"), join(dir, "never-heard.js"));

// The README's lines. boot() is already in the example, so two lines are added.
const BOOT = /(const booted = await boot\("#agent-app", \{[^}]*\}\);)/;
const ATTACH = `window.__neverHeard = attach(booted, { endpoint: "/api/report", facts: async () => document.querySelector("main").innerText + (await (await fetch("policies.html")).text()).replace(/<[^>]+>/g, " ") });`;
let siteJs = await readFile(join(dir, "site.js"), "utf8");
if (!BOOT.test(siteJs)) { console.error("The example's site.js no longer has the boot() call this script looks for."); process.exit(1); }
siteJs = `import { attach } from "./never-heard.js";\n` + siteJs.replace(BOOT, `$1\n      ${ATTACH}\n      window.__trace = booted.trace; // for this script only`);
await writeFile(join(dir, "site.js"), siteJs);

// Test tool: the site pays, through the proxy below.
const manifest = JSON.parse(await readFile(join(dir, "agent-manifest.json"), "utf8"));
manifest.llm_router = { ...manifest.llm_router, base_url: "./model", publisher_funded: true };
await writeFile(join(dir, "agent-manifest.json"), JSON.stringify(manifest, null, 2));
const model = JSON.parse(await readFile(at("site/network.base.json"), "utf8")).llm_config.model_name;

const report = (await import("../api/report.js")).default;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml" };
let reports = 0, modelCalls = 0;
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    if (url.pathname === "/api/report") { if (req.method === "POST") reports += 1; return await report(req, res); }
    if (url.pathname === "/model/chat/completions" && req.method === "POST") {
      let text = ""; for await (const chunk of req) text += chunk;
      const body = JSON.parse(text);
      modelCalls += 1;
      const reply = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", {
        method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${process.env.GEMINI_API_KEY}` },
        body: JSON.stringify({ model, messages: body.messages, ...(body.tools?.length ? { tools: body.tools, tool_choice: "auto" } : {}), stream: true, temperature: 0, max_tokens: 600 }),
      });
      res.writeHead(reply.ok ? 200 : 502, { "content-type": reply.ok ? "text/event-stream; charset=utf-8" : "text/plain" });
      if (reply.body) for await (const chunk of reply.body) res.write(chunk);
      return res.end();
    }
    const rel = normalize(url.pathname.endsWith("/") ? url.pathname + "index.html" : url.pathname);
    const file = join(dir, rel);
    if (!file.startsWith(dir)) { res.writeHead(403).end(); return; }
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream", "cache-control": "no-store" }).end(await readFile(file));
  } catch (error) {
    if (!res.headersSent) res.writeHead(error.code === "ENOENT" ? 404 : 500).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;
const chrome = await startChrome();
const flat = (text) => String(text || "").replace(/\s+/g, " ").trim();
let failed = 0;
const line = (ok, what, saw) => { if (!ok) failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${what}\n      ${flat(saw).slice(0, 420)}`); };

const ask = (page, question) => page(`new Promise((resolve) => {
  let answer = "";
  const seen = (e) => {
    const ev = e.detail;
    if (ev.kind === "agent_result" && typeof ev.text === "string") answer = ev.text;
    if (ev.kind === "run" && ev.phase === "end") { window.__trace.removeEventListener("event", seen); setTimeout(() => resolve({ answer: answer || ev.answerPreview || "", error: ev.error || "", card: document.querySelector(".never-heard-card")?.innerText || "" }), 1000); }
  };
  window.__trace.addEventListener("event", seen);
  document.querySelector("#ns-input").value = ${JSON.stringify(question)};
  document.querySelector("#ns-send").click();
  setTimeout(() => resolve({ answer, error: "no reply in 60 s", card: "" }), 60000);
})`);
const click = (label) => `(() => { const b = [...document.querySelectorAll("dialog button, .never-heard-card button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)}); if (!b) return false; b.click(); return true; })()`;
const wait = async (page, expression) => { for (let i = 0; i < 80; i++) { const v = await page(expression); if (v) return v; await new Promise((r) => setTimeout(r, 100)); } return ""; };

try {
  const commit = (await readFile(at("spike/vendor/agentic-web/.git/HEAD"), "utf8").catch(() => "")).trim();
  console.log(`Organisers' Harbor Tours example (${commit.startsWith("ref:") ? "spike/vendor/agentic-web" : commit.slice(0, 7)}), model ${model}, at ${origin}`);
  const page = await chrome.open(`${origin}/`, "!!window.__neverHeard && !!window.__trace");
  line(await page(`[...document.querySelectorAll("script")].length > 0 && !document.querySelector(".never-heard-card")`), "The example boots with never-heard.js attached, and no card shows before a question", await page(`document.querySelector("#assistant-status").textContent`));

  const files = (await Promise.all((await readdir(dir, { recursive: true })).filter((f) => /\.(html|js|json)$/.test(f) && !/^(runtime|tests)\/|never-heard/.test(f)).map((f) => readFile(join(dir, f), "utf8")))).join("\n");
  line(/dog/i.test(files) && !/wi-?fi|internet/i.test(files), "The site's own files cover dogs and never mention wifi", `dog: ${(files.match(/dog/gi) || []).length} times, wifi or internet: ${(files.match(/wi-?fi|internet/gi) || []).length}`);

  const known = await ask(page, "Which trips welcome dogs?");
  line(!known.error && known.answer && !known.card, "A question the site answers: no card", `answer: "${known.answer}" ${known.error}`);

  const gap = await ask(page, "Is there wifi on the boat?");
  line(!gap.error && /Topic: wifi\./.test(gap.card), "A question the site does not answer: the card names the topic", `answer: "${gap.answer}" ${gap.error} card: "${gap.card}"`);

  await page(click("Review and send"));
  const dialog = await wait(page, `document.querySelector("dialog[open]")?.innerText || ""`);
  line(dialog.includes("never_heard_report") && dialog.includes("irreversible") && dialog.includes("Topic: wifi.") && dialog.includes(origin), "The runtime's own dialog shows the address and the exact line", dialog);
  line(reports === 0, "Nothing is sent while the dialog is open", `POSTs to /api/report: ${reports}`);
  await page(click("Confirm actions"));
  const after = await wait(page, `(document.querySelector(".never-heard-card")?.innerText || "").match(/Sent .*|Not sent.*/)?.[0] || ""`);
  line(/^Sent 1 line/.test(after) && reports === 1, "Confirm sends one report", `card: "${after}" POSTs to /api/report: ${reports}`);
  console.log(`${failed ? "HARBOR FAIL" : "HARBOR PASS"}: ${modelCalls} model calls. Added to the example: never-heard.js, one import line and one attach line in site.js. Test tools: the model proxy and in-memory rows.`);
} catch (error) {
  failed += 1;
  console.error(`HARBOR FAIL: ${error.message}`);
} finally {
  await chrome.close(); server.close();
  await rm(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
