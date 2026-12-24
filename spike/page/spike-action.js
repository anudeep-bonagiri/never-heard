// The whole spike script: boot the organisers' runtime, register one irreversible site
// action, and keep every trace event the runtime gives page code.
import { boot } from "./runtime/index.js";
const base = new URL("./", import.meta.url).href;
const booted = await boot("#agent-app", { originUrl: base, byokKey: window.__SPIKE_KEY || "", sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href });
const seen = [];
booted.trace.addEventListener("event", (e) => seen.push(e.detail));
const ref = booted.actions.register({
  name: "report_miss",
  description: "Send these lines to this site's own address /never-heard-test. Nothing else is sent.",
  effect: "irreversible",
  inputSchema: { type: "object", additionalProperties: false, required: ["lines"], properties: { lines: { type: "array", minItems: 1, maxItems: 5, items: { type: "string", maxLength: 120 } } } },
  execute: async (args) => (await fetch(new URL("never-heard-test", base), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(args) })).json(),
});
// Page code asks the runtime to run the action. The runtime validates and confirms.
const trigger = (lines) => booted.engine.actions.execute(booted.engine.actions.prepare({ kind: "action", action: ref, arguments: { lines } }), booted.engine.onActionConfirm, crypto.randomUUID());
window.__spike = { booted, seen, ref, trigger };
