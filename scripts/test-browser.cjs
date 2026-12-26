// The macOS test browsers abort during native app registration in this
// restricted runner, before Playwright can catch a page or launch error.
// Keep non-browser tests usable and never count a blocked test as passed.
async function launchBrowser(engine, options) {
  if (process.platform === "darwin" && process.env.CODEX_SANDBOX_NETWORK_DISABLED === "1") {
    throw new Error(
      "ATLAS · Der Browsertest wurde vor dem Start von " + engine +
      " gestoppt. Diese eingeschränkte macOS-Umgebung blockiert lokale Testdienste und Browserstarts. " +
      "Den Test in einer regulären lokalen Testsitzung oder in CI ausführen.",
    );
  }
  return require("playwright")[engine].launch(options);
}

module.exports = { launchBrowser };
