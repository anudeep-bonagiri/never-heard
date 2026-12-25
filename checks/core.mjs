// core: the organisers' own page check passes, and a real model answer on the real page is
// read by page code and flagged as a miss.
// Step 1 needs no key. Step 2 needs a model: the site's paid questions, or OTARI_API_KEY.
// Run: BASE_URL=http://localhost:5173/ node checks/core.mjs
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { BASE, launch, finish, openPage, needsKey, giveKey, ask, text, waitText } from "./_page.mjs";

const repo = new URL("../spike/vendor/agentic-web/", import.meta.url).pathname;
const script = repo + "conformance/check_site.mjs";
if (!existsSync(script)) finish(false, "expected the organisers' check in spike/vendor/agentic-web; saw none. Run `npm run spike -- --no-key` once to clone it.");

const local = /\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(BASE);
const run = spawnSync(process.execPath, [script, BASE, ...(local ? ["--local-site"] : [])], { cwd: repo, encoding: "utf8", timeout: 45000 });
const out = (run.stdout || "") + (run.stderr || "");
const row = (code) => (new RegExp(`^(PASS|FAIL|WARN|INFO|REVIEW)\\s+${code} `, "m").exec(out) || [])[1] || "missing";
const result = (/^Result: (\w+)/m.exec(out) || [])[1] || "no result line";
const seen = `check_site.mjs Result ${result}, N10 grounded ${row("N10")}, P3 agents call it ${row("P3")}, P4 asks before irreversible ${row("P4")}`;
if (result !== "PASS" || row("N10") !== "PASS" || row("P3") !== "PASS") {
  finish(false, `expected the organisers' full page check on ${BASE} to print Result PASS with N10 and P3 PASS; saw ${seen}`);
}

const browser = await launch();
let ok = false, line = "";
try {
  const { page, model } = await openPage(browser);
  if ((await needsKey(page)) && !(await giveKey(page))) {
    line = `${seen}. Then expected a real model answer on the page; saw the page asks for a key and OTARI_API_KEY is not set`;
  } else {
    await ask(page, model, "Do you have parking?");
    const card = await waitText(page, ".never-heard-card", /Topic: [^\n]*park/, 15000);
    const called = model.bodies.some((body) => {
      try { return JSON.parse(body).messages.some((m) => m.role === "assistant" && (m.tool_calls || []).some((t) => t.function?.name === "get_shop_facts")); } catch { return false; }
    });
    const topic = (/Topic: [^\n]*/.exec(card) || [""])[0];
    ok = !!card && called;
    line = ok
      ? `${seen}. Real model, ${model.sent} requests, called get_shop_facts, and page code showed "${topic}"`
      : `${seen}. Then expected a real model to call get_shop_facts and the card to show a park topic; saw ${model.sent} model requests, get_shop_facts called: ${called}, card: "${topic || "none"}", status: "${await text(page, "#assistant-status")}"`;
  }
} catch (error) {
  line = `${seen}. The page step stopped: ${error.message.split("\n")[0]}`;
}
await browser.close();
finish(ok, line);
