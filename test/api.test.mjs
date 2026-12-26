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

test("the owner can correct a line and take it down, and the ledger keeps each change", async () => {
  clearMemory(); clearLimits();
  process.env.OWNER_TOKEN = "t";
  const owner = { "x-owner-token": "t" };
  const told = async () => (await call(network, "GET")).body.tools[0].instructions;
  await call(answer, "POST", { topic: "parking", line: "Free parking behind the shop." }, owner);
  await call(answer, "POST", { topic: "parking", line: "There is no parking." }, owner);
  assert.ok((await told()).includes("There is no parking.") && !(await told()).includes("Free parking"));
  assert.equal((await call(answer, "POST", { topic: "parking", remove: true })).status, 401);
  assert.equal((await call(answer, "POST", { topic: "parking", remove: true }, owner)).status, 200);
  assert.ok(!(await told()).includes("parking."));
  assert.deepEqual((await call(rows, "GET")).body.rows.map((r) => r.line), ["Free parking behind the shop.", "There is no parking.", null]);
  delete process.env.OWNER_TOKEN; clearLimits();
});

test("a report costs one per line, so one address cannot fill the ledger with long reports", async () => {
  clearMemory(); clearLimits();
  const lines = ["parking", "dogs", "wifi", "halal", "kosher", "catering", "jobs", "toilets"].map((topic) => `Topic: ${topic}. No answer found.`);
  assert.equal((await call(report, "POST", { lines })).status, 200);
  assert.equal((await call(report, "POST", { lines })).status, 429);
  assert.equal((await call(rows, "GET")).body.rows.length, 8);
  clearLimits();
});

test("Supabase sends 1,000 rows at a time: the ledger reads every page, and the owner's lines are read apart", async () => {
  const real = globalThis.fetch;
  Object.assign(process.env, { SUPABASE_URL: "https://db.example", SUPABASE_SERVICE_ROLE_KEY: "test-role" });
  const table = Array.from({ length: 2500 }, (_, n) => ({ id: n + 1, topic: "parking", kind: "no_answer", week: "2026-W52", line: null }));
  table[0] = { id: 1, topic: "wifi", kind: "answer", week: "2026-W01", line: "Free wifi inside." };
  globalThis.fetch = async (url) => {
    const q = new URL(url).searchParams, from = Number(q.get("offset") || 0);
    const kept = table.filter((row) => !q.get("kind") || row.kind === q.get("kind").slice(3)).reverse();
    return Response.json(kept.slice(from, from + Math.min(1000, Number(q.get("limit") || 1000))));
  };
  try {
    const seen = (await call(rows, "GET")).body;
    assert.equal(seen.rows.length, 2500); assert.equal(seen.rows[0].id, 1); assert.equal(seen.newestOnly, false);
    assert.ok((await call(network, "GET")).body.tools[0].instructions.includes("Free wifi inside."));
  } finally { globalThis.fetch = real; delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY; }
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
