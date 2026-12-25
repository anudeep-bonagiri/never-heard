// numbers: the score of the miss check on 20 questions written by people, on real model answers.
// `npm run score` asks all 20 through the real page and writes docs/score.json:
//   { "model": "...", "date": "YYYY-MM-DD", "records": [{ "q", "answerable", "answer", "miss": null | "no_answer" | "not_in_site", "admitted": true | false }] }
// "admitted" is the simpler rule to compare against: the model itself said it did not know.
// This check counts the score again from the records, then asks 2 of the 20 again on the
// live page and compares. Small test: 20 questions, one sample shop.
// Run: BASE_URL=http://localhost:5173/ node checks/numbers.mjs
import { readFile } from "node:fs/promises";
import { launch, finish, openPage, needsKey, giveKey, ask, text } from "./_page.mjs";

const read = async (path) => { try { return JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), "utf8")); } catch { return null; } };
const questions = await read("checks/data/questions.json");
if (!Array.isArray(questions) || questions.length !== 20 || questions.filter((x) => x.answerable).length !== 10) {
  finish(false, `expected checks/data/questions.json with 20 questions written by people, 10 answerable and 10 not; saw ${questions ? `${questions.length} entries` : "no file"}`);
}
const score = await read("docs/score.json");
const records = score?.records || [];
const byQuestion = new Map(records.map((r) => [r.q, r]));
const matched = questions.filter((x) => { const r = byQuestion.get(x.q); return r && r.answerable === x.answerable && typeof r.answer === "string" && r.answer.trim(); });
if (matched.length !== 20) finish(false, `expected docs/score.json from \`npm run score\` with a real answer for each of the 20 questions; saw ${score ? `${matched.length} of 20` : "no file"}`);

const gaps = records.filter((r) => !r.answerable), known = records.filter((r) => r.answerable);
const caught = gaps.filter((r) => r.miss).length;
const alarms = known.filter((r) => r.miss).length;
const simpleCaught = gaps.filter((r) => r.admitted).length;
const simpleAlarms = known.filter((r) => r.admitted).length;

const pick = new Date().getUTCDate() % 10;
const again = [gaps[pick], known[pick]];
const browser = await launch();
const differ = [];
let stopped = "";
try {
  for (const record of again) {
    const { page, model, context } = await openPage(browser);
    if ((await needsKey(page)) && !(await giveKey(page))) { stopped = "the page asks for a key and OTARI_API_KEY is not set"; break; }
    const sent = await ask(page, model, record.q, 30000);
    if (!sent) { stopped = `no model request went out for "${record.q}"`; break; }
    const flagged = /Topic:/.test(await text(page, ".never-heard-card"));
    if (flagged !== !!record.miss) differ.push(`"${record.q}" recorded ${record.miss || "no miss"}, live ${flagged ? "miss" : "no miss"}`);
    await context.close();
  }
} catch (error) { stopped = error.message.split("\n")[0]; }
await browser.close();

const numbers = `20 questions on ${score.model} (${score.date}): caught ${caught} of 10 gaps and raised ${alarms} false alarms in 10. Simpler rule, model admits only: ${simpleCaught} of 10 and ${simpleAlarms} in 10. Owner learns of 0 of 10 gaps without it, ${caught} of 10 with it when the visitor says yes`;
if (stopped) finish(false, `${numbers}. Expected 2 live re-asks to run; saw ${stopped}`);
if (differ.length) finish(false, `${numbers}. Expected 2 live re-asks to agree with the records; saw ${differ.join("; ")}`);
finish(true, `${numbers}. 2 live re-asks agree. Small test: 20 questions, one sample shop.`);
