// Local dev server: serves site/ and runs the functions in api/ the way Vercel does.
// Run: npm run dev  (PORT=5173 by default)
// Reads .env.local when it is there. Rows stay in this process's memory, so tests never
// write to the public ledger. STORE=supabase npm run dev uses the real table.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SITE = join(ROOT, "site");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml" };
const PUBLIC_JSON = new Set(["/agent-manifest.json", "/links.json"]);

export const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    const api = /^\/api\/([a-z]+(?:\/[a-z]+)*)$/.exec(url.pathname);
    if (api && existsSync(join(ROOT, "api", `${api[1]}.js`))) {
      const handler = (await import(join(ROOT, "api", `${api[1]}.js`))).default;
      return await handler(req, res);
    }
    const rel = normalize(url.pathname.endsWith("/") ? url.pathname + "index.html" : url.pathname);
    const file = join(SITE, rel);
    if (!file.startsWith(SITE)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    const headers = { "content-type": TYPES[extname(file)] || "application/octet-stream", "cache-control": "no-store" };
    if (PUBLIC_JSON.has(rel)) headers["access-control-allow-origin"] = "*";
    res.writeHead(200, headers).end(data);
  } catch (error) {
    if (!res.headersSent) res.writeHead(error.code === "ENOENT" ? 404 : 500).end();
  }
});

if (import.meta.url === `file://${process.argv[1]}`) {
  try { process.loadEnvFile(join(ROOT, ".env.local")); } catch {}
  if (process.env.STORE !== "supabase") delete process.env.SUPABASE_URL;
  const port = Number(process.env.PORT || 5173);
  server.listen(port, "127.0.0.1", () => console.log(`Never Heard dev server: http://127.0.0.1:${port}/`));
}
