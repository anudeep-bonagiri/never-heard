// The score of the miss check, on real answers. Run: npm run score
// Asks two sets of 20 questions through the real page, each in a fresh visit, on the model
// named in site/network.base.json. People wrote them, and a rule drew them:
//   checks/data/questions.json (scripts/draw-questions.mjs): subjects the shop never mentions. Writes docs/score.json.
//   checks/data/details.json (scripts/draw-details.mjs): details of subjects it does publish. Writes docs/score-details.json.
// Needs GEMINI_API_KEY.
//
// npm run score -- --loose asks the same 40 with the two "say exactly: I do not know" lines
// taken out of the agents' instructions, as on a site whose owner never thought to write them.
// Written down before the first loose run. It writes docs/score-loose.json. In that run a small
// proxy in this script passes the requests to Gemini, because /api/ask answers only the shop's
// own instructions.
// Next to it, the simpler rule: trust the model's own "I do not know".
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { startChrome } from "./chrome.mjs";
import { admits } from "../site/never-heard.js";
const at = (path) => new URL(`../${path}`, import.meta.url);
const json = async (path) => JSON.parse(await readFile(at(path), "utf8"));

try { process.loadEnvFile(at(".env.local").pathname); } catch {}
if (!process.env.GEMINI_API_KEY) { console.error("Set the GEMINI_API_KEY environment variable, then run this again."); process.exit(1); }
delete process.env.SUPABASE_URL; // rows stay in memory: a test never writes to the public ledger
process.env.ASK_PER_VISITOR = "500";
const LOOSE = process.argv.includes("--loose");
const { server: site } = await import("./dev.mjs");
const server = LOOSE ? createServer(loose) : site;
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}/`;
const model = (await json("site/network.base.json")).llm_config.model_name;
const SETS = [["checks/data/questions.json", "docs/score.json"], ["checks/data/details.json", "docs/score-details.json"]];
const chrome = await startChrome();

async function loose(req, res) {
  if (req.url.startsWith("/api/network")) {
    const network = await json("site/network.base.json");
    for (const tool of network.tools) if (tool.instructions) {
      const before = tool.instructions;
      tool.instructions = before.replace(/If the (facts|menu) (do|does) not cover the question, say exactly: I do not know\.( Do not guess and do not use general knowledge\.)?\n/, "");
      if (tool.instructions === before) throw new Error(`${tool.name} has no "I do not know" line to take out`);
    }
    return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(network));
  }
  if (req.url === "/api/ask/chat/completions") {
    let text = ""; for await (const chunk of req) text += chunk;
    const { messages, tools } = JSON.parse(text);
    const reply = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${process.env.GEMINI_API_KEY}` },
      body: JSON.stringify({ model, messages, ...(tools?.length ? { tools, tool_choice: "auto" } : {}), stream: true, temperature: 0, max_tokens: 400 }),
    });
    res.writeHead(reply.ok ? 200 : 502, { "content-type": reply.ok ? "text/event-stream; charset=utf-8" : "text/plain" });
    if (reply.ok) for await (const chunk of reply.body) res.write(chunk);
    return res.end();
  }
  return site.emit("request", req, res);
}

async function ask(row) {
  const page = await chrome.open(origin, "!!window.__neverHeard && /ready/i.test(document.querySelector('#assistant-status').textContent)", { fresh: true });
  const seen = await page(`new Promise((resolve) => {
    let answer = "";
    window.__engine.trace.addEventListener("event", (e) => {
      const ev = e.detail;
      if (ev.kind === "agent_result" && typeof ev.text === "string") answer = ev.text;
      if (ev.kind === "run" && ev.phase === "end") setTimeout(() => resolve({ answer, error: ev.error || "", card: document.querySelector(".never-heard-card")?.innerText || "", miss: window.__neverHeard.state.misses[0] || null, topics: window.__neverHeard.state.misses.map((m) => m.topic) }), 1000);
    });
    const input = document.querySelector("#ns-input");
    input.value = ${JSON.stringify(row.q)};
    document.querySelector("#ns-send").click();
    setTimeout(() => resolve({ answer, error: "no reply in 40 s", card: "", miss: null }), 40000);
  })`);
  await page.close();
  if (!seen.answer || seen.error) throw new Error(`"${row.q}": ${seen.error || "empty reply"}`);
  if (!!seen.miss !== /Topic:/.test(seen.card)) throw new Error(`"${row.q}": the card and the check disagree`);
  return { q: row.q, answerable: row.answerable, subject: row.subject, answer: seen.answer.trim(), miss: seen.miss?.kind || null, topic: seen.miss?.topic || null, topics: seen.topics, admitted: admits(seen.answer) };
}

const sets = await Promise.all(SETS.map(([path]) => json(path)));
const jobs = sets.flat(), done = new Array(jobs.length);
let next = 0, failed = "";
const worker = async () => { while (next < jobs.length && !failed) { const i = next++; try { done[i] = await ask(jobs[i]); } catch (error) { failed ||= error.message; } } };
await Promise.all([1, 2, 3, 4, 5].map(worker));
await chrome.close(); server.close();
if (failed) { console.error(`Stopped, nothing written. ${failed}`); process.exit(1); }

if (LOOSE) SETS.splice(0, 2, ["both sets, agents not told to say they do not know", "docs/score-loose.json"]);
if (LOOSE) sets.splice(0, 2, sets.flat());
const count = (list, test) => list.filter(test).length;
for (const [n, [path, out]] of SETS.entries()) {
  const from = sets.slice(0, n).flat().length, records = done.slice(from, from + sets[n].length);
  await writeFile(at(out), JSON.stringify({ model, date: new Date().toISOString().slice(0, 10), questions: path, records }, null, 2) + "\n");
  console.log(`\n${path}`);
  for (const r of records) console.log(`${r.answerable ? "answered    " : "not answered"}  ${(r.miss ? `MISS ${r.topics.join(", ")}` : "no miss").padEnd(26)} ${r.q}\n              ${r.answer.replace(/\s+/g, " ")}`);
  const gaps = records.filter((r) => !r.answerable), known = records.filter((r) => r.answerable);
  console.log(`${model}, ${records.length} questions people asked, one sample shop. A small test.`);
  console.log(`Never Heard:                       caught ${count(gaps, (r) => r.miss)} of ${gaps.length} gaps, ${count(known, (r) => r.miss)} false alarms in ${known.length}`);
  console.log(`Trust the model's "I do not know": caught ${count(gaps, (r) => r.admitted)} of ${gaps.length} gaps, ${count(known, (r) => r.admitted)} false alarms in ${known.length}`);
  console.log(`Named for the owner: ${count(gaps, (r) => r.miss && r.topic !== "other")} under a listed topic, ${count(gaps, (r) => r.topic === "other")} as "other". Without it the owner learns of 0.`);
}
