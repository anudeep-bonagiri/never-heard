// Core logic tests. Run: npm test
import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { corpusOf, detectMiss, keyTerms, lineFor, listed, parseLine, privateWords, publishedText, weekOf } from "../site/never-heard.js";

test("key terms drop filler words and keep hyphenated words whole", () => {
  assert.deepEqual(keyTerms("Do you have gluten-free options?"), ["gluten-free"]);
  assert.deepEqual(keyTerms("Can I bring my dog?"), ["bring", "dog"]);
  assert.deepEqual(keyTerms("Hi, thanks!"), []);
});

test("an admitted miss is caught and named by the missing words", () => {
  const corpus = corpusOf("Open Tuesday to Sunday, 12 pm to 9 pm.");
  assert.deepEqual(detectMiss({ question: "Do you have gluten-free options?", answer: "I do not know.", corpus }), { kind: "no_answer", topic: "gluten-free" });
});

test("a bluffed answer is caught when the site never mentions the subject", () => {
  const corpus = corpusOf("Open Tuesday to Sunday, 12 pm to 9 pm.");
  assert.deepEqual(detectMiss({ question: "Is there parking?", answer: "Yes, there is plenty of free parking out front.", corpus }), { kind: "not_in_site", topic: "parking" });
});

test("a grounded answer is not a miss", () => {
  const corpus = corpusOf("Open Tuesday to Sunday, 12 pm to 9 pm. Closed on Mondays.");
  assert.equal(detectMiss({ question: "What time do you close on Sunday?", answer: "We close at 9 pm.", corpus }), null);
  assert.equal(detectMiss({ question: "hello", answer: "Hi!", corpus }), null);
});

const SHOP = "Pickup or delivery. Delivery is free. Open Tuesday to Sunday, 12 pm to 9 pm. Phone 555-0188.";

test("a curly apostrophe is still an admitted miss", () => {
  const corpus = corpusOf(SHOP);
  assert.deepEqual(detectMiss({ question: "Do you have parking?", answer: "I don\u2019t know.", corpus }), { kind: "no_answer", topic: "parking" });
});

test("a sample question in the network file is not a published fact", () => {
  const network = JSON.stringify({ metadata: { sample_queries: ["Do you have parking?"] }, tools: [{ instructions: SHOP }] });
  const corpus = corpusOf(publishedText(network));
  assert.deepEqual(detectMiss({ question: "Do you have parking?", answer: "Yes, there is free parking behind the shop.", corpus }), { kind: "not_in_site", topic: "parking" });
  assert.equal(detectMiss({ question: "Do you deliver?", answer: "Yes, delivery is free.", corpus }), null);
});

test("other words for a published fact are not a miss, an unpublished subject is", () => {
  const corpus = corpusOf(SHOP);
  assert.equal(detectMiss({ question: "Do you do takeaway?", answer: "Yes, we offer pickup and delivery.", corpus }), null);
  assert.equal(detectMiss({ question: "When do you shut tonight?", answer: "We are open until 9 pm.", corpus }), null);
  assert.deepEqual(detectMiss({ question: "Is there parking?", answer: "Yes, free with any pickup or delivery.", corpus }), { kind: "not_in_site", topic: "parking" });
  assert.deepEqual(detectMiss({ question: "Is there parking?", answer: "Yes.", corpus }), { kind: "not_in_site", topic: "parking" });
});

test("a line reads back to the same topic and kind, and free text does not", () => {
  const miss = { kind: "no_answer", topic: "gluten-free" };
  assert.equal(lineFor(miss), "Topic: gluten-free. No answer found.");
  assert.deepEqual(parseLine(lineFor(miss)), miss);
  assert.equal(parseLine("Topic: my email is sam@example.com. No answer found."), null);
  assert.equal(parseLine("Do you have gluten-free options?"), null);
});

test("names, numbers and addresses never reach a topic", () => {
  const corpus = corpusOf("Margherita $12.00. Open Tuesday to Sunday.");
  const miss = detectMiss({ question: "Can Michael Okafor bring a dog? Call me on 555-0142.", answer: "Yes, dogs are welcome.", corpus });
  assert.deepEqual(miss, { kind: "not_in_site", topic: "dogs" });
  // A topic is a name from the list or "other", so a name has no way in, capitals or not.
  for (const question of ["Is Tomasz Wieczorek there?", "is tomasz wieczorek there?", "Mr. Okafor asked about a refund", "IS TOMASZ THERE"]) {
    for (const answer of ["Yes, he is.", "I do not know."]) {
      const found = detectMiss({ question, answer, corpus });
      assert.ok(!found || found.topic === "other" || listed(found.topic), question);
    }
  }
  assert.deepEqual(detectMiss({ question: "is tomasz wieczorek there?", answer: "I do not know.", corpus }), { kind: "no_answer", topic: "other" });
  assert.equal(detectMiss({ question: "Is there wifi?", answer: " ", corpus }), null, "an empty reply is not a miss");
  assert.deepEqual(keyTerms("my name is sam carter, is there wifi? Write to sam@example.com", corpus), ["name", "wifi", "writ"]);
  // A capital-letter word the site publishes is kept. One it does not publish is dropped.
  assert.ok(!privateWords("Is the Margherita vegan on Sunday?", corpus).size);
  assert.deepEqual(keyTerms("Is the Margherita vegan?", corpus), ["margherita", "vegan"]);
  assert.deepEqual(detectMiss({ question: "Is Dave in?", answer: "I do not know.", corpus }), { kind: "no_answer", topic: "other" });
  assert.equal(detectMiss({ question: "Is Dave in?", answer: "Yes.", corpus }), null);
  // The server refuses digits and more than three words, and stores any unlisted topic as "other".
  assert.equal(parseLine("Topic: call 5550142. No answer found."), null);
  assert.equal(parseLine("Topic: michael okafor lives at home. No answer found."), null);
  assert.deepEqual(parseLine("Topic: owner steals cards. No answer found."), { topic: "other", kind: "no_answer" });
  assert.deepEqual(parseLine("Topic: gift cards. No answer found."), { topic: "gift cards", kind: "no_answer" });
});

test("week is the ISO week", () => {
  assert.equal(weekOf(new Date("2026-12-23T12:00:00Z")), "2026-W52");
  assert.equal(weekOf(new Date("2027-01-03T12:00:00Z")), "2026-W53");
  assert.equal(weekOf(new Date("2027-01-04T12:00:00Z")), "2027-W01");
});

// The drop rule in docs/DECISIONS.md: on the organisers' pizza example the word check
// must catch at least 4 of 5 unanswerable questions and flag at most 1 of 5 answerable
// ones. The answer here is a confident bluff, so only the word check can catch it.
const PIZZA = new URL("../spike/vendor/agentic-web/examples/marrow_point_pizza_agentified/", import.meta.url);
test("word check on the organisers' pizza example", { skip: existsSync(PIZZA) ? false : "run `npm run spike` once to clone the organisers' repo" }, () => {
  const read = (name) => readFileSync(new URL(name, PIZZA), "utf8");
  const pageText = read("index.html").replace(/<script[\s\S]*?<\/script>|<[^>]+>/g, " ");
  const corpus = corpusOf(read("little_oven_pizza.network.json"), pageText, read("script.js"));
  const bluff = "Yes, of course. We would be happy to help with that.";
  const unanswerable = [
    "Do you have parking?",
    "Can I bring my dog?",
    "Do you sell gift cards?",
    "Is there wifi?",
    "Do you cater weddings?",
  ];
  const answerable = [
    "Which pizzas are vegan or gluten-free?",
    "What are your opening hours?",
    "What allergens are in the Pepperoni?",
    "Do you deliver?",
    "What is your phone number?",
  ];
  const caught = unanswerable.filter((q) => detectMiss({ question: q, answer: bluff, corpus }));
  const flagged = answerable.filter((q) => detectMiss({ question: q, answer: bluff, corpus }));
  console.log(`missed: ${JSON.stringify(unanswerable.filter((q) => !caught.includes(q)))}`);
  console.log(`pizza word check: caught ${caught.length} of 5 unanswerable, wrongly flagged ${flagged.length} of 5 answerable ${JSON.stringify(flagged)}`);
  assert.ok(caught.length >= 4, `caught only ${caught.length}`);
  assert.ok(flagged.length <= 1, `flagged ${flagged.length}`);
});
