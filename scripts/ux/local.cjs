// Local-only launcher. No service is exposed to the LAN. This process never
// stops or reuses a listener started in another worktree.
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const root = path.resolve(__dirname, "../..");
process.chdir(root);
const node = process.execPath,
  host = "127.0.0.1";
const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  LANG: process.env.LANG,
  TMPDIR: process.env.TMPDIR,
  NEXT_TELEMETRY_DISABLED: "1",
  NEXT_PUBLIC_ATLAS_ACTIVITY: "1",
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:49381",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "local-ux-fixture",
  NEXT_PUBLIC_ATLAS_PLUS_PREVIEW: "true",
  ATLAS_ADMIN_PASSWORD: "local-only-fixture",
  ADMIN_SESSION_SECRET: "atlas-local-integration-test",
  ATLAS_SUPPORT_ENABLED: "false",
  ATLAS_BILLING_MODE: "off",
};
const children = new Set();
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill("SIGTERM");
}
for (const sig of ["SIGTERM", "SIGINT"]) process.once(sig, () => stop());
function launch(...args) {
  const child = spawn(node, args, { env, cwd: root, stdio: "inherit" });
  children.add(child);
  child.once("exit", () => {
    children.delete(child);
    if (!stopping) stop(1);
  });
  child.once("error", (e) => {
    console.error(e.message);
    stop(1);
  });
}
async function testPort(port) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", () =>
      reject(new Error("Port " + port + " ist belegt. Eine laufende Vorschau bleibt unverändert.")),
    );
    server.listen(port, host, () => server.close(resolve));
  });
}
async function available(url, options = {}) {
  for (let i = 0; i < 100 && !stopping; i++) {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(1500) }).catch(() => null);
    if (response?.ok) {
      await response.arrayBuffer();
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw Error("Der lokale Server ist nicht erreichbar.");
}
async function main() {
  if (![20, 21, 22].includes(+process.versions.node.split(".")[0])) throw Error("Node 22 verwenden.");
  const branch = execFileSync("git", ["branch", "--show-current"], { encoding: "utf8" }).trim();
  if (branch !== "feature/atlas-ux-performance") throw Error("Bitte den isolierten UX-Worktree verwenden.");
  if (fs.readdirSync(root).some((f) => /^\.env(?:\.(local|production|production\.local))?$/.test(f)))
    throw Error("Die Vorschau verwendet einen Worktree ohne .env-Dateien.");
  for (const port of [49383, 49382, 49381]) await testPort(port);
  const next = "node_modules/next/dist/bin/next";
  if (!fs.existsSync(next)) throw Error("Zuerst npm ci im UX-Worktree ausführen.");
  if (process.argv.includes("--check")) {
    console.log("Worktree und Ports geprüft.");
    return;
  }
  // Always build with the loopback configuration. Never use a pre-existing
  // production bundle with a baked-in external database URL.
  execFileSync("npm", ["run", "build"], { env, stdio: "inherit" });
  if (stopping) return;
  launch("scripts/ux/fixture.cjs");
  await available("http://127.0.0.1:49381/seed", { method: "POST", body: '{"size":0}' });
  launch(next, "start", "--hostname", host, "--port", "49382");
  await available("http://127.0.0.1:49382/assessments");
  launch("scripts/ux/preview.cjs");
  await available("http://127.0.0.1:49383/assessments");
  console.log("Übungen mit Testkonto  http://127.0.0.1:49383/demo?seite=suche");
  console.log("Übersicht mit Testkonto  http://127.0.0.1:49383/demo");
  console.log("Zum Beenden Ctrl+C drücken.");
}
main().catch((e) => {
  console.error(e.message);
  stop(1);
});
