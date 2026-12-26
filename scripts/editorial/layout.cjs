const { launchBrowser } = require("../test-browser.cjs");
const assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs");
const origin = "http://127.0.0.1:47960",
  api = "http://127.0.0.1:47961",
  out = process.env.OUT || "../outputs/ATLAS-Admin";
const useWebkit = process.argv.includes("--webkit"),
  quick = process.argv.includes("--quick");
async function run() {
  assert.ok((await fetch(api + "/reset", { method: "POST" })).ok);
  const browser = await launchBrowser(useWebkit ? "webkit" : "chromium");
  const errors = [],
    results = [];
  const context = await browser.newContext({
    locale: "de-CH",
    timezoneId: "Europe/Zurich",
    serviceWorkers: "block",
    reducedMotion: "reduce",
  });
  await context.addInitScript(() =>
    localStorage.setItem(
      "atlas-supabase-session-v1",
      JSON.stringify({
        user: { id: "00000000-0000-4000-8000-000000000001", email: "admin@example.invalid" },
        access_token: "fixture-admin",
      }),
    ),
  );
  await context.route("**/*", (route) =>
    [origin, api].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort(),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(11000);
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name) => page.getByRole("button", { name, exact: true }).first();
  const label = (name) => page.getByLabel(name, { exact: true }).first();
  const visible = (t) => page.getByText(t, { exact: false }).first().waitFor();
  const prefix = useWebkit ? "WebKit-" : "";
  const checks = path.join(out, "Ansichten");
  fs.mkdirSync(checks, { recursive: true });
  try {
    for (const width of quick ? [390, 768, 2560] : [390, 768, 1440, 2560])
      for (const scheme of quick ? ["light"] : ["light", "dark"]) {
        const height = width === 390 ? 844 : width === 768 ? 1024 : width === 1440 ? 1000 : 1440;
        const shot = async (name) => {
          const key = prefix + name + "-" + width + "-" + scheme;
          await page.mouse.move(1, 1);
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(165);
          const measure = await page.evaluate(() => {
            const detail = document.querySelector("aside[aria-label=Prüffall]");
            return {
              viewport: innerWidth,
              scroll: document.documentElement.scrollWidth,
              detail: detail ? [detail.clientWidth, detail.scrollWidth] : null,
              overflow: [...document.querySelectorAll("main *")]
                .filter(
                  (x) =>
                    !["INPUT", "TEXTAREA", "SELECT"].includes(x.tagName) &&
                    x.clientWidth &&
                    x.scrollWidth > x.clientWidth + 4 &&
                    getComputedStyle(x).overflowX === "visible" &&
                    x.getBoundingClientRect().width > 0,
                )
                .slice(0, 6)
                .map((x) => [x.tagName, String(x.className).slice(0, 42), x.scrollWidth - x.clientWidth]),
            };
          });
          if (process.argv.includes("--axe") && [390, 1440].includes(width)) {
            if (!(await page.evaluate(() => !!window.axe)))
              await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
            measure.violations = await page.evaluate(async () =>
              (
                await window.axe.run(document, {
                  runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
                })
              ).violations.map((x) => [
                x.id,
                x.nodes.length,
                x.nodes.slice(0, 3).map((y) => [y.target[0], y.failureSummary.slice(0, 240)]),
              ]),
            );
            if (measure.violations.length)
              console.log(
                "axe",
                key,
                measure.violations.map((v) => v.slice(0, 2)),
              );
          }
          const file = path.join(checks, key + ".png");
          await page.screenshot({ path: file, animations: "disabled" });
          results.push({ key, ...measure });
          if (measure.violations?.length) errors.push([key, measure.violations]);
          if (measure.scroll > width + 1 || (measure.detail && measure.detail[1] > measure.detail[0] + 1))
            errors.push([key, measure]);
          if (measure.overflow.length) console.log(key, measure.overflow);
          if (!useWebkit && width === 390 && name === "Pruefen" && scheme === "light")
            fs.copyFileSync(file, path.join(out, "Mobil.png"));
        };
        console.log(width, scheme);
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(origin + "/admin#overview", { waitUntil: "domcontentloaded" });
        await visible("Spitze 38");
        await button("Nächsten Fall prüfen").waitFor();
        await shot("Uebersicht");
        await page.keyboard.press("Control+k");
        await page.getByRole("dialog").waitFor();
        await page.keyboard.press("Escape");
        await page.getByRole("dialog").waitFor({ state: "hidden" });
        await button("Nächsten Fall prüfen").click();
        await visible("Originalreihenfolge");
        await shot("Pruefen");
        await button("Bearbeiten").click();
        await visible("Interner Nachweis");
        await shot("Bearbeiten");
        await page.keyboard.press("Escape");
        await page.locator("aside[aria-label=Prüffall]").waitFor({ state: "detached" });
        await page.locator("[data-case]").first().waitFor();
        await shot("Liste");
        await page.goto(origin + "/admin#rules");
        await label("Geltungsbereich").selectOption("block/j2-block1");
        await label("Neuer Wert").selectOption("nein");
        await button("Auswirkung prüfen").click();
        await visible("Ausnahmen bleiben");
        await shot("Regeln");
      }
  } finally {
    fs.writeFileSync(
      path.join(out, "Messwerte", prefix + "Layout.json"),
      JSON.stringify({ results, errors }, null, 2),
    );
    await browser.close();
  }
  assert.deepEqual(errors, []);
  console.log("layout passed", results.length);
}
run().catch((e) => {
  console.error(e.message.slice(0, 1000));
  process.exitCode = 1;
});
