// Production-mode, authenticated only against scripts/ux/fixture.cjs.
const {
  suite,
  assert,
  search,
  main,
  visit,
  btn,
  target,
  result,
  dataPath,
  save,
  hasOverflow,
  status,
} = require("./browser.cjs");
const catalog = "/api/assessments/summaries";
const hs = catalog + "?semester=HS2026";
const record = (p) => {
  const requests = [];
  p.on("request", (r) => {
    const u = new URL(r.url());
    let path = u.pathname;
    if (r.method() === "OPTIONS") return;
    if (path.startsWith("/api/assessments") || path==="/api/altfragen/kataloge") path += u.search;
    else if (u.searchParams.has("_rsc")) path += " [Route]";
    else if (!path.includes("/rest/") && !path.includes("/auth/")) return;
    requests.push(path);
  });
  return requests;
};
const courses = (list) => list.filter((u) => u.startsWith("/api/assessments"));
const routes = (list) => list.filter((u) => u.endsWith("[Route]"));
suite("bedarf", async (run) => {
  for (const [width, height] of [
    [390, 844],
    [820, 1050],
    [1280, 796],
    [1440, 900],
  ]) {
    await run("aufruf-" + width, { width, height, size: 15 }, async (p) => {
      const requests = record(p);
      await visit(p, "home");
      await p.waitForTimeout(350);
      assert.deepEqual(courses(requests), [hs]);
      assert.deepEqual(routes(requests), []);
      await p.locator(search).fill("KV16");
      await p.locator("[data-hit]").first().waitFor();
      assert.deepEqual(courses(requests), [hs]);
      await btn(p, "Suche löschen").click();
      const home = [...requests];
      await p.locator("nav a[href='/assessments']:visible").first().click();
      await p.locator("[data-block]").first().waitFor();
      await p.locator(search).fill("KV16");
      const hit = p.locator(result).first();
      await hit.waitFor();
      if (width >= 1024) await hit.hover();
      await hit.focus();
      await p.waitForTimeout(310);
      assert.ok(!requests.some((r) => r.includes(target.id)), "no resource for a hover or focus");
      await hit.press("Enter");
      await p.locator("[data-lecture]").waitFor();
      const links = main(p).locator('aside a[href*="/quiz/"]');
      await links.first().waitFor();
      assert.deepEqual(courses(requests), [hs, dataPath + "?view=menu"]);
      await main(p).locator("aside details summary").first().click();
      assert.ok(!requests.includes(dataPath));
      const linked = () =>
        requests.filter((u) => u.endsWith("/summary_downloads") || u.endsWith("/summary_links")).length;
      const fromMenu = linked();
      await links.first().click();
      await status(p, 8);
      await p.waitForTimeout(360);
      assert.equal(linked(), fromMenu, "closed quiz options must not repeat document requests");
      assert.equal(routes(requests).length, 3, "only the three actual navigations");
      const options = p.locator("details.quiz-session-options");
      const summary = options.locator("summary");
      const documentRequest = p.waitForRequest(
        (r) => r.method() === "GET" && r.url().includes("/rest/v1/summary_downloads?"),
        { timeout: 5000 },
      );
      await summary.press("Enter");
      await documentRequest;
      await options.locator("button:enabled").first().focus();
      await p.keyboard.press("Escape");
      assert.ok(await summary.evaluate((el) => !el.parentElement.open && el === document.activeElement));
      const opened = linked();
      await summary.press("Enter");
      await p.waitForTimeout(230);
      assert.equal(linked(), opened, "one document lookup per round");
      assert.deepEqual(courses(requests), [hs, dataPath + "?view=menu", dataPath]);
      await hasOverflow(p);
      return { home, requests };
    });
  }
  await run("spaetes-seitenende", { width: 390, height: 844 }, async (p) => {
    const offer = "/api/billing/christmas";
    const isStatus = (req) => new URL(req.url()).pathname === offer && req.method() === "GET";
    let checks = 0;
    p.on("request", (req) => {
      if (isStatus(req)) checks++;
    });
    // Hold the first pageshow until the dashboard has already checked eligibility.
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    await p.route("**/atlas-logo.svg?late=1", async (route) => {
      await gate;
      await route.continue();
    });
    await p.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        const image = new Image();
        image.src = "/atlas-logo.svg?late=1";
      });
    });
    try {
      const first = p.waitForResponse((response) => isStatus(response.request()));
      await p.goto("/", { waitUntil: "domcontentloaded" });
      await first;
      assert.notEqual(await p.evaluate(() => document.readyState), "complete");
    } finally {
      release();
    }
    await p.waitForLoadState("load");
    await p.waitForTimeout(250);
    assert.equal(checks, 1, "initial pageshow must not repeat the eligibility request");
    const restored = p.waitForRequest(isStatus);
    await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await restored;
    assert.equal(checks, 2, "a restored page must refresh eligibility");
    return { initial: 1, restored: checks - 1 };
  });

  await run("ausserhalb-des-sichtbereichs", { width: 375, height: 480, date:"2026-12-26T12:00:00Z" }, async (p) => {
    const requests = record(p);
    await visit(p, "home");
    const panel = main(p).locator("section[aria-label=Lernstand]");
    assert.ok((await panel.boundingBox()).y > 480);
    assert.equal(requests.filter((s) => s.endsWith("/altfragen_access_requests")).length, 0);
    const privateReads=()=>requests.filter(s=>s.startsWith("/api/altfragen/kataloge"));
    const expected=["/api/altfragen/kataloge?family=mc1&view=readiness"];
    assert.deepEqual(privateReads(),expected,"score starts before scrolling without a separate access waterfall");
    await panel.scrollIntoViewIfNeeded();
    await p.waitForFunction(() => document.querySelector('[aria-label="Lernstand"] [href*="term="]'));
    await p.waitForTimeout(450);
    assert.equal(requests.filter((s) => s.endsWith("/altfragen_access_requests")).length, 0);
    assert.deepEqual(privateReads(),expected,"no duplicate on scroll");
    return requests;
  });
  for (const [route, options] of [
    ["home", { role: "guest" }],
    ["settings", {}],
    ["downloads", {}],
  ]) {
    await run("ohne-katalog-" + (route.includes("year") ? route.slice(-5) : route), options, async (p) => {
      const requests = record(p);
      await visit(p, route, "main", 650);
      assert.deepEqual(routes(requests), []);
      assert.ok(!requests.some((u) => u.startsWith(catalog)));
      assert.ok(!requests.some((u) => u.includes("/assessments/full")));
      return requests;
    });
  }
  await run("drittes-jahr", {}, async (p) => {
    const requests = record(p);
    await visit(p,"/assessments?year=year3","[data-block-id=j3-block1]");
    assert.deepEqual(courses(requests),[catalog + "?semester=HS2027"]);
    assert.equal(await main(p).locator("[data-block-id]").count(),5);
    await visit(p,"/assessments?year=year3&semester=FS2028","[data-block-id=j3-block9a]");
    assert.equal(await main(p).locator("[data-block-id]").count(),6);
    await main(p).locator("[data-block-id=j3-block9b]").click();
    await main(p).locator("section[aria-label*='Psychopathologie']:visible").waitFor();
    assert.equal(new URL(p.url()).searchParams.get("focus"),"j3-block9b");
    return requests;
  });
  await run("nur-ekp", { year: "year4", semester: null }, async (p) => {
    const requests = record(p);
    await visit(p, "/assessments?year=year4", "main", 650);
    assert.deepEqual(routes(requests), []);
    assert.deepEqual(courses(requests).sort(), [
      "/api/assessments/ekp-summary", catalog + "?semester=EKP",
    ]);
    assert.ok(!requests.some(u => u.includes("kataloge")));
  });
  for (const [width, height] of [
    [320, 620],
    [390, 844],
    [820, 1050],
    [1280, 796],
    [1920, 1080],
  ]) {
    await run("menüs-" + width, { width, height }, async (p) => {
      await visit(p, "library");
      const semester = main(p).getByRole("combobox").first();
      await semester.click();
      const list = p.getByRole("listbox").first();
      await list.waitFor();
      const menu = await list.boundingBox();
      assert.ok(
        menu.x >= 0 && menu.x + menu.width <= width + 1 && menu.y >= 0 && menu.y + menu.height <= height + 1,
        "menu bounds",
      );
      assert.equal(await list.getByRole("option", { selected: true }).count(), 1);
      await p.keyboard.press("ArrowDown");
      await p.keyboard.press("Escape");
      assert.equal(await list.count(), 0);
      assert.ok(await semester.evaluate((el) => el === document.activeElement));
      const filter = btn(p, "Filter");
      await filter.click();
      const block = main(p).getByRole("combobox", { name: "Block auswählen" });
      await block.click();
      await p.keyboard.press("Escape");
      assert.equal(await filter.getAttribute("aria-expanded"), "true");
      await p.keyboard.press("Escape");
      assert.equal(await filter.getAttribute("aria-expanded"), "false");
      assert.ok(await filter.evaluate((el) => el === document.activeElement));
      const input = p.locator(search);
      await input.fill("KV 16");
      const clear = btn(p, "Suche löschen");
      const box = await clear.boundingBox();
      assert.ok(box.width >= 43 && box.height >= 43);
      await clear.click();
      assert.equal(await input.inputValue(), "");
      assert.ok(await input.evaluate((el) => el === document.activeElement));
      await input.fill("KV");
      await input.press("Escape");
      assert.equal(await input.inputValue(), "");
      const short = btn(p, "Kurztraining");
      await short.click();
      await p.keyboard.press("Escape");
      assert.equal(await short.getAttribute("aria-expanded"), "false");
      await btn(p, "Account-Menü").click();
      await btn(p, "Account-Menü schliessen").waitFor();
      await save(p, "konto-" + width);
      await p.keyboard.press("Escape");
      await btn(p, "Account-Menü schliessen").waitFor({ state: "hidden" });
      await hasOverflow(p);
    });
  }
  for (const route of ["progress", "train", "journal", "quiz"]) {
    await run("keine-ungeöffneten-ziele-" + route, { width: 1440, height: 900, size: 72 }, async (p) => {
      const requests = record(p);
      await visit(p, route, "main", 750);
      assert.deepEqual(routes(requests), []);
      return requests;
    });
  }
  await run("anderes-semester-im-tab", {}, async (p) => {
    const requests = record(p);
    await p.addInitScript(
      (id) =>
        sessionStorage.setItem(
          "atlas:view:" + id + ":term",
          JSON.stringify({ year: "year1", semester: "FS2026" }),
        ),
      p.seed.id,
    );
    await visit(p, "library");
    await p.locator("[data-exercise]").first().waitFor();
    assert.deepEqual(courses(requests), [catalog + "?semester=FS2026"]);
  });
  await run("direktwahl-vor-profil", {}, async (p) => {
    const requests = record(p);
    await visit(p, "/assessments?year=year1&semester=HS2025", "[data-exercise]");
    assert.deepEqual(courses(requests), [catalog + "?semester=HS2025"]);
  });
  await run("ohne-fachsemester", { role: "new", size: 0 }, async (p) => {
    const requests = record(p);
    await visit(p, "home", "main", 650);
    assert.deepEqual(courses(requests), []);
  });
  await run("langsamer-semesterwechsel", { width: 390, height: 760 }, async (p) => {
    const requests = record(p);
    await p.route("**/summaries?semester=HS2026", async (r) => {
      const response = await r.fetch();
      await new Promise((resolve) => setTimeout(resolve, 1700));
      await r.fulfill({ response }).catch(() => {});
    });
    await visit(p, "library", search, 10);
    const semester = main(p).getByRole("combobox").first();
    await semester.click();
    await p.getByRole("option", { name: "1. Studienjahr · 2. Semester (FS)", exact: true }).click();
    await p.locator("[data-exercise]").first().waitFor();
    await p.waitForTimeout(1750);
    assert.ok(!(await p.locator("[data-exercise*='j2_block']").count()));
    assert.deepEqual(courses(requests), [hs, catalog + "?semester=FS2026"]);
    return requests;
  });
  await run("menü-daten", { width: 390, height: 844 }, async (p) => {
    await visit(p, "library");
    const api = async (path) =>
      p.evaluate((path) => fetch(path).then(async (r) => [r.status, r.ok ? await r.json() : null]), path);
    const [code, term] = await api(hs);
    assert.equal(code, 200);
    assert.equal(term.assessments.length, 75);
    assert.ok(term.assessments.every((r) => !r.assessment.questions && r.assessment.questionIds.length));
    assert.equal((await api(catalog + "?semester=other"))[0], 400);
    const [ok, payload] = await api(dataPath + "?view=menu");
    assert.equal(ok, 200);
    assert.equal(payload.menu.questionIds.length, target.questions.length);
    assert.doesNotMatch(
      JSON.stringify(payload),
      /"(?:questions|correct|stem|explanation|options|reviewNote|sourceNote)":/,
    );
    return { term: term.assessments.length, menu: payload.menu.questionIds.length };
  });
});
