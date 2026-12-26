require("./load.cjs");
const { launchBrowser } = require("../test-browser.cjs"),
  fs = require("node:fs"),
  path = require("node:path");
const { loadAssessmentFiles } = require("../../lib/serverAssessments");
const out = process.env.OUT || "../outputs/ATLAS-Admin";
const before = process.argv.includes("--before");
const app = before && process.argv.includes("--separate") ? "http://127.0.0.1:47962" : "http://127.0.0.1:47960";
const repeat = process.argv.includes("--repeat") ? 5 : 1;
fs.mkdirSync(path.join(out, "Messwerte"), { recursive: true });
async function run() {
  const browser = await launchBrowser("chromium");
  try {
    const data = before ? await loadAssessmentFiles() : [];
    for (const multiplier of [1, 3]) {
      const measurements = [];
      for (let run = 0; run < repeat; run++) {
        const context = await browser.newContext({
          viewport: { width: 1440, height: 980 },
          locale: "de-CH",
          timezoneId: "Europe/Zurich",
          serviceWorkers: "block",
          reducedMotion: "reduce",
        });
        const page = await context.newPage(),
          client = await context.newCDPSession(page);
        await client.send("Performance.enable");
        const metrics = async () =>
          Object.fromEntries(
            (await client.send("Performance.getMetrics")).metrics
              .filter((m) => ["JSHeapUsedSize", "Nodes", "TaskDuration"].includes(m.name))
              .map((m) => [m.name, m.value]),
          );
        await page.addInitScript(() =>
          localStorage.setItem(
            "atlas-supabase-session-v1",
            JSON.stringify({
              user: { id: "00000000-0000-4000-8000-000000000001", email: "admin@example.invalid" },
              access_token: "fixture-admin",
            }),
          ),
        );
        let bytes = 0;
        const requests = [];
        const body = before
          ? JSON.stringify({
              assessments: Array.from({ length: multiplier }, (_, i) =>
                data.map((s) =>
                  i ? { ...s, assessment: { ...s.assessment, id: s.assessment.id + "-copy" + i } } : s,
                ),
              ).flat(),
            })
          : "";
        await page.route("**/*", async (route) => {
          const req = route.request(),
            u = new URL(req.url()),
            p = u.pathname;
          if (u.origin !== app && u.origin !== "http://127.0.0.1:47961") return route.abort();
          if (before && p === "/api/assessments/full") {
            bytes += Buffer.byteLength(body);
            return route.fulfill({ body, contentType: "application/json" });
          }
          if (before && p === "/api/admin/access") return route.fulfill({ json: { ok: true } });
          if (before && u.origin !== app)
            return route.fulfill({
              json: [],
              headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" },
            });
          if (!before && p === "/api/admin/editorial") {
            const response = await route.fetch({
              headers: { ...req.headers(), "x-fixture-scale": String(multiplier) },
            });
            bytes += (await response.body()).length;
            return route.fulfill({ response });
          }
          return route.continue();
        });
        page.on("pageerror", (e) => console.log(e.message));
        page.on("response", (res) => {
          if (res.url().startsWith(app)) requests.push(res.url().replace(app, "").split("?")[0]);
        });
        const t = Date.now();
        await page.goto(app + "/admin#quality", { waitUntil: "domcontentloaded" });
        const mark = page
          .locator(before ? ".admin-quality-list article, .admin-quality-row" : "[data-case]")
          .first();
        try {
          await mark.waitFor({ timeout: 18000 });
        } catch {
          console.log((await page.locator("body").innerText()).slice(0, 750), requests.slice(-14));
          throw new Error("missing list");
        }
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const elapsed = Date.now() - t,
          heap = await metrics();
        await page.screenshot({
          path: path.join(out, (before ? "Vorher" : "Nachher") + "-" + multiplier + ".png"),
        });
        const field = page.getByPlaceholder("Frage, Code oder Konzept").first();
        const start = Date.now();
        await field.fill("zzznulllistxx");
        await mark.waitFor({ state: "detached", timeout: 4000 });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const result = {
          multiplier,
          elapsed,
          search: Date.now() - start,
          bytes,
          heap,
          after: await metrics(),
          requests: requests.length,
        };
        measurements.push(result);
        await context.close();
      }
      const median = (f) => measurements.map(f).sort((a, b) => a - b)[Math.floor(repeat / 2)];
      const summary = {
        multiplier,
        repeat,
        cold: measurements[0].elapsed,
        elapsed: median((r) => r.elapsed),
        search: median((r) => r.search),
        bytes: median((r) => r.bytes),
        heap: { JSHeapUsedSize: median((r) => r.heap.JSHeapUsedSize), Nodes: median((r) => r.heap.Nodes) },
        measurements,
      };
      console.log(JSON.stringify({ ...summary, measurements: undefined }));
      fs.writeFileSync(
        path.join(out, "Messwerte", (before ? "vorher" : "nachher") + multiplier + ".json"),
        JSON.stringify(summary, null, 2),
      );
    }
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
