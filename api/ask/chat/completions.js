// POST /api/ask/chat/completions: the site pays for a visitor's questions. The runtime
// calls this address with no key (llm_router.publisher_funded in agent-manifest.json).
// The function adds the site's Gemini key, sends the request to Google's OpenAI-style
// address, and streams the reply back. It keeps and logs no request or reply.
//
// The address is public, so it has limits: only this site's own agents, one model, short
// replies, small requests, a limit per visitor and a limit per day. The day's count is one
// row in Supabase, shared by every copy of this function. The visitor's count, and the
// day's count when Supabase does not answer, live in one copy's memory. The hard stop is
// the spending limit on the key itself.
import { readFile } from "node:fs/promises";
import { allow, readJson } from "../../_http.js";
import { countCall } from "../../_store.js";

const UPSTREAM = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const NETWORK = new URL("../../../site/network.base.json", import.meta.url);
const MAX_BODY = 60_000;
const MAX_REPLY_TOKENS = 400;
const perVisitor = () => Number(process.env.ASK_PER_VISITOR || 40);
const perDay = () => Number(process.env.ASK_PER_DAY || 2000);
const USED_UP = "Today's free questions are used up. Add your own key in AI model settings to go on.";
let today = "", count = 0;

// The runtime shows a plain-text refusal to the visitor word for word.
const refuse = (res, status, message) => {
  res.writeHead(status, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
  res.end(message);
};

/** The request that goes to the model, or null when it is not one of this site's agents asking. */
export function upstreamBody(body, network) {
  const system = body?.messages?.[0];
  const agents = network.tools.filter((tool) => tool.instructions).map((tool) => tool.instructions.trim());
  if (system?.role !== "system" || typeof system.content !== "string" || !agents.some((text) => system.content.startsWith(text))) return null;
  if (body.messages.length > 60) return null;
  return {
    model: network.llm_config.model_name,
    messages: body.messages,
    ...(Array.isArray(body.tools) && body.tools.length ? { tools: body.tools, tool_choice: "auto" } : {}),
    stream: true, temperature: 0, max_tokens: MAX_REPLY_TOKENS,
  };
}

export default async function handler(req, res) {
  if (req.method !== "POST") return refuse(res, 405, "Use POST.");
  if (!process.env.GEMINI_API_KEY) return refuse(res, 503, "This copy of the site has no model key. Add your own in AI model settings.");
  if (!allow(req, "ask", perVisitor(), 15_000)) return refuse(res, 429, "That was a lot of questions. Wait a minute, or add your own key in AI model settings.");
  const day = new Date().toISOString().slice(0, 10);
  if (day !== today) { today = day; count = 0; }
  if (count >= perDay()) return refuse(res, 429, USED_UP);
  let body;
  try { body = await readJson(req, MAX_BODY); } catch { return refuse(res, 400, "The request is not JSON, or it is too long."); }
  if (JSON.stringify(body).length > MAX_BODY) return refuse(res, 413, "The request is too long.");
  const send = upstreamBody(body, JSON.parse(await readFile(NETWORK, "utf8")));
  if (!send) return refuse(res, 403, "This address only answers for this site's own assistant.");
  count += 1;
  if ((await countCall(perDay())) === false) return refuse(res, 429, USED_UP);

  const stop = new AbortController();
  res.on?.("close", () => stop.abort());
  const timer = setTimeout(() => stop.abort(), 25_000);
  try {
    const once = () => fetch(UPSTREAM, {
      method: "POST", signal: stop.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.GEMINI_API_KEY}` },
      body: JSON.stringify(send),
    });
    let reply = await once().catch((error) => { if (stop.signal.aborted) throw error; return null; });
    // A model that is busy for a moment gets one more try, so the visitor does not have to.
    if (!reply || reply.status === 429 || reply.status >= 500) {
      await reply?.body?.cancel().catch(() => {});
      await new Promise((next) => setTimeout(next, 700));
      reply = await once();
    }
    if (!reply.ok || !reply.body) {
      await reply.body?.cancel().catch(() => {});
      return refuse(res, reply.status === 429 ? 429 : 502, reply.status === 429
        ? "The AI model is busy. Wait a minute and ask again."
        : "The AI model did not reply. Try again in a minute.");
    }
    res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store" });
    for await (const chunk of reply.body) res.write(chunk);
    res.end();
  } catch {
    if (!res.headersSent) return refuse(res, 504, "The AI model did not reply in time. Try again.");
    res.destroy?.();
  } finally {
    clearTimeout(timer);
  }
}
