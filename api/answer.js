// POST /api/answer {topic, line}: the owner adds one line that answers a topic. The
// network endpoint serves it to the next visitor's agent.
// With OWNER_TOKEN set, the request must carry it. On the public drill it is unset, so
// any visitor can play the owner.
import { weekOf } from "../site/never-heard.js";
import { addRows } from "./_store.js";
import { readJson, send } from "./_http.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { ok: false, reason: "Use POST." });
  const token = process.env.OWNER_TOKEN;
  if (token && req.headers["x-owner-token"] !== token) return send(res, 401, { ok: false, reason: "Owner token missing or wrong." });
  let body;
  try { body = await readJson(req); } catch { return send(res, 400, { ok: false, reason: "The body is not JSON." }); }
  const topic = String(body?.topic || "").trim();
  const line = String(body?.line || "").replace(/\s+/g, " ").trim();
  if (!/^[a-z0-9][a-z0-9 -]{0,39}$/.test(topic)) return send(res, 400, { ok: false, reason: "Unknown topic." });
  if (line.length < 3 || line.length > 200) return send(res, 400, { ok: false, reason: "Write one line of 3 to 200 characters." });
  try {
    await addRows([{ topic, kind: "answer", week: weekOf(new Date()), line }]);
  } catch (error) {
    return send(res, 503, { ok: false, reason: error.message });
  }
  return send(res, 200, { ok: true });
}
