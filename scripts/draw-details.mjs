// Draws the second test set: details of what a pizza shop does publish, in the words of
// people who ordered pizza. Writes checks/data/details.json. Run once, after the rules in
// site/never-heard.js were committed and before the first score.
// Source: Taskmaster-1, the pizza-ordering dialogues (Google, CC BY 4.0),
// https://github.com/google-research-datasets/Taskmaster/tree/master/TM-1-2019
// Rule: every question a customer asked in those dialogues that stands on its own: 4 to 14
// words, starts like a question, points at nothing said before ("that", "it", "those"), and
// names no shop. I chose the subjects below. The rule picks the questions: one per subject in
// turn, subjects in alphabetical order, questions within a subject in the order of their
// SHA-256, until there are 10 the shop's facts answer and 10 they do not.
// Second read, 2026-12-26, before any score: a separate reader, a language model that saw the
// facts and 89 of the candidates but no labels, agreed with 19 of the 20 drawn. The other one
// ("Can i have no mushrooms please?") asks for a change to a pizza, so that subject is out.
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";

const BASE = "https://raw.githubusercontent.com/google-research-datasets/Taskmaster/master/TM-1-2019/";
const read = async (path) => { const r = await fetch(BASE + path); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); };
const dialogues = (await Promise.all(["woz-dialogs.json", "self-dialogs.json"].map(read))).flat().filter((d) => d.instruction_id.startsWith("pizza-ordering"));

// Subjects the sample shop's facts (site/shop-facts.js) answer, and details they do not.
const ANSWERED = { delivery: /^(do|can|will|does|is|are)\b.*\bdeliver(y|s|ing)?\?$/i, "gluten-free": /gluten/i, hours: /\bopen\b.*(monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(what time|when|how late).*(open|close)/i, price: /how much (is|are|does|do|for).*(pepperoni|veggie|margherita|cheese pizza)|what are (your|the|their) prices/i, size: /what sizes|how big|how many inches/i, vegetarian: /veg[ea]t[ea]?rian|vegan/i };
const NOT_ANSWERED = { crust: /\b(thin|thick|stuffed|pan|deep dish|hand[- ]tossed)\b.*crust|crust.*\b(options|types|kinds|choices)/i, deals: /\b(deals?|coupons?|discounts?|specials?|promotions?)\b/i, dessert: /dessert|cookie|brownie|cinnamon/i, drinks: /\b(drinks?|sodas?|coke|beer)\b/i, "extra toppings": /extra (cheese|toppings?|sauce)/i, "half and half": /\bhalf\b.*\bhalf\b/i, payment: /\b(credit|cash|cards?|pay)\b/i, slices: /slices?\b/i, "waiting time": /how (long|soon|quickly)/i, wings: /\bwings\b/i };

const asked = new Map();
for (const dialogue of dialogues) for (const turn of dialogue.utterances) {
  if (turn.speaker !== "USER") continue;
  for (const hit of turn.text.match(/[^.?!]+\?/g) || []) {
    const q = hit.trim().replace(/\s+/g, " "), words = q.split(" ");
    if (words.length < 4 || words.length > 14) continue;
    if (!/^(do|does|is|are|can|could|how|what|when|which|will|would)\b/i.test(q)) continue;
    if (/\b(that|that's|those|it|it's|this|these|them|one|ones|again|both|he|she|assistant|total|else|other|another|also|too|check|tell|ask|remember|repeat|see if|make sure|order (a|me|two|three|some)|get (me|us))\b/i.test(q)) continue;
    if (words.slice(1).some((word) => /^[A-Z]/.test(word) && !/^(I|I'm|I'd|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/.test(word))) continue;
    if (!asked.has(q.toLowerCase())) asked.set(q.toLowerCase(), { q, at: `${dialogue.conversation_id} turn ${turn.index}` });
  }
}
const order = (q) => createHash("sha256").update(q).digest("hex");
const draw = (table, others) => {
  const queues = Object.keys(table).sort().map((subject) => [...asked.values()]
    .filter(({ q }) => table[subject].test(q) && !Object.values(others).some((test) => test.test(q)) && Object.keys(table).filter((name) => table[name].test(q)).length === 1)
    .sort((a, b) => order(a.q).localeCompare(order(b.q))).map((row) => ({ subject, ...row })));
  if (process.argv.includes("--pool")) for (const queue of queues) console.log(queue[0]?.subject, queue.length, queue.slice(0, 6).map((row) => row.q));
  const out = [];
  while (out.length < 10 && queues.some((queue) => queue.length)) for (const queue of queues) if (queue.length && out.length < 10) out.push(queue.shift());
  return out;
};
const questions = [...draw(ANSWERED, NOT_ANSWERED).map((row) => [row, true]), ...draw(NOT_ANSWERED, ANSWERED).map((row) => [row, false])]
  .map(([row, answerable]) => ({ q: row.q, answerable, subject: row.subject, source: `Taskmaster-1, ${row.at}` }));
if (!process.argv.includes("--pool")) await writeFile(new URL("../checks/data/details.json", import.meta.url), JSON.stringify(questions, null, 2) + "\n");
console.log(asked.size, "questions stand on their own");
for (const row of questions) console.log(row.answerable ? "answered    " : "not answered", row.subject.padEnd(15), row.q);
