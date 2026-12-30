// Construct a private directory of immutable, validated base files. Never connect
// to the live revision store from a build. Live state is checked on every read.
const { readFileSync, writeFileSync, mkdirSync } = require("node:fs");
require("./ts-loader.cjs");
const { createHash } = require("node:crypto");
const { validateAssessment } = require("../../lib/assessmentValidator");
const { summarizeAssessment } = require("../../lib/assessmentSummary");
const { assessmentFiles, assessmentPath, j3Hashes } = require("../../lib/assessmentFiles");
const ids = new Set();
const rows = assessmentFiles()
  .map((file) => {
    const bytes = readFileSync(assessmentPath(file));
    const privateSet = Object.hasOwn(j3Hashes, file);
    if (privateSet && createHash("sha256").update(bytes).digest("hex") !== j3Hashes[file]) {
      throw new Error("J3-Prüfsumme stimmt nicht: " + file);
    }
    const result = validateAssessment(JSON.parse(bytes.toString("utf8")));
    if (privateSet && (!result.ok || !result.value.active || result.value.questions.length !== 20 ||
        result.value.block !== "J3 Block " + /^J3_Block([1-5])_/.exec(file)?.[1])) {
      throw new Error("Ungültige J3-Übung: " + file);
    }
    if (!result.ok) return { file, assessment: null, errors: result.errors, warnings: [] };
    const { value, warnings } = result;
    if (value.active === false)
      return { file, assessment: null, errors: ["Assessment ist deaktiviert."], warnings };
    if (ids.has(value.id)) throw new Error("Doppelte Übungs-ID in " + file);
    ids.add(value.id);
    const revision = createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 32);
    return { file, assessment: summarizeAssessment(value), errors: [], warnings, revision };
  });
if (!ids.size) throw new Error("Der Übungsindex ist leer.");
mkdirSync(".atlas-build", { recursive: true });
writeFileSync(".atlas-build/assessments.json", JSON.stringify(rows));
console.log("ATLAS · " + ids.size + " Übungseinträge ohne Fragen und Lösungen vorbereitet.");
