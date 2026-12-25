// API tests on the in-memory store. Run: npm test
import assert from "node:assert/strict";
import test from "node:test";
import { Readable } from "node:stream";
delete process.env.SUPABASE_URL;
delete process.env.VERCEL;
delete process.env.OWNER_TOKEN;
const { clearMemory } = await import("../api/_store.js");
const { clearLimits } = await import("../api/_http.js");
const report = (await import("../api/report.js")).default;
const rows = (await import("../api/rows.js")).default;
const answer = (await import("../api/answer.js")).default;
const network = (await import("../api/network.js")).default;

async function call(handler, method, body, headers = {}) {
  const req = Readable.from(body === undefined ? [] : [JSON.stringify(body)]);
  req.method = method; req.headers = headers;
  let status = 0, text = "";
  const res = { writeHead(code) { status = code; return res; }, end(data) { text = data; } };
  await handler(req, res);
  return { status, body: JSON.parse(text) };
}

test("a report stores topic, kind and week, and nothing else", async () => {
  clearMemory();
  const sent = await call(report, "POST", { lines: ["Topic: gluten-free. No answer found."], question: "secret text", visitor: "x" });
  assert.deepEqual(sent, { status: 200, body: { ok: true, stored: 1 } });
  const ledger = await call(rows, "GET");
  assert.equal(ledger.body.store, "memory");
  assert.equal(ledger.body.rows.length, 1);
  assert.deepEqual(Object.keys(ledger.body.rows[0]).sort(), ["id", "kind", "line", "topic", "week"]);
  assert.equal(ledger.body.rows[0].topic, "gluten-free");
  assert.equal(ledger.body.rows[0].line, null);
  assert.match(ledger.body.rows[0].week, /^\d{4}-W\d{2}$/);
});

test("free text is refused and stores nothing", async () => {
  clearMemory();
  for (const lines of [["Do you have gluten-free options?"], ["Topic: gluten-free. No answer found.", "my phone is 555 0100"], [], "x"]) {
    assert.equal((await call(report, "POST", { lines })).status, 400);
  }
  assert.equal((await call(rows, "GET")).body.rows.length, 0);
});

test("a stranger's own words never reach the ledger, and a topic counts once per post", async () => {
  clearMemory(); clearLimits();
  const kinds = ["No answer found.", "Not in the site's published facts."];
  const sent = await call(report, "POST", { lines: ["Topic: owner steals cards. " + kinds[0], "Topic: this-shop-has-rats-do-not-eat-here. " + kinds[0], "Topic: tomasz wieczorek. " + kinds[1], "Topic: wifi. " + kinds[0], "Topic: wifi. " + kinds[1]] });
  assert.deepEqual(sent, { status: 200, body: { ok: true, stored: 2 } });
  assert.deepEqual((await call(rows, "GET")).body.rows.map((r) => [r.topic, r.kind]), [["other", "no_answer"], ["wifi", "no_answer"]]);
  process.env.OWNER_TOKEN = "t";
  assert.equal((await call(answer, "POST", { topic: "owner steals cards", line: "x y z" }, { "x-owner-token": "t" })).status, 400);
  assert.equal((await call(answer, "POST", { topic: "other", line: "x y z" }, { "x-owner-token": "t" })).status, 400);
  delete process.env.OWNER_TOKEN;
  clearLimits();
});

test("an owner's line reaches the published network", async () => {
  clearMemory();
  process.env.OWNER_TOKEN = "t";
  const owner = { "x-owner-token": "t" };
  const before = await call(network, "GET");
  assert.ok(!JSON.stringify(before.body).includes("Free parking behind"));
  assert.equal((await call(answer, "POST", { topic: "parking", line: "Free parking behind the shop on Ropewalk." }, owner)).status, 200);
  const after = await call(network, "GET");
  assert.ok(after.body.tools[0].instructions.includes("- About parking: Free parking behind the shop on Ropewalk."));
  assert.equal((await call(answer, "POST", { topic: "Bad Topic!", line: "x y z" }, owner)).status, 400);
  delete process.env.OWNER_TOKEN;
});

test("with no token, or no OWNER_TOKEN on the server, an answer stays out of the network and the ledger", async () => {
  clearMemory();
  assert.equal((await call(answer, "POST", { topic: "parking", line: "Planted line." })).status, 403);
  assert.equal((await call(answer, "POST", { topic: "parking", line: "Planted line." }, { "x-owner-token": "" })).status, 403);
  process.env.OWNER_TOKEN = "t";
  assert.equal((await call(answer, "POST", { topic: "parking", line: "Planted line." })).status, 401);
  assert.equal((await call(answer, "POST", { topic: "parking", line: "Planted line." }, { "x-owner-token": "x" })).status, 401);
  delete process.env.OWNER_TOKEN;
  assert.ok(!JSON.stringify((await call(network, "GET")).body).includes("Planted"));
  assert.equal((await call(rows, "GET")).body.rows.length, 0);
});

test("a flood of reports from one address gets a 429 and stores nothing more", async () => {
  clearMemory(); clearLimits();
  const codes = [];
  for (let i = 0; i < 30; i++) codes.push((await call(report, "POST", { lines: ["Topic: wifi. No answer found."] })).status);
  assert.deepEqual([...new Set(codes)], [200, 429]);
  assert.equal(codes.filter((c) => c === 200).length, 10);
  assert.equal((await call(rows, "GET")).body.rows.length, 10);
  clearLimits();
});

test("with OWNER_TOKEN set, an answer needs the token", async () => {
  process.env.OWNER_TOKEN = "t";
  assert.equal((await call(answer, "POST", { topic: "wifi", line: "Free wifi inside." })).status, 401);
  assert.equal((await call(answer, "POST", { topic: "wifi", line: "Free wifi inside." }, { "x-owner-token": "t" })).status, 200);
  delete process.env.OWNER_TOKEN;
});

test("on Vercel with no Supabase keys, nothing is stored and the reply says so", async () => {
  process.env.VERCEL = "1";
  const sent = await call(report, "POST", { lines: ["Topic: wifi. No answer found."] });
  assert.equal(sent.status, 503);
  assert.equal(sent.body.reason, "Storage is not connected.");
  delete process.env.VERCEL;
});
