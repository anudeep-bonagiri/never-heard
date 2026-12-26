import { loadRows, STORE_TEXT } from "./owner.js";
const data = await loadRows();
document.querySelector("#store-status").textContent = `${STORE_TEXT[data.store] || STORE_TEXT.none} ${data.rows.length} ${data.rows.length === 1 ? "row" : "rows"}${data.newestOnly ? ", the newest ones only" : ""}.`;
const body = document.querySelector("#ledger-rows");
for (const row of data.rows) {
  const tr = document.createElement("tr");
  for (const value of [row.id, row.week, row.kind, row.topic, row.line ?? (row.kind === "answer" ? "(removed)" : "")]) {
    const td = document.createElement("td");
    td.textContent = String(value);
    tr.append(td);
  }
  body.append(tr);
}
