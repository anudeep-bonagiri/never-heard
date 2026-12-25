// The owner's one list: misses counted by week and topic, with a box to add the answer.
export const STORE_TEXT = {
  supabase: "Storage connected.",
  memory: "Supabase is not connected. Rows are kept in this dev server's memory and are lost when it stops. This is a test setup, not the live product.",
  none: "Storage is not connected. Nothing can be stored or shown yet.",
};

// Answers added without the owner's token. They live in this tab's memory only: never
// sent, never stored, gone on reload. The page gives them to this tab's assistant.
const TAB_ANSWERS = [];
export const tabAnswers = () => TAB_ANSWERS.map((row) => ({ ...row }));
export const TOKEN_KEY = "never-heard-owner-token";
const ownerToken = () => { try { return sessionStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; } };

export async function loadRows() {
  const response = await fetch("/api/rows", { cache: "no-store" });
  return response.json();
}

/** Group rows into [{week, topics: [{topic, count, kinds, answers}]}], newest week first. */
export function byWeek(rows) {
  const answers = new Map();
  for (const row of rows) if (row.kind === "answer") answers.set(row.topic, [...(answers.get(row.topic) || []), row.line]);
  const weeks = new Map();
  for (const row of rows) {
    if (row.kind === "answer") continue;
    const topics = weeks.get(row.week) || new Map();
    const entry = topics.get(row.topic) || { topic: row.topic, count: 0, kinds: new Set(), answers: answers.get(row.topic) || [] };
    entry.count += 1;
    entry.kinds.add(row.kind);
    topics.set(row.topic, entry);
    weeks.set(row.week, topics);
  }
  return [...weeks.entries()].sort((a, b) => b[0].localeCompare(a[0]))
    .map(([week, topics]) => ({ week, topics: [...topics.values()].sort((a, b) => b.count - a.count) }));
}

export async function renderOwner(root, status, onAnswer) {
  const data = await loadRows();
  status.textContent = STORE_TEXT[data.store] || STORE_TEXT.none;
  root.replaceChildren();
  const weeks = byWeek(data.rows || []);
  if (!weeks.length) {
    const empty = document.createElement("p");
    empty.textContent = "No misses reported yet.";
    root.append(empty);
    return;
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
      for (const line of entry.answers) {
        const done = document.createElement("p");
        done.className = "answered";
        done.textContent = `Your answer, live for the next question: ${line}`;
        item.append(done);
      }
      for (const row of TAB_ANSWERS.filter((row) => row.topic === entry.topic)) {
        const done = document.createElement("p");
        done.className = "answered";
        done.textContent = `Your answer, in this tab only: ${row.line}`;
        item.append(done);
      }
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
      input.placeholder = "Add the answer in one line";
      const button = document.createElement("button");
      button.textContent = "Add answer";
      const note = document.createElement("span");
      note.setAttribute("role", "status");
      form.append(input, button, note);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const line = input.value.replace(/\s+/g, " ").trim();
        if (line.length < 3 || line.length > 200) { note.textContent = "Write one line of 3 to 200 characters."; return; }
        const token = ownerToken();
        if (!token) {
          // No owner token: nothing is sent. The answer stays in this tab.
          TAB_ANSWERS.push({ topic: entry.topic, line });
        } else {
          const response = await fetch("/api/answer", { method: "POST", headers: { "content-type": "application/json", "x-owner-token": token }, body: JSON.stringify({ topic: entry.topic, line }) });
          const result = await response.json().catch(() => ({}));
          if (!result.ok) { note.textContent = result.reason || "The site did not accept the answer."; return; }
        }
        await onAnswer();
      });
      item.append(form);
      list.append(item);
    }
    root.append(heading, list);
  }
}
