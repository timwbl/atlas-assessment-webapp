// Build outside the checkout. The temporary browser has no access to other origins.
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { spawn } = require("node:child_process"),
  { once } = require("node:events");
const { launchBrowser } = require("../test-browser.cjs");
const { createServer } = require("node:net");
const isolated = fs.mkdtempSync(path.join(os.tmpdir(), "atlas-editorial-"));
const root = process.cwd(),
  app = "http://127.0.0.1:47960",
  db = "http://127.0.0.1:47961";
const allowed = [app, db],
  check = process.argv[2] === "check";
let browser;
const children = new Set();
const env = Object.fromEntries(
  [
    "HOME",
    "PATH",
    "TMPDIR",
    "SystemRoot",
    "LANG",
    "TERM",
    "PLAYWRIGHT_BROWSERS_PATH",
    "NEXT_TELEMETRY_DISABLED",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "NEXT_PUBLIC_ATLAS_PLUS_PREVIEW",
    "NEXT_PUBLIC_ATLAS_ACTIVITY",
    "ATLAS_ADMIN_PASSWORD",
    "ADMIN_SESSION_SECRET",
    "ATLAS_EDITORIAL_FIXTURE",
    "ATLAS_BILLING_MODE",
    "MAINTENANCE_MODE",
  ]
    .filter((k) => process.env[k])
    .map((k) => [k, process.env[k]]),
);
function stop() {
  for (const child of children) if (child.exitCode === null) child.kill("SIGTERM");
}
process.once("exit", stop);
process.once("SIGINT", () => {
  stop();
  void browser?.close();
});
process.once("SIGTERM", () => {
  stop();
  void browser?.close();
});
function start(args) {
  const child = spawn(process.execPath, args, { cwd: isolated, env, stdio: ["ignore", "inherit", "inherit"] });
  children.add(child);
  child.once("exit", () => children.delete(child));
  return child;
}
async function ready(child, url) {
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null || child.signalCode)
      throw Error("Lokaler Dienst konnte nicht gestartet werden.");
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(800), redirect: "error" });
      await res.arrayBuffer();
      if (res.ok || res.status === 401) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw Error("Lokaler Dienst nicht bereit.");
}
async function main() {
  if (
    env.ATLAS_EDITORIAL_FIXTURE !== "local-only" ||
    env.NEXT_PUBLIC_SUPABASE_URL !== db ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY !== "local-fixture"
  )
    throw Error("Bitte über run-local.sh starten.");
  console.log("ATLAS · Lokale Testumgebung. Änderungen bleiben nur bis zum Schliessen des Fensters erhalten.");
  for (const port of [47960, 47961]) {
    const probe = createServer();
    probe.listen(port, "127.0.0.1");
    await once(probe, "listening");
    probe.close();
    await once(probe, "close");
  }
  for (const name of [
    "app",
    "archive",
    "assets",
    "components",
    "lib",
    "middleware.ts",
    "next.config.ts",
    "package-lock.json",
    "package.json",
    "postcss.config.js",
    "public",
    "scripts",
    "supabase",
    "tailwind.config.ts",
    "tsconfig.json",
    "types",
    ".eslintrc.json",
  ]) {
    if (fs.existsSync(name)) fs.cpSync(path.join(root, name), path.join(isolated, name), { recursive: true });
  }
  fs.symlinkSync(fs.realpathSync("node_modules"), path.join(isolated, "node_modules"), "dir");
  const next = "node_modules/next/dist/bin/next";
  if ((await once(start([next, "build"]), "exit"))[0] !== 0)
    throw Error("Testversion konnte nicht erstellt werden.");
  const data = start(["scripts/editorial/local.cjs"]);
  await ready(data, db + "/auth/v1/user");
  const site = start([next, "start", "--hostname", "127.0.0.1", "--port", "47960"]);
  await ready(site, app + "/api/admin/access");
  browser = await launchBrowser("chromium", { headless: check });
  const context = await browser.newContext({
    viewport: check ? { width: 1440, height: 1000 } : null,
    locale: "de-CH",
    timezoneId: "Europe/Zurich",
    serviceWorkers: "block",
  });
  await context.route("**/*", (r) =>
    allowed.includes(new URL(r.request().url()).origin) ? r.continue() : r.abort(),
  );
  await context.addInitScript((site) => {
    if (location.origin === site && !sessionStorage.getItem("demo")) {
      localStorage.setItem(
        "atlas-supabase-session-v1",
        JSON.stringify({
          user: { id: "00000000-0000-4000-8000-000000000001", email: "admin@example.invalid" },
          access_token: "fixture-admin",
        }),
      );
      sessionStorage.setItem("demo", "1");
    }
  }, app);
  const page = await context.newPage();
  await page.goto(app + "/admin", { waitUntil: "domcontentloaded" });
  await page.getByText("Lösung möglicherweise falsch", { exact: false }).first().waitFor({ timeout: 30000 });
  console.log("Vorschau bereit. Das Schliessen des Fensters beendet beide lokalen Dienste.");
  if (check) {
    await page.getByRole("button", { name: "Nächsten Fall prüfen" }).click();
    await page.getByText("2 offene Meldungen", { exact: false }).first().waitFor();
    console.log("Lokaler Probestart und Prüffall erfolgreich.");
  } else await Promise.race([once(page, "close"), once(browser, "disconnected")]);
}
main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await browser?.close().catch(() => {});
    stop();
    await Promise.all([...children].map((child) => once(child, "close")));
    fs.rmSync(isolated, { recursive: true, force: true });
  });
