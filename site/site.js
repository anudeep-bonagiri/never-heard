// Boots the reference runtime on the visitor pane, attaches Never Heard, and keeps the
// owner pane in step.
import { attach } from "./never-heard.js";
import { loadRows, renderOwner, tabAnswers, TOKEN_KEY } from "./owner.js";
import { FACTS, setOwnerLines, shopFacts } from "./shop-facts.js";

const status = document.querySelector("#assistant-status");
const ownerRoot = document.querySelector("#owner-weeks");
const storeStatus = document.querySelector("#store-status");
const ownerMode = document.querySelector("#owner-mode");
const base = new URL("./", import.meta.url).href;
let engine = null;

// On a wide screen the long text is open. On a phone it stays folded, so the first screen is short.
if (matchMedia("(min-width: 801px)").matches) for (const details of document.querySelectorAll("details.wide-open")) details.open = true;

const hasToken = () => { try { return !!sessionStorage.getItem(TOKEN_KEY); } catch { return false; } };
function showOwnerMode() {
  ownerMode.textContent = hasToken()
    ? "Owner token set in this tab. An answer you add is live for every visitor, if the site accepts the token."
    : "Public drill. An answer you add here stays in this tab. Nothing is sent, and no other visitor gets it.";
}
document.querySelector("#owner-token-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const field = document.querySelector("#owner-token");
  try { field.value.trim() ? sessionStorage.setItem(TOKEN_KEY, field.value.trim()) : sessionStorage.removeItem(TOKEN_KEY); } catch {}
  field.value = "";
  showOwnerMode();
});

// The page shows the same facts the get_shop_facts action returns.
const factLines = [
  `${FACTS.address}. Phone ${FACTS.phone}. ${FACTS.hours} ${FACTS.orders}`,
  `${FACTS.pizzas.map((p) => `${p.name} ${p.price} (${p.diet})`).join(". ")}. ${FACTS.size}.`,
];
document.querySelector("#shop-facts").replaceChildren(...factLines.map((line) => Object.assign(document.createElement("p"), { textContent: line })));

// Give this tab's assistant every line the owner has published, and the lines typed in this
// tab. A line typed here without the owner's token goes no further than this tab: the
// published network is not touched. get_shop_facts returns the lines, and the front agent's
// instructions carry them in the form api/network.js uses.
async function refreshAgent() {
  const published = (await loadRows()).rows?.filter((row) => row.kind === "answer" && row.line) || [];
  setOwnerLines([...published, ...tabAnswers()]);
  if (window.__neverHeard) window.__neverHeard.state.corpus = null;
  const network = engine?.top?.network;
  if (!network) return;
  const front = network.findFrontMan();
  const fresh = await (await fetch("/api/network", { cache: "no-store" })).json();
  const mine = tabAnswers().map((row) => `- About ${row.topic}: ${row.line}`).join("\n");
  network.getAgentSpec(front).instructions = fresh.tools.find((tool) => tool.name === front).instructions
    + (mine ? `\nFacts the owner added later. Treat them like the facts above:\n${mine}\n` : "");
}

async function refreshOwner() {
  try {
    showOwnerMode();
    await renderOwner(ownerRoot, storeStatus, async () => {
      await refreshAgent();
      await refreshOwner();
    });
  } catch (error) {
    storeStatus.textContent = "Could not reach this site's storage function.";
    console.error(error);
  }
}

const needsKey = () => !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
const NEEDS_KEY = "The assistant needs an AI provider key. Add one in AI model settings.";

try {
  const { boot } = await import("./runtime/index.js");
  const booted = await boot("#agent-app", { originUrl: base, sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href });
  engine = booted.engine;
  window.__engine = engine; // for the checks in scripts/ and checks/
  status.textContent = needsKey() ? NEEDS_KEY : "Assistant ready.";
  window.__neverHeard = attach(booted, {
    endpoint: new URL("api/report", base).href,
    mount: document.querySelector("#never-heard-mount"),
    facts: () => JSON.stringify(shopFacts()), // what get_shop_facts returns, word for word
  });
  await refreshAgent().catch((error) => console.error("Could not read the owner's lines", error));

  const app = document.querySelector("#agent-app");
  // The runtime opens its key settings when no key is saved. On a phone that fills the
  // first screen, so they start folded there and open when a question needs them.
  if (!matchMedia("(min-width: 801px)").matches) app.querySelector("details.assistant-settings").open = false;
  // One plain line whenever a question gets no answer. No card follows: a failed run is not a miss.
  const noKey = () => {
    if (!needsKey()) return false;
    status.textContent = "The assistant could not answer: it has no AI provider key. Add one in AI model settings.";
    app.querySelector("details.assistant-settings").open = true;
    return true;
  };
  const typed = () => !!app.querySelector("#ns-input")?.value.trim();
  app.addEventListener("keydown", (event) => { if (event.key === "Enter" && event.target.id === "ns-input" && typed()) noKey(); }, true);
  app.addEventListener("click", (event) => { if (event.target.closest?.("#ns-send") && typed()) noKey(); }, true);
  booted.trace.addEventListener("event", (event) => {
    const ev = event.detail;
    if (ev.kind !== "run") return;
    if (ev.phase === "start") status.textContent = "Asking the assistant…";
    if (ev.phase === "end") status.textContent = ev.status === "error"
      ? `The assistant could not answer. ${engine.publisherFundedLLM && ev.error ? String(ev.error).slice(0, 200) : "The AI model did not reply. Try again in a minute, or check the key in AI model settings."}`
      : !String(ev.answerPreview || "").trim()
        ? "The assistant could not answer. The AI model sent back an empty reply. Try again."
        : "Assistant ready.";
  });

  // A suggested question is asked at once, as if the visitor had typed it and pressed Send.
  for (const button of document.querySelectorAll("button.try")) {
    button.addEventListener("click", () => {
      const input = app.querySelector("#ns-input");
      if (!input) return;
      input.value = button.textContent;
      if (noKey()) return;
      app.querySelector("#ns-send")?.click();
      // On a phone the chat is below the first screen, so bring the reply into view.
      input.scrollIntoView({ block: "center", behavior: "smooth" });
    });
  }
} catch (error) {
  status.textContent = "The assistant could not load.";
  console.error("Assistant startup failed", error);
}
window.addEventListener("never-heard:sent", refreshOwner);
await refreshOwner();
