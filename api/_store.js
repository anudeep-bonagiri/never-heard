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

export async function allRows() {
  const name = storeName();
  if (name === "none") throw new Error("Storage is not connected.");
  if (name === "supabase") return supabase(`${TABLE}?select=id,topic,kind,week,line&order=id.asc`);
  return memory.map((row) => ({ ...row }));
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
