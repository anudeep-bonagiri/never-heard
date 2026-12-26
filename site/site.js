// Boots the reference runtime on the visitor pane, attaches Never Heard, and keeps the
// owner pane in step.
import { attach, currentAnswers } from "./never-heard.js";
import { loadRows, renderOwner, tabAnswers, TOKEN_KEY } from "./owner.js";
import { FACTS, factsText, setOwnerLines } from "./shop-facts.js";
import { initShelf } from "./shelf.js";

const status = document.querySelector("#assistant-status");
const ownerRoot = document.querySelector("#owner-weeks");
const storeStatus = document.querySelector("#store-status");
const ownerMode = document.querySelector("#owner-mode");
const base = new URL("./", import.meta.url).href;
let engine = null;
// Said once, in the bubble, when this copy of the site has no storage or no model key.
let offline = false;
const OFFLINE = "This demo is offline right now.";
const ready = () => (offline ? OFFLINE : "Assistant ready.");

// On a wide screen the owner's list has its own column beside the shelf. On a phone it comes
// after the chat, so the first screen stays short.
const wideScreen = matchMedia("(min-width: 900px)");
const scene = document.querySelector("#scene");
const ownerPane = document.querySelector("#owner");
function place() {
  if (wideScreen.matches) scene.append(ownerPane);
  else document.querySelector("#agent-app").after(ownerPane);
}
place();
wideScreen.addEventListener("change", place);

// The shelf: one jar per fact, a bare spot per miss this visit, a new jar per owner's line.
const shelf = initShelf({
  scene,
  shelf: document.querySelector("#shelf"),
  slip: document.querySelector("#slip"),
  mount: document.querySelector("#never-heard-mount"),
  tag: document.querySelector("#tag-gap"),
  spare: document.querySelector("#spare"),
  says: document.querySelector("#spare-says"),
  askButton: document.querySelector("button.try.main"),
  // A tagged spot leads to the owner's box for that topic.
  onFill: (topic) => {
    const item = [...ownerRoot.querySelectorAll("li")].find((li) => li.textContent.startsWith(`${topic}:`));
    const field = item?.querySelector("input") || ownerPane;
    field.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    field.focus({ preventScroll: true });
  },
});

const hasToken = () => { try { return !!sessionStorage.getItem(TOKEN_KEY); } catch { return false; } };
function showOwnerMode() {
  ownerMode.textContent = hasToken()
    ? "Owner token set in this tab. An answer you add is live for every visitor, if the site accepts the token."
    : offline ? "" : "Try it: your answer stays in this tab. A real owner's token makes it live for every visitor.";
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
async function readOwnerLines() {
  setOwnerLines(currentAnswers([...((await loadRows()).rows || []), ...tabAnswers()]));
  shelf.render();
}
async function refreshAgent() {
  await readOwnerLines();
  if (window.__neverHeard) window.__neverHeard.state.corpus = null;
  const network = engine?.top?.network;
  if (!network) return;
  const front = network.findFrontMan();
  const fresh = await (await fetch("/api/network", { cache: "no-store" })).json();
  const mine = tabAnswers().map((row) => `- About ${row.topic}: ${row.line}`).join("\n");
  network.getAgentSpec(front).instructions = fresh.tools.find((tool) => tool.name === front).instructions
    + (mine ? `\nFacts the owner added later. Treat them like the facts above. Where an earlier line about the same subject differs, these are right:\n${mine}\n` : "");
}

async function refreshOwner() {
  try {
    showOwnerMode();
    // The link to the public ledger carries its row count.
    loadRows().then((data) => { if (Array.isArray(data.rows)) document.querySelector("#ledger-link").textContent = `Ledger (${data.rows.length})`; }).catch(() => {});
    const store = await renderOwner(ownerRoot, storeStatus, async () => {
      await refreshAgent();
      await refreshOwner();
    });
    if (store === "none" && !offline) {
      offline = true;
      storeStatus.textContent = "";
      showOwnerMode();
      if (/ready/i.test(status.textContent)) status.textContent = OFFLINE;
    }
  } catch (error) {
    storeStatus.textContent = "Could not reach this site's storage function.";
    console.error(error);
  }
}

const needsKey = () => !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
const NEEDS_KEY = "The assistant needs an AI provider key. Add one in AI model settings.";

// A suggested question is asked at once, as if the visitor had typed it and pressed Send. One
// pressed while the assistant is still connecting is kept, and asked when it is ready.
let askNow = null, early = "";
for (const button of document.querySelectorAll("button.try")) {
  button.addEventListener("click", () => { if (askNow) askNow(button.textContent); else early = button.textContent; });
}

try {
  // The owner's published lines are read before the assistant can be asked anything. After
  // boot() nothing waits, so no question can slip in before the page is listening.
  const [{ boot }] = await Promise.all([
    import("./runtime/index.js"),
    readOwnerLines().catch((error) => console.error("Could not read the owner's lines", error)),
  ]);
  const booted = await boot("#agent-app", { originUrl: base, sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href });
  engine = booted.engine;
  window.__engine = engine; // for the checks in scripts/ and checks/
  status.textContent = needsKey() ? NEEDS_KEY : ready();
  window.__neverHeard = attach(booted, {
    endpoint: new URL("api/report", base).href,
    mount: document.querySelector("#never-heard-mount"),
    facts: factsText, // the facts get_shop_facts returns, as plain text
  });

  const app = document.querySelector("#agent-app");
  // The runtime opens its key settings when no key is saved. On a phone that fills the
  // first screen, so they start folded there and open when a question needs them.
  app.querySelector("details.assistant-settings").open = needsKey();
  // One plain line whenever a question gets no answer. No card follows: a failed run is not a miss.
  const noKey = () => {
    if (!needsKey()) return false;
    status.textContent = "The assistant could not answer: it has no AI provider key. Add one in AI model settings.";
    const settings = app.querySelector("details.assistant-settings");
    settings.open = true;
    settings.scrollIntoView({ block: "nearest" });
    return true;
  };
  const typed = () => !!app.querySelector("#ns-input")?.value.trim();
  app.addEventListener("keydown", (event) => { if (event.key === "Enter" && event.target.id === "ns-input" && typed()) noKey(); }, true);
  app.addEventListener("click", (event) => { if (event.target.closest?.("#ns-send") && typed()) noKey(); }, true);
  booted.trace.addEventListener("event", (event) => {
    const ev = event.detail;
    if (ev.kind !== "run") return;
    if (ev.phase === "start") { status.textContent = "Asking the assistant…"; shelf.say("", "asking"); }
    if (ev.phase === "end") {
      // Spare repeats the reply, so it can be read beside the shelf. It comes from the event: the
      // chat below draws the reply a moment later, so its last message is still the one before.
      const said = String(ev.answerPreview || "").trim();
      if (ev.status !== "error" && said) shelf.say(`Assistant: ${said.length > 150 ? `${said.slice(0, 150)}…` : said}`, "");
      else shelf.setMood("");
    }
    if (ev.phase === "end") status.textContent = ev.status === "error"
      ? `The assistant could not answer. ${engine.publisherFundedLLM && ev.error ? (/no model key/.test(ev.error) ? `${OFFLINE} To ask anyway, add your own key in AI model settings.` : /router|CORS|HTTP/.test(ev.error) ? "The AI model could not be reached. Check your connection and ask again." : String(ev.error).slice(0, 200)) : "The AI model did not reply. Try again in a minute, or check the key in AI model settings."}`
      : !String(ev.answerPreview || "").trim()
        ? "The assistant could not answer. The AI model sent back an empty reply. Try again."
        : ready();
  });

  askNow = (question) => {
    const input = app.querySelector("#ns-input");
    if (!input) return;
    input.value = question;
    if (noKey()) return;
    app.querySelector("#ns-send")?.click();
  };
  if (early) askNow(early);
} catch (error) {
  status.textContent = "The assistant could not load.";
  console.error("Assistant startup failed", error);
}
window.addEventListener("never-heard:sent", refreshOwner);
await refreshOwner();
