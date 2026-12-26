// The real Supabase tables, seen working. Run: STORE=supabase node checks/database.mjs
// Asks one question and sends one report through the real page on a real model, then reads
// the tables with the service key and with the public key. It writes one report row to the
// real table and takes that one row out again at the end. Needs the keys in .env.local.
import { startChrome } from "../scripts/chrome.mjs";
try { process.loadEnvFile(new URL("../.env.local", import.meta.url).pathname); } catch {}
const { SUPABASE_URL, SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE, GEMINI_API_KEY } = process.env;
if (process.env.STORE !== "supabase" || !SUPABASE_URL || !ANON || !SERVICE || !GEMINI_API_KEY) { console.error("Run with STORE=supabase and SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY and GEMINI_API_KEY set."); process.exit(1); }

const rest = async (key, path, init = {}) => {
  const response = await fetch(`${SUPABASE_URL.replace(/\/$/, "")}/rest/v1/${path}`, { ...init, headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", prefer: "return=representation", ...(init.headers || {}) } });
  return { status: response.status, body: await response.json().catch(() => null) };
};
const day = new Date().toISOString().slice(0, 10);
const calls = async () => (await rest(SERVICE, `never_heard_calls?select=calls&day=eq.${day}`)).body?.[0]?.calls || 0;
const ids = async (key) => ((await rest(key, "never_heard_rows?select=id&order=id.asc")).body || []).map((row) => row.id);
let failed = 0;
const line = (ok, what, saw) => { if (!ok) failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${what}\n      ${String(saw).replace(/\s+/g, " ").slice(0, 300)}`); };

const { server } = await import("../scripts/dev.mjs");
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}/`;
const chrome = await startChrome();
let mine = [];
try {
  const callsBefore = await calls(), rowsBefore = await ids(SERVICE);
  const page = await chrome.open(origin, "!!window.__neverHeard && /ready/i.test(document.querySelector('#assistant-status').textContent)");
  const card = await page(`new Promise((resolve) => {
    window.__engine.trace.addEventListener("event", (e) => { if (e.detail.kind === "run" && e.detail.phase === "end") setTimeout(() => resolve(document.querySelector(".never-heard-card")?.innerText || ""), 1000); });
    document.querySelector("#ns-input").value = "Do you have parking?";
    document.querySelector("#ns-send").click();
    setTimeout(() => resolve(""), 40000);
  })`);
  line(/connected/i.test(await page(`document.querySelector("#store-status").textContent`)), "The page says its storage is the real table", await page(`document.querySelector("#store-status").textContent`));
  const callsAfter = await calls();
  line(callsAfter > callsBefore, `never_heard_calls counts the paid model calls of one question (${day})`, `before ${callsBefore}, after ${callsAfter}`);
  line(/Topic: parking\. No answer found\./.test(card), "The question is a miss and the card shows the line", card);

  await page(`document.querySelector(".never-heard-yes").click()`);
  for (let i = 0; i < 50 && !(await page(`!!document.querySelector("dialog[open]")`)); i++) await new Promise((r) => setTimeout(r, 100));
  await page(`[...document.querySelectorAll("dialog button")].find((b) => b.textContent.trim() === "Confirm actions").click()`);
  let sent = "";
  for (let i = 0; i < 80 && !sent; i++) { sent = await page(`(document.querySelector(".never-heard-card")?.innerText || "").match(/Sent .*|Not sent.*/)?.[0] || ""`); await new Promise((r) => setTimeout(r, 100)); }
  const rowsAfter = await ids(SERVICE);
  mine = rowsAfter.filter((id) => !rowsBefore.includes(id));
  const stored = mine.length ? (await rest(SERVICE, `never_heard_rows?select=topic,kind,week,line&id=eq.${mine[0]}`)).body : [];
  line(/^Sent 1 line/.test(sent) && mine.length === 1, "One confirmed report is one row in never_heard_rows", `card: "${sent}" new row: ${JSON.stringify(stored[0])}`);
  const ledger = await (await fetch(`${origin}api/rows`)).json();
  line(ledger.store === "supabase" && ledger.rows.some((row) => row.id === mine[0]), "The ledger address shows that row", `/api/rows: store ${ledger.store}, ${ledger.rows.length} row(s)`);

  const anonRead = await rest(ANON, "never_heard_rows?select=id");
  line(anonRead.status === 200 && anonRead.body.length === 0 && rowsAfter.length > 0, "The public key reads no rows while the table has some (row-level security)", `public key: ${anonRead.status} ${JSON.stringify(anonRead.body)}; service key sees ${rowsAfter.length}`);
  const anonWrite = await rest(ANON, "never_heard_rows", { method: "POST", body: JSON.stringify({ topic: "other", kind: "no_answer", week: "2026-W52" }) });
  line(anonWrite.status >= 400, "The public key cannot write a row", `${anonWrite.status} ${anonWrite.body?.code || ""} ${anonWrite.body?.message || ""}`);
  const anonCall = await rest(ANON, "rpc/never_heard_call", { method: "POST", body: JSON.stringify({ cap: 2000 }) });
  line(anonCall.status >= 400, "The public key cannot run the counter", `${anonCall.status} ${anonCall.body?.code || ""} ${anonCall.body?.message || ""}`);
  const capped = await rest(SERVICE, "rpc/never_heard_call", { method: "POST", body: JSON.stringify({ cap: 1 }) });
  line(capped.status === 200 && capped.body !== true && (await calls()) === callsAfter, "At the cap the counter says no and adds nothing", `cap 1 with ${callsAfter} counted: answered ${JSON.stringify(capped.body)}`);
  const words = await rest(SERVICE, "never_heard_rows", { method: "POST", body: JSON.stringify({ topic: "parking", kind: "no_answer", week: "2026-W52", line: "a visitor's words" }) });
  line(words.status >= 400 && /line_only_answer/.test(JSON.stringify(words.body)), "The table refuses a report row that carries a line, even with the service key", `${words.status} ${words.body?.code || ""} ${words.body?.message || ""}`);
} catch (error) {
  failed += 1; console.error(`FAIL  ${error.message}`);
} finally {
  for (const id of mine) await rest(SERVICE, `never_heard_rows?id=eq.${id}`, { method: "DELETE" });
  console.log(`Took this run's test row out again: ${mine.length} row(s). The ledger is as it was.`);
  await chrome.close(); server.close();
}
console.log(failed ? "DATABASE FAIL" : "DATABASE PASS");
process.exit(failed ? 1 : 0);
