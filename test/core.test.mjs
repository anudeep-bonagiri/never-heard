// Core logic tests. Run: npm test
import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { factsText } from "../site/shop-facts.js";
import { corpusOf, currentAnswers, detectMiss, detectMisses, keyTerms, lineFor, listed, parseLine, privateWords, publishedText, weekOf } from "../site/never-heard.js";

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

// The sample shop's own facts, as the page gives them to the check.
const FACTS = corpusOf(factsText());
const topics = (question, answer) => detectMisses({ question, answer, corpus: FACTS }).map((miss) => miss.topic);

test("an allergen the shop does not name is always a gap, however sure the answer", () => {
  for (const question of ["Is the Margherita safe for someone with a peanut allergy?", "My son has a nut allergy, which pizza is safe for him?", "Does the Pepperoni contain egg?", "Is anything sesame free?"]) {
    assert.deepEqual(detectMisses({ question, answer: "Yes, the Margherita is safe, its listed allergens are only wheat and milk.", corpus: FACTS }), [{ kind: "not_in_site", topic: "allergens" }], question);
  }
  assert.deepEqual(topics("Does the Margherita contain milk?", "Yes, it lists wheat and milk."), []);
  const told = corpusOf(factsText(), "allergens: We use no nuts or peanuts.");
  assert.deepEqual(detectMisses({ question: "Is the Margherita ok with a peanut allergy?", answer: "The shop uses no nuts or peanuts.", corpus: told }), [], "the owner's line fills the gap");
});

test("a detail of a published subject is a gap of its own", () => {
  const bluff = "Yes, we are open 12 pm to 9 pm, and delivery is free.";
  assert.deepEqual(topics("How long does delivery take?", bluff), ["waiting time"]);
  assert.deepEqual(topics("Do you deliver to Harbour Road?", bluff), ["delivery area"]);
  assert.deepEqual(topics("Are you open on Christmas Day?", bluff), ["holiday hours"]);
  assert.deepEqual(topics("Are you open on New Year's Day?", bluff), ["holiday hours"]);
  assert.deepEqual(topics("Can I order online?", "You can order for pickup or delivery, and delivery is free."), ["online ordering"]);
  assert.deepEqual(topics("Is there a minimum order for delivery?", "I do not know."), ["minimum order"]);
  assert.deepEqual(topics("Do they offer a happy hour?", "I do not know."), ["discounts"]);
  const told = corpusOf(factsText(), "delivery area: All of Marrow Point.");
  assert.deepEqual(detectMisses({ question: "Do you deliver to Harbour Road?", answer: "We deliver to all of Marrow Point.", corpus: told }), []);
});

test("questions the shop's facts answer are not flagged", () => {
  for (const [question, answer] of [["Do you deliver to my house?", "Yes, delivery is free."], ["What is your phone number?", "It is 555-0188."], ["How much is the Pepperoni?", "It is $14.00."], ["Are you open on Mondays?", "No, we are closed on Mondays."], ["Does the Roasted Veg include cheese?", "No, it does not include cheese."], ["How big are the pizzas?", "All pizzas are 12 inches."]]) assert.deepEqual(topics(question, answer), [], question);
});

test("a question about two subjects gives a line for each", () => {
  assert.deepEqual(topics("Do you cater weddings, and is the meat halal?", "I do not know."), ["catering", "halal"]);
});

test("more ways to say the site does not have it", () => {
  for (const answer of ["The parking isn't specified.", "Parking isn\u2019t mentioned on the site.", "That is not stated.", "It has not been listed.", "I do not have information about parking."]) assert.deepEqual(detectMisses({ question: "Do you have parking?", answer, corpus: FACTS }), [{ kind: "no_answer", topic: "parking" }], answer);
});

test("the owner's newest line for a topic counts, and a removed one does not", () => {
  const row = (topic, line) => ({ kind: "answer", topic, line });
  const lines = (rows) => currentAnswers(rows).map((r) => `${r.topic}: ${r.line}`);
  assert.deepEqual(lines([row("parking", "Free."), row("wifi", "Yes."), { kind: "no_answer", topic: "parking", line: null }, row("parking", "There is none.")]), ["wifi: Yes.", "parking: There is none."]);
  assert.deepEqual(lines([row("parking", "Free."), row("parking", null)]), []);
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

test("a right answer from another page of the site is a miss only when that page was left out", () => {
  // The organisers' Harbor Tours example: the car park is on policies.html, not on the home page.
  const home = "Harbor Tours. Boat trips from Fish Quay. Dogs on a lead are welcome on the Harbor and Lighthouse Loop.";
  const policies = "There's no parking on Fish Quay. The pay car park on Harbor Road is a five-minute walk from the hut.";
  const asked = { question: "Do you have parking at the quay?", answer: "Yes, there is a pay car park on Harbor Road, which is a five-minute walk from the ticket hut." };
  assert.equal(detectMiss({ ...asked, corpus: corpusOf(home, policies) }), null);
  assert.deepEqual(detectMiss({ ...asked, corpus: corpusOf(home) }), { kind: "not_in_site", topic: "parking" });
});
