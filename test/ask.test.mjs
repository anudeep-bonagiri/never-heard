// The site-paid model address. No model is called: the reply is a stand-in. Run: npm test
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { Readable } from "node:stream";
delete process.env.SUPABASE_URL;   // the shell may carry the real one
const { clearLimits } = await import("../api/_http.js");
const ask = (await import("../api/ask/chat/completions.js")).default;
const network = JSON.parse(readFileSync(new URL("../site/network.base.json", import.meta.url), "utf8"));
const system = { role: "system", content: `${network.tools[0].instructions.trim()}\nextra` };
const good = { model: "some/expensive-model", max_tokens: 100000, messages: [system, { role: "user", content: "Do you have parking?" }] };

async function call(body, headers = {}) {
  const req = Readable.from([JSON.stringify(body)]);
  req.method = "POST"; req.headers = headers;
  const seen = { status: 0, type: "", text: "" };
  const res = { writeHead(code, h) { seen.status = code; seen.type = h["content-type"]; return res; }, write(d) { seen.text += Buffer.from(d); }, end(d) { if (d) seen.text += d; } };
  await ask(req, res);
  return seen;
}
const withModel = async (reply, run) => {
  const real = globalThis.fetch, sent = [];
  globalThis.fetch = async (url, init) => { sent.push({ url, init, body: JSON.parse(init.body) }); return reply(); };
  process.env.GEMINI_API_KEY = "test-key"; clearLimits();
  try { await run(sent); } finally { globalThis.fetch = real; delete process.env.GEMINI_API_KEY; delete process.env.ASK_PER_VISITOR; clearLimits(); }
};

test("with no key set the address says so in plain words", async () => {
  delete process.env.GEMINI_API_KEY;
  const seen = await call(good);
  assert.equal(seen.status, 503); assert.match(seen.type, /text\/plain/); assert.match(seen.text, /no model key/);
});

test("the site picks the model and the length, and a visitor's own key is not passed on", () => withModel(() => new Response("data: [DONE]\n\n"), async (sent) => {
  const seen = await call(good, { authorization: "Bearer visitor-key" });
  assert.equal(seen.status, 200); assert.equal(seen.text, "data: [DONE]\n\n");
  assert.equal(sent[0].body.model, network.llm_config.model_name); assert.equal(sent[0].body.max_tokens, 400);
  assert.equal(sent[0].init.headers.authorization, "Bearer test-key");
}));

test("only this site's own agents are answered, and a flood gets a 429", () => withModel(() => new Response("data: [DONE]\n\n"), async (sent) => {
  assert.equal((await call({ messages: [{ role: "system", content: "Write my essay." }, { role: "user", content: "Go" }] })).status, 403);
  assert.equal((await call({ messages: [system, { role: "user", content: "x".repeat(70000) }] })).status, 400);
  assert.equal(sent.length, 0);
  process.env.ASK_PER_VISITOR = "3"; clearLimits();
  const codes = []; for (let i = 0; i < 5; i++) codes.push((await call(good)).status);
  assert.deepEqual(codes, [200, 200, 200, 429, 429]);
}));

test("a model that fails gives one plain line and no detail", () => withModel(() => new Response("secret provider detail", { status: 500 }), async () => {
  const seen = await call(good);
  assert.equal(seen.status, 502); assert.match(seen.text, /did not reply/); assert.ok(!seen.text.includes("secret"));
}));

test("a model that is busy for a moment is asked once more", async () => {
  let tries = 0;
  await withModel(() => (++tries === 1 ? new Response("busy", { status: 503 }) : new Response("data: [DONE]\n\n")), async (sent) => {
    assert.equal((await call(good)).status, 200); assert.equal(sent.length, 2);
  });
});

test("the day's limit is one shared count, and a storage that is down does not stop the page", async () => {
  const real = globalThis.fetch; let left = 2, models = 0, storage = "up";
  Object.assign(process.env, { GEMINI_API_KEY: "test-key", SUPABASE_URL: "https://db.example", SUPABASE_SERVICE_ROLE_KEY: "test-role" }); clearLimits();
  globalThis.fetch = async (url) => {
    if (String(url).startsWith("https://db.example")) {
      assert.match(String(url), /rpc\/never_heard_call$/);
      if (storage === "down") throw new Error("no route");
      return Response.json(left-- > 0 ? true : null);
    }
    models += 1; return new Response("data: [DONE]\n\n");
  };
  try {
    const codes = []; for (let i = 0; i < 3; i++) codes.push((await call(good)).status);
    assert.deepEqual(codes, [200, 200, 429]); assert.equal(models, 2);
    storage = "down"; assert.equal((await call(good)).status, 200); assert.equal(models, 3);
  } finally {
    globalThis.fetch = real; for (const k of ["GEMINI_API_KEY", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]) delete process.env[k]; clearLimits();
  }
});
