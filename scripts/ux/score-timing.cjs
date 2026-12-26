// Both checkouts must be running as production builds with the local UX fixture.
// Fixed waits isolate ordering and first-paint effects. They are not live latency.
const { launch, client, path, fs, out, origins } = require("./lab.cjs");
const assert = require("node:assert/strict");
const runs = Number(process.env.UX_RUNS || 9);
const webkit = process.argv.includes("--webkit");
const engine = webkit ? "webkit" : "chrome";
const slow = { grant: 340, public: 650, protected: 950 };
const past = {
  id: "altfragen_j2_mc1_block_1",
  block: "Altfragen · J2 Block 1",
  subject: "Physiologie",
  lectureCode: "MC1",
  title: "Altfragen Block 1",
  active: true,
  tags: [],
  questionCount: 185,
  questionIds: Array.from({ length: 185 }, (_, i) => "past_" + i),
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = [];
function observe(home) {
  // The fixed exam date uses Playwright's clock. Its performance.now()
  // continues across reloads. A native mark starts at this document's
  // navigation, including the time up to the first inline script.
  const navigationMs = () => Math.round(new PerformanceMark("atlas-readiness").startTime);
  let first,
    kind,
    shifts = 0,
    ready,
    scrolled = false,
    arc;
  if (PerformanceObserver.supportedEntryTypes?.includes("layout-shift"))
    new PerformanceObserver((list) => {
      for (const item of list.getEntries()) if (!item.hadRecentInput) shifts += item.value;
    }).observe({ type: "layout-shift", buffered: true });
  function frame() {
    const area = document.querySelector(
      home ? 'main [aria-label="Lernstand"]' : 'main [aria-label="Prüfungsfortschritt"]',
    );
    if (area && home && !scrolled && innerWidth < 800) {
      area.scrollIntoView({ block: "center", behavior: "instant" });
      scrolled = true;
    }
    const ring = area?.querySelector('[role=img][aria-label*="Readiness"]');
    const label = ring?.getAttribute("aria-label") || "";
    const rect = ring?.getBoundingClientRect();
    const visible =
      rect &&
      rect.width > 0 &&
      rect.top >= 0 &&
      rect.bottom < innerHeight &&
      getComputedStyle(ring).visibility === "visible";
    if (visible && label) {
      if (!/Gesamt-Readiness 28 von 100/.test(label)) {
        window.__score = { error: "Unexpected score: " + label };
        return;
      }
      const state = ring.closest("[data-score-state]")?.dataset.scoreState || "current";
      if (first === undefined) {
        first = navigationMs();
        kind = state;
      }
      if (state === "current" && !ready) ready = navigationMs();
      if (ring.dataset.drawing === "false" && !arc) arc = navigationMs();
      if (ready && arc) {
        window.__score = { first, kind, ready, arc, shifts: +shifts.toFixed(4) };
        return;
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
async function run(browser, side, route, width, n) {
  const p = await client(browser, {
    role: "approved",
    date: "2026-12-26T12:00:00Z",
    width,
    height: width < 800 ? 844 : 900,
    size: 30,
    open: true,
  });
  const home = route === "/";
  const origin = origins[side === "vorher" ? 0 : 2];
  let requests = [];
  try {
    await p.addInitScript(observe, home);
    await p.route("**/*", async (r) => {
      const request = r.request(),
        url = new URL(request.url());
      if (!origins.includes(url.origin)) return r.abort();
      if (request.method() === "GET") {
        if (
          url.pathname.startsWith("/api/") ||
          url.pathname.includes("/rest/") ||
          url.pathname.startsWith("/auth/")
        )
          requests.push(url.pathname + (url.pathname.startsWith("/api/") ? url.search : ""));
        if (url.pathname === "/api/altfragen/kataloge") {
          await wait(slow.protected);
          return r
            .fulfill({
              json: { access: true, assessments: [{ assessment: past }] },
              headers: { "cache-control": "private, no-store" },
            })
            .catch(() => {});
        }
        if (url.pathname === "/rest/v1/altfragen_access_requests") await wait(slow.grant);
        if (url.pathname.startsWith("/api/assessments/")) await wait(slow.public);
      }
      return r.continue().catch(() => {});
    });
    for (const state of ["start", "reload"]) {
      requests = [];
      const began = performance.now();
      if (state === "start") await p.goto(origin + route, { waitUntil: "domcontentloaded" });
      else await p.reload({ waitUntil: "domcontentloaded" });
      await p.waitForFunction(() => !!window.__score);
      const times = await p.evaluate(() => window.__score);
      const elapsed = Math.round(performance.now() - began);
      assert.ok(!times.error, times.error);
      assert.equal(times.kind, side === "nachher" && state === "reload" ? "saved" : "current");
      // Independent wall time includes Playwright's dispatch and observation.
      const last = Math.max(times.ready, times.arc);
      assert.ok(
        times.first <= times.ready && last <= elapsed + 50 && elapsed - last < 1000,
        "Score timing outside this navigation: " + JSON.stringify({ ...times, elapsed }),
      );
      assert.deepEqual(p.errors, []);
      const row = { n, side, route, width, state, ...times, elapsed, requests };
      rows.push(row);
      console.log(n, side, route, width, state, times.first, times.ready, times.arc);
    }
  } finally {
    await p.done();
  }
}
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
(async () => {
  const browser = await launch(webkit);
  try {
    for (let n = 0; n < runs; n++) {
      for (const [route, width] of [
        ["/", 390],
        ["/", 1440],
        ["/progress/exams", 390],
      ])
        for (const side of n % 2 ? ["nachher", "vorher"] : ["vorher", "nachher"])
          await run(browser, side, route, width, n);
      fs.writeFileSync(
        path.join(out, "messungen", "score-" + engine + "-raw.json"),
        JSON.stringify(rows, null, 2),
      );
    }
    const groups = {};
    for (const row of rows) (groups[[row.route, row.width, row.state, row.side].join(" ")] ??= []).push(row);
    const results = Object.entries(groups).map(([group, samples]) => ({
      group,
      n: samples.length,
      ...Object.fromEntries(
        ["first", "ready", "arc", "shifts"].map((name) => [name, median(samples.map((x) => x[name]))]),
      ),
    }));
    fs.writeFileSync(
      path.join(out, "messungen", "score-" + engine + ".json"),
      JSON.stringify({ engine, slow, results }, null, 2),
    );
    console.table(results);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
