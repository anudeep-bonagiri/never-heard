// stranger: a fresh clone of the last commit in a temporary folder, with no keys, runs every
// command in the README's first shell block, and carries an Apache 2.0 licence.
// Run: node checks/stranger.mjs
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { finish } from "./_page.mjs";

const root = new URL("..", import.meta.url).pathname;
const dir = await mkdtemp(join(tmpdir(), "never-heard-stranger-"));
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/SUPABASE|OTARI|OWNER_TOKEN|BASE_URL|API_KEY/.test(name)));
const deadline = Date.now() + 80000;
const problems = [];
const ran = [];
try {
  const clone = spawnSync("git", ["clone", "-q", root, dir], { encoding: "utf8" });
  if (clone.status !== 0) throw new Error(`git clone failed: ${clone.stderr.trim()}`);
  const readme = await readFile(join(dir, "README.md"), "utf8");
  const block = /```(?:shell|sh|bash)\n([\s\S]*?)```/.exec(readme);
  const commands = (block ? block[1] : "").split("\n").map((l) => l.replace(/\s+#.*$/, "").trim()).filter(Boolean);
  if (!commands.length) problems.push("expected a shell block of commands in the README; saw none");
  for (const command of commands) {
    const left = deadline - Date.now();
    if (left < 3000) { problems.push(`no time left for \`${command}\``); continue; }
    if (/\b(dev|start|serve)\b/.test(command)) {
      const port = 5600 + Math.floor(Math.random() * 300);
      const server = spawn("sh", ["-c", command], { cwd: dir, env: { ...env, PORT: String(port) }, stdio: "ignore", detached: true });
      let page = "";
      for (let i = 0; i < 40 && !page; i++) {
        await new Promise((r) => setTimeout(r, 250));
        page = await fetch(`http://127.0.0.1:${port}/`).then((r) => (r.ok ? r.text() : "")).catch(() => "");
      }
      try { process.kill(-server.pid, "SIGTERM"); } catch {}
      /Never Heard/.test(page) ? ran.push(command) : problems.push(`expected \`${command}\` to serve the page on PORT ${port}; saw ${page ? "another page" : "no answer in 10 s"}`);
    } else {
      const out = spawnSync("sh", ["-c", command], { cwd: dir, env, encoding: "utf8", timeout: Math.min(left, 60000) });
      out.status === 0 ? ran.push(command) : problems.push(`expected \`${command}\` to exit 0; saw exit ${out.status ?? "timeout"}: ${((out.stdout || "") + (out.stderr || "")).trim().split("\n").slice(-2).join(" / ").slice(0, 200)}`);
    }
  }
  const licence = await readFile(join(dir, "LICENSE"), "utf8").catch(() => "");
  if (!/Apache License/.test(licence) || !/Version 2\.0/.test(licence)) problems.push(`expected a LICENSE with the Apache License, Version 2.0 at the top of the clone; saw ${licence ? "another text" : "no LICENSE file"}`);
} catch (error) {
  problems.push(error.message.split("\n")[0]);
}
await rm(dir, { recursive: true, force: true }).catch(() => {});
finish(!problems.length, problems.length
  ? `fresh clone, no keys: ${ran.length} README commands ran (${ran.join("; ") || "none"}). Not yet: ${problems.join(" | ")}`
  : `fresh clone, no keys: all ${ran.length} README commands ran (${ran.join("; ")}) and LICENSE is Apache 2.0`);
