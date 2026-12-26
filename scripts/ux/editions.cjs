// The editorial branch is not started. These tests exercise its optional API
// contract using only the existing local sample and faked version identifiers.
const {
  assert,
  suite,
  btn,
  checkText,
  save,
  visit,
  history,
  target,
  dataPath,
  url,
  base,
  body,
  main,
  historyKey,
} = require("./browser.cjs");
const older = "a".repeat(32),
  newer = "b".repeat(32);
const old = {
  ...target,
  contentVersion: older,
  quiz: { mode: "exam", order: "Reihenfolge", limit: 2, shuffle: false, feedback: "Abgabe" },
  questions: target.questions.map((q) => ({ ...q, contentVersion: "c".repeat(32), shuffleOptions: false })),
};
const updated = { ...target, contentVersion: newer, quiz: { ...old.quiz, feedback: "sofort", limit: 10 } };
const next = ".quiz-action-buttons .btn-primary";
async function start(p) {
  await visit(p, "quiz");
  assert.equal(await p.locator(next).innerText(), "Weiter");
  assert.deepEqual(
    await p.locator(".question-option-copy>span").allInnerTexts(),
    old.questions[0].options.map((o) => o.text),
  );
  await p.locator(".question-option").first().tap();
  await p.locator(next).tap();
  await p.locator('[role=progressbar][aria-valuenow="2"]').waitFor();
  assert.equal(await p.locator(".quiz-feedback").count(), 0);
  await p.waitForFunction(
    (k) => JSON.parse(localStorage.getItem(k[0]))?.[k[1]]?.activeSession?.currentQuestionIndex === 1,
    [historyKey(p.seed.id), target.id],
  );
  const saved = (await history(p)).activeSession;
  assert.equal(saved.feedback, "Abgabe");
  assert.equal(saved.contentVersion, older);
  assert.deepEqual(
    saved.questionOrder,
    old.questions.slice(0, 2).map((q) => q.id),
  );
  return saved;
}
async function complete(p) {
  await p.locator("details.quiz-session-options summary").click();
  await btn(p, "Jetzt abgeben").click();
  await btn(p, "Übung abgeben").click();
  await p.locator(".result-score").waitFor();
}
suite("fassungen", async (run) => {
  for (const [suffix, code] of [
    ["gespeichert", 200],
    ["falsche-antwort", 201],
    ["fehlt", 404],
    ["gesperrt", 403],
    ["veraltet", 409],
  ]) {
    await run("ausgabe-" + suffix, { size: 0 }, async (p) => {
      const versions = [];
      let changed = false;
      await p.route("**" + dataPath + "*", (r) => {
        const headers = r.request().headers();
        const pin = headers["x-atlas-version"];
        versions.push({ pin, authenticated: !!headers.authorization });
        if (pin && code > 201) return r.fulfill({ status: code, json: {} });
        return r.fulfill({
          status: 200,
          json: { assessment: !changed || (pin === older && code === 200) ? old : updated },
          headers: { "Cache-Control": "private, no-store" },
        });
      });
      await visit(p, "detail");
      const links = main(p).locator('aside a[href*="/quiz/"]');
      assert.match(await links.first().innerText(), /Prüfung[\s\S]*2 Fragen/);
      assert.match(await links.nth(1).innerText(), /Feedback nach Abgabe/);
      const prev = await start(p);
      changed = true;
      await visit(p, "resume", code === 200 ? next : "main [role=alert]");
      assert.deepEqual(versions.at(-1), { pin: older, authenticated: true });
      const current = (await history(p)).activeSession;
      assert.deepEqual(current.answers, prev.answers);
      assert.deepEqual(current.optionOrder, prev.optionOrder);
      assert.equal(current.contentVersion, older);
      if (code === 200) {
        assert.equal(await p.locator(next).innerText(), "Abgeben");
        await complete(p);
        const first = (await history(p)).attempts[0];
        assert.equal(first.contentVersion, older);
        assert.equal(first.questionResults[0].contentVersion, "c".repeat(32));
        for (const [kind, label] of [
          ["review", "Auswertung als PDF"],
          ["solutions", "Alle Kataloglösungen als PDF"],
        ]) {
          const path = "**/export/" + kind + "-pdf";
          await p.route(path, (r) => r.fulfill({ status: 409, json: {} }));
          const action = btn(p, label);
          await action.scrollIntoViewIfNeeded();
          await p.evaluate(
            () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
          );
          const [request] = await Promise.all([p.waitForRequest(path), action.tap()]);
          assert.equal(request.headers()["x-atlas-version"], older);
        }
      } else {
        assert.equal(await p.locator(".quiz-question-title").count(), 0);
        assert.match(await body(p), code === 403 ? /Kein Zugriff/ : /Inhalt hat sich geändert/);
        assert.equal(current.lastOpenedAt, prev.lastOpenedAt);
      }
      return versions;
    });
  }
  for (const mismatch of [false, true]) {
    await run("gemischt-" + (mismatch ? "geändert" : "fortsetzen"), { size: 0 }, async (p) => {
      const id = "block-readiness:j2-block1",
        path = "/quiz/" + encodeURIComponent(id);
      let requestNumber = 0,
        pins;
      await p.route(/\/api\/assessments\/block-readiness(%3A|:)j2-block1$/i, async (r) => {
        // The header contains synthetic versions that only this mock can serve.
        // Keep the client's request intact for the assertion, but ask the
        // unversioned fixture solely for the real question content.
        const headers = { ...r.request().headers() };
        const value = headers["x-atlas-sources"];
        if (value) pins = JSON.parse(decodeURIComponent(value));
        delete headers["x-atlas-sources"];
        const response = await r.fetch({ headers: { ...headers, "x-atlas-sources": "" } });
        const payload = await response.json();
        if (!payload.assessment) return r.fulfill({ response });
        for (const q of payload.assessment.questions) q.sourceVersion = requestNumber && mismatch ? newer : older;
        requestNumber++;
        return r.fulfill({ response, json: payload });
      });
      await visit(p, path + "?mode=training&quick=random&limit=5", next);
      await p.waitForFunction(
        (k) => !!JSON.parse(localStorage.getItem(k[0]))?.[k[1]]?.activeSession?.sourceVersions,
        [historyKey(p.seed.id), id],
      );
      const before = (await history(p, id)).activeSession;
      assert.ok(Object.values(before.sourceVersions).every((v) => v === older));
      await visit(p, path + "?resume=1", mismatch ? "main [role=alert]" : next);
      assert.deepEqual(pins, before.sourceVersions);
      assert.deepEqual((await history(p, id)).activeSession.questionOrder, before.questionOrder);
      if (mismatch) assert.match(await body(p), /frühere Fassung/);
      return { count: Object.keys(pins).length, requestNumber };
    });
  }
  await run("berechtigtes-adminprofil", { role: "admin" }, async (p) => {
    await visit(p, "home", "main");
    await p.locator("a[href^='/admin']:visible").first().waitFor();
    return { shortcut: true };
  });
  for (const empty of [true, false]) {
    await run("anmeldung-" + (empty ? "kein-profil" : "adminprofil"), { role: "admin" }, async (p) => {
      const responses = { "Access-Control-Allow-Origin": base, "Cache-Control": "no-store" };
      let posts = 0,
        reads = 0,
        auth = 0;
      await p.route("**/auth/v1/user", async (r) => {
        if (r.request().method() === "OPTIONS") return r.fallback();
        auth++;
        await new Promise((resolve) => setTimeout(resolve, 900));
        await r.fulfill({ status: 401, json: { message: "invalid session" }, headers: responses }).catch(() => {});
      });
      await p.route("**/rest/v1/profiles?*", async (r) => {
        if (r.request().method() === "OPTIONS") return r.fallback();
        if (r.request().method() === "GET") reads++;
        else posts++;
        return r.fulfill({
          status: 200,
          json: empty ? [] : [{ id: p.seed.id, role: "admin", display_name: "Admin-Test" }],
          headers: responses,
        });
      });
      // Simulate the same revocation on both endpoints. A real successful
      // membership response is independently verified by serverAuth.
      await p.route("**/api/maintenance/member", (r) => r.fulfill({ status: 401, json: {} }));
      await visit(p, "home", "body", 480);
      assert.equal(await p.locator("a[href^='/admin']:visible").count(), 0);
      await p.locator(".account-gate-form").waitFor();
      assert.equal(await p.locator("a[href^='/admin']:visible").count(), 0);
      assert.ok(reads > 0);
      assert.equal(posts, 0);
      assert.equal(await p.evaluate(() => localStorage.getItem("atlas-supabase-session-v1")), null);
      return { reads, auth, posts };
    });
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
