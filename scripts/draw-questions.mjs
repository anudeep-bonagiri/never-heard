// Draws the 20 test questions from a public set written by people, by a fixed rule, and
// writes checks/data/questions.json. Run once, before the first score.
// Source: DSTC9 Track 1, data_eval/test (Apache 2.0),
// https://github.com/alexa/alexa-with-dstc9-track1-dataset
// Rule: every restaurant question a person asked in the test set that is tied to one FAQ
// entry. The subject comes from that entry's title. Questions that name the restaurant or
// run past 20 words are left out, because the sample shop is another restaurant. Then one
// question per subject in turn, subjects in alphabetical order, questions within a subject
// in the order of their SHA-256, until there are 10 the shop's facts answer and 10 they do not.
// Second read, 2026-12-26, before any score: a reader who saw the facts and the questions but
// not the labels agreed with 19 of 20. The other one asks two things, so it is left out below
// and the next question in the same order takes its place.
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";

const BASE = "https://raw.githubusercontent.com/alexa/alexa-with-dstc9-track1-dataset/master/data_eval/";
const read = async (path) => { const r = await fetch(BASE + path); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); };
const [logs, labels, knowledge] = await Promise.all(["test/logs.json", "test/labels.json", "knowledge.json"].map(read));

// Subjects the sample shop's facts (site/shop-facts.js) answer, and subjects they do not.
const ANSWERED = { delivery: /deliver/i, "gluten-free": /gluten/i, hours: /what time do you (open|close)|opening hours|hours of operation/i, takeout: /take-?\s?(out|away)/i, vegan: /vegan/i, vegetarian: /veg[ea]t[ea]?rian/i };
const NOT_ANSWERED = { alcohol: /alcohol|byob|own bottle/i, atmosphere: /atmosphere|ambian?ce/i, dogs: /\b(dogs?|pets?)\b/i, "happy hour": /happy hour/i, "high chairs": /high ?chair/i, "live music": /live music/i, "outdoor seating": /outdoor/i, parking: /park/i, payment: /google pay|credit|payment|discover/i, reservations: /reserv/i, wheelchair: /wheelchair/i, wifi: /wi-?fi/i };

const TWO_THINGS = ["Yes, please book the table for me and let me know if they offer delivery as well."];

const groups = [new Map(), new Map()];
logs.forEach((turns, at) => {
  const label = labels[at];
  const source = label.target && label.knowledge[0];
  if (!source || source.domain !== "restaurant") return;
  const entity = knowledge.restaurant[source.entity_id];
  const title = entity.docs[source.doc_id].title;
  const q = turns.at(-1).text.trim();
  const named = entity.name.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 3 && !["restaurant", "house", "food", "cafe"].includes(word));
  if (TWO_THINGS.includes(q) || q.split(/\s+/).length > 20 || named.some((word) => q.toLowerCase().includes(word))) return;
  [ANSWERED, NOT_ANSWERED].forEach((table, side) => {
    const other = side ? ANSWERED : NOT_ANSWERED;
    const subject = Object.keys(table).find((name) => table[name].test(title));
    if (!subject || Object.values(other).some((test) => test.test(title))) return;
    const list = groups[side].get(subject) || [];
    if (!list.some((row) => row.q.toLowerCase() === q.toLowerCase())) list.push({ q, title, at });
    groups[side].set(subject, list);
  });
});
const order = (q) => createHash("sha256").update(q).digest("hex");
const draw = (map) => {
  const queues = [...map].sort((a, b) => a[0].localeCompare(b[0])).map(([subject, list]) => list.sort((a, b) => order(a.q).localeCompare(order(b.q))).map((row) => ({ subject, ...row })));
  const out = [];
  while (out.length < 10 && queues.some((queue) => queue.length)) for (const queue of queues) if (queue.length && out.length < 10) out.push(queue.shift());
  return out;
};
const questions = groups.flatMap((map, side) => draw(map).map((row) => ({ q: row.q, answerable: side === 0, subject: row.subject, source: `DSTC9 Track 1 test turn ${row.at}, FAQ "${row.title}"` })));
await writeFile(new URL("../checks/data/questions.json", import.meta.url), JSON.stringify(questions, null, 2) + "\n");
for (const row of questions) console.log(row.answerable ? "answered    " : "not answered", row.subject.padEnd(15), row.q);
