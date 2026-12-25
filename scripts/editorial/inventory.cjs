require("./load.cjs");
const fs = require("node:fs"),
  { createHash } = require("node:crypto");
const { validateAssessment, explanationErrors } = require("../../lib/assessmentValidator");
const { analyzeAssessmentQuality } = require("../../lib/questionQuality");
const legacy = require("../legacy-question-files.json");
const sets = [],
  errors = [],
  inactive = [],
  archive = [];
let grandfathered = 0;
for (const dir of ["public/assessments", "archive/assessments"]) {
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const bytes = fs.readFileSync(dir + "/" + f);
    const r = validateAssessment(JSON.parse(bytes));
    if (!r.ok) {
      errors.push([f, r.errors.slice(0, 2)]);
      continue;
    }
    if (dir.startsWith("archive")) {
      archive.push(r.value);
      continue;
    }
    if (!r.value.active) {
      inactive.push(f);
      continue;
    }
    if (legacy[f] === createHash("sha256").update(bytes).digest("hex")) grandfathered++;
    sets.push(r.value);
  }
}
const rows = sets.flatMap((s) => analyzeAssessmentQuality(s).questions);
const gate = sets.flatMap(explanationErrors);
const checked = rows.filter((r) => r.activeFlags.length && r.reviewStatus !== "needs_review");
console.log(
  JSON.stringify(
    {
      sets: sets.length,
      questions: rows.length,
      unique: new Set(rows.map((r) => r.questionId)).size,
      keys: new Set(rows.map((r) => JSON.stringify([r.assessmentId, r.questionId]))).size,
      need: rows.filter((r) => r.reviewStatus === "needs_review" || r.activeFlags.length).length,
      filter: rows.filter((r) => r.reviewStatus === "needs_review").length,
      checked: checked.length,
      j2: checked.filter((r) => r.blockId?.startsWith("j2-")).length,
      grandfathered,
      gate: gate.length,
      onlyReference: gate.filter((x) => x.split(" · ").slice(1).join("") === "Fachquelle fehlt").length,
      archive: archive.length,
      archiveQuestions: archive.reduce((n, s) => n + s.questions.length, 0),
      errors,
      inactive,
      blocks: [...new Set(rows.map((r) => r.blockId))],
    },
    null,
    2,
  ),
);
