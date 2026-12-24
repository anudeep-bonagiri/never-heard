// Small helpers so each function runs the same on Vercel and on the dev server.
export async function readJson(req, limit = 4096) {
  if (req.body && typeof req.body === "object") return req.body;
  let text = typeof req.body === "string" ? req.body : "";
  if (!text) for await (const chunk of req) { text += chunk; if (text.length > limit) throw new Error("Body too large."); }
  if (text.length > limit) throw new Error("Body too large.");
  return JSON.parse(text || "{}");
}

export function send(res, status, data, headers = {}) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers });
  res.end(JSON.stringify(data));
}
