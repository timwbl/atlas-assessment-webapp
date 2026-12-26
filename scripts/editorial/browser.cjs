const { launchBrowser } = require("../test-browser.cjs");
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const origin = "http://127.0.0.1:47960",
  api = "http://127.0.0.1:47961",
  out = process.env.OUT || "../outputs/ATLAS-Admin";
const args = process.argv.slice(2),
  useWebkit = args.includes("--webkit");
async function context(browser, size = 1440, scheme = "light") {
  const c = await browser.newContext({
    viewport: { width: size, height: size === 390 ? 844 : size === 768 ? 1024 : size === 1440 ? 1000 : 1440 },
    deviceScaleFactor: 1,
    colorScheme: scheme,
    timezoneId: "Europe/Zurich",
    locale: "de-CH",
    serviceWorkers: "block",
    reducedMotion: "reduce",
  });
  await c.addInitScript(() =>
    localStorage.setItem(
      "atlas-supabase-session-v1",
      JSON.stringify({
        user: { id: "00000000-0000-4000-8000-000000000001", email: "admin@example.invalid" },
        access_token: "fixture-admin",
      }),
    ),
  );
  await c.route("**/*", (route) =>
    [origin, api].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort(),
  );
  return c;
}
async function run() {
  assert.ok((await fetch(api + "/reset", { method: "POST" })).ok);
  const browser = await launchBrowser(useWebkit ? "webkit" : "chromium");
  const errors = [];
  const mobile = args.includes("--mobile"),
    c = await context(browser, mobile ? 390 : 1440),
    p = await c.newPage();
  p.setDefaultTimeout(9000);
  p.on("pageerror", (e) => {
    console.log(e.message.slice(0, 170));
    errors.push(e.message);
  });
  p.on("response", async (res) => {
    if (res.status() >= 400 && !res.url().includes("/access") && !res.url().includes("/christmas"))
      console.log(
        "http",
        res.status(),
        res.url().slice(0, 100),
        (await res.text().catch(() => "")).slice(0, 140),
      );
  });
  p.on("dialog", (d) => d.accept());
  const button = (name) => p.getByRole("button", { name, exact: typeof name === "string" }).first();
  const field = (name) => p.getByLabel(name, { exact: true }).first();
  const text = (t) => p.getByText(t, { exact: false }).first().waitFor({ state: "visible" });
  const shot = async (name) => {
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(240);
    const size = await p.evaluate(() => [
      innerWidth,
      document.documentElement.scrollWidth,
      document.body.scrollHeight,
    ]);
    console.log("shot", name, size);
    await p.screenshot({
      path: path.join(out, (useWebkit ? "WebKit-" : "") + (mobile ? "Mobil-" : "") + name + ".png"),
      animations: "disabled",
    });
    assert.ok(size[1] <= size[0] + 1, "Horizontaler Überlauf " + name);
  };
  try {
    await p.goto(origin + "/admin", { waitUntil: "domcontentloaded" });
    await text("Lösung möglicherweise falsch");
    await text("Spitze 38");
    await shot("Uebersicht");
    await button("Nächsten Fall prüfen").click();
    await text("2 offene Meldungen");
    await shot("Prueffall");
    await button("Lösung zeigen").click();
    await p.getByText("BIPM", { exact: false }).last().waitFor();
    await p.getByRole("navigation", { name: "Fragedetails" }).getByText("Analyse").click();
    await text("Beobachtete Antworten");
    await p.waitForTimeout(320);
    await shot("Analyse");
    await button("Prüfen")
      .evaluate((el) => el.tagName)
      .catch(() => {});
    await button("Bearbeiten").click();
    await text("Interner Nachweis");
    await p.locator("details.question-explanation-editor summary").click();
    const explanation = p.locator("details.question-explanation-editor textarea").nth(1);
    await explanation.fill(
      "5’000 ml/min geteilt durch 1’000 ergeben 5 l/min. Die Zeiteinheit bleibt unverändert.",
    );
    await field("Fundstelle").fill("Testskript KV16 · Folie 4");
    await p.locator("input[type=date]").fill("2026-12-25");
    await p.getByLabel("Unterstapel und Stand").fill("Testkarten KV16 · Stand 25.12.");
    await p
      .getByLabel(/Abrufziel/)
      .fill("Die Testkarte fragt den Faktor ab, die Frage prüft dessen Anwendung.");
    await field("Grund").fill("Zeiteinheit im Rechenschritt ergänzen");
    await button("Quizvorschau").click();
    await button("Neu mischen").click();
    await button("Lösung zeigen").click();
    await p.getByText("5’000 ml/min geteilt", { exact: false }).first().waitFor({ state: "attached" });
    await field("Vorschaumodus").selectOption("exam");
    assert.equal(await p.getByText("5’000 ml/min geteilt", { exact: false }).count(), 0);
    await button("Abgeben").click();
    await p.getByText("5’000 ml/min geteilt", { exact: false }).first().waitFor({ state: "attached" });
    await p.keyboard.press("Control+s");
    await text("Entwurf gespeichert");
    await shot("Freigabe");
    assert.equal(await button("Set freigeben").isEnabled(), true);
    await button("Set freigeben").click();
    await text("Im Lernbereich bestätigt");
    await button("2 Meldungen abschliessen und weiter").click();
    await text("1 offene Meldung");
    console.log("Workflow passed");
    await button("Frage schliessen").click();
    if (mobile) await field("Admin-Bereich").selectOption("rules");
    else await p.getByRole("navigation", { name: "Admin-Navigation" }).getByText("Frageneinstellungen").click();
    await field("Geltungsbereich").selectOption("block/j2-block1");
    await field("Neuer Wert").selectOption("nein");
    await button("Auswirkung prüfen").click();
    await text("Ausnahmen bleiben");
    await shot("Einstellungen");
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(e.message.slice(0, 600));
    console.log((await p.locator("body").innerText()).slice(-1550));
    await shot("Fehler");
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
