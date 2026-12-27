// Headless Chrome over the DevTools protocol, with Node's own WebSocket. No packages.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Start Chrome. open(url, ready) opens a page of its own and returns run(expression). */
export async function startChrome() {
  const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  if (!existsSync(CHROME)) { console.error(`Google Chrome was not found at ${CHROME}. Set CHROME_PATH to your Chrome or Chromium binary and run this again.`); process.exit(1); }
  const profile = await mkdtemp(join(tmpdir(), "never-heard-"));
  // The mock keychain: with the real one locked (over ssh, say), Chrome on a Mac waits and never opens a page.
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--use-mock-keychain", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const wsUrl = await new Promise((resolve, reject) => {
    let err = "";
    chrome.stderr.on("data", (d) => { err += d; const hit = err.match(/DevTools listening on (ws:\/\/\S+)/); if (hit) resolve(hit[1]); });
    setTimeout(() => reject(new Error("Chrome did not start in 20 s")), 20000);
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let seq = 0; const waiting = new Map();
  ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); const w = waiting.get(m.id); if (w) { waiting.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); } });
  const cdp = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, sessionId })); });

  async function open(url, ready, { fresh = false } = {}) {
    // fresh: a browser context of its own, so nothing carries over from another page.
    const context = fresh ? await cdp("Target.createBrowserContext") : {};
    const { targetId } = await cdp("Target.createTarget", { url, ...context });
    const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
    const run = async (expression) => {
      const out = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (out.exceptionDetails) throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text);
      return out.result.value;
    };
    run.close = () => cdp("Target.closeTarget", { targetId }).catch(() => {});
    for (let i = 0; i < 100; i++) { try { if (await run(ready)) return run; } catch {} await sleep(100); }
    throw new Error(`${url} was not ready`);
  }
  async function close() {
    ws.close(); chrome.kill(); await sleep(300);
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
  return { open, close };
}
