// Pause only the requested read. Each view must keep its navigation and
// respond without a second message or a forced minimum display duration.
const { suite, assert, target, url, body, hasOverflow, base, getSeed } = require("./browser.cjs");
const summaries = "/api/assessments/summaries";
const alt = "/api/altfragen/kataloge";
const lecture = "/api/assessments/" + target.id;
const downloads = "/rest/v1/summary_downloads";
const profile = "/rest/v1/profiles";
const admin = "/api/admin/access";
const options = { role: "approved", size: 30, open: true, width: 390, height: 844 };
const cases = [
  ["home", alt, "ring"],
  ["progress", alt, "ring"],
  ["/progress/exams", alt, "detail"],
  ["library", summaries, "list"],
  ["train", summaries, "list"],
  ["journal", summaries, "inline"],
  ["detail", lecture, "panel"],
  ["quiz", lecture, "panel"],
  ["resume", lecture, "panel"],
  ["downloads", downloads, "list"],
  ["anki", downloads, "list"],
  ["alt", "/rest/v1/altfragen_access_requests", "panel"],
  ["settings", profile, "list"],
  ["/admin", admin, "list"],
];
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const guest = { role: "guest", width: 390, height: 844, motion: "reduce" };
const localReply = (r, json) =>
  r
    .fulfill({ json, headers: { "Access-Control-Allow-Origin": base, "Cache-Control": "no-store" } })
    .catch(() => {});
function gate() {
  let open;
  const pending = new Promise((done) => {
    open = done;
  });
  return { open, pending };
}
suite("ladezustaende", async (run) => {
  // The header and the first pending line must share the inset, including
  // when the header link wraps or a wide desktop uses the maximum inset.
  for (const width of [320, 390, 820, 1440, 3440]) {
    await run("verlauf-" + width, { ...options, width, size: 0, open: false }, async (p) => {
      const pause = gate();
      await p.route("**/api/assessments/summaries*", async (r) => {
        if (r.request().method() === "GET") await pause.pending;
        return r.fallback();
      });
      try {
        await p.goto(url.progress, { waitUntil: "domcontentloaded" });
        const marker = p.locator('section[aria-labelledby="history-title"] [data-layout="table"]');
        await marker.waitFor();
        const bounds = await marker.evaluate((el) => {
          const card = el.closest("section");
          const { left, right } = card.getBoundingClientRect();
          const x = card.querySelector("h2").getBoundingClientRect().left;
          const header = card.querySelector("header").getBoundingClientRect();
          const first = el.querySelector("i").getBoundingClientRect();
          const end = el.querySelector("svg").getBoundingClientRect();
          return { inset: first.left - left, delta: first.left - x, top: first.top - header.bottom, right: right - end.right };
        });
        assert.ok(Math.abs(bounds.delta) < 1);
        assert.ok(bounds.inset >= 16 && bounds.right >= 16);
        assert.ok(bounds.top >= 8);
        return bounds;
      } finally {
        pause.open();
      }
    });
  }
  await run("bestaetigung", guest, async (p) => {
    const seed = await getSeed({ size: 0, open: false });
    const pause = gate();
    let checks = 0;
    await p.route("**/auth/v1/verify", async (r) => {
      if (r.request().method() !== "POST") return r.fallback();
      checks++;
      await pause.pending;
      return localReply(r, JSON.parse(seed.local["atlas-supabase-session-v1"]));
    });
    try {
      await p.goto("/auth/confirm?token_hash=local-fixture&type=signup");
      await p.locator(".confirmation-card.is-verifying [data-shape=inline]").waitFor();
      assert.equal(await p.locator(".confirmation-action").count(), 0);
    } finally {
      pause.open();
    }
    await p.getByRole("heading", { name: "Adresse bestätigt" }).waitFor();
    assert.equal(p.url(), base + "/auth/confirm");
    assert.equal(checks, 1);
  });
  await run("oauth-rueckkehr", guest, async (p) => {
    const seed = await getSeed({ size: 0, open: false });
    const pause = gate();
    let called = 0,
      redirected = false;
    await p.route("**/auth/v1/authorize?*", (r) =>
      r.fulfill({
        contentType: "text/html; charset=utf-8",
        body: '<main><a href="' + base + '/auth/callback?code=local-fixture">Testkonto w&auml;hlen</a></main>',
      }),
    );
    await p.route("**/auth/v1/token?*", async (r) => {
      if (r.request().method() !== "POST") return r.fallback();
      called++;
      await pause.pending;
      return localReply(r, {
        ...JSON.parse(seed.local["atlas-supabase-session-v1"]),
        refresh_token: "local-fixture",
        token_type: "bearer",
        expires_in: 3600,
      });
    });
    await p.goto("/train");
    try {
      await p.getByRole("button", { name: "Mit Google fortfahren" }).click();
      await p.getByRole("link", { name: "Testkonto wählen" }).click();
      await p.locator(".confirmation-card.is-verifying [data-shape=inline]").waitFor();
      await p.route("**/train", (r) => {
        redirected = true;
        return r.fallback();
      });
    } finally {
      pause.open();
    }
    await p.waitForURL(base + "/train");
    await p.locator("main:not(.account-gate)").first().waitFor();
    assert.ok(redirected);
    assert.equal(called, 1);
  });
  for (const link of ["callback", "confirm"]) {
    await run("abbruch-" + link, guest, async (p) => {
      await p.goto("/auth/" + link + "?error_description=abgebrochen");
      await p.getByRole("link", { name: "Zurück zu ATLAS" }).waitFor();
      assert.equal(await p.locator("main [data-shape]").count(), 0);
    });
  }
  await run("passwort-link", guest, async (p) => {
    const pause = gate();
    let requests = 0;
    await p.route("**/auth/v1/recover?*", async (r) => {
      if (r.request().method() !== "POST") return r.fallback();
      requests++;
      await pause.pending;
      return localReply(r, {});
    });
    await p.goto("/auth/reset-password");
    await p.locator("main input[type=email]").fill("test@example.invalid");
    const button = p.getByRole("button", { name: "Link anfordern" });
    const before = await button.boundingBox();
    try {
      await button.click();
      await button.locator("[data-shape=inline]").waitFor();
      await sleep(680);
      assert.ok(await button.isDisabled());
      assert.deepEqual(await button.boundingBox(), before);
    } finally {
      pause.open();
    }
    await p.getByText(/Falls die Adresse/).waitFor();
    assert.equal(requests, 1);
  });
  await run("passwort-aenderung", guest, async (p) => {
    const pause = gate();
    const calls = [];
    await p.route("**/auth/v1/**", async (r) => {
      const name = new URL(r.request().url()).pathname;
      if (!["POST", "PUT"].includes(r.request().method())) return r.fallback();
      calls.push(name);
      if (name === "/auth/v1/verify") return localReply(r, { access_token: "local-fixture" });
      await pause.pending;
      return localReply(r, {});
    });
    await p.goto("/auth/reset-password#type=recovery&token_hash=local-fixture");
    const inputs = p.locator("main input[type=password]");
    for (let i = 0; i < 2; i++) await inputs.nth(i).fill("local-fixture");
    assert.equal(p.url(), base + "/auth/reset-password");
    const button = p.getByRole("button", { name: "Passwort speichern" });
    try {
      await button.click();
      await button.locator("[data-shape=inline]").waitFor();
      assert.ok(await button.isDisabled());
    } finally {
      pause.open();
    }
    await p.getByRole("heading", { name: "Passwort gespeichert" }).waitFor();
    assert.deepEqual(calls, ["/auth/v1/verify", "/auth/v1/user"]);
  });
  await run("kurztraining-aus-link", { ...options, open: false }, async (p) => {
    const pause = gate();
    let count = 0;
    await p.route("**/api/assessments/*", async (r) => {
      if (r.request().method() !== "POST") return r.fallback();
      count++;
      await pause.pending;
      return r.fallback();
    });
    try {
      await p.goto("/blocks/j2-block1/fast-quiz?start=1");
      await p.locator("main [data-shape=panel]").first().waitFor();
      await sleep(700);
      assert.equal(count, 1);
      assert.equal(await p.locator("main [data-shape=panel]").count(), 1);
      assert.doesNotMatch(await body(p), /…/);
    } finally {
      pause.open();
    }
    await p.locator(".quiz-question-title").first().waitFor();
    assert.equal(count, 1);
  });
  for (const [i, [page, path, shape]] of cases.entries()) {
    const motion = i % 2 ? "reduce" : "no-preference";
    const settings = {
      ...options,
      date: "2026-12-26T12:00:00Z",
      theme: i % 3 ? "light" : "dark",
      motion,
      ...(path === admin ? { role: "guest" } : {}),
    };
    await run("warten-" + page.replaceAll("/", "-"), settings, async (p) => {
      const pause = gate();
      let held = 0;
      await p.route("**/*", async (r) => {
        const u = new URL(r.request().url());
        if (u.pathname !== path || r.request().method() !== "GET") return r.fallback();
        held++;
        await pause.pending;
        if (path === alt) return r.fulfill({ json: { access: false, assessments: [] } }).catch(() => {});
        if (path === admin)
          return r.fulfill({ status: 401, json: { authenticated: false, editorial: true } }).catch(() => {});
        return r.fallback();
      });
      // The journal keeps its live count mounted while its value changes.
      const region = page === "journal" ? '[aria-live="polite"] > ' : '[role="status"]';
      const selector = 'main:not(.account-gate--loading) ' + region + '[data-shape="' + shape + '"]';
      const marker = p.locator(selector).first();
      let label, immediate;
      try {
        await p.goto(url[page] || page, { waitUntil: "domcontentloaded" });
        await marker.waitFor();
        // Lazy route boundaries can replace the first placeholder between
        // Playwright resolving the locator and reading its computed style.
        const start = await p.waitForFunction((query) => {
          const holder = document.querySelector(query + " svg")?.parentElement;
          if (!holder?.getClientRects().length) return false;
          const style = getComputedStyle(holder);
          return { alpha: +style.opacity, delay: style.animationDelay };
        }, selector);
        immediate = await start.jsonValue();
        await start.dispose();
        assert.equal(immediate.delay, "0.48s");
        await sleep(680);
        assert.ok(held > 0, "expected pending read " + path);
        assert.ok(await marker.isVisible());
        label = await marker.textContent();
        assert.ok(label && !label.includes("…"));
        const visible = await marker.evaluate((el) => {
          const svg = el.querySelector("svg");
          return {
            alpha: +getComputedStyle(svg.parentElement).opacity,
            turn: getComputedStyle(svg).animationName,
          };
        });
        assert.equal(visible.alpha, 1);
        assert.equal(visible.turn === "none", motion === "reduce");
        assert.equal(
          await p.locator('main :is([role="status"], [aria-live="polite"]) [role="status"][data-shape]').count(),
          0,
        );
        if (shape === "panel") assert.equal(await p.locator(selector).count(), 1);
        if (path === admin) assert.equal(await p.locator("input[type=password]").count(), 0);
        assert.doesNotMatch(
          await body(p),
          /wird geladen|werden geladen|Lernstand wird|Readiness wird|Bitte warten|…/i,
        );
        await hasOverflow(p);
      } finally {
        pause.open();
      }
      await marker.waitFor({ state: "hidden" });
      if (path === admin) await p.getByRole("link", { name: "Zur Anmeldung" }).waitFor();
      return { label, immediate, held, motion };
    });
  }
  await run(
    "neutrale-werte",
    { ...options, date: "2026-12-26T12:00:00Z", width: 1440, height: 900 },
    async (p) => {
      const pause = gate();
      await p.route("**/api/altfragen/kataloge*", async (r) => {
        await pause.pending;
        await r.fulfill({ json: { access: false, assessments: [] } });
      });
      const colors = async (selector) => {
        const marks = p.locator(selector);
        await marks.first().waitFor();
        const values = await marks.evaluateAll((nodes) =>
          nodes.map((n) => getComputedStyle(n).backgroundColor),
        );
        assert.equal(values.length, 3);
        return new Set(values).size;
      };
      try {
        await p.goto("/", { waitUntil: "domcontentloaded" });
        assert.equal(await colors("[data-score-state=pending] dl [data-shape=line] i"), 1);
      } finally {
        pause.open();
      }
      assert.equal(await colors("[data-score-state=current] dl dd > span[aria-hidden] i"), 3);
    },
  );
  await run("ausserhalb-pruefungsphase", { ...options, date: "2026-11-10T12:00:00Z" }, async (p) => {
    const pause = gate();
    let reads = 0;
    await p.route("**/api/assessments/summaries*", async (r) => {
      await pause.pending;
      return r.fallback();
    });
    await p.route("**/api/altfragen/kataloge*", (r) => {
      reads++;
      return r.fallback();
    });
    const stats = p.locator('section[aria-label="Lernstand"] dl');
    try {
      await p.goto("/progress", { waitUntil: "domcontentloaded" });
      await stats.locator('[data-shape="line"]').first().waitFor();
      assert.equal(await stats.locator("dd").count(), 3);
      assert.deepEqual(await stats.locator("dd").allInnerTexts(), ["", "", ""]);
    } finally {
      pause.open();
    }
    await stats.locator("dd").filter({ hasText: /\d/ }).first().waitFor();
    assert.equal(reads, 0);
  });
  await run("admin-erneut-versuchen", { role: "guest" }, async (p) => {
    let calls = 0;
    await p.route("**/api/admin/access", (r) =>
      ++calls === 1
        ? r.fulfill({ status: 503, json: {} })
        : r.fulfill({ status: 401, json: { authenticated: false, editorial: true } }),
    );
    await p.goto("/admin", { waitUntil: "domcontentloaded" });
    await p.getByRole("button", { name: "Erneut versuchen" }).click();
    await p.getByRole("link", { name: "Zur Anmeldung" }).waitFor();
    assert.equal(calls, 2);
    assert.equal(await p.locator("input[type=password]").count(), 0);
  });
  await run("anmelden-ohne-sprung", { role: "guest", width: 320, theme: "dark" }, async (p) => {
    const pause = gate();
    await p.route("**/auth/v1/token?*", async (r) => {
      if (r.request().method() !== "POST") return r.fallback();
      await pause.pending;
      await r
        .fulfill({
          status: 400,
          json: { message: "Invalid login credentials" },
          headers: { "Access-Control-Allow-Origin": base },
        })
        .catch(() => {});
    });
    await p.goto("/");
    await p.locator("input[type=email]").first().fill("test@atlas.invalid");
    await p.locator("#atlas-password").fill("local-fixture");
    const button = p.locator("button.auth-submit");
    const before = await button.boundingBox(),
      title = await button.innerText();
    try {
      await button.click();
      await p.locator("button.auth-submit[aria-busy=true] [data-shape=inline]").waitFor();
      await sleep(680);
      const busy = await button.boundingBox();
      assert.ok(await button.isDisabled());
      for (const key of ["width", "height", "x", "y"]) assert.ok(Math.abs(busy[key] - before[key]) < 1, key);
      assert.equal(await button.innerText(), title);
    } finally {
      pause.open();
    }
    await p.locator("button.auth-submit[aria-busy=false]").waitFor();
    assert.ok(await button.isEnabled());
  });
});
