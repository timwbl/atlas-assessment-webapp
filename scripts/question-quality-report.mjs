// No second copy of the quality heuristics. Same normalized input as the admin server.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
require("./editorial/load.cjs");
const { validateAssessment, explanationErrors } = require("../lib/assessmentValidator");
const { analyzeAssessmentQuality, QUESTION_QUALITY_FLAGS } = require("../lib/questionQuality");
const { study, ruleVersion } = require("../lib/editorial/model");
const folder = path.resolve("public/assessments");
const findings = [],
  errors = [],
  inactive = [],
  blocks = {},
  counts = Object.fromEntries(QUESTION_QUALITY_FLAGS.map((k) => [k, 0]));
const totals = {
  files: 0,
  questions: 0,
  kprim: 0,
  allTrue: 0,
  allFalse: 0,
  missingExplanation: 0,
  recallHeavy: 0,
  nameRecall: 0,
  releaseIssues: 0,
  open: 0,
};
for (const file of (await readdir(folder)).filter((f) => f.endsWith(".json")).sort()) {
  try {
    const parsed = validateAssessment(JSON.parse(await readFile(path.join(folder, file), "utf8")));
    if (!parsed.ok) {
      errors.push({ file, errors: parsed.errors });
      continue;
    }
    const a = parsed.value;
    if (!a.active) {
      inactive.push(file);
      continue;
    }
    totals.files++;
    totals.releaseIssues += explanationErrors(a).length;
    const block = study(a).scope;
    const stats = (blocks[block] ??= {
      questions: 0,
      kprim: 0,
      allTrue: 0,
      allFalse: 0,
      recallHeavy: 0,
      open: 0,
    });
    for (const row of analyzeAssessmentQuality(a).questions) {
      stats.questions++;
      totals.questions++;
      const flags = row.activeFlags;
      if (row.questionType === "KPRIM") {
        stats.kprim++;
        totals.kprim++;
      }
      for (const flag of row.flags) counts[flag]++;
      for (const [k, flag] of Object.entries({
        allTrue: "all_true_kprim",
        allFalse: "all_false_kprim",
        recallHeavy: "too_recall_heavy",
        nameRecall: "name_recall",
        missingExplanation: "missing_explanation",
      })) {
        if (row.flags.includes(flag)) {
          totals[k]++;
          if (k in stats) stats[k]++;
        }
      }
      if (flags.length || ["needs_review", "draft"].includes(row.reviewStatus)) {
        totals.open++;
        stats.open++;
      }
      if (flags.length) findings.push({ file, block, set: a.id, question: row.questionId, flags });
    }
  } catch (e) {
    errors.push({ file, errors: [e.message] });
  }
}
if (process.argv.includes("--json"))
  console.log(JSON.stringify({ ruleVersion, totals, blocks, counts, findings, errors, inactive }, null, 2));
else {
  console.log("ATLAS · Übungsdateien ohne Serverentscheidungen · " + ruleVersion);
  console.table(totals);
  console.table(blocks);
  console.table(counts);
  console.log(errors.length + " fehlerhafte und " + inactive.length + " deaktivierte Dateien.");
  if (errors.length) console.error(errors);
}
if (errors.length) process.exitCode = 1;
