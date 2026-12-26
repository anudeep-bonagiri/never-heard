// POST /api/report {lines: [...]}: the only way a visitor's browser writes to the site.
// It keeps a topic, a kind and a week from each line and drops everything else. A line
// that is not in the exact form the visitor's card shows is refused. A topic is stored
// only if it is a name in TOPICS (site/never-heard.js). Any other topic is stored as
// "other", so no caller can write words of their own. A topic is stored once per post.
// One address gets 10 lines at once, then one every 6 seconds.
import { MAX_LINES, parseLine, weekOf } from "../site/never-heard.js";
import { addRows } from "./_store.js";
import { allow, readJson, send } from "./_http.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { ok: false, reason: "Use POST." });
  const slow = () => send(res, 429, { ok: false, reason: "Too many reports from this address. Try again in a minute." }, { "retry-after": "60" });
  if (!allow(req, "report")) return slow();
  let body;
  try { body = await readJson(req); } catch { return send(res, 400, { ok: false, reason: "The body is not JSON." }); }
  const lines = body?.lines;
  if (!Array.isArray(lines) || !lines.length || lines.length > MAX_LINES) return send(res, 400, { ok: false, reason: `Send 1 to ${MAX_LINES} lines.` });
  const read = lines.map(parseLine);
  if (read.some((row) => !row)) return send(res, 400, { ok: false, reason: "A line is not a topic line." });
  const parsed = read.filter((row, at) => read.findIndex((other) => other.topic === row.topic) === at);
  // The post itself cost one. Each line after the first costs one more.
  if (parsed.length > 1 && !allow(req, "report", 10, 6000, parsed.length - 1)) return slow();
  const week = weekOf(new Date());
  try {
    await addRows(parsed.map((row) => ({ topic: row.topic, kind: row.kind, week, line: null })));
  } catch (error) {
    return send(res, 503, { ok: false, reason: error.message });
  }
  return send(res, 200, { ok: true, stored: parsed.length });
}
