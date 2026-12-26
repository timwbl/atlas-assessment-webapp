// Construct a private directory of immutable, validated base files. Never connect
// to the live revision store from a build. Live state is checked on every read.
const { readFileSync, writeFileSync, readdirSync, mkdirSync } = require("node:fs");
require("./ts-loader.cjs");
const { createHash } = require("node:crypto");
const { validateAssessment } = require("../../lib/assessmentValidator");
const { summarizeAssessment } = require("../../lib/assessmentSummary");
const ids = new Set();
const rows = readdirSync("public/assessments")
  .filter((file) => file.toLowerCase().endsWith(".json"))
  .sort((a, b) => a.localeCompare(b, "de", { numeric: true, sensitivity: "base" }))
  .map((file) => {
    const result = validateAssessment(JSON.parse(readFileSync("public/assessments/" + file, "utf8")));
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
