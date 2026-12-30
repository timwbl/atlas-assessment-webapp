// Only the production build reads the approved semester from the site's private
// store. No questions or session credentials are checked into the repository.
const { getStore } = require("@netlify/blobs");
const { createHash } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { gunzipSync } = require("node:zlib");
const files = require("./files.json");

module.exports = {
  async onPreBuild() {
    if (process.env.ATLAS_PRIVATE_J3 !== "1") return;
    if (process.env.CONTEXT !== "production" || process.env.ATLAS_EDITORIAL !== "1") {
      throw new Error("Die privaten Übungen benötigen den Produktionskontext mit aktiver Redaktion.");
    }
    const destination = path.resolve(".atlas-build/j3-hs26");
    const store = getStore({ name: "atlas-exercise-releases", region: "eu-central-1", consistency: "strong" });
    const entries = Object.entries(files);
    if (entries.length !== 112) throw new Error("Unvollständige J3-Dateiliste.");
    await fs.mkdir(destination, { recursive: true, mode: 0o700 });
    for (let start = 0; start < entries.length; start += 6) {
      await Promise.all(entries.slice(start, start + 6).map(async ([name, hash]) => {
        if (!/^J3_Block[1-5]_[a-zA-Z0-9_]+_ATLAS_Assessment\.json$/.test(name) || !/^[a-f0-9]{64}$/.test(hash)) {
          throw new Error("Ungültiger Dateieintrag in der J3-Freigabe.");
        }
        const data = await store.get("j3-hs26/" + hash + ".gz", { type: "arrayBuffer" });
        if (!data) throw new Error("Fehlende J3-Datei: " + name);
        const raw = gunzipSync(new Uint8Array(data), { maxOutputLength: 8 * 1024 * 1024 });
        if (createHash("sha256").update(raw).digest("hex") !== hash) throw new Error("Abweichende J3-Datei: " + name);
        await fs.writeFile(path.join(destination, name + ".gz"), new Uint8Array(data), { mode: 0o600 });
      }));
    }
    console.log("ATLAS · 112 private J3-Sets vor dem Build geprüft.");
  },
};
