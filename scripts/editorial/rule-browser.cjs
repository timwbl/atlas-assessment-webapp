const assert = require("node:assert/strict");
const { launchBrowser } = require("../test-browser.cjs");
const app = "http://127.0.0.1:47960",
  db = "http://127.0.0.1:47961",
  scope = "set/test-j2-kv16";
const headers = { Authorization: "Bearer fixture-admin", "Content-Type": "application/json" };
const result = async (req) => {
  const r = await req;
  assert.equal(r.ok, true, r.url + " · " + r.status);
  return r.json();
};
async function run() {
  assert.ok((await fetch(db + "/reset", { method: "POST" })).ok);
  const cookie = (await fetch(app + "/api/admin/access", { method: "POST", headers })).headers
    .get("set-cookie")
    .split(";")[0];
  const action = (body) =>
    result(
      fetch(app + "/api/admin/editorial", {
        method: "POST",
        headers: { ...headers, cookie },
        body: JSON.stringify(body),
      }),
    );
  const rule = async (field, value) => {
    const { ruleRevision: revision } = await action({ op: "rules" });
    const cmd = { scope, field, value, revision, reason: "Quizwirkung prüfen" };
    const { token: stamp } = await action({ op: "rulePreview", ...cmd });
    await action({ op: "ruleSave", ...cmd, stamp });
  };
  const browser = await launchBrowser("chromium");
  let writes = 0;
  async function quiz(mode, n, reveal) {
    const c = await browser.newContext({
      serviceWorkers: "block",
      timezoneId: "Europe/Zurich",
      locale: "de-CH",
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
    await c.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (![app, db].includes(url.origin)) return route.abort();
      if (/atlas_activity_(record|start|write)|user_progress|atlas_readiness/.test(url.pathname)) writes++;
      return route.continue();
    });
    const p = await c.newPage();
    p.setDefaultTimeout(8000);
    await p.goto(app + "/admin#import", { waitUntil: "domcontentloaded" });
    await p.getByLabel("Sets durchsuchen").fill("Volumenstrom");
    await p.getByRole("button", { name: "Quizvorschau", exact: true }).first().click();
    await p
      .locator(".quiz-mode-" + mode + " .atlas-quiz-session-status")
      .getByText("Frage 1 von " + n)
      .waitFor();
    assert.equal(await p.locator(".quiz-feedback").count(), 0);
    assert.equal(await p.getByRole("button", { name: "Lösung zeigen", exact: true }).count(), reveal ? 1 : 0);
    assert.equal(await p.getByText("Frage melden", { exact: true }).count(), 0);
    if (n === 3) {
      const choices = await p.locator(".question-option-copy > span").allTextContents();
      assert.deepEqual(choices, ["0,5 l/min", "1 l/min", "5 l/min", "50 l/min", "500 l/min"]);
      await p.locator(".question-option").nth(2).click();
      assert.equal(await p.locator(".quiz-feedback").count(), 0);
      await p.getByRole("button", { name: "Weiter", exact: true }).click();
      await p.getByText("Frage 2 von 3", { exact: true }).waitFor();
      assert.equal(await p.locator(".kprim-option").count(), 4);
    }
    await c.close();
  }
  try {
    for (const [name, v] of Object.entries({
      shuffle: false,
      mode: "exam",
      limit: 3,
      order: "Reihenfolge",
      feedback: "Abgabe",
    }))
      await rule(name, v);
    await quiz("exam", 3, false);
    await rule("mode", null);
    await quiz("training", 3, false);
    for (const field of ["shuffle", "order", "limit", "feedback"]) await rule(field, null);
    await quiz("training", 8, true);
    assert.equal(writes, 0);
    console.log(
      "QuizEngine · drei frische Sitzungen, Training, Prüfung, drei statt acht Fragen, Reihenfolge, Optionsbindung, Feedback, Rücksetzen und keine Fortschrittsereignisse bestanden.",
    );
    const who = "00000000-0000-4000-8000-000000000009";
    const rpc = (fn, args) =>
      result(fetch(db + "/rest/v1/rpc/" + fn, { method: "POST", headers, body: JSON.stringify(args) }));
    const account = () => rpc("atlas_admin_person", { person_id: who });
    for (const [field, prop] of Object.entries({
      close_circle: "closeCircle",
      atlas_plus_free: "freePlus",
      atlas_supporter: "supporter",
    })) {
      const before = await account();
      assert.equal(typeof before[prop], "boolean", prop + " · " + Object.keys(before));
      for (const v of [!before[prop], before[prop]]) {
        const row = await result(
          fetch(db + "/rest/v1/profiles?id=eq." + who, {
            method: "PATCH",
            headers,
            body: JSON.stringify({ [field]: v }),
          }),
        );
        assert.equal(row[0][field], v);
        assert.equal((await account())[prop], v);
      }
    }
    for (const v of [true, false]) {
      await rpc("atlas_activity_test_account", { person_id: who, enabled: v });
      assert.equal((await account()).testAccount, v);
    }
    console.log(
      "Testkonto, Close Circle, Supporter und kostenlose Freigabe im lokalen PostgreSQL geändert, im Kontobericht nachgelesen und zurückgesetzt.",
    );
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e.message.slice(0, 680), e.stack.split("\n").slice(-4).join("\n"));
  process.exitCode = 1;
});
