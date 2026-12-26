// Where rows live. Supabase when its keys are set. On a developer's machine with no
// keys, rows live in this process's memory and the pages say so. Never on Vercel.
const TABLE = "never_heard_rows";
const memory = [];

export function storeName() {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) return "supabase";
  if (process.env.VERCEL) return "none";
  return "memory";
}

async function supabase(path, init = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const response = await fetch(`${process.env.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", prefer: "return=representation", ...(init.headers || {}) },
  });
  if (!response.ok) throw new Error(`Storage answered ${response.status}.`);
  return response.json();
}

/** Add rows of {topic, kind, week, line}. line is null except for an owner's answer. */
export async function addRows(rows) {
  const name = storeName();
  if (name === "none") throw new Error("Storage is not connected.");
  if (name === "supabase") return supabase(TABLE, { method: "POST", body: JSON.stringify(rows) });
  for (const row of rows) memory.push({ id: memory.length + 1, ...row });
  return rows;
}

const COLUMNS = "select=id,topic,kind,week,line";
// Supabase sends at most 1,000 rows for one request, so the ledger is read in pages.
const PAGE = 1000;
/** The most rows the ledger address sends. A reply on Vercel can be 4.5 MB, about 50,000 rows. */
export const LEDGER_ROWS = 20_000;

/** The newest LEDGER_ROWS rows, oldest first. */
export async function allRows() {
  const name = storeName();
  if (name === "none") throw new Error("Storage is not connected.");
  if (name === "memory") return memory.slice(-LEDGER_ROWS).map((row) => ({ ...row }));
  const rows = [];
  while (rows.length < LEDGER_ROWS) {
    const page = await supabase(`${TABLE}?${COLUMNS}&order=id.desc&limit=${PAGE}&offset=${rows.length}`);
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return rows.reverse();
}

/** The owner's rows only, oldest first. Read apart, so no number of reports can push them out. */
export async function answerRows() {
  const name = storeName();
  if (name === "none") throw new Error("Storage is not connected.");
  if (name === "memory") return memory.filter((row) => row.kind === "answer").map((row) => ({ ...row }));
  return (await supabase(`${TABLE}?${COLUMNS}&kind=eq.answer&order=id.desc&limit=${PAGE}`)).reverse();
}

/**
 * Count one paid model call against today's limit, shared by every copy of the function.
 * true: go on. false: today's limit is reached. null: storage is not there or did not
 * answer in 2 seconds, and the caller falls back to its own count.
 */
export async function countCall(cap) {
  if (storeName() !== "supabase") return null;
  try {
    return (await supabase("rpc/never_heard_call", { method: "POST", body: JSON.stringify({ cap }), signal: AbortSignal.timeout(2000) })) === true;
  } catch { return null; }
}

/** For tests only. */
export function clearMemory() { memory.length = 0; }
