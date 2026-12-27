const {
  assert,
  suite,
  visit,
  main,
  search,
  checkText,
  btn,
  save,
  hasOverflow,
  result,
} = require("./browser.cjs");
suite("bloecke", async (run) => {
  for (const [name, width, height, extra] of [
    ["mobil", 390, 844, {}],
    ["desktop", 1440, 900, {}],
    ["tablet", 1180, 734, {}],
    ["dunkel", 820, 1030, { theme: "dark" }],
    ["schmal", 320, 568, { theme: "dark" }],
    ["erstes-jahr", 1320, 855, { year: "year1", size: 0 }],
    ["erstes-jahr-fs", 1512, 862, { year: "year1", semester: "fs", size: 0 }],
    ["klein", 375, 667, { size: 0 }],
    ["siebensechzig", 760, 900, { size: 12 }],
    ["breit", 2048, 1120, { size: 180 }],
  ]) {
    await run(name, { width, height, ...extra }, async (p) => {
      await visit(p, "library", "main [data-block]");
      if (extra.semester === "fs") await btn(p, "Aktuelle Auswahl behalten").click();
      const blocks = main(p).locator("[data-block]");
      const size = await blocks.count();
      const box = await p.locator(search).boundingBox();
      const first = await blocks.first().boundingBox();
      const text = await blocks.allInnerTexts();
      await save(p, "bloecke-" + name);
      assert.ok(box.y < 210, JSON.stringify(box));
      await hasOverflow(p);
      assert.ok(
        text.every((t) => /\d+ Übung(?:en)?/.test(t)),
        text.join(";"),
      );
      if (!extra.year) {
        assert.equal(size, 3);
        assert.match(text[0], /Herz-Kreislauf/);
        assert.match(text[1], /Metabolismus/);
        assert.match(text[2], /Säure-Basen/);
        assert.equal(await blocks.locator("[data-readiness]").count(), size);
        for (const t of text) assert.match(t, /Readiness[\s\S]*?\d+\/100/);
        const scores = await blocks
          .locator("[data-readiness]")
          .evaluateAll((list) => list.map((e) => e.dataset.readiness));
        if (extra.size === 0) assert.ok(text.every((t) => t.includes("Startwert")));
        if (!extra.size && extra.size !== 0) assert.deepEqual(scores, ["57", "1", "1"]);
        const rail = main(p).locator('[data-block-area="exercises"]');
        const mobile = await rail.evaluate(node => node.clientWidth <= 740);
        const rows = rail.locator("[data-exercise]:visible");
        const back = btn(p, "Alle Blöcke");
        assert.equal(await rows.count(), mobile ? 0 : 4);
        assert.deepEqual(await blocks.evaluateAll(nodes => nodes.map(n=>n.dataset.blockId)),
          ["j2-block1","j2-block2","j2-block3"]);
        await blocks.first().click();
        assert.equal(await rows.count(),4);
        await btn(p,/Alle 29 Übungen anzeigen/).click();
        assert.equal(await rows.count(),29);
        await btn(p,"Weniger anzeigen").click();
        assert.equal(await rows.count(),4);
        if (mobile) await back.click();
        await blocks.nth(1).press("Enter");
        await rail.locator("section[aria-label*='Verdauung']:visible").first().waitFor();
        assert.equal(await rows.count(),4);
        for (const href of await rail.locator("[role=navigation] a").evaluateAll(links=>links.map(a=>a.href)))
          assert.equal(new URL(href).searchParams.get("focus"),"j2-block2");
        await hasOverflow(p);
        await save(p, "blockwechsel-" + name);
        if (mobile) {
          assert.ok(await back.evaluate(b=>document.activeElement===b));
          await p.keyboard.press("Escape");
          assert.ok(await blocks.nth(1).evaluate(b=>document.activeElement===b));
        } else {
          await blocks.nth(1).press("ArrowDown");
          assert.equal(await blocks.nth(2).getAttribute("aria-pressed"),"true");
        }
        const input = p.locator(search);
        await btn(p, "Kurztraining").click();
        await checkText(p, "Kurztraining nach Prüfung");
        await input.fill("KV 16");
        await p.locator(result).waitFor();
        assert.equal(await blocks.count(), 0);
        assert.equal(await p.locator("main [data-exercise]").count(), 2);
        assert.equal(await main(p).locator("[data-exercise] i").count(), 2);
        assert.equal(await p.getByText("Kurztraining nach Prüfung").count(), 0);
        await input.clear();
        if (await back.isVisible()) await back.click();
        await btn(p,"Blockregister").click();
        const register=p.getByRole("dialog",{name:"Blockregister"});
        assert.deepEqual(await register.locator("h3").allTextContents(), [
          "1. Studienjahr · 1. Semester (HS)", "1. Studienjahr · 2. Semester (FS)",
          "2. Studienjahr · 3. Semester (HS)", "2. Studienjahr · 4. Semester (FS)",
          "3. Studienjahr · 5. Semester (HS)", "3. Studienjahr · 6. Semester (FS)",
        ]);
        await register.getByRole("searchbox").fill("Signalentstehung");
        await register.getByRole("button",{name:/Signalentstehung/}).click();
        await rail.locator("section[aria-label*='Signalentstehung']:visible").waitFor();
        assert.equal(new URL(p.url()).searchParams.get("focus"),"j1-block3");
        await hasOverflow(p);
        await save(p,"blockregister-" + name);
      }
      return { width, height, search: box.y, first: first.y, size, text };
    });
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
