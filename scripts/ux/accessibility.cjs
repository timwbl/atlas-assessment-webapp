// Programmatic checks complement a manual screen-reader pass.
const {
  assert,
  suite,
  body,
  main,
  visit,
  btn,
  save,
  checkText,
  url,
  byText,
  engine,
  webkit,
  fs,
  path,
  out,
  log,
  target,
  search,
  result,
  status,
} = require("./browser.cjs");
const { pool } = require("./fixture.cjs");
const axe = require.resolve("axe-core/axe.min.js");
const results = [];
async function scan(page, name) {
  await page.evaluate(async () => {
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().endTime < 500)
        .map((a) => a.finished),
    );
  });
  await page.addScriptTag({ path: axe });
  const report = await page.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
      resultTypes: ["violations", "incomplete"],
    });
    const simplify = (group) => ({
      rule: group.id,
      impact: group.impact,
      title: group.help,
      count: group.nodes.length,
      nodes: group.nodes
        .slice(0, 5)
        .map((n) => [n.target.join(", "), n.failureSummary.slice(0, 225), n.html.slice(0, 150)]),
    });
    return {
      version: result.testEngine.version,
      violations: result.violations.map(simplify),
      incomplete: result.incomplete.map((g) => ({ id: g.id, count: g.nodes.length })),
      passes: result.passes.length,
      headings: [...document.querySelectorAll("main h1,main h2,dialog h2")]
        .filter((el) => el.getClientRects().length)
        .map((el) => el.innerText.slice(0, 90)),
    };
  });
  results.push({ name, ...report });
  log("axe-" + engine + (process.env.UX_CASES ? "-probe" : ""), results);
  const snap = await page.locator("body").ariaSnapshot();
  const directory = path.join(out, "protokolle", "lesereihenfolge");
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, engine + "-" + name + ".txt"), snap);
  return report.violations.map((v) => v.rule + ":" + v.count);
}
const studies = [
  ["start", "home"],
  ["direktsuche", "home"],
  ["bloecke", "library"],
  ["suche", "library"],
  ["vorlesung", "detail"],
  ["frage", "quiz", { open: false }],
  ["kprim", "resume"],
  ["training", "train"],
  ["fortschritt", "progress"],
  ["fehlerjournal", "journal"],
  ["unterlagen", "downloads"],
  ["anki", "anki", { role: "guest" }],
  ["altfragen", "alt", { role: "denied" }],
  ["profil", "settings"],
  ["konto", "/", { role: "guest" }],
  ["einstieg", "/", { role: "new", size: 0 }],
  ["wartung", "/maintenance", { role: "guest" }],
];
const configurations = [
  ["mobil", { width: 390, height: 844 }],
  ["gross", { width: 1440, height: 900, theme: "dark", motion: "reduce" }],
  ["zoom", { width: 720, height: 450, mobile: false, dpr: 2 }],
  ["tablet", { width: 820, height: 1180, theme: "dark" }],
  ["schmal", { width: 320, height: 568 }],
];
const visible = async (locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect(),
      x = r.left + r.width / 2,
      y = r.top + r.height / 2;
    return y > 0 && x > 0 && x < innerWidth && y < innerHeight && el.contains(document.elementFromPoint(x, y));
  });
async function visibleAfterScroll(locator) {
  await locator.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  return visible(locator);
}
const exercise = (a, q) => "/quiz/" + a.id + "?mode=training&quick=single&question=" + encodeURIComponent(q.id);
const setUp = async (p, route, id) => {
  await visit(
    p,
    route,
    id === "konto" ? ".account-gate-form" : id === "einstieg" ? "[role=dialog],dialog" : undefined,
  );
  if (id === "direktsuche") {
    await p.locator(search).fill("KV 16");
    await p.locator("main [data-hit]").first().waitFor();
  }
  if (id === "suche") {
    await p.locator(search).fill("KV 16");
    await p.locator(result).waitFor();
  }
};
suite("barrierefreiheit", async (run) => {
  for (const [size, viewport] of configurations) {
    for (const [id, route, options] of studies) {
      if (
        (size === "tablet" || size === "schmal" || size === "zoom") &&
        !["start", "suche", "vorlesung", "frage", "kprim", "profil", "training", "altfragen"].includes(id)
      )
        continue;
      const name = size + "-" + id;
      await run(name, { ...options, ...viewport }, async (p) => {
        await setUp(p, route, id);
        const findings = !["tablet", "schmal", "zoom"].includes(size) ? await scan(p, name) : [];
        if (findings.length) console.log(name, findings.join(", "));
        await save(p, "a11y-" + name);
        if (id === "suche") {
          assert.ok(await visible(p.locator(search)));
          assert.ok(await visible(p.locator(result)));
        }
        if (id === "frage" || id === "kprim") {
          for (const control of await p
            .locator(
              ".question-option,.kprim-toggle-group button,.quiz-action-buttons .btn-primary,.atlas-quiz-review-button",
            )
            .all()) {
            assert.ok(await visibleAfterScroll(control), "answer or action obscured");
          }
        }
        return { findings };
      });
    }
  }
  await run("tastatur-fokus", { width: 1440, height: 900 }, async (p) => {
    await visit(p, "library");
    const tab = webkit && process.platform === "darwin" ? "Alt+Tab" : "Tab";
    await p.keyboard.press(tab);
    const first = await p.evaluate(() => document.activeElement.innerText);
    assert.match(first, /Zum Inhalt springen/);
    await p.keyboard.press("Enter");
    await p.waitForTimeout(160);
    assert.equal(await p.evaluate(() => !!document.activeElement.closest("main")), true);
    const steps = [];
    for (let i = 0; i < 10; i++) {
      const ok = await p.evaluate(() => document.activeElement.matches("input[type=search]"));
      if (ok) break;
      await p.keyboard.press(tab);
      steps.push(
        await p.evaluate(
          () =>
            document.activeElement.getAttribute("aria-label") || document.activeElement.innerText?.slice(0, 40),
        ),
      );
    }
    assert.equal(await p.evaluate(() => document.activeElement.type), "search");
    await p.keyboard.type("KV 16");
    await p.keyboard.press("Enter");
    assert.equal(await p.evaluate(() => document.activeElement.dataset.exercise), target.id);
    await p.keyboard.press("Enter");
    await p.locator("[data-lecture]").waitFor();
    await p.goBack();
    await p.locator(result).waitFor();
    await p.waitForTimeout(180);
    assert.equal(await p.evaluate(() => document.activeElement.dataset.exercise), target.id);
    return { first, steps };
  });
  await run("abbildung", { width: 360, height: 620, open: false }, async (p) => {
    const a = pool.find((a) =>
      a.questions.some((q) => q.images?.some((img) => img.src.startsWith("/question-images/"))),
    );
    const q = a.questions.find((q) => q.images?.length);
    await visit(p, exercise(a, q), ".quiz-question-title");
    const show = p.getByRole("button", { name: /^Abbildung vergrössern/ }).first();
    await show.waitFor();
    assert.ok(await visibleAfterScroll(show));
    await show.tap();
    const close = btn(p, "Bildbetrachter schliessen");
    await close.waitFor();
    await p.keyboard.press("a");
    await p.keyboard.press("Enter");
    if (!(await close.isVisible())) await show.tap();
    await btn(p, "Vergrössern").click();
    await save(p, "abbildung");
    await p.keyboard.press("Escape");
    await close.waitFor({ state: "hidden" });
    assert.equal(await p.locator(".question-option[aria-pressed=true],.quiz-feedback").count(), 0);
    assert.ok(await show.evaluate((el) => el === document.activeElement));
    return { file: a.id, question: q.id };
  });
  await run("lang", { width: 320, height: 568, size: 0 }, async (p) => {
    const entry = pool
      .flatMap((a) =>
        a.questions
          .filter((q) => q.type === "KPRIM")
          .map((q) => ({ a, q, n: q.stem.length + q.options.reduce((n, s) => n + s.text.length, 0) })),
      )
      .sort((a, b) => b.n - a.n)[0];
    await visit(p, exercise(entry.a, entry.q), ".kprim-toggle-group");
    for (const control of await p.locator(".kprim-toggle-group button,.quiz-action-buttons .btn-primary").all()) {
      assert.ok(await visibleAfterScroll(control));
    }
    await save(p, "lang", true);
    return { file: entry.a.id, id: entry.q.id, n: entry.n };
  });
  for (const motion of ["no-preference", "reduce"]) {
    await run("ring-" + motion, { motion }, async (p) => {
      await p.addInitScript(() => {
        const ticks = (window.__ticks = []);
        const tick = () => {
          const el = document.querySelector("main [role=img][data-size] circle[stroke-dashoffset]");
          const current = el?.getAttribute("stroke-dashoffset");
          if (current && current !== ticks.at(-1)) ticks.push(current);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await visit(p, "home");
      await p.waitForTimeout(960);
      const before = await p.evaluate(() => window.__ticks.slice());
      assert.ok(motion === "reduce" ? before.length === 1 : before.length > 3, "entry steps " + before.length);
      await p.evaluate(() => {
        window.dispatchEvent(new Event("focus"));
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await p.waitForTimeout(1050);
      const after = await p.evaluate(() => window.__ticks);
      assert.deepEqual(after, before);
      return { steps: after.length, last: after.at(-1) };
    });
  }
  for (const state of ["feedback", "ergebnis", "antwort-dialog", "akzent"]) {
    await run(state, { open: false, motion: "reduce", width: 390, height: 844 }, async (p) => {
      if (state === "akzent") {
        await p.route("**/api/maintenance/member", (r) =>
          r.fulfill({ json: { role: "student", heartBadge: true, closeCircle: true, priority: false } }),
        );
        await visit(p, "/", "[data-next]");
        await p.locator("html[data-atlas-accent=pink]").waitFor();
      } else {
        await visit(p, "quiz");
        await p.keyboard.press("a");
        await btn(p, "Lösung zeigen").click();
        await p.locator(".quiz-feedback").waitFor();
        if (state === "ergebnis" || state === "antwort-dialog") {
          await p.locator("details.quiz-session-options summary").click();
          await btn(p, "Jetzt abgeben").click();
          await btn(p, "Übung abgeben").waitFor();
          if (state === "ergebnis") {
            await btn(p, "Übung abgeben").click();
            await p.locator(".result-score").waitFor();
          }
        }
      }
      const findings = await scan(p, state);
      await save(p, "a11y-" + state);
      if (findings.length) console.log(state, findings.join(", "));
      return { findings };
    });
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
