// The owner's one list: misses counted by week and topic, with a box to add, replace or
// remove the answer.
import { currentAnswers } from "./never-heard.js";
export const STORE_TEXT = {
  supabase: "Storage connected.",
  memory: "Test copy: flags are lost when this server stops.",
  none: "Storage is not connected. Nothing can be stored or shown yet.",
};

// Answers added without the owner's token. They live in this tab's memory only: never
// sent, never stored, gone on reload. The page gives them to this tab's assistant.
// The newest line for a topic replaces the one before, here and on the server.
const TAB_ANSWERS = new Map();
export const tabAnswers = () => [...TAB_ANSWERS].map(([topic, line]) => ({ kind: "answer", topic, line }));
export const TOKEN_KEY = "never-heard-owner-token";
const ownerToken = () => { try { return sessionStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; } };

export async function loadRows() {
  const response = await fetch("/api/rows", { cache: "no-store" });
  return response.json();
}

/** Group rows into [{week, topics: [{topic, count, kinds, answer}]}], newest week first. */
export function byWeek(rows) {
  const answers = new Map(currentAnswers(rows).map((row) => [row.topic, row.line]));
  const weeks = new Map();
  for (const row of rows) {
    if (row.kind === "answer") continue;
    const topics = weeks.get(row.week) || new Map();
    const entry = topics.get(row.topic) || { topic: row.topic, count: 0, kinds: new Set(), answer: answers.get(row.topic) || "" };
    entry.count += 1;
    entry.kinds.add(row.kind);
    topics.set(row.topic, entry);
    weeks.set(row.week, topics);
  }
  return [...weeks.entries()].sort((a, b) => b[0].localeCompare(a[0]))
    .map(([week, topics]) => ({ week, topics: [...topics.values()].sort((a, b) => b.count - a.count) }));
}

async function post(body, token) {
  const response = await fetch("/api/answer", { method: "POST", headers: { "content-type": "application/json", "x-owner-token": token }, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({}));
  return result.ok ? "" : result.reason || "The site did not accept that.";
}

export async function renderOwner(root, status, onAnswer) {
  const data = await loadRows();
  status.textContent = STORE_TEXT[data.store] || STORE_TEXT.none;
  const store = data.store || "none";
  root.replaceChildren();
  const weeks = byWeek(data.rows || []);
  if (!weeks.length) {
    const empty = document.createElement("p");
    empty.textContent = store === "none" ? "Nothing to show while this demo is offline." : "No misses flagged yet. Ask about parking to make one.";
    root.append(empty);
    return store;
  }
  for (const { week, topics } of weeks) {
    const heading = document.createElement("h3");
    heading.textContent = `Week ${week}`;
    const list = document.createElement("ul");
    for (const entry of topics) {
      const item = document.createElement("li");
      const label = document.createElement("p");
      const kinds = [...entry.kinds].map((k) => (k === "no_answer" ? "said it did not know" : "answered with nothing behind it")).join(", ");
      // A count of reports, not of people: the site keeps nothing that tells two visitors apart.
      label.textContent = `${entry.topic}: ${entry.count} visitor ${entry.count === 1 ? "report" : "reports"} (${kinds})`;
      label.className = "topic-count";
      item.append(label);
      const mine = TAB_ANSWERS.get(entry.topic);
      const note = document.createElement("span");
      note.setAttribute("role", "status");
      const show = (text, remove) => {
        const done = document.createElement("p");
        done.className = "answered";
        done.textContent = text;
        if (remove) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "take-down";
          button.textContent = "Remove";
          button.setAttribute("aria-label", `Remove your answer about ${entry.topic}`);
          button.addEventListener("click", async () => {
            note.textContent = (await remove()) || "";
            if (!note.textContent) await onAnswer();
          });
          done.append(" ", button);
        }
        item.append(done);
      };
      if (entry.answer) show(`Your answer, live for the next question: ${entry.answer}`, ownerToken() && (() => post({ topic: entry.topic, remove: true }, ownerToken())));
      if (mine) show(`Your answer, in this tab only: ${mine}`, () => { TAB_ANSWERS.delete(entry.topic); });
      if (entry.topic === "other") {
        const why = document.createElement("p");
        why.textContent = "Subjects outside the topic list. They are counted, not named, so there is no one answer to add.";
        item.append(why);
        list.append(item);
        continue;
      }
      const form = document.createElement("form");
      const input = document.createElement("input");
      input.required = true; input.maxLength = 200;
      input.setAttribute("aria-label", `One-line answer about ${entry.topic}`);
      const replaces = mine || (entry.answer && ownerToken());
      input.placeholder = replaces ? "Write a new line to replace it" : "Add the answer in one line";
      const button = document.createElement("button");
      button.textContent = replaces ? "Replace answer" : "Add answer";
      form.append(input, button, note);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const line = input.value.replace(/\s+/g, " ").trim();
        if (line.length < 3 || line.length > 200) { note.textContent = "Write one line of 3 to 200 characters."; return; }
        const token = ownerToken();
        if (!token) {
          // No owner token: nothing is sent. The answer stays in this tab.
          TAB_ANSWERS.set(entry.topic, line);
        } else {
          const refused = await post({ topic: entry.topic, line }, token);
          if (refused) { note.textContent = refused; return; }
          TAB_ANSWERS.delete(entry.topic);
        }
        await onAnswer();
      });
      item.append(form);
      list.append(item);
    }
    root.append(heading, list);
  }
  return store;
}
