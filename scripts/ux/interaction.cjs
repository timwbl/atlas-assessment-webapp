// Real navigation and hit tests against scripts/ux/fixture.cjs only.
const { assert, btn, checkText, main, visit, suite, save, hasOverflow } = require("./browser.cjs");

const topMost = (el) =>
  el.evaluate((node) => {
    const b = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
  });
const isFocused = (el) => el.evaluate((node) => document.activeElement === node);

suite("bedienung", async (run) => {
  for (const [width, height] of [
    [320, 620],
    [390, 844],
    [820, 1070],
    [1280, 796],
    [1440, 900],
    [1920, 1080],
  ]) {
    const device = { width, height, theme: width === 820 || width === 1920 ? "dark" : "light", open: false };
    await run("blättern-" + width, device, async (p) => {
      await visit(p, "library");
      await p.locator("[data-block-id=j2-block1]").click();
      await btn(p, /Alle 29 Übungen anzeigen/).click();
      await btn(p, "Weniger anzeigen").waitFor();
      assert.equal(await main(p).locator("[data-exercise]").count(),29);
      const hit = main(p).locator("[data-exercise]").nth(7);
      const id = await hit.getAttribute("data-exercise");
      const before = await hit.evaluate((node) => {
        node.scrollIntoView({ behavior: "instant", block: "center" });
        return scrollY;
      });
      await p.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
      );
      assert.ok(await topMost(hit), "next frame did not override the reader's scroll");
      const barColors = await p
        .locator(".app-topbar:visible,.mobile-nav:visible,.atlas-account-chrome:visible")
        .evaluateAll((nodes) =>
          nodes
            .filter((n) => getComputedStyle(n).display !== "contents")
            .map((n) => getComputedStyle(n).backgroundColor),
        );
      assert.ok(barColors.length > 0 && barColors.every((c) => c.startsWith("rgb(")), JSON.stringify(barColors));
      await save(p, "lesen-" + width);
      if (width < 1024) await hit.tap();
      else await hit.press("Enter");
      await main(p).locator("[data-lecture]").waitFor();
      const back = p.getByRole("link", { name: "Zu den Übungen" }).first();
      if (width < 1024) await back.tap();
      else await back.press("Enter");
      await p.waitForFunction((id) => document.activeElement?.dataset.exercise === id, id);
      await p.waitForTimeout(200);
      const after = await p.evaluate(() => scrollY);
      assert.ok(await topMost(hit));
      assert.ok(Math.abs(before - after) < 6, "scroll " + before + " / " + after);
      await hasOverflow(p);
      return { before, after, barColors };
    });
    await run("ausklappen-" + width, device, async (p) => {
      await visit(p, "detail");
      for (const label of ["Runde anpassen", "Lernstand verwalten"]) {
        const control = main(p).locator("summary").filter({ hasText: label }).first();
        await control.press("Enter");
        assert.ok(await control.evaluate((el) => el.parentElement.open));
        const pointsUp = () =>
          control
            .locator("svg")
            .last()
            .evaluate((arrow) => {
              const transform = getComputedStyle(arrow).transform;
              return transform !== "none" && new DOMMatrixReadOnly(transform).a < -0.95;
            });
        await p.waitForTimeout(300);
        assert.ok(await pointsUp(), label + " shows its open state");
        await p.keyboard.press("Tab");
        // WebKit may tab directly to another disclosure with system keyboard
        // navigation disabled. Exercise Escape within THIS group in both modes.
        const within = await control.evaluate((el) => el.parentElement.contains(document.activeElement));
        if (!within) await control.locator("..").locator("a,button:enabled").first().focus();
        await p.keyboard.press("Escape");
        assert.ok(await isFocused(control));
        assert.ok(!(await control.evaluate((el) => el.parentElement.open)));
        assert.ok(await topMost(control), "focus visible after closing " + label);
        await p.waitForTimeout(300);
        assert.ok(!(await pointsUp()), label + " shows its closed state");
      }
    });
  }
});
