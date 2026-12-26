// Production navigation timing. Never use page.route here (it disables Chromium's HTTP cache).
const { launch, client, log, selectors, url, base, phase, after, target } = require("./lab.cjs");
const { gzipSync } = require("node:zlib");
const runs = Number(process.env.UX_RUNS || 10);
const samples = [];
const separateCpu = process.argv.includes("--main-thread");
function observe({ selector, route, id }) {
  performance.setResourceTimingBufferSize(1000);
  const m = (window.__ux = { lcp: 0, cls: 0, long: [], action: 0, rendered: 0, content: 0 });
  let windowStart = -2000,
    windowEnd = windowStart,
    cluster = 0;
  const observe = (type, f) =>
    new PerformanceObserver((l) => l.getEntries().forEach(f)).observe({ type, buffered: true });
  observe("largest-contentful-paint", (e) => {
    m.lcp = e.startTime;
    m.lcpElement = e.element?.tagName + " " + e.element?.className;
  });
  observe("layout-shift", (e) => {
    if (e.hadRecentInput) return;
    if (e.startTime - windowEnd > 1000 || e.startTime - windowStart > 5000) {
      windowStart = e.startTime;
      cluster = 0;
    }
    windowEnd = e.startTime;
    cluster += e.value;
    m.cls = Math.max(m.cls, cluster);
    if (e.value > 0.01)
      (m.shifts ??= []).push([
        e.startTime,
        e.value,
        e.sources.map((s) => s.node?.className?.toString()?.slice(0, 55)),
      ]);
  });
  observe("longtask", (e) => m.long.push([e.startTime, e.duration]));
  const frame = () => {
    const el = [...document.querySelectorAll(selector)].find(
      (el) =>
        el.getClientRects().length &&
        !el.disabled &&
        !el.closest("[inert]") &&
        (route !== "home" || el.href.includes(id)),
    );
    if (el) {
      if (!m.rendered) m.rendered = performance.now();
      const rect = el.getBoundingClientRect();
      const visible = rect.y >= 0 && rect.y + rect.height / 2 < innerHeight;
      if (!m.action && !document.querySelector('dialog[open], [data-atlas-intro]')) {
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        if (visible && el.contains(hit)) {
          m.action = performance.now();
          m.y = rect.y;
        } else if (!visible) {
          m.belowFold = rect.y;
        }
      }
      const full =
        route === "library"
          ? document.querySelector('main a[href*="/assessment/"]')
          : route === "home"
            ? document.querySelector("main [role=progressbar],main svg circle, main [data-readiness]")
            : route === "detail"
              ? document.querySelector("main h1")
              : document.querySelector(".quiz-question-title");
      if (full && !m.content) m.content = performance.now();
    }
    if (!m.action || !m.content) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
async function run(b, route, i, slow = false, intro = false) {
  const p = await client(b, { open: ["home", "resume"].includes(route), intro, block: true });
  const cd = await p.context().newCDPSession(p);
  await cd.send("Network.enable");
  await cd.send("Performance.enable");
  await p.addInitScript(observe, { route, selector: selectors[route], id: target.id });
  if (slow) {
    await cd.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await cd.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 120,
      downloadThroughput: 1600000 / 8,
      uploadThroughput: 750000 / 8,
      connectionType: "cellular3g",
    });
  }
  let net = new Map();
  cd.on("Network.requestWillBeSent", (r) =>
    net.set(r.requestId, {
      path: r.request.method + " " + r.request.url.replace(/^http:\/\/127.0.0.1:\d+/, "").split("?")[0],
      type: r.type,
    }),
  );
  cd.on("Network.loadingFinished", (r) => {
    const entry = net.get(r.requestId);
    if (entry) entry.bytes = r.encodedDataLength;
  });
  cd.on("Network.loadingFailed", (r) => {
    const entry = net.get(r.requestId);
    if (entry) entry.failed = true;
  });
  for (const kind of ["kalt", "warm"]) {
    net = new Map();
    const stats = async () =>
      Object.fromEntries((await cd.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
    const start = await stats();
    if (kind === "kalt") await p.goto(url[route], { waitUntil: "domcontentloaded", timeout: 40000 });
    else await p.reload({ waitUntil: "domcontentloaded", timeout: 40000 });
    await p
      .waitForFunction(() => window.__ux?.action && window.__ux.content, null, { timeout: slow ? 30000 : 8500 })
      .catch(() => {});
    await p.waitForTimeout(slow ? 1700 : 450);
    // The slow quiz still loads its readiness data after the question is usable.
    // Include any outstanding traffic in the full-content and byte measurements.
    const outstanding = () =>
      [...net.values()].filter(
        (r) =>
          r.bytes == null && !r.failed && ["Fetch", "XHR", "Document", "Script", "Stylesheet"].includes(r.type),
      );
    const deadline = Date.now() + 12000;
    while (outstanding().length && Date.now() < deadline) await p.waitForTimeout(160);
    await p.waitForTimeout(100);
    const data = await p.evaluate(() => {
      const n = performance.getEntriesByType("navigation")[0];
      const resources = performance
        .getEntriesByType("resource")
        .filter((e) => e.name.includes("/api/") || e.name.includes("/auth/") || e.name.includes("/rest/"));
      return {
        ...window.__ux,
        ttfb: n.responseStart,
        htmlMs: n.responseEnd - n.responseStart,
        total: Math.max(window.__ux.content, ...resources.map((e) => e.responseEnd)),
        fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime,
        api: resources.map((e) => [
          e.name.split("?")[0].split("/").slice(3).join("/"),
          Math.round(e.startTime),
          Math.round(e.responseStart - e.startTime),
          Math.round(e.duration),
          e.transferSize,
        ]),
      };
    });
    const stop = await stats(),
      req = [...net.values()].filter((r) => r.bytes != null);
    const times = {};
    for (const key of ["ScriptDuration", "LayoutDuration", "RecalcStyleDuration", "TaskDuration"])
      times[key] = stop[key] * 1000;
    // A fresh document resets the renderer's duration counters even when
    // the HTTP cache is warm. Keep raw previous values to audit this.
    if (separateCpu)
      times.beforeNavigation = Object.fromEntries(
        ["ScriptDuration", "LayoutDuration", "RecalcStyleDuration", "TaskDuration"].map((k) => [
          k,
          start[k] * 1000,
        ]),
      );
    const count = {};
    for (const r of req) count[r.path] = (count[r.path] || 0) + 1;
    const bytes = (type) => req.reduce((n, r) => n + (!type || r.type === type ? r.bytes : 0), 0);
    const sample = {
      route,
      i,
      kind,
      slow,
      intro,
      ...data,
      ...times,
      wire: bytes(),
      js: bytes("Script"),
      css: bytes("Stylesheet"),
      requests: req.length,
      unfinished: outstanding().map((r) => r.path),
      duplicates: Object.fromEntries(Object.entries(count).filter(([, v]) => v > 1)),
      errors: p.errors.slice(),
    };
    if (!data.action || !data.content)
      console.log("Missing", route, (await p.locator("body").innerText()).slice(0, 300));
    samples.push(sample);
    console.log(
      route,
      i,
      kind,
      slow ? "slow" : intro ? "intro" : "",
      Math.round(data.action),
      Math.round(data.content),
      Math.round(data.lcp),
      data.cls.toFixed(3),
      bytes(),
    );
    log((separateCpu ? "cpu" : "laden") + (process.env.UX_SLOW ? "-slow" : runs < 10 ? "-probe" : ""), samples);
  }
  await p.done();
}
async function main() {
  const b = await launch(false);
  try {
    const buf = Buffer.from(await (await fetch(base + "/api/assessments/summaries")).arrayBuffer());
    const data = JSON.parse(buf);
    if (!separateCpu)
      log("katalog", {
        raw: buf.length,
        gzip: gzipSync(buf).length,
        rows: data.assessments.length,
        questions: data.assessments.reduce((n, r) => n + (r.assessment?.questionCount || 0), 0),
        omit: gzipSync(JSON.stringify(data, (k, v) => (k === "sourceSummary" ? undefined : v))).length,
        browser: b.version(),
      });
    const routes = ["home", "library", "detail", "quiz", "resume"];
    if (process.env.UX_SLOW) {
      for (const route of routes) await run(b, route, 1, true);
      return;
    }
    for (let i = 1; i <= runs; i++) for (const route of routes) await run(b, route, i);
    if (runs >= 10) for (let i = 1; i <= runs; i++) await run(b, "home", i, false, true);
    if (runs >= 10 && !separateCpu) for (const route of routes) await run(b, route, 1, true);
  } finally {
    await b.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
