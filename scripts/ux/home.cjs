const {
  assert,
  main,
  visit,
  suite,
  search,
  result,
  body,
  btn,
  checkText,
  local,
  history,
  save,
  target,
  hasOverflow,
  status,
} = require("./browser.cjs");
const start = "main [data-next]";
const choices = 'main section[aria-label="Direkt einsteigen"] div[data-count] a';
const hit = "main [data-hit]";
const coords = (locator) =>
  locator.evaluateAll((list) =>
    list.map((el) => {
      const { x, y, width, height, bottom } = el.getBoundingClientRect();
      return {
        x,
        y,
        width,
        height,
        bottom,
        visible: el.contains(document.elementFromPoint(x + width / 2, y + height / 2)),
        name: el.innerText,
      };
    }),
  );
suite("uebersicht", async (run) => {
  for (const [key, width, height, extra] of [
    ["mobil", 390, 844, {}],
    ["desktop", 1440, 900, {}],
    ["tablet", 1180, 734, {}],
    ["hoch", 820, 1024, { theme: "dark" }],
    ["schmal", 320, 568, { theme: "dark" }],
    ["klein", 375, 667, {}],
    ["neu", 390, 844, { size: 0 }],
    ["ohne-runde", 1440, 900, { open: false }],
    ["erster-jahrgang", 1366, 900, { year: "year1", size: 0 }],
    ["gross", 2000, 1130, { size: 200, theme: "dark" }],
    ["grenze-759", 759, 900, {}],
    ["grenze-760", 760, 900, {}],
    ["grenze-761", 761, 900, {}],
  ]) {
    await run("ansicht-" + key, { width, height, ...extra }, async (p) => {
      await visit(p, "home", start);
      const boxes = await coords(main(p).locator("[data-next],input[type=search],div[data-count] a"));
      await save(p, "uebersicht-" + key);
      assert.ok(boxes[0].visible, JSON.stringify(boxes[0]));
      if (extra.size === 0) {
        assert.match(await body(p), /erste Vorlesung/);
        assert.doesNotMatch(await body(p), /Frage 8 von|Zuletzt gelernt/);
        assert.ok((await p.locator(choices).count()) > 1);
      } else if (extra.open === false) {
        assert.doesNotMatch(await body(p), /Frage 8 von/);
        assert.match(await body(p), /Fehler wiederholen/);
      } else {
        assert.match(await body(p), /Frage 8 von 20/);
        if (key === "mobil" || key === "desktop") {
          assert.equal(boxes.length, 6);
          assert.ok(
            boxes.every((b) => b.visible && b.height >= 44 && b.bottom <= height - (width === 390 ? 60 : 0)),
            JSON.stringify(boxes),
          );
        }
      }
      await hasOverflow(p);
      return boxes;
    });
  }
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
    [390, 430],
  ]) {
    await run("direktsuche-" + width + "-" + height, { width, height }, async (p) => {
      await visit(p, "home", start);
      const input = p.locator(search),
        hits = p.locator(hit);
      await input.focus();
      for (const q of ["KV 16", "kv16", "KV016", " KV  0016  "]) {
        await input.fill(q);
        await hits.first().waitFor();
        assert.equal(await hits.count(), 2);
        const [a, b] = await hits.allInnerTexts();
        assert.match(a, /Block 1[\s\S]*Herzmetabolismus/);
        assert.match(b, /Block 2[\s\S]*Membrantransport II/);
      }
      await input.fill("KV 16");
      await p.waitForTimeout(160);
      const boxes = await coords(hits);
      await save(p, "direktsuche-" + height);
      assert.ok(
        boxes.every((b) => b.visible && b.bottom <= height),
        JSON.stringify(boxes),
      );
      await input.press("ArrowDown");
      await p.keyboard.press("ArrowDown");
      assert.ok(await hits.nth(1).evaluate((el) => el === document.activeElement));
      await p.keyboard.press("ArrowUp");
      await p.keyboard.press("Enter");
      await main(p).locator("[data-lecture]").waitFor();
      await p.goBack();
      await hits.first().waitFor();
      await p.waitForTimeout(220);
      assert.equal(await input.inputValue(), "KV 16");
      assert.equal(await p.evaluate(() => document.activeElement?.dataset.hit), target.id);
      await p.keyboard.press("Escape");
      assert.equal(await input.inputValue(), "");
      assert.equal(await p.locator(choices).count(), 4);
      await input.fill("Nichtvorhanden");
      await checkText(p, /Keine passende Übung/);
      await input.fill("KV15");
      await checkText(p, /KV14\/15/);
      await input.fill("KV 16");
      await p.getByRole("link", { name: "Suche in Übungen öffnen" }).click();
      await p.locator("[data-exercise]").first().waitFor();
      assert.equal(await input.inputValue(), "KV 16");
      assert.equal(await p.locator("[data-exercise]").count(), 2);
      return boxes;
    });
  }
  await run("neuer-einstieg-nach-direktsuche", { width: 1180, height: 734 }, async (p) => {
    await visit(p, "home", start);
    await p.locator(search).fill("KV 16");
    await p.locator(hit).first().click();
    await main(p).locator("[data-lecture]").waitFor();
    await p.goBack();
    await p.locator(hit).first().waitFor();
    await btn(p, "Suche löschen").click();
    await visit(p, "library");
    await p.locator("main [data-readiness]").first().waitFor();
    const top = await p.locator(search).evaluate((el) => el.getBoundingClientRect().top);
    assert.ok(top >= 0 && top < 280, "Suche ausserhalb des sichtbaren Bereichs " + top);
    assert.equal(await p.locator(search).inputValue(), "");
    assert.equal(await p.evaluate(() => document.activeElement?.dataset.exercise), undefined);
    return { top };
  });
  for (const [kind, expected] of [
    ["random", 5],
    ["weak", 10],
    ["wrong", 10],
    ["marked", 10],
  ]) {
    await run("einstieg-" + kind, {}, async (p) => {
      await visit(p, "home", start);
      const direct = p.locator(choices + '[href*="quick=' + kind + '"]');
      const before = await local(p);
      const href = new URL(await direct.getAttribute("href"), p.url());
      const name = await direct.innerText();
      const id = decodeURIComponent(href.pathname.split("/").at(-1));
      assert.ok(name.includes(String(expected)));
      await direct.tap();
      await status(p);
      await p.waitForTimeout(460);
      const current = (await history(p, id)).activeSession;
      assert.equal(current.questionOrder.length, expected);
      assert.equal(new Set(current.questionOrder).size, expected);
      assert.equal(current.mode, "training");
      assert.deepEqual((await history(p)).activeSession, before[target.id].activeSession);
      for (const pair of current.questionOrder) {
        if (kind === "random") {
          assert.ok(before[id].questionStats[pair]);
          continue;
        }
        const [source, q] = pair.split("::"),
          item = before[source].questionStats[q];
        assert.ok(
          kind === "wrong"
            ? item.lastCorrect === false
            : kind === "weak"
              ? ["guess", "unsure"].includes(item.confidence)
              : item.markedForReview,
        );
      }
      return { name, id, count: expected };
    });
  }
  await run("weitere-runde", {}, async (p) => {
    await visit(p, "home", start);
    const trigger = main(p).getByText("1 weitere Runde", { exact: true });
    const before = await trigger.boundingBox();
    await trigger.click();
    assert.deepEqual(await trigger.boundingBox(), before);
    const other = main(p).locator('a[href*="resume=1"]:not([data-next])').first();
    await other.waitFor();
    await save(p, "zweite-runde");
    assert.match(await other.innerText(), /Frage 2 von 5/);
    await other.click();
    await status(p, 2);
    assert.equal(await p.locator("[role=progressbar]").first().getAttribute("aria-valuemax"), "5");
  });
  for (const [page, width] of [["home", 1440], ["train", 390]]) {
    await run("ohne-wertung-" + page, { width, height: 850, motion: page === "train" ? "reduce" : "no-preference" }, async p => {
      await visit(p, page, start);
      const card = main(p).getByRole("region", { name: "Runde fortsetzen" });
      const close = card.getByRole("button", { name: /^Runde ohne Wertung schliessen/ });
      const dialog = p.getByRole("dialog", { name: /ohne Wertung schliessen/ });
      const before = await local(p);
      const secondary = Object.keys(before).find(id => id !== target.id && before[id].activeSession);
      assert.ok(secondary);
      const [box] = await coords(close.first());
      assert.ok(box.visible && box.width >= 44 && box.height >= 44);
      await close.first().press("Enter");
      await dialog.waitFor();
      await p.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.deepEqual(await local(p), before);
      await card.getByText(/weitere (offene )?Runde/).click();
      assert.equal(await close.count(), 2);
      const chosen = page === "train" ? secondary : target.id;
      const kept = page === "train" ? target.id : secondary;
      await close.nth(page === "train" ? 1 : 0).click();
      await dialog.waitFor();
      await hasOverflow(p);
      await dialog.getByRole("button", { name: "Ohne Wertung schliessen" }).click();
      await dialog.waitFor({ state: "hidden" });
      const after = await local(p);
      const { activeSession, activeSessionClearedAt, ...retained } = after[chosen];
      assert.equal(activeSession, undefined);
      assert.ok(activeSessionClearedAt);
      const { activeSession: draft, ...scored } = before[chosen];
      assert.ok(draft);
      assert.deepEqual(retained, scored);
      assert.deepEqual(after[kept], before[kept]);
      assert.equal(await close.count(), 1);
      assert.equal(await card.locator("[data-next]").getAttribute("href"), "/quiz/" + kept + "?resume=1");
      await visit(p, page === "home" ? "train" : "home", start);
      assert.equal(await close.count(), 1);
      await close.first().click();
      await dialog.getByRole("button", { name: "Ohne Wertung schliessen" }).click();
      await card.waitFor({ state: "hidden" });
      assert.equal((await history(p, kept)).activeSession, undefined);
    });
  }
  for (const used of [0, 6]) {
    await run("tageskontingent-" + used, { size: 0 }, async (p) => {
      const rounds = Array.from({ length: used }, (_, i) => ({
        id: "atlas_day_" + i,
        target: target.id,
        kind: i ? "short" : "practice",
        finished: true,
      }));
      await p.route("**/api/plus", (r) => r.fulfill({ json: { mode: "free", day: "2026-12-25", rounds } }));
      await visit(p, "home", start);
      const content = await body(p);
      assert.match(content, used ? /Alle Tagesrunden abgeschlossen/ : /1 Übungsrunde · 5 von 5 Kurzrunden übrig/);
      assert.doesNotMatch(content, /Fehler üben|5 Zufallsfragen|Unsicher & geraten/);
      await save(p, "home-frei-" + used);
      await p.locator(start).tap();
      await p.waitForURL(used ? "**/downloads" : "**/train");
    });
  }
  await run("einstieg-block", { size: 0 }, async (p) => {
    await visit(p, "home", start);
    await p.locator(choices).filter({ hasText: "Block 2" }).first().tap();
    await btn(p, /Alle 35 Übungen anzeigen/).waitFor();
    await checkText(p, /Verdauung/);
    assert.equal(await p.locator("[data-exercise]").count(), 4);
    await p.locator(search).fill("KV16");
    await checkText(p, /Membrantransport II/);
    assert.equal(await p.locator("[data-exercise]").count(), 1);
  });
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
