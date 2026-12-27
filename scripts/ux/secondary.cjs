const {
  suite,
  assert,
  body,
  btn,
  visit,
  checkText,
  dataPath,
  url,
  search,
  base,
  save,
  fs,
  history,
  webkit,
  status,
} = require("./browser.cjs");
const list = "**/rest/v1/summary_downloads?*";
const reply = (route, json, status = 200) =>
  route.request().method() === "OPTIONS"
    ? route.fallback()
    : route.fulfill({
        status,
        json,
        headers: { "Access-Control-Allow-Origin": base, "Cache-Control": "no-store" },
      });
const buffer = Buffer.from("ATLAS-UX sample download");
const file = {
  id: "ux-test",
  title: "KV16 Herzmetabolismus",
  semester: "HS2026",
  block_id: "HS2026-block-1",
  block_title: "Block 1",
  description: "Testdatei",
  file_name: "Test.apkg",
  file_type: "application/octet-stream",
  file_size: buffer.length,
  upload_date: "2026-12-01",
  version: "1",
  copyright_owner: "Tim Weibel",
  download_url: base + "/files/test.apkg",
  created_at: "2026-12-01",
  updated_at: "2026-12-01",
};
const pdf = {
  ...file,
  id: "ux-test-2",
  file_name: "Test.pdf",
  title: "Herz und Kreislauf",
  download_url: base + "/files/test.pdf",
};
const all = [file, pdf, { ...file, id: "hidden", block_id: "altfragen-HS2026", title: "NICHT ANZEIGEN" }];
const metadata = (p) => p.route(list, (route) => reply(route, all));
const login = ".account-gate-form";
const fill = async (p) => {
  await p.locator(login + " input[type=email]").fill("lea@example.invalid");
  await p.locator(login + " input[type=password]").fill("lokaler-test-1234");
};
suite("nebenwege", async (run) => {
  for (const [name, route, role, document] of [
    ["anki-gast", "anki", "guest", file],
    ["anki-konto", "anki", "standard", file],
    ["unterlagen", "downloads", "standard", pdf],
  ]) {
    await run(name, { role }, async (p) => {
      await metadata(p);
      let version = 0,
        attempts = 0;
      await p.route("**/files/test.*", async (r) => {
        attempts++;
        if (version === 0) return r.fulfill({ status: 503, body: "" });
        if (version === 1) return r.fulfill({ status: 200, body: buffer.subarray(0, 3) });
        if (version === 2) return r.abort("failed");
        await new Promise((done) => setTimeout(done, 260));
        return r.fulfill({ status: 200, body: buffer, contentType: "application/octet-stream" });
      });
      await visit(p, route, search);
      const block = p.locator("[data-block-id=j2-block1]");
      await block.waitFor();
      await block.click();
      const link = btn(p, document.title + " herunterladen");
      await link.waitFor();
      assert.equal(await p.locator(login).count(), 0);
      assert.doesNotMatch(await body(p), /NICHT ANZEIGEN/);
      assert.ok(!(await body(p)).includes(document === file ? pdf.title : file.title));
      await p.locator(search).fill("ungültig");
      await checkText(p, /Keine passenden/);
      await btn(p, "Alle Filter löschen").click();
      if (await block.isVisible()) await block.click();
      await link.click();
      await checkText(p, /Datei konnte nicht geladen/);
      version = 1;
      await link.click();
      await checkText(p, /Download ist unvollständig/);
      version = 2;
      await link.click();
      await checkText(p, /Verbindung unterbrochen/);
      version = 3;
      const waiting = p.waitForEvent("download");
      await link.click();
      assert.ok(await link.isDisabled());
      assert.doesNotMatch(await body(p), /Datei vollständig/);
      const download = await waiting;
      assert.equal(download.suggestedFilename(), document.file_name);
      const downloadPath = await download.path();
      assert.deepEqual(fs.readFileSync(downloadPath), buffer);
      await checkText(p, /Datei vollständig geladen/);
      await save(p, name + "-erfolg");
      assert.equal(attempts, 4);
      return { name: document.file_name, bytes: buffer.length, attempts };
    });
  }
  await run("listenfehler", {}, async (p) => {
    let code = 503;
    await p.route(list, (r) => reply(r, [], code));
    await visit(p, "downloads");
    await checkText(p, /konnten nicht geladen/);
    code = 200;
    await btn(p, "Erneut laden").click();
    await checkText(p, /noch keine Zusammenfassungen veröffentlicht/);
  });
  await run("gast", { role: "guest", width: 320, height: 600 }, async (p) => {
    await metadata(p);
    await visit(p, "downloads", login);
    await p.getByRole("link", { name: /Anki-Stapel ohne Anmeldung/ }).click();
    await btn(p, file.title + " herunterladen").waitFor();
    await visit(p, url.quiz, login);
    assert.equal(await p.locator(".question-option").count(), 0);
  });
  for (const registration of [false, true]) {
    await run(registration ? "registrieren" : "anmelden", { role: "guest" }, async (p) => {
      await visit(p, "/", login);
      if (registration) {
        await btn(p, "Registrieren").click();
        await p.locator('input[autocomplete="name"]').fill("Lea Keller");
      }
      await fill(p);
      await p.locator(".auth-submit").click();
      if (registration) {
        await p.locator("[role=dialog],dialog").first().waitFor();
        await checkText(p, "Wo stehst du im Studium?");
      } else {
        await checkText(p, /Vorlesung wählen/);
      }
      assert.equal(await p.locator(login).count(), 0);
    });
  }
  await run("login-fehler", { role: "guest" }, async (p) => {
    let bad = true;
    await p.route("**/auth/v1/token?*", (r) =>
      bad ? reply(r, { message: "Invalid login credentials" }, 400) : r.abort("failed"),
    );
    await visit(p, "/", login);
    await fill(p);
    await p.locator(".auth-submit").click();
    await checkText(p, /Prüfe.*E-Mail/);
    bad = false;
    await p.locator(".auth-submit").click();
    await checkText(p, /Verbindung/);
    assert.ok(await p.locator(".auth-submit").isEnabled());
  });
  await run("oauth-start", { role: "guest" }, async (p) => {
    await visit(p, "/", login);
    let target;
    await p.route("**/auth/v1/authorize?*", (r) => {
      target = new URL(r.request().url());
      return r.fulfill({ status: 200, body: "<main>Testanmeldung</main>", contentType: "text/html" });
    });
    await btn(p, "Mit Google fortfahren").click();
    await checkText(p, "Testanmeldung");
    assert.equal(target.origin, "http://127.0.0.1:49381");
    assert.equal(target.searchParams.get("provider"), "google");
    assert.equal(target.searchParams.get("redirect_to"), base + "/auth/callback");
    assert.ok(target.searchParams.has("code_challenge"));
    return { redirect: "/auth/callback", provider: "google" };
  });
  await run("sitzung-abgelaufen", {}, async (p) => {
    await p.route("**/auth/v1/user", (r) => reply(r, { message: "Unauthorized" }, 401));
    await visit(p, "/", login);
    assert.equal(await p.evaluate(() => localStorage.getItem("atlas-supabase-session-v1")), null);
    assert.doesNotMatch(await body(p), /Lea|Herzmetabolismus/);
  });
  await run("profil", { role: "denied" }, async (p) => {
    await visit(p, "/assessments?semester=HS2025", search);
    let failed = true,
      writes = 0;
    await p.route("**/auth/v1/user", (r) => {
      if (r.request().method() !== "PUT") return r.fallback();
      writes++;
      return failed ? reply(r, {}, 503) : r.fallback();
    });
    await visit(p, "settings", "#study-heading");
    const semester = p.locator('input[value="fs"]');
    await semester.locator("..").click();
    await btn(p, "Auswahl speichern").click();
    await checkText(p, /Speichern fehlgeschlagen/);
    assert.ok(await semester.isChecked());
    assert.doesNotMatch(await body(p), /Gespeichert/);
    failed = false;
    await btn(p, "Auswahl speichern").click();
    await checkText(p, "Gespeichert");
    assert.equal(writes, 2);
    await checkText(p, /Freigabe abgelehnt/);
    await p.context().setOffline(true);
    await checkText(p, /Offline/);
    await p.context().setOffline(false);
    await visit(p, "library");
    await checkText(p, "2. Studienjahr · FS");
    return { writes };
  });
  await run("wartung", { role: "guest" }, async (p) => {
    await visit(p, "/maintenance?returnTo=%2Fassessments", "#maintenance-title");
    await p.locator("details.maintenance-member-login summary").click();
    await p.locator(".maintenance-member-login input[type=email]").waitFor();
    await save(p, "wartung");
    await btn(p, "Erneut versuchen").click();
    await p.locator(login).waitFor();
    assert.equal(new URL(p.url()).pathname, "/assessments");
  });
  const applicationVersion = require("../../package.json").version;
  for (const previous of ["6.0.1", "7.0.0", "6.0.0", "6.1.0"])
    await run("version-runde-" + previous, { intro: true, open: false }, async (p) => {
      await p.addInitScript((v) => localStorage.setItem("atlas:last-app-version", v), previous);
      let visits = 0;
      p.on("request", (r) => {
        if (r.isNavigationRequest()) visits++;
      });
      await visit(p, "quiz");
      await p.locator(".question-option").first().click();
      await p.evaluate(() =>
        window.dispatchEvent(
          new ErrorEvent("error", { message: "ChunkLoadError: Loading chunk 555 failed", cancelable: true }),
        ),
      );
      await checkText(p, /Sichere deine Runde/);
      await btn(p, "Schliessen").click();
      await p.waitForTimeout(500);
      assert.equal(visits, 1);
      assert.equal(await p.locator("dialog[open]").count(), 0);
      assert.ok(Object.keys((await history(p)).activeSession.answers).length === 1);
      assert.equal(await p.evaluate(() => localStorage.getItem("atlas:last-app-version")), applicationVersion);
      assert.equal(await p.locator("html").getAttribute("data-app-version"), applicationVersion);
      assert.equal(
        await p.locator('meta[name="application-version"]').getAttribute("content"),
        applicationVersion,
      );
      await visit(p, "library");
      const footer = p.locator("footer.atlas-footer");
      assert.ok((await footer.innerText()).includes("ATLAS " + applicationVersion));
      assert.equal(Object.keys((await history(p)).activeSession.answers).length, 1);
      await footer.scrollIntoViewIfNeeded();
      if (previous === "6.0.1") await save(p, "versionsanzeige");
      return { visits, previous, applicationVersion };
    });
  if (!webkit)
    await run("serviceworker", { sw: true, open: false }, async (p) => {
      await p.goto("/manifest.webmanifest");
      await p.evaluate(async () => {
        const previous = await caches.open("atlas-mobile-2026-12-catalogs-1");
        await previous.put("/assessments", new Response("Vorversion"));
        await caches.open("atlas-mobile-test-version");
        await caches.open("example-keep-this");
      });
      await visit(p, "library");
      await p.waitForFunction(() => !!navigator.serviceWorker.controller);
      await visit(p, "detail");
      await p.evaluate(async () => {
        const res = await fetch("/api/assessments/summaries");
        if (!res.ok) throw Error("no summary");
        await res.json();
      });
      await p.waitForFunction(async()=>!!await caches.match("/api/assessments/summaries"));
      const entries = await p.evaluate(async () => {
        const entries = {};
        for (const name of await caches.keys())
          entries[name] = (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname);
        return entries;
      });
      const allUrls = Object.values(entries).flat();
      assert.ok(entries["example-keep-this"]);
      assert.equal(entries["atlas-mobile-test-version"], undefined);
      assert.equal(entries["atlas-mobile-2026-12-catalogs-1"], undefined);
      assert.ok(entries["atlas-mobile-ux-" + applicationVersion.replaceAll(".", "") + "-1"]);
      assert.ok(allUrls.includes("/api/assessments/summaries"));
      assert.ok(!allUrls.includes(dataPath));
      assert.ok(
        !allUrls.some(
          (url) => url.startsWith("/_next") || (url.startsWith("/api/") && url !== "/api/assessments/summaries"),
        ),
      );
      await p.context().setOffline(true);
      const response = await p.evaluate(async () => {
        const r = await fetch("/api/assessments/summaries");
        return { source: r.headers.get("X-Atlas-Cache"), count: (await r.json()).assessments.length };
      });
      await p.context().setOffline(false);
      assert.equal(response.source, "offline");
      assert.ok(response.count > 0);
      return { entries, response };
    });
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
