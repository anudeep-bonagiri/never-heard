// The score of the miss check, on real answers. Run: npm run score
// Asks the 20 questions in checks/data/questions.json (written by people, see
// scripts/draw-questions.mjs) through the real page, each in a fresh visit, on the model
// named in site/network.base.json. Needs GEMINI_API_KEY. Writes docs/score.json.
// Next to it, the simpler rule: trust the model's own "I do not know".
import { readFile, writeFile } from "node:fs/promises";
import { startChrome } from "./chrome.mjs";
import { admits } from "../site/never-heard.js";
const at = (path) => new URL(`../${path}`, import.meta.url);
const json = async (path) => JSON.parse(await readFile(at(path), "utf8"));

try { process.loadEnvFile(at(".env.local").pathname); } catch {}
if (!process.env.GEMINI_API_KEY) { console.error("Set the GEMINI_API_KEY environment variable, then run this again."); process.exit(1); }
delete process.env.SUPABASE_URL; // rows stay in memory: a test never writes to the public ledger
process.env.ASK_PER_VISITOR = "500";
const { server } = await import("./dev.mjs");
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}/`;
const model = (await json("site/network.base.json")).llm_config.model_name;
const questions = await json("checks/data/questions.json");
const chrome = await startChrome();

async function ask(row) {
  const page = await chrome.open(origin, "!!window.__neverHeard && /ready/i.test(document.querySelector('#assistant-status').textContent)", { fresh: true });
  const seen = await page(`new Promise((resolve) => {
    let answer = "";
    window.__engine.trace.addEventListener("event", (e) => {
      const ev = e.detail;
      if (ev.kind === "agent_result" && typeof ev.text === "string") answer = ev.text;
      if (ev.kind === "run" && ev.phase === "end") setTimeout(() => resolve({ answer, error: ev.error || "", card: document.querySelector(".never-heard-card")?.innerText || "", miss: window.__neverHeard.state.misses[0] || null }), 1000);
    });
    const input = document.querySelector("#ns-input");
    input.value = ${JSON.stringify(row.q)};
    document.querySelector("#ns-send").click();
    setTimeout(() => resolve({ answer, error: "no reply in 40 s", card: "", miss: null }), 40000);
  })`);
  await page.close();
  if (!seen.answer || seen.error) throw new Error(`"${row.q}": ${seen.error || "empty reply"}`);
  if (!!seen.miss !== /Topic:/.test(seen.card)) throw new Error(`"${row.q}": the card and the check disagree`);
  return { q: row.q, answerable: row.answerable, subject: row.subject, answer: seen.answer.trim(), miss: seen.miss?.kind || null, topic: seen.miss?.topic || null, admitted: admits(seen.answer) };
}

const records = new Array(questions.length);
let next = 0, failed = "";
const worker = async () => { while (next < questions.length && !failed) { const i = next++; try { records[i] = await ask(questions[i]); } catch (error) { failed ||= error.message; } } };
await Promise.all([worker(), worker(), worker(), worker()]);
await chrome.close(); server.close();
if (failed) { console.error(`Stopped, nothing written. ${failed}`); process.exit(1); }

await writeFile(at("docs/score.json"), JSON.stringify({ model, date: new Date().toISOString().slice(0, 10), questions: "checks/data/questions.json", records }, null, 2) + "\n");
for (const r of records) console.log(`${r.answerable ? "answered    " : "not answered"}  ${(r.miss ? `MISS ${r.topic}` : "no miss").padEnd(20)} ${r.q}\n              ${r.answer.replace(/\s+/g, " ")}`);
const gaps = records.filter((r) => !r.answerable), known = records.filter((r) => r.answerable);
const count = (list, test) => list.filter(test).length;
const caught = count(gaps, (r) => r.miss);
console.log(`\n${model}, ${records.length} questions people asked about restaurants, one sample shop. A small test.`);
console.log(`Never Heard:                       caught ${caught} of ${gaps.length} gaps, ${count(known, (r) => r.miss)} false alarms in ${known.length}`);
console.log(`Trust the model's "I do not know": caught ${count(gaps, (r) => r.admitted)} of ${gaps.length} gaps, ${count(known, (r) => r.admitted)} false alarms in ${known.length}`);
console.log(`The owner learns of 0 of ${gaps.length} gaps without it, and of ${caught} with it when the visitor says yes. ${count(gaps, (r) => r.miss && r.topic !== "other")} of them under a listed topic, ${count(gaps, (r) => r.topic === "other")} as "other".`);
