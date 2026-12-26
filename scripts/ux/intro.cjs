// Only isolated accounts from the loopback fixture are used.
const { assert, visit, suite, search, engine, path, out, url } = require("./browser.cjs");
const root = "[data-atlas-intro][data-ready=true]";
const variants = {
  standard: {},
  plus: { paid: true },
  circle: { closeCircle: true, paid: true },
  heart: { closeCircle: true, heartBadge: true, freePlus: true },
  admin: { role: "admin", closeCircle: true, heartBadge: true, paid: true },
};
async function setup(p, { paid = false, ...member } = {}, delay = 0, hold = false) {
  await p.route("**/api/maintenance/member", async (r) => {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    await r.fulfill({ json: { role: "student", closeCircle: false, priority: true, ...member } }).catch(() => {});
  });
  await p.route("**/api/plus", (r) =>
    r.fulfill({ json: paid ? { mode: "plus", approved: true } : { mode: "off" } }),
  );
  await p.addInitScript(
    ({ root, hold }) => {
      const store = (window.introTest = { seen: [] });
      new MutationObserver(() => {
        const el = document.querySelector(root);
        if (!el) {
          if (store.start && !store.end) store.end = performance.now();
          return;
        }
        if (store.seen.at(-1) !== el.dataset.variant) store.seen.push(el.dataset.variant);
        if (store.start) return;
        store.start = performance.now();
        const css = getComputedStyle(el);
        Object.assign(store, {
          hidden: el.ariaHidden,
          events: css.pointerEvents,
          css: Math.round(1000 * (parseFloat(css.animationDuration) + parseFloat(css.animationDelay))),
          sign: el.querySelector("[data-sign]")?.dataset.sign,
          caption: el.textContent,
          pulse: !!el.querySelector("svg:not([data-sign]) path"),
          plus: !!el.querySelector('div[class*="plus"] > span + span'),
        });
        if (hold) {
          for (const anim of el.getAnimations({ subtree: true })) {
            anim.pause();
            anim.currentTime = 1220;
          }
        }
      }).observe(document, {
        childList: true,
        attributes: true,
        subtree: true,
        attributeFilter: ["data-ready", "data-variant"],
      });
    },
    { root, hold },
  );
}
const read = (p) => p.evaluate(() => window.introTest);
const open = async (p) => {
  await p.goto("/", { waitUntil: "domcontentloaded" });
  await p.waitForFunction(() => window.introTest.start);
};
suite("startanimation", async (run) => {
  for (const [name, member] of Object.entries(variants)) {
    const options = { intro: true, width: 820, height: 1024, role: member.role || "standard" };
    await run("dauer-" + name, options, async (p) => {
      await setup(p, member);
      await open(p);
      await p.waitForFunction(() => window.introTest.end);
      const r = await read(p);
      assert.deepEqual(r.seen, [name]);
      assert.equal(r.css, 1800);
      assert.equal(r.hidden, "true");
      assert.equal(r.events, "auto");
      assert.equal(r.sign, ["heart", "circle"].includes(name) ? name : undefined);
      assert.equal(r.caption, name === "circle" ? "Close-Circle" : name === "admin" ? "ADMIN" : "");
      assert.equal(r.pulse, name === "admin");
      assert.equal(r.plus, name === "plus");
      const ms = Math.round(r.end - r.start);
      assert.ok(ms >= 1710 && ms < 2260, "Gemessene Dauer " + ms + " ms");
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.locator("main [data-next]").first().waitFor();
      await p.waitForTimeout(200);
      assert.deepEqual((await read(p)).seen, []);
      return { ms, variant: name };
    });
    await run("ansicht-" + name, { ...options, theme: engine === "webkit" ? "dark" : "light" }, async (p) => {
      await setup(p, member, 0, true);
      await open(p);
      await p
        .locator(root + " img")
        .first()
        .evaluate((img) => img.decode());
      await p.evaluate(async () => {
        await document.fonts.ready;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      });
      const r = await read(p);
      assert.deepEqual(r.seen, [name]);
      await p.screenshot({ path: path.join(out, "nachher", engine + "-intro-" + name + ".png") });
      if (["circle", "heart"].includes(name)) {
        const glyph = await p
          .locator(root + " [data-sign] path")
          .evaluate((el) => [getComputedStyle(el).opacity, parseFloat(getComputedStyle(el).strokeDashoffset)]);
        assert.deepEqual(glyph, ["1", 0]);
      }
    });
  }
  for (const [width, height, theme] of [
    [390, 844, "light"],
    [1280, 796, "dark"],
    [1440, 900, "light"],
  ]) {
    await run("reihenfolge-" + width, { intro: true, width, height, theme }, async (p) => {
      await setup(p, { ...variants.admin, paid: false }, 680, true);
      await p.addInitScript(() => {
        const trace = (window.bootTest = { samples: 0, uncovered: 0 });
        const check = () => {
          const cover = document.querySelector("[data-atlas-intro]");
          if (cover?.dataset.ready === "true") return;
          const menu = document.querySelector("nav a, .atlas-account-chrome, main [data-next]");
          if (menu) {
            trace.samples++;
            const style = cover && getComputedStyle(cover);
            if (
              !cover ||
              document.elementFromPoint(12, 12) !== cover ||
              style.opacity !== "1" ||
              !style.backgroundColor.startsWith("rgb(")
            ) trace.uncovered++;
          }
          requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      });
      const snapshot = (phase) =>
        p.screenshot({ path: path.join(out, "nachher", engine + "-start-" + width + "-" + phase + ".png") });
      await p.goto("/", { waitUntil: "domcontentloaded" });
      await p.locator('[data-atlas-intro][data-ready="false"]').waitFor();
      await p.locator("main [data-next]").first().waitFor();
      await snapshot("1-konto");
      assert.ok(!(await read(p)).start, "captured the frame before the account response");
      await p.waitForFunction(() => window.introTest.start);
      const trace = await p.evaluate(() => window.bootTest);
      assert.ok(trace.samples > 0 && trace.uncovered === 0, JSON.stringify(trace));
      const cover = p.locator(root);
      await cover.locator("img").first().evaluate((img) => img.decode());
      await snapshot("2-logo");
      const at = (ms) =>
        cover.evaluate(async (el, ms) => {
          for (const a of el.getAnimations({ subtree: true })) {
            a.pause();
            a.currentTime = ms;
          }
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          return [Number(getComputedStyle(el).opacity), Number(getComputedStyle(el.firstElementChild).opacity)];
        }, ms);
      const [initial, mark] = await at(1550);
      assert.ok(initial === 1 && mark > 0 && mark < 1, "logo fades over a solid surface");
      const [entry, gone] = await at(1720);
      assert.ok(entry > 0 && entry < 1 && gone === 0, "first page frame follows the logo");
      await snapshot("3-wechsel");
      await p.keyboard.press("Escape");
      await cover.waitFor({ state: "detached" });
      await p.locator("main [data-next]").first().waitFor();
      await snapshot("4-uebersicht");
      return trace;
    });
  }
  await run("plus-freigeschaltet", { intro: true }, async (p) => {
    await setup(p, { freePlus: true });
    await open(p);
    assert.deepEqual((await read(p)).seen, ["plus"]);
  });
  for (const [name, route, opts, delay] of [
    ["bewegung-reduziert", "home", { motion: "reduce" }],
    ["quiz", "quiz", { open: false }],
    ["fortsetzen", "resume", {}],
    ["spaete-antwort", "home", {}, 1200],
  ]) {
    await run(name, { intro: true, ...opts }, async (p) => {
      await setup(p, variants.heart, delay);
      await visit(p, route, undefined, delay ? 1350 : 410);
      assert.deepEqual((await read(p)).seen, []);
      assert.equal(await p.locator("[data-atlas-intro]").count(), 0);
    });
  }
  for (const type of ["beruehrung", "tastatur", "vor-konto"]) {
    await run(type, { intro: true }, async (p) => {
      await setup(p, variants.admin, type === "vor-konto" ? 650 : 0);
      await p.goto(url.library, { waitUntil: "domcontentloaded" });
      await p.locator(type === "vor-konto" ? "[data-atlas-intro]" : root).waitFor({ state: "attached" });
      if (type === "beruehrung") {
        const field = p.locator(search);
        await field.waitFor({ timeout: 1100 });
        const box = await field.boundingBox();
        await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        await p.locator(root).waitFor({ state: "detached", timeout: 350 });
        assert.ok(await field.evaluate((el) => document.activeElement !== el), "skip cannot focus a hidden field");
        await field.tap();
        assert.ok(await field.evaluate((el) => document.activeElement === el));
      } else await p.keyboard.press("Tab");
      await p.locator("[data-atlas-intro]").waitFor({ state: "detached", timeout: 350 });
      if (type === "vor-konto") {
        await p.waitForTimeout(950);
        assert.deepEqual((await read(p)).seen, []);
      } else {
        const stats = await read(p);
        assert.ok(stats.end - stats.start < 690);
      }
    });
  }
});
