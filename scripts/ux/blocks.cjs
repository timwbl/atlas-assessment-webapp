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
  target,
  result,
  body,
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
      const first = await p.locator("[data-title]").first().boundingBox();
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
        const segments = await blocks
          .locator("circle[pathLength]")
          .evaluateAll((list) => list.map((c) => c.getAttribute("stroke-dasharray").split(" ")[0]));
        assert.deepEqual(segments, scores);
        const headings = main(p).locator("[data-series=true] h3");
        assert.deepEqual(await headings.allTextContents(), ["Block 1"]);
        assert.equal(await main(p).locator("[data-exercise] i:visible").count(), width <= 860 ? 1 : 0);
        assert.equal(await main(p).locator("[data-exercise]").count(), 12);
        if (width === 1440 || width === 390) {
          await btn(p, "Weiter").click();
          await checkText(p, "Seite 2 von 7");
          assert.deepEqual(await headings.allTextContents(), ["Block 1"]);
          await btn(p, "Weiter").click();
          await checkText(p, "Seite 3 von 7");
          assert.deepEqual(await headings.allTextContents(), ["Block 1", "Block 2"]);
          assert.deepEqual(
            await main(p)
              .locator("[data-series=true] ul")
              .evaluateAll((groups) => groups.map((list) => list.children.length)),
            [5, 7],
          );
          await save(p, "blockwechsel-" + name);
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
        await blocks.nth(0).click();
        await btn(p, /Blockfilter entfernen/).waitFor();
        await hasOverflow(p);
        await save(p, "blockeins-" + name);
        assert.equal(await main(p).locator("circle[pathLength][stroke-dasharray]").count(), 1);
        const back = btn(p, /Blockfilter entfernen/);
        await back.click();
        await blocks.nth(1).waitFor();
        assert.equal(await main(p).locator("[data-block]:focus-visible").count(), 0);
        if (width === 1440) {
          await input.focus();
          await p.keyboard.press("Tab");
          await blocks.nth(1).focus();
          await p.keyboard.press("Enter");
          await p.waitForSelector("button#exercise-blocks:focus-visible");
          await p.keyboard.press("Enter");
          await p.waitForSelector("[data-block]:focus-visible");
          assert.equal(await blocks.nth(1).evaluate((el) => el.matches(":focus-visible")), true);
          await save(p, "blockfokus-" + name);
        }
      }
      return { width, height, search: box.y, first: first.y, size, text };
    });
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
