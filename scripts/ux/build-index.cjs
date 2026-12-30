// Construct a private directory of immutable, validated base files. Never connect
// to the live revision store from a build. Live state is checked on every read.
const { readFileSync, writeFileSync, mkdirSync } = require("node:fs");
require("./ts-loader.cjs");
const { createHash } = require("node:crypto");
const { validateAssessment } = require("../../lib/assessmentValidator");
const { summarizeAssessment } = require("../../lib/assessmentSummary");
const { assessmentBytes, assessmentFiles, assessmentPath, j3Hashes, j3Introductions } = require("../../lib/assessmentFiles");
const ids = new Set();
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 32);
const introduced = new Set();
function validJ3(file, value) {
  if (!value.active || value.block !== "J3 Block " + /^J3_Block([1-5])_/.exec(file)?.[1]) return false;
  const questions = value.questions;
  if (!Object.hasOwn(j3Introductions, value.id)) return questions.length === 20;
  const prior = j3Introductions[value.id];
  const entry = questions.slice(0, 5);
  if (prior.file !== file || questions.length !== 25 ||
      entry.filter(q => q.type === "A").length !== 3 ||
      entry.filter(q => q.type === "KPRIM").length !== 2 ||
      !entry.every((q, i) => q.id.endsWith("_g0" + (i + 1)) && q.tags.includes("Grundlagen")) ||
      digest({ ...value, questions: questions.slice(5) }) !== prior.revision) return false;
  introduced.add(value.id);
  return true;
}
const rows = assessmentFiles()
  .map((file) => {
    const source = assessmentPath(file);
    const bytes = assessmentBytes(source, readFileSync(source));
    const privateSet = Object.hasOwn(j3Hashes, file);
    if (privateSet && createHash("sha256").update(bytes).digest("hex") !== j3Hashes[file]) {
      throw new Error("J3-Prüfsumme stimmt nicht: " + file);
    }
    const result = validateAssessment(JSON.parse(bytes.toString("utf8")));
    if (privateSet && (!result.ok || !validJ3(file, result.value))) {
      throw new Error("Ungültige J3-Übung: " + file);
    }
    if (!result.ok) return { file, assessment: null, errors: result.errors, warnings: [] };
    const { value, warnings } = result;
    if (value.active === false)
      return { file, assessment: null, errors: ["Assessment ist deaktiviert."], warnings };
    if (ids.has(value.id)) throw new Error("Doppelte Übungs-ID in " + file);
    ids.add(value.id);
    const revision = digest(value);
    return { file, assessment: summarizeAssessment(value), errors: [], warnings, revision };
  });
if (!ids.size) throw new Error("Der Übungsindex ist leer.");
if (rows.some(row => Object.hasOwn(j3Hashes, row.file)) &&
    (introduced.size !== 42 || introduced.size !== Object.keys(j3Introductions).length)) {
  throw new Error("Die J3-Einstiegsfragen sind unvollständig.");
}
mkdirSync(".atlas-build", { recursive: true });
writeFileSync(".atlas-build/assessments.json", JSON.stringify(rows));
console.log("ATLAS · " + ids.size + " Übungseinträge ohne Fragen und Lösungen vorbereitet.");
