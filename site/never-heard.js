// never-heard.js: one file a conforming agent site adds to its page so its owner learns what
// the agent could not answer. The server side is one small route (api/report.js) and a table. Page code spots the miss. No model call, no transcript.
//
//   import { attach } from "./never-heard.js";
//   const booted = await boot("#agent-app", {...});   // the reference runtime
//   attach(booted, { endpoint: "/api/report" });
//
// What Never Heard itself sends (the visitor's question still goes to the AI model that answers it): only the topic lines the visitor saw and kept, and only after
// the runtime's own confirmation for an irreversible action.

const STOP = new Set(("a an the and or but if then so of to in on at by for from with about into over as is are was were be been am do does did " +
  "have has had having can could will would shall should may might must i me my we our us you your it its they them their this that these those " +
  "there here what which who whom when where why how any some no not yes also just only very much many more most please thanks thank hi hello hey " +
  "get got give take make made need needs want wants like know tell say ask show find see look use offer offers sell sells option options thing things " +
  "available possible way kind type sort one two shop store site place time today tomorrow now ever still let lets am pm ok okay").split(" "));

const ADMITS = /\b(i (do not|don't|dont) know|i (am|'m) not sure|i (do not|don't) have (that |this |any |the |enough )?(information|info|details|data)|(no|not any) information (on|about)|i (cannot|can't|could not|couldn't) (find|answer|tell|say|confirm)|unable to (find|answer|confirm)|(do|does) not (mention|cover|say|list|specify|state|name)|(don't|doesn't) (mention|cover|say|list|specify|state|name)|(is|are|was|were|has|have)(n't| not) (been )?(specified|stated|mentioned|listed|covered|provided|published|given)|not (mentioned|listed|covered|specified|something i (know|have)))/i;

/** True when the answer says it did not know. A curly apostrophe counts as a straight one. */
export function admits(answer) {
  return ADMITS.test(String(answer).replace(/[‘’ʼ]/g, "'"));
}

function rawWords(text) {
  return String(text).toLowerCase().replace(/[’']/g, "").match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) || [];
}

/** Lower-case words, with hyphenated words kept whole and plain endings removed. */
export function terms(text) {
  return rawWords(text).map(stem);
}

function stem(word) {
  if (word.includes("-")) return word.split("-").map(stem).join("-");
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith("ies")) return word.slice(0, -3) + "y";
  if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2);
  if (word.length > 4 && word.endsWith("es") && /(s|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) word = word.slice(0, -1);
  // "close" and "closed" meet at "clos".
  if (word.length > 4 && word.endsWith("e")) return word.slice(0, -1);
  return word;
}

const NAME_CUE = /\b(?:my name is|my names|name is|call me|this is|ask for)\s+((?:[a-z'’-]+\s*){1,2})/gi;

/**
 * Words that may name or locate a person. They never go into a topic.
 * Any word with a digit in it, any email or web address, a capital-letter word that does
 * not start a sentence and is not in the site's own text, and the one or two words after "my name is" or "call me".
 * A question typed all in capitals or in title case gives no such signal, so the rule
 * is skipped there. A name typed in small letters with no cue is not caught: the card
 * shows every line before anything is sent, and each line has a Remove button.
 */
export function privateWords(question, corpus) {
  const text = String(question);
  const found = new Set();
  const add = (chunk) => { for (const word of rawWords(chunk)) { found.add(word); for (const part of word.split("-")) found.add(part); } };
  for (const hit of text.match(/\S+@\S+|\b(?:https?:\/\/|www\.)\S+/gi) || []) add(hit);
  for (const word of rawWords(text)) if (/\d/.test(word)) found.add(word);
  for (const hit of text.matchAll(NAME_CUE)) for (const word of rawWords(hit[1])) { if (STOP.has(word)) break; add(word); }
  const inner = [];
  for (const sentence of text.split(/[.!?]+\s+|\n+/)) inner.push(...(sentence.match(/[A-Za-z][A-Za-z'’-]*/g) || []).slice(1));
  const capital = inner.filter((word) => /^[A-Z]/.test(word) && word !== "I" && !/^I['’]/.test(word));
  // A capital-letter word the site itself publishes, such as a dish or a weekday, is not private.
  if (capital.length * 2 <= inner.length) for (const word of capital) if (!corpus || !rawWords(word).every((w) => covered(stem(w), corpus))) add(word);
  return found;
}

/** The words of a question that carry its subject. Private words are left out. */
export function keyTerms(question, corpus) {
  const seen = new Set();
  const hidden = privateWords(question, corpus);
  for (const raw of rawWords(question)) {
    // "Christmas" has a capital letter and is not a name.
    if (raw.length < 3 || (hidden.has(raw) && TOPIC_OF.get(stem(raw)) !== "holiday hours")) continue;
    if (raw.split("-").every((part) => STOP.has(part))) continue;
    seen.add(stem(raw));
  }
  return [...seen];
}

/** A set of every word in the site's published text, built once. */
export function corpusOf(...texts) {
  const set = new Set();
  for (const text of texts) {
    for (const term of terms(text)) {
      set.add(term);
      // "gluten-free" in the text also answers "gluten free" and "gluten".
      if (term.includes("-")) { for (const part of term.split("-")) set.add(part); set.add(term.replace(/-/g, "")); }
    }
  }
  return set;
}

function covered(term, corpus) {
  if (corpus.has(term) || corpus.has(term.replace(/-/g, ""))) return true;
  // "deliver" is covered by "delivery": one word starts the other, five letters or more.
  if (term.length >= 5) for (const word of corpus) if (word.length >= 5 && (word.startsWith(term) || term.startsWith(word))) return true;
  return term.includes("-") && term.split("-").every((part) => corpus.has(part) || STOP.has(part));
}

/**
 * Every topic a line can name. Left: the name the visitor and the owner see. Right: the
 * question words that lead to it. The card and the site's function both read this list,
 * so no other word can reach the owner or the ledger. A subject that is not here is
 * counted as "other". To hear about a new subject, add a line.
 */
export const TOPICS = {
  parking: "parking park garage car",
  dogs: "dog pet puppy",
  wifi: "wifi wi-fi internet",
  "gift cards": "gift voucher",
  catering: "cater catering wedding party event",
  "gluten-free": "gluten gluten-free celiac coeliac",
  vegan: "vegan plant-based",
  vegetarian: "vegetarian veggie",
  allergens: "allergen allergy allergic nut peanut dairy lactose",
  ingredients: "ingredient dough homemade pork beef chicken",
  halal: "halal",
  kosher: "kosher",
  delivery: "delivery deliver shipping ship courier",
  "delivery area": "radius mile postcode",
  "waiting time": "wait minute",
  "minimum order": "minimum",
  "online ordering": "online app",
  "custom orders": "custom customise customize topping",
  pickup: "pickup pick-up collect collection takeaway takeout",
  hours: "hours open opening close closing",
  "holiday hours": "holiday christmas xmas easter thanksgiving",
  location: "address location direction map",
  contact: "contact phone telephone email",
  prices: "price cost fee charge cheap expensive",
  payment: "payment cash card contactless invoice",
  refunds: "refund return exchange",
  booking: "booking book reserve reservation appointment table",
  seating: "seating seat outdoor patio terrace",
  accessibility: "accessibility accessible wheelchair ramp step-free",
  toilets: "toilet restroom bathroom",
  children: "children child kid baby highchair",
  menu: "menu dish special",
  portions: "portion slice",
  drinks: "drink beer wine alcohol coffee",
  discounts: "discount coupon deal student",
  jobs: "job hiring vacancy career",
  sizes: "size large small",
  orders: "order tracking",
  stock: "stock",
  repairs: "repair warranty",
  smoking: "smoking smoke vape",
};
const OTHER = "other";
const TOPIC_OF = new Map();
for (const [name, words] of Object.entries(TOPICS)) for (const word of words.split(" ")) TOPIC_OF.set(stem(word), name);

/** True for a name in TOPICS. "other" is not one: it is where everything else goes. */
export function listed(topic) {
  return Object.hasOwn(TOPICS, topic);
}

/** The listed topic for the first subject word that has one, or null. */
export function topicOf(list) {
  for (const term of list) {
    const hit = TOPIC_OF.get(term) || term.split("-").map((part) => TOPIC_OF.get(part)).find(Boolean);
    if (hit) return hit;
  }
  return null;
}

/**
 * Details that take more than one word to see. A site can publish "Delivery is free" and
 * still say nothing about how long it takes. Only the topic's name ever leaves the page.
 */
const PHRASES = [
  ["waiting time", /\bhow (?:long|fast|quick|quickly|soon)\b.*\b(?:deliver\w*|orders?|food|ready|arrive|wait|take)\b/],
  ["delivery area", /\bdeliver(?:y|ies|ing)? (?:out )?to (?!(?:me|us|you|homes?|customers|the door|my (?:house|home|place|door))\b)|\bhow far\b.*\bdeliver|\bdeliver\w*\b.*\b(?:area|zone|distance|zip)\b/],
  ["holiday hours", /\bnew year(?:'?s)?\b/],
  ["online ordering", /\border\w*\b.*\b(?:website|internet)\b/],
  ["custom orders", /\bhalf (?:and|&|n) half\b|\bextra (?:cheese|sauce)\b|\b(?:make|build|create|design) (?:my|your|our) own\b/],
  ["discounts", /\bhappy hours?\b/],
  ["payment", /\bpay (?:by|with|using|in)\b|\b(?:apple|google) ?pay\b/],
];

// An allergen the site does not name is a gap, whatever else it says about allergens and
// however sure the answer sounds. This is the one miss that can hurt somebody. Gluten has a
// topic of its own.
const ALLERGEN = /\b(?:nuts?|peanuts?|almonds?|walnuts?|cashews?|pistachios?|hazelnuts?|pecans?|sesame|eggs?|soya?|shellfish|shrimps?|prawns?|crab|lobster|mussels?|fish|mustard|celery|lupin|sul(?:ph|f)ites?|wheat|milk)\b/g;
const ALLERGY_CUE = /\b(?:allerg\w*|intoleran\w*|safe\w*|contain\w*|traces?|react\w*|free|in (?:it|them|the|any|your))\b/;

// Whether the site publishes anything under a listed topic: one of its words, or its whole
// name. "takeaway" is not in the text, but "pickup" is.
function published(topic, corpus) {
  return TOPICS[topic].split(" ").some((word) => covered(stem(word), corpus)) || topic.split(" ").every((word) => covered(stem(word), corpus));
}

/** The listed topics a question asks about and the site says nothing about, in the order found. */
function unpublished(question, missing, corpus) {
  const text = String(question).toLowerCase().replace(/[\u2018\u2019\u02BC]/g, "'");
  const found = new Set();
  if (ALLERGY_CUE.test(text) && (text.match(ALLERGEN) || []).some((word) => !covered(stem(word), corpus))) found.add("allergens");
  for (const [topic, asks] of PHRASES) if (asks.test(text) && !published(topic, corpus)) found.add(topic);
  for (const term of missing) { const topic = topicOf([term]); if (topic && !published(topic, corpus)) found.add(topic); }
  return [...found];
}

/**
 * True when the answer stands on the site's own words although the question used others:
 * "When do you shut?" "We close at 9 pm." More than half of the answer's words are published.
 */
function backed(answer, corpus) {
  const words = [...new Set(rawWords(answer).filter((raw) => (raw.length > 2 || /\d/.test(raw)) && !raw.split("-").every((part) => STOP.has(part))).map(stem))];
  return words.filter((word) => covered(word, corpus)).length * 2 > words.length;
}

/**
 * Decide what one answer missed. Three rules, in this order:
 * 1. The agent said it did not know: no_answer.
 * 2. It answered, and the question asks about a listed topic, a detail or an allergen the
 *    site says nothing about: not_in_site, however good the answer sounds.
 * 3. It answered, half or more of the question's subject words appear nowhere in the site's
 *    published text, and the answer's own words do not either: not_in_site.
 * An empty answer is a failed run, not a miss.
 * Returns a list of {kind, topic}, one per topic. A topic is a name from TOPICS, or "other".
 */
export function detectMisses({ question, answer, corpus }) {
  if (!String(answer ?? "").trim()) return [];
  const keys = keyTerms(question, corpus);
  const missing = keys.filter((term) => !covered(term, corpus));
  const gaps = unpublished(question, missing, corpus);
  const all = (kind, topics) => topics.map((topic) => ({ kind, topic }));
  if (admits(answer)) {
    if (gaps.length) return all("no_answer", gaps);
    // Every subject word was private: count it, name nothing. No subject at all: not a miss.
    if (!keys.length) return privateWords(question, corpus).size ? all("no_answer", [OTHER]) : [];
    return all("no_answer", [topicOf(missing) || topicOf(keys) || OTHER]);
  }
  if (gaps.length) return all("not_in_site", gaps);
  if (keys.length && missing.length * 2 >= keys.length && !backed(answer, corpus)) return all("not_in_site", [topicOf(missing) || OTHER]);
  return [];
}

/** The first miss, or null. */
export function detectMiss(input) {
  return detectMisses(input)[0] || null;
}

export const KIND_TEXT = { no_answer: "No answer found.", not_in_site: "Not in the site's published facts." };

export function lineFor(miss) {
  return `Topic: ${miss.topic}. ${KIND_TEXT[miss.kind]}`;
}

/**
 * Read a line back into {topic, kind}, or null when it is not in the card's form. The
 * server uses this. A topic that is not in TOPICS comes back as "other", whatever was posted.
 */
export function parseLine(line) {
  const hit = /^Topic: ([a-z][a-z-]*(?: [a-z][a-z-]*){0,2})\. (No answer found\.|Not in the site's published facts\.)$/.exec(String(line));
  if (!hit || hit[1].length > 40) return null;
  return { topic: listed(hit[1]) ? hit[1] : OTHER, kind: hit[2] === KIND_TEXT.no_answer ? "no_answer" : "not_in_site" };
}

/** The owner's lines that count today: the newest one per topic. A removed one has no line. */
export function currentAnswers(rows) {
  const last = new Map();
  for (const row of rows) if (row.kind === "answer") { last.delete(row.topic); if (row.line) last.set(row.topic, row); }
  return [...last.values()];
}

/** ISO week, such as 2026-W52. */
export function weekOf(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** The network file without its sample questions and model name. A question is not a fact. */
export function publishedText(networkText) {
  try {
    const network = JSON.parse(networkText);
    delete network.llm_config;
    if (network.metadata) delete network.metadata.sample_queries;
    return JSON.stringify(network);
  } catch { return networkText; }
}

// The most lines one report can carry. The card, the action and the server hold to it.
export const MAX_LINES = 8;

/**
 * Wire Never Heard to a booted reference runtime.
 * booted: what the runtime's boot() returned ({engine, trace, actions}).
 * options.endpoint: same-origin URL that receives the lines. options.mount: where the
 * card goes. options.facts: () => string, everything the agent is given to answer from, such
 * as what the site's read action returns. Without it, the published network file is read.
 * options.pageText: () => string, more visible facts to add to the network file.
 */
export function attach(booted, options = {}) {
  const { engine, trace } = booted;
  const endpoint = new URL(options.endpoint || "/api/report", location.href);
  if (endpoint.origin !== location.origin) throw new Error("Never Heard only reports to the site's own origin.");
  const mount = options.mount || document.body;
  const state = { misses: [], asked: false, question: "", answer: "", corpus: null };

  const ref = booted.actions.register({
    name: "never_heard_report",
    description: `Send these topic lines to this site's own address ${endpoint.pathname}, so the owner can add the missing answer. Only the words you see here are sent. It cannot be taken back once sent.`,
    effect: "irreversible",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["lines"],
      properties: { lines: { type: "array", minItems: 1, maxItems: MAX_LINES, items: { type: "string", maxLength: 90 },
        description: `One line per missing subject, each exactly in the form "Topic: parking. ${KIND_TEXT.no_answer}" with a topic from this list: ${Object.keys(TOPICS).join(", ")}, other.` } },
    },
    execute: async (args) => {
      // No cookies and no referrer: the body is the lines and nothing else.
      const response = await fetch(endpoint, { method: "POST", credentials: "omit", referrerPolicy: "no-referrer", headers: { "content-type": "application/json" }, body: JSON.stringify({ lines: args.lines }) });
      const result = await response.json().catch(() => ({}));
      if (result.ok) window.dispatchEvent(new CustomEvent("never-heard:sent", { detail: { lines: args.lines } }));
      return { httpStatus: response.status, ...result };
    },
  });

  async function corpus() {
    // The facts the site says its agent answers from.
    if (options.facts) return corpusOf(await options.facts());
    // Or the published network text, fetched as any caller would, plus the page's visible text.
    const top = engine.top;
    const url = new URL(top.manifest.networks[0].hocon, top.base.replace(/\/?$/, "/"));
    const networkText = await fetch(url, { credentials: "omit" }).then((r) => r.text());
    const pageText = options.pageText ? options.pageText() : "";
    return corpusOf(publishedText(networkText), pageText);
  }

  async function check(question, answer) {
    state.corpus = state.corpus || await corpus();
    const misses = detectMisses({ question, answer, corpus: state.corpus });
    if (!misses.length) return null;
    // One line per topic, however often it is asked and whichever kind came first.
    if (state.asked) return misses[0];
    for (const miss of misses) if (state.misses.length < MAX_LINES && !state.misses.some((m) => m.topic === miss.topic)) state.misses.push(miss);
    showCard();
    return misses[0];
  }

  // The runtime's trace gives page code each question and each answer. Nothing is kept
  // after the check: only the topic words stay, in this tab's memory.
  trace.addEventListener("event", (event) => {
    const ev = event.detail;
    if (ev.kind === "run" && ev.phase === "start") { state.question = ev.input || ""; state.answer = ""; }
    if (ev.kind === "agent_result" && typeof ev.text === "string") state.answer = ev.text;
    if (ev.kind === "run" && ev.phase === "end" && ev.status !== "error") {
      const question = state.question, answer = state.answer || ev.answerPreview || "";
      state.question = ""; state.answer = "";
      check(question, answer).catch((error) => console.error("Never Heard check failed", error));
    }
  });

  let card = null;
  function showCard() {
    if (card) { renderLines(); return; }
    card = document.createElement("section");
    card.className = "never-heard-card";
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", "Tell the owner what was missing");
    mount.append(card);
    renderLines();
    // The card can land above or below the screen, on a phone most of all. Bring it into view.
    const box = card.getBoundingClientRect();
    if (box.top < 0 || box.bottom > innerHeight) card.scrollIntoView({ block: box.height > innerHeight ? "start" : "nearest" });
  }

  function renderLines(problem = "") {
    card.replaceChildren();
    const title = document.createElement("h3");
    title.textContent = "The assistant could not help with this. Tell the owner?";
    const where = document.createElement("p");
    where.textContent = `Only the lines below go to ${endpoint.origin}${endpoint.pathname}. Your question already went to the AI model that answered it. The full question and reply are not sent to the owner. Say yes or no, and this page will not ask again until you reload it.`;
    const list = document.createElement("ul");
    for (const miss of state.misses) {
      const item = document.createElement("li");
      const text = document.createElement("span");
      text.textContent = lineFor(miss);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", `Remove line: ${lineFor(miss)}`);
      remove.addEventListener("click", () => {
        state.misses = state.misses.filter((m) => m !== miss);
        if (state.misses.length) renderLines(); else finish("Nothing was sent.");
      });
      item.append(text, remove);
      list.append(item);
    }
    const yes = document.createElement("button");
    yes.type = "button";
    yes.className = "never-heard-yes";
    yes.textContent = "Review and send";
    yes.addEventListener("click", send);
    const no = document.createElement("button");
    no.type = "button";
    no.textContent = "No, send nothing";
    no.addEventListener("click", () => finish("Nothing was sent."));
    const note = document.createElement("p");
    note.setAttribute("role", "status");
    note.textContent = problem;
    card.append(title, where, list, yes, no, ...(problem ? [note] : []));
  }

  function finish(message) {
    state.asked = true;
    state.misses = [];
    card.replaceChildren();
    const note = document.createElement("p");
    note.textContent = message;
    card.append(note);
  }

  async function send() {
    const lines = state.misses.map(lineFor);
    let receipts = null, problem = "";
    try {
      // The runtime validates the lines and shows its own confirmation with the
      // destination and the exact payload. A "no" there returns null and sends nothing.
      const plan = engine.actions.prepare({ kind: "action", action: ref, arguments: { lines } });
      receipts = await engine.actions.execute(plan, engine.onActionConfirm, crypto.randomUUID());
      const result = receipts?.[0]?.result;
      if (receipts?.[0]?.status === "succeeded" && result?.ok) { finish(`Sent ${result.stored} line${result.stored === 1 ? "" : "s"}. Thank you.`); return; }
      if (receipts) problem = result?.reason || receipts[0]?.error || "The site did not accept the lines.";
    } catch (error) { problem = error.message; }
    // Cancelled there, or it failed: the lines stay on the card, to change, try again or drop.
    renderLines(problem ? `Not sent. ${problem} Your lines are still here.` : "Nothing was sent. Your lines are still here.");
    window.dispatchEvent(new CustomEvent("never-heard:back"));
  }

  return { ref, check, state };
}
