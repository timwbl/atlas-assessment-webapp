// Offline regression tests. No database, listening port or browser process.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function loadLauncher(platform, networkDisabled) {
  const calls = [];
  const scope = {
    module: {},
    process: { platform, env: { CODEX_SANDBOX_NETWORK_DISABLED: networkDisabled } },
    require(name) {
      assert.equal(name, "playwright");
      calls.push(name);
      const stub = (engine) => ({ launch: (options) => calls.push({ engine, options }) });
      return { chromium: stub("chromium"), webkit: stub("webkit") };
    },
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("../test-browser.cjs"), "utf8"), scope);
  return { ...scope.module.exports, calls };
}

for (const engine of ["chromium", "webkit"]) {
  test(engine + " is blocked before loading Playwright on restricted macOS", async () => {
    const { launchBrowser, calls } = loadLauncher("darwin", "1");
    await assert.rejects(launchBrowser(engine), /vor dem Start/);
    assert.deepEqual(calls, []);
  });
  test(engine + " keeps the launch options in local sessions and CI", async () => {
    for (const [platform, restricted] of [["darwin", undefined], ["linux", "1"]]) {
      const { launchBrowser, calls } = loadLauncher(platform, restricted);
      const options = { headless: true, args: ["--test"] };
      await launchBrowser(engine, options);
      assert.deepEqual(calls, ["playwright", { engine, options }]);
    }
  });
}

const source = fs.readFileSync(require.resolve("../../components/ui/Pending.tsx"), "utf8");
const scope = {
  exports: {},
  require: (name) => name.endsWith(".css") ? { default: {} } : require(name),
};
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText, scope);
const { Pending, ActionLabel } = scope.exports;
const render = (props) => renderToStaticMarkup(createElement(Pending, { label: "Laden", ...props }));

for (const [shape, layout, bars] of [
  ["list", "rows", 6], ["list", "cards", 6], ["list", "table", 15], ["list", "feature", 3],
  ["list", "compact", 2], ["panel", undefined, 3], ["line", undefined, 1], ["inline"], ["ring"], ["detail"], ["review"],
]) {
  test("one accessible status for " + (layout || shape), () => {
    const html = render({ shape, layout });
    assert.equal(html.match(/role="status"/g)?.length, 1);
    assert.equal(html.match(/Laden/g)?.length, 1);
    assert.equal(html.match(/<svg/g)?.length || 0, shape === "line" ? 0 : 1);
    assert.equal(html.match(/<i\b/g)?.length || 0, bars || 0);
    assert.doesNotMatch(render({ shape, layout, withinStatus: true }), /role="status"/);
    assert.doesNotMatch(render({ shape, layout, label: "" }), /role="status"/);
  });
}
test("a busy action keeps its accessible name", () => {
  const html = renderToStaticMarkup(createElement(ActionLabel, { busy: true }, "Anmelden"));
  assert.equal(html.match(/Anmelden/g)?.length, 1);
  assert.doesNotMatch(html, /role="status"/);
});
