// Small helpers so each function runs the same on Vercel and on the dev server.
export async function readJson(req, limit = 4096) {
  if (req.body && typeof req.body === "object") return req.body;
  let text = typeof req.body === "string" ? req.body : "";
  if (!text) for await (const chunk of req) { text += chunk; if (text.length > limit) throw new Error("Body too large."); }
  if (text.length > limit) throw new Error("Body too large.");
  return JSON.parse(text || "{}");
}

// A small bucket per caller: `burst` requests at once, then one more every `every` ms. A
// request can cost more than one: a report costs one for each line it stores.
// It lives in this function instance's memory, so it slows a flood from one address. It
// is not a shared counter across instances.
const buckets = new Map();
export function allow(req, name, burst = 10, every = 6000, cost = 1) {
  // Vercel sets x-forwarded-for itself. Anywhere else the header is the caller's word, so use the socket.
  const who = (process.env.VERCEL && String(req.headers?.["x-forwarded-for"] || "").split(",")[0].trim()) || req.socket?.remoteAddress || "unknown";
  const key = `${name} ${who}`, now = Date.now();
  const bucket = buckets.get(key) || { left: burst, at: now };
  bucket.left = Math.min(burst, bucket.left + (now - bucket.at) / every);
  bucket.at = now;
  if (buckets.size > 5000 && !buckets.has(key)) buckets.clear();
  buckets.set(key, bucket);
  if (bucket.left < cost) return false;
  bucket.left -= cost;
  return true;
}

/** For tests only. */
export function clearLimits() { buckets.clear(); }

export function send(res, status, data, headers = {}) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers });
  res.end(JSON.stringify(data));
}
