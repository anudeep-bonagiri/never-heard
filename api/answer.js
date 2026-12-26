// POST /api/answer {topic, line}: the owner adds one line that answers a topic. The
// network endpoint serves it to the next visitor's agent. The newest line for a topic is the
// one that counts, so a second line corrects the first. {topic, remove: true} takes the
// answer down. The ledger keeps a row for each change.
// The request must carry OWNER_TOKEN. With no token set on the server, nobody can add a
// shared answer. On the public drill a visitor's answer stays in their own tab (site/owner.js).
import { listed, weekOf } from "../site/never-heard.js";
import { addRows } from "./_store.js";
import { timingSafeEqual } from "node:crypto";
import { allow, readJson, send } from "./_http.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { ok: false, reason: "Use POST." });
  if (!allow(req, "answer")) return send(res, 429, { ok: false, reason: "Too many tries from this address. Try again in a minute." }, { "retry-after": "60" });
  const token = Buffer.from(process.env.OWNER_TOKEN || "");
  const given = Buffer.from(String(req.headers["x-owner-token"] || ""));
  if (!token.length) return send(res, 403, { ok: false, reason: "This site has no owner token set, so shared answers are off." });
  if (given.length !== token.length || !timingSafeEqual(given, token)) return send(res, 401, { ok: false, reason: "Owner token missing or wrong." });
  let body;
  try { body = await readJson(req); } catch { return send(res, 400, { ok: false, reason: "The body is not JSON." }); }
  const topic = String(body?.topic || "").trim();
  const line = body?.remove === true ? null : String(body?.line || "").replace(/\s+/g, " ").trim();
  if (!listed(topic)) return send(res, 400, { ok: false, reason: "Unknown topic." });
  if (line !== null && (line.length < 3 || line.length > 200)) return send(res, 400, { ok: false, reason: "Write one line of 3 to 200 characters." });
  try {
    await addRows([{ topic, kind: "answer", week: weekOf(new Date()), line }]);
  } catch (error) {
    return send(res, 503, { ok: false, reason: error.message });
  }
  return send(res, 200, { ok: true });
}
