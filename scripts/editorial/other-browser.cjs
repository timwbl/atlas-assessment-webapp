const { launchBrowser } = require("../test-browser.cjs");
const assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs");
const origin = "http://127.0.0.1:47960",
  api = "http://127.0.0.1:47961",
  out = process.env.OUT || "../outputs/ATLAS-Admin";
const useWebkit = process.argv.includes("--webkit"),
  checkAxe = process.argv.includes("--axe");
async function run() {
  const browser = await launchBrowser(useWebkit ? "webkit" : "chromium");
  const errors = [],
    checks = [];
  const context = await browser.newContext({
    viewport: { width: 1440, height: 980 },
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
  let fail = "",
    events = 0;
  await context.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (![origin, api].includes(url.origin)) return route.abort();
    if (url.pathname === "/api/admin/editorial") {
      const cmd = req.postDataJSON();
      if (fail === "slow" && cmd.op === "list") {
        await new Promise((r) => setTimeout(r, 800));
        return route.continue();
      }
      if (fail && cmd.op === "save") {
        if (fail === "abort") return route.abort("connectionfailed");
        return route.fulfill({
          status: Number(fail),
          json: { error: fail === "409" ? "Konflikt. Bitte vergleichen." : "Admin-Sitzung abgelaufen." },
        });
      }
    }
    if (/atlas_activity_(record|start|write)|user_progress|atlas_readiness/.test(url.pathname)) events++;
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9500);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  const button = (name) => page.getByRole("button", { name, exact: typeof name === "string" }).first();
  const label = (name) => page.getByLabel(name, { exact: true }).first();
  const visible = (t) => page.getByText(t, { exact: false }).first().waitFor();
  const go = async (hash) => {
    await page.goto(origin + "/admin#" + hash, { waitUntil: "domcontentloaded" });
  };
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(245);
    const file = path.join(out, "Ansichten", (useWebkit ? "WebKit-" : "") + name + "-Betrieb.png");
    await page.screenshot({ path: file, animations: "disabled" });
    const sizes = await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
    assert.ok(sizes[1] <= sizes[0] + 1, name + " overflow");
    if (checkAxe) {
      if (!(await page.evaluate(() => !!window.axe)))
        await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
      const v = await page.evaluate(async () =>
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
      checks.push({ name, v });
      if (v.length)
        console.log(
          "axe",
          name,
          v.map((x) => x.slice(0, 2)),
        );
    }
    console.log(name, "OK");
  };
  try {
    assert.ok((await fetch(api + "/reset", { method: "POST" })).ok);
    await go("overview");
    await visible("Spitze 38");
    await visible("Lösung möglicherweise falsch");
    await shot("Uebersicht");
    await go("import");
    await label("Sets durchsuchen").fill("Volumenstrom und Einheiten");
    await button("Quizvorschau").click();
    await visible("Zurück zu den Sets");
    await visible("Volumenstrom");
    await shot("Quizvorschau");
    await button("Zurück zu den Sets").click();
    await label("Sets durchsuchen").waitFor();
    await go("requests");
    await visible("Entscheidungsgrund");
    await visible("Alex Beispiel");
    await shot("Anfragen");
    if (!useWebkit) {
      const reason = page.getByPlaceholder("Gilt nur für diese Anfrage");
      await page
        .locator("details")
        .filter({ hasText: "Entscheide der letzten" })
        .first()
        .locator("summary")
        .click();
      if (
        !(await button("Freigeben").isDisabled()) &&
        (await page.getByText("Grund aus Testlauf").count()) === 0
      ) {
        await reason.fill("Grund aus Testlauf");
        await button("Freigeben").click();
        await visible("Grund aus Testlauf");
      }
    }
    await go("reviews");
    await visible("Set und Frage zuordnen");
    await label("Sterne").selectOption("3");
    await page.getByText("Set und Frage zuordnen").click();
    await label("Frage zum Kommentar").selectOption("test-3");
    await shot("Kommentare");
    await button("Verknüpfen und prüfen").click();
    await visible("Originalreihenfolge");
    await page.getByText("Kommentare zum Set").click();
    await visible("Zu dieser Frage");
    await go("downloads");
    await visible("Testskript Einheiten");
    await page.getByText("Verweise auf Unterlagen prüfen").click();
    await visible("Verweisen ohne zugehörigen Eintrag");
    await page.getByText("Versionen und Planung").first().click();
    await visible("Fassung wiederherstellen");
    await shot("Downloads");
    await go("campaigns");
    await visible("Buchung und Semesterzugang weichen ab");
    await shot("Aktionen");
    await go("settings");
    await visible("Betriebszustand");
    await page.getByText("Hinterlegte Prüfungstermine").click();
    await visible("26.01.2027");
    await shot("System");
    if (!useWebkit) {
      const toggle = label("ATLAS Umbau-Modus");
      if (!(await toggle.isChecked())) {
        await toggle.press("Space");
        await visible("Umbau-Modus ist aktiv.");
      }
      await toggle.press("Space");
      await visible("Umbau-Modus ist inaktiv.");
    }
    await go("quality/altfragen_j4_ekp_selbsttest/test-26");
    await visible("Frage 26");
    await page.reload();
    await visible("Frage 26");
    await shot("EKP");
    await go("quality/altfragen_j4_ekp_selbsttest/unknown");
    await visible("Originalfrage nicht gefunden");
    assert.equal(await page.getByText("Originalreihenfolge").count(), 0);
    await go("quality/test-j2-kv16/test-1");
    await visible("Originalreihenfolge");
    await shot("Prueffall");
    assert.equal(await page.locator("[data-reported=true]").count(), 1);
    await button("Option C").click();
    assert.equal(
      await page.locator("[data-reported=true]").evaluate((node) => document.activeElement === node),
      true,
    );
    await page.getByRole("navigation", { name: "Fragedetails" }).getByText("Bearbeiten").click();
    await visible("Interner Nachweis");
    await label("Fundstelle").fill("Nur Testdaten");
    await label("Grund").fill("Verbindung testen");
    await shot("Bearbeiten");
    for (const kind of ["abort", "401", "409"]) {
      fail = kind;
      await page.keyboard.press("Control+s");
      await visible(
        kind === "abort"
          ? "Speichern fehlgeschlagen"
          : kind === "401"
            ? "Admin-Sitzung abgelaufen"
            : "Konflikt. Bitte vergleichen.",
      );
      assert.equal(await label("Fundstelle").inputValue(), "Nur Testdaten");
    }
    fail = "";
    await page.keyboard.press("Control+s");
    await visible("Entwurf gespeichert");
    await shot("Freigabe");
    await button("Frage schliessen").click();
    await page.locator("aside[aria-label=Prüffall]").waitFor({ state: "hidden" });
    await button("Weitere Filter").click();
    await label("Lernziel").locator("option").nth(1).waitFor({ state: "attached" });
    await button("Weitere Filter").click();
    const search = page.getByPlaceholder("Frage, Code oder Konzept");
    fail = "slow";
    await search.fill("nichtsfindenxyz");
    await page.waitForTimeout(160);
    await search.fill("Messreihe");
    await page.waitForTimeout(1150);
    assert.ok((await page.locator("[data-case]").count()) > 0);
    fail = "";
    await search.fill("nichtsfindenxyz");
    await page.locator("[data-case]").first().waitFor({ state: "detached" });
    assert.ok(!page.url().includes("nichtsfindenxyz"));
    await search.fill("");
    await page.locator("[data-case]").first().waitFor();
    await shot("Liste");
    await page.locator("[data-case]").first().click();
    await visible("Originalreihenfolge");
    await page.goBack();
    await page.locator("aside[aria-label=Prüffall]").waitFor({ state: "hidden" });
    await go("rules");
    await label("Geltungsbereich").selectOption("block/j2-block1");
    await label("Neuer Wert").selectOption("nein");
    await button("Auswirkung prüfen").click();
    await visible("Ausnahmen bleiben");
    await shot("Regeln");
    assert.equal(events, 0, "Keine Lernereignisse");
    assert.deepEqual(errors, []);
    assert.deepEqual(
      checks.filter((x) => x.v.length).map((x) => x.name),
      [],
    );
    console.log(
      "Ablauf mit Anfragen, Kommentar, System, Direktlink, Neuladen, langsamen Antworten, Abbruch, Ablauf, Konflikt und erneutem Speichern bestanden.",
    );
  } catch (e) {
    console.error(e.message.slice(0, 620), e.stack.split("\n").slice(-3).join("\n"));
    console.log((await page.locator("body").innerText()).slice(-860), errors);
    process.exitCode = 1;
  } finally {
    fs.writeFileSync(
      path.join(out, "Messwerte", "axe-" + (useWebkit ? "WebKit" : "Chromium") + ".json"),
      JSON.stringify(checks, null, 2),
    );
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
