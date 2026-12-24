// Boots the reference runtime on the visitor pane, attaches Never Heard, and keeps the
// owner pane in step.
import { attach } from "./never-heard.js";
import { renderOwner } from "./owner.js";

const status = document.querySelector("#assistant-status");
const ownerRoot = document.querySelector("#owner-weeks");
const storeStatus = document.querySelector("#store-status");
const base = new URL("./", import.meta.url).href;
let engine = null;

async function refreshOwner() {
  try {
    await renderOwner(ownerRoot, storeStatus, async () => {
      // The owner's line is in the published network now. Load it again so the next
      // question in this tab is answered from it, as a new visitor's would be.
      if (engine) await engine.loadTop();
      window.__neverHeard.state.corpus = null;
      await refreshOwner();
    });
  } catch (error) {
    storeStatus.textContent = "Could not reach this site's storage function.";
    console.error(error);
  }
}

try {
  const { boot } = await import("./runtime/index.js");
  const booted = await boot("#agent-app", { originUrl: base, sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href });
  engine = booted.engine;
  const needsKey = !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
  status.textContent = needsKey ? "The assistant needs an AI provider key before it can answer. Add it in AI model settings." : "Assistant connected.";
  window.__neverHeard = attach(booted, {
    endpoint: "/api/report",
    mount: document.querySelector("#never-heard-mount"),
    pageText: () => document.querySelector("#shop-facts").innerText,
  });
  for (const button of document.querySelectorAll("button.try")) {
    button.addEventListener("click", () => {
      const input = document.querySelector("#ns-input");
      if (input) { input.value = button.textContent; input.focus(); }
    });
  }
} catch (error) {
  status.textContent = "The assistant could not load.";
  console.error("Assistant startup failed", error);
}
window.addEventListener("never-heard:sent", refreshOwner);
await refreshOwner();
