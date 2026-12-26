// Browser checks use loopback accounts and synthetic IDs, no protected content.
const {
  suite,
  assert,
  btn,
  visit,
  historyKey,
  checkText,
  getSeed,
  body,
  hasOverflow,
  search,
  target,
} = require("./browser.cjs");
const endpoint = "**/api/altfragen/kataloge*";
const summaries = "**/api/assessments/summaries*";
const accessTable = "**/rest/v1/altfragen_access_requests?*";
const privateUrl = "/api/altfragen/kataloge?family=mc1&view=readiness";
const score = "[data-score-state] [role=img][aria-label*=Readiness]";
const scoped = "year2-hs:eMC1";
const approved = {
  role: "approved",
  open: true,
  size: 30,
  width: 390,
  height: 844,
  date: "2026-12-26T12:00:00Z",
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const change = (p) => p.evaluate(() => window.dispatchEvent(new Event("atlas-altfragen-access-changed")));
const past = {
  id: "altfragen_j2_mc1_block_1",
  block: "Altfragen · J2 Block 1",
  lectureCode: "MC1",
  title: "Altfragen Block 1",
  questionCount: 185,
  questionIds: Array.from({ length: 185 }, (_, i) => "past_" + i),
};
const reply = (r, json, status = 200) =>
  r.fulfill({ json, status, headers: { "Cache-Control": "private, no-store" } }).catch(() => {});
const catalog = (r, a = past) => reply(r, { access: true, assessments: [{ assessment: a }] });
const saved = (p) =>
  p.evaluate(
    ([key, scope]) => JSON.parse(localStorage.getItem(key) || "{}")[scope],
    ["atlas:readiness:v5:" + p.seed.id, scoped],
  );
const shown = async (p, state = "current") => {
  const ring = p.locator('[data-score-state="' + state + '"] [role=img][aria-label*=Readiness]').first();
  await ring.waitFor();
  return Number((await ring.getAttribute("aria-label")).match(/(\d+) von 100/)[1]);
};
async function completed(p) {
  await p.waitForFunction(
    ([key, name]) => JSON.parse(localStorage.getItem(key) || "{}")[name]?.split,
    ["atlas:readiness:v5:" + p.seed.id, scoped],
  );
}
const record = (p) => {
  const calls = [];
  p.on("request", (r) => {
    const u = new URL(r.url());
    if (r.method() === "GET" && u.pathname.startsWith("/api/")) calls.push(u.pathname + u.search);
  });
  return calls;
};
const oneFamily = (calls) =>
  assert.deepEqual(
    calls.filter((x) => /kataloge|summaries|ekp-summary/.test(x)).sort(),
    [privateUrl, "/api/assessments/summaries?semester=HS2026"].sort(),
  );
function hold() {
  let release;
  const promise = new Promise((done) => {
    release = done;
  });
  return { release, promise };
}

suite("readiness", async (run) => {
  for (const page of ["/", "/progress", "/progress/exams"]) {
    await run("vor-scroll-" + page.replaceAll("/", "-"), { ...approved, height: 480 }, async (p) => {
      const calls = record(p);
      const paused = hold();
      let grants = 0;
      await p.route(accessTable, (r) => {
        if (r.request().method() === "GET") grants++;
        return r.fallback();
      });
      await p.route(endpoint, async (r) => {
        await paused.promise;
        await catalog(r);
      });
      await visit(p, page, '[data-score-state="pending"]', 300);
      try {
        oneFamily(calls);
        assert.equal(grants, 0);
        assert.equal(await p.locator(score).count(), 0);
        assert.equal(await saved(p), undefined);
        assert.doesNotMatch(await body(p), /wird berechnet|wird geladen|werden geladen|Aktualisiere|…/);
      } finally {
        paused.release();
      }
      assert.equal(await shown(p), 28);
      await completed(p);
      const snapshot = await saved(p);
      assert.equal(snapshot.totals.total, 1693);
      assert.equal(snapshot.sources.past.total, 185);
      if (page === "/") {
        const status = p.getByText("0 von 185 Altfragen", { exact: true });
        await status.waitFor();
        assert.ok(
          await status.evaluate(
            (el) => el.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight)),
          ),
        );
      }
      assert.doesNotMatch(
        JSON.stringify(snapshot),
        /past_|questionIds|attempt|answer|lectureCode|altfragen_j2/,
      );
      assert.equal(
        (await p.locator(score).first().getAttribute("aria-label")).includes("Gesamt-Readiness"),
        true,
      );
      await p.locator(score).first().scrollIntoViewIfNeeded();
      oneFamily(calls);
      return { calls, totals: snapshot.totals };
    });
  }
  for (const role of ["approved", "admin"]) {
    await run("letzter-stand-" + role, { ...approved, role, width: 1380, height: 930 }, async (p) => {
      let slow = false;
      let savedHeight;
      const rowHeight = () => p.locator("a[data-score-state]").first().evaluate((el) => el.offsetHeight);
      const delayed = hold();
      await p.route(endpoint, async (r) => {
        if (slow) await delayed.promise;
        await catalog(r);
      });
      await visit(p, "home", score, 20);
      await completed(p);
      assert.equal(await shown(p), 28);
      slow = true;
      await p.reload({ waitUntil: "domcontentloaded" });
      try {
        assert.equal(await shown(p, "saved"), 28);
        await checkText(p, "Letzter Stand");
        assert.match(await body(p), /608 von 1.693/);
        savedHeight = await rowHeight();
        // A newer, complete answer history arrives in another tab.
        await p.evaluate(
          ([key, source]) => {
            const obj = JSON.parse(localStorage.getItem(key));
            obj[source.id] = {
              assessmentId: source.id,
              attempts: [],
              questionStats: Object.fromEntries(
                source.questionIds.map((id) => [
                  id,
                  { seen: 1, correct: 1, wrong: 0, lastCorrect: true, firstCorrect: true },
                ]),
              ),
            };
            localStorage.setItem(key, JSON.stringify(obj));
            window.dispatchEvent(new StorageEvent("storage", { key }));
          },
          [historyKey(p.seed.id), past],
        );
        assert.equal(await shown(p, "saved"), 28);
      } finally {
        delayed.release();
      }
      const actual = await shown(p);
      assert.equal(actual, 78);
      await p.waitForFunction(() => !document.body.innerText.includes("Letzter Stand"));
      assert.equal(await rowHeight(), savedHeight, "Der neue Score darf die Zeile nicht verschieben");
      assert.equal((await saved(p)).index, 78);
      return { before: 28, after: actual };
    });
  }
  await run("ausfall-wiederholen", approved, async (p) => {
    const calls = record(p);
    let fail = false;
    await p.route(endpoint, (r) => (fail ? reply(r, {}, 503) : catalog(r)));
    await visit(p, "home", score, 50);
    await completed(p);
    const previous = await saved(p);
    fail = true;
    await change(p);
    await checkText(p, /Altfragen konnten nicht aktualisiert werden/);
    assert.equal(await shown(p, "saved"), 28);
    assert.deepEqual(await saved(p), previous);
    fail = false;
    await btn(p, "Erneut versuchen").click();
    assert.equal(await shown(p), 28);
    assert.equal(calls.filter((u) => u.includes("summaries")).length, 1);
    assert.equal(calls.filter((u) => u === privateUrl).length, 3);
  });
  for (const [name, status, json] of [
    ["server", 503, {}],
    ["sitzung", 401, {}],
    ["freigabe", 403, {}],
    [
      "doppelte-frage",
      200,
      { access: true, assessments: [{ assessment: { ...past, questionCount: 2, questionIds: ["p", "p"] } }] },
    ],
    [
      "andere-familie",
      200,
      { access: true, assessments: [{ assessment: { ...past, id: "altfragen_block_1_hs_v1" } }] },
    ],
  ])
    await run("kein-teilwert-" + name, approved, async (p) => {
      await p.route(endpoint, (r) => reply(r, json, status));
      await visit(p, "/progress/exams", "main [role=alert]", 75);
      assert.equal(await p.locator(score).count(), 0);
      assert.equal(await saved(p), undefined);
      assert.equal(await p.locator("main [aria-busy=true]").count(), 0);
      await btn(p, "Erneut versuchen").waitFor();
    });
  await run("entzug", approved, async (p) => {
    let revoked = false;
    const paused = hold();
    await p.route(endpoint, async (r) => {
      if (!revoked) return catalog(r);
      await paused.promise;
      await reply(r, { access: false, assessments: [] });
    });
    await p.route(accessTable, (r) => (revoked ? reply(r, []) : r.fallback()));
    await visit(p, "home", score, 70);
    await completed(p);
    revoked = true;
    await change(p);
    try {
      await p.locator('[data-score-state="pending"]').waitFor();
      await wait(150);
      assert.equal(await p.locator(score).count(), 0);
    } finally {
      paused.release();
    }
    const next = await shown(p);
    assert.equal(next, 56);
    assert.equal((await saved(p)).sources.past.total, 0);
  });
  await run("wechsel-mit-spaeter-antwort", approved, async (p) => {
    const other = await getSeed({ role: "denied", open: false, size: 0 });
    const delayed = hold();
    await p.route(endpoint, async (r) => {
      if (r.request().headers().authorization?.includes(other.id))
        return reply(r, { access: false, assessments: [] });
      await delayed.promise;
      await catalog(r);
    });
    await visit(p, "home", "[data-score-state=pending]", 120);
    await p.evaluate((seed) => {
      const key = "atlas-supabase-session-v1",
        oldValue = localStorage.getItem(key);
      for (const [k, v] of Object.entries(seed.local)) localStorage.setItem(k, v);
      window.dispatchEvent(new StorageEvent("storage", { key, oldValue, newValue: seed.local[key] }));
    }, other);
    try {
      assert.equal(await shown(p), 1);
    } finally {
      delayed.release();
    }
    await wait(250);
    assert.equal(await shown(p), 1);
    assert.equal(await saved(p), undefined);
    assert.doesNotMatch(await body(p), /Gesamt-Readiness|Letzter Stand/);
  });
  await run("semesterwechsel", approved, async (p) => {
    const delayed = hold();
    await p.route(endpoint, async (r) => {
      await delayed.promise;
      await catalog(r);
    });
    await visit(p, "/progress/exams", "[data-score-state=pending]", 70);
    await p.getByRole("combobox", { name: "Semester", exact: true }).click();
    await p
      .getByRole("option", { name: /4\. Semester/ })
      .first()
      .click();
    try {
      await p.locator("[data-score-state=current],main h2").first().waitFor();
    } finally {
      delayed.release();
    }
    await wait(250);
    assert.equal(await saved(p), undefined);
    assert.doesNotMatch(await body(p), /Gesamt-Readiness|Letzter Stand/);
    await hasOverflow(p);
  });
  await run("oeffentliches-semester-vor-profil", approved, async (p) => {
    let profile = false;
    const delayed = hold();
    await p.route("**/rest/v1/profiles?*", async (r) => {
      if (r.request().method() === "GET") {
        profile = true;
        await delayed.promise;
      }
      return r.fallback();
    });
    try {
      await visit(p, "/assessments?semester=HS2026", search, 50);
      await p.locator('main a[href*="/assessment/"]').first().waitFor();
      assert.ok(profile);
    } finally {
      delayed.release();
    }
  });
  await run("uebung-unvollstaendig", approved, async (p) => {
    let fail = true;
    await p.route(endpoint, (r) => catalog(r));
    await p.route(summaries, (r) =>
      fail ? reply(r, { assessments: [{ assessment: target }, { assessment: null }] }) : r.fallback(),
    );
    await visit(p, "/progress/exams", "main [role=alert]", 75);
    assert.equal(await p.locator(score).count(), 0);
    assert.equal(await saved(p), undefined);
    fail = false;
    await btn(p, "Erneut versuchen").click();
    assert.equal(await shown(p), 28);
  });
  for (const late of ["uebungen","altfragen"]) {
    await run("ekp-gemeinsamer-stand-" + late, { ...approved, year:"year4", semester:null }, async (p) => {
      const calls = record(p);
      const gate = hold();
      const practice = {
        ...target, id:"assessment_j4_ekp_uebungsfragen", block:"EKP", lectureCode:"EKP",
        title:"EKP · Übungsfragen", questions:undefined, questionCount:500,
        questionIds:Array.from({length:500},(_,i)=>"exercise_"+i),
      };
      const self = { ...target, id:"altfragen_j4_ekp_selbsttest", block:"EKP", title:"Selbsttestfragen" };
      await p.route(summaries, async r=>{
        if (late==="uebungen") await gate.promise;
        await reply(r,{assessments:[{assessment:practice}]});
      });
      await p.route(endpoint, async r=>{
        if (late==="altfragen") await gate.promise;
        await catalog(r,{...past,id:"altfragen_j4_ekp_altpruefungen",block:"Altfragen"});
      });
      await p.route("**/api/assessments/ekp-summary", r=>reply(r,{assessment:self}));
      try {
        await visit(p, "/progress/exams", '[data-score-state="pending"]', 320);
        assert.equal(await p.locator(score).count(),0);
        assert.deepEqual(calls.filter(s=>/summaries|ekp-summary|kataloge/.test(s)).sort(),[
          "/api/altfragen/kataloge?family=ekp&view=readiness",
          "/api/assessments/ekp-summary",
          "/api/assessments/summaries?semester=EKP",
        ]);
      } finally { gate.release(); }
      await shown(p);
      await p.waitForFunction(key=>JSON.parse(localStorage.getItem(key)||"{}")["year4:EKP"]?.split,
        "atlas:readiness:v5:"+p.seed.id);
      const total=await p.evaluate(key=>JSON.parse(localStorage.getItem(key))["year4:EKP"],
        "atlas:readiness:v5:"+p.seed.id);
      assert.equal(total.sources.past.total,185);
      assert.ok(total.self.total>0);
      assert.equal(total.sources.practice.total,500+total.self.total);
      assert.equal(total.totals.total,685+total.self.total);
      await hasOverflow(p);
    });
  }
  await run("ekp-selbsttest-unvollstaendig", { ...approved, year: "year4" }, async (p) => {
    let fail = true;
    const calls = record(p);
    const self = { ...target, id: "altfragen_j4_ekp_selbsttest", block: "EKP" };
    await p.route(endpoint, (r) =>
      catalog(r, { ...past, id: "altfragen_j4_ekp_altpruefungen", block: "Altfragen" }),
    );
    await p.route("**/api/assessments/ekp-summary", (r) => reply(r, { assessment: fail ? {} : self }));
    await visit(p, "/progress/exams", "main [role=alert]", 75);
    assert.equal(await p.locator(score).count(), 0);
    fail = false;
    await btn(p, "Erneut versuchen").click();
    await shown(p);
    await checkText(p, /Gesamt-Readiness/);
    assert.deepEqual(calls.filter((s) => s.includes("summaries")), ["/api/assessments/summaries?semester=EKP"]);
    assert.equal(calls.filter((s) => s.includes("family=ekp")).length, 1);
    assert.equal(calls.filter((s) => s.includes("ekp-summary")).length, 2);
  });
  await run("reduzierte-bewegung", { ...approved, motion: "reduce", theme: "dark", width: 320 }, async (p) => {
    await p.route(endpoint, (r) => catalog(r));
    await visit(p, "home", score, 10);
    assert.equal(await p.locator(score).first().getAttribute("data-drawing"), "false");
    assert.equal(await shown(p), 28);
    await hasOverflow(p);
  });
  await run("journal-ohne-altfragen", approved, async (p) => {
    const calls = record(p);
    await visit(p, "journal", ".journal-heading");
    assert.ok(!calls.some((u) => u.includes("kataloge") || u.includes("ekp-summary")));
  });
  await run("bibliothek-ohne-gesamtindex", approved, async (p) => {
    const calls = record(p);
    await p.route(endpoint, (r) => catalog(r));
    await visit(p, "/altfragen?year=year2&exam=eMC1", 'a[href*="/assessment/altfragen_j2_mc1_"]');
    assert.ok(!calls.some((u) => u.includes("summaries") || u.includes("ekp-summary")));
  });
});
