// GET /api/rows: every row the site has ever stored. Public on purpose: this is the
// ledger, and the owner's list is the same rows grouped by week.
import { allRows, LEDGER_ROWS, storeName } from "./_store.js";
import { send } from "./_http.js";

export default async function handler(req, res) {
  if (req.method !== "GET") return send(res, 405, { ok: false, reason: "Use GET." });
  const store = storeName();
  try {
    const rows = await allRows();
    return send(res, 200, { ok: true, store, rows, newestOnly: rows.length >= LEDGER_ROWS });
  } catch (error) {
    return send(res, 503, { ok: false, store, reason: error.message, rows: [] });
  }
}
