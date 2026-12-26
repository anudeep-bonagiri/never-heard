// GET /api/network: the published agent network. The base file plus the
// owner's newest line for each topic, so a new answer is live for the next question. Public, CORS open,
// as the spec asks for network definitions.
import { readFile } from "node:fs/promises";
import { currentAnswers } from "../site/never-heard.js";
import { answerRows } from "./_store.js";
import { send } from "./_http.js";

const BASE = new URL("../site/network.base.json", import.meta.url);

export function withAnswers(network, rows) {
  const answers = currentAnswers(rows);
  if (!answers.length) return network;
  const copy = structuredClone(network);
  const front = copy.tools[0];
  front.instructions += "\nFacts the owner added later. Treat them like the facts above:\n" + answers.map((row) => `- About ${row.topic}: ${row.line}`).join("\n") + "\n";
  return copy;
}

export default async function handler(req, res) {
  const network = JSON.parse(await readFile(BASE, "utf8"));
  let rows = [];
  // With storage down the base network still serves, so the agent keeps working.
  try { rows = await answerRows(); } catch {}
  return send(res, 200, withAnswers(network, rows), { "access-control-allow-origin": "*" });
}
