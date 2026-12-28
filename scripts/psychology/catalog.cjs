// Pure synthetic examples only. No course data, shared account, network or live store.
require("../editorial/load.cjs");
const assert = require("node:assert/strict");
const { psychologyPlacement, psychologyGroups, placementConflict, matchesPsychology, psychologyLibraryLink } =
  require("../../lib/psychologyCatalog.ts");
const { summarizeAssessment, normalizeLoadedAssessmentSummaries } = require("../../lib/assessmentSummary.ts");
const { validateAssessment } = require("../../lib/assessmentValidator.ts");
const { toStudyMenu } = require("../../lib/studyMenu.ts");
const { createSessionQuestions, restoreSessionQuestions } = require("../../lib/sessionQuestions.ts");
const { evaluateQuestion, optionKey, stableAnswer } = require("../../lib/score.ts");
const { catalogInsights } = require("../../lib/examInsights.ts");
const { MAX_EMBEDDED_QUESTION_IMAGE_BYTES, isQuestionImageSource } = require("../../lib/questionImages.ts");

function sample(area, lecture) {
  const id = "psy_course_" + area + "_" + lecture;
  const psychology = { blockId: "course", blockTitle: "Kurs", blockOrder: 1,
    areaId: "area_" + area, areaTitle: "Gebiet " + area, areaName: "Fach " + area, areaOrder: area,
    lectureId: "lecture_" + area + "_" + lecture, lectureOrder: lecture };
  const raw = { id, title: "Gleicher Titel", lectureCode: "G" + area + "V" + lecture,
    block: "Psychologie", psychology, subject: "Anatomie",
    learningObjectives: [{ id: "goal", text: "Übungsziel" }],
    questions: ["A", "KPRIM"].map((type, i) => ({
      type, id: id + "_q" + i, stem: "Frage " + i, learningObjectiveId: "goal", tags: ["Überprüfung"],
      options: [...(i ? "abcd" : "abcde")].map((key, n) => ({
        id: key.toUpperCase(), text: "Option " + key, correct: n === 1 || (i === 1 && n === 2)
      })),
      explanation: "Begründung"
    }))
  };
  const result = validateAssessment(raw);
  assert(result.ok);
  const value = result.value;
  assert(!("subject" in value));
  for (const item of [toStudyMenu(value), summarizeAssessment(value), value]) {
    assert.deepEqual(item.psychology, psychology);
    assert(!("subject" in item));
  }
  const summary = summarizeAssessment(value);
  const [hydrated] = normalizeLoadedAssessmentSummaries([summary]);
  assert.deepEqual(hydrated.assessment.psychology, psychology);
  return { raw, summary, value };
}
const { raw, summary, value } = sample(1, 1);
const { restoreCourse } = require("../../lib/psychologyLegacy.ts");
const known = ["Standards1", "IRT1", "IRT2", "IRT3", "IRT4", "CFA1", "CFA2",
  "MTMM1", "Fairness1", "Krit1", "Krit2", "ML1"].map((lectureCode, i) => {
  const id = "psy_hs26_diag_" + lectureCode.toLowerCase();
  const old = {...summary, id, lectureCode, psychology: undefined, questionIds: [id + "_q01"]};
  const updated = restoreCourse(old);
  assert.equal(old.psychology, undefined);
  assert.equal(updated.psychology.term, "HS2026");
  assert.equal(updated.psychology.lectureOrder, i + 1);
  assert.equal(restoreCourse({...old, lectureCode: "Fremd"}).psychology, undefined);
  assert.equal(restoreCourse({...old, block: "Medizin"}).psychology, undefined);
  assert.equal(restoreCourse({...old, questionIds: ["psy_other_q01"]}).psychology, undefined);
  assert.equal(restoreCourse({...old, psychology: raw.psychology}).psychology, raw.psychology);
  assert(matchesPsychology(updated, "HS2026 " + lectureCode));
  return updated;
});
const restored = psychologyGroups([...known].reverse()).blocks;
assert.equal(restored.length, 1);
assert.equal(restored[0].title, "Diagnostik · HS2026");
assert.deepEqual(restored[0].areas.map(a => a.items.length), [1, 4, 2, 1, 1, 2, 1]);
assert.deepEqual(restored[0].areas.flatMap(a => a.items), known);
assert(placementConflict(known[0], [{...known[1], psychology: {...known[1].psychology, term:"FS2027"}}]));
assert.equal(placementConflict(known[0], [{...known[1], psychology: {
  ...known[1].psychology, blockId:"diagnostik_27", blockOrder:2, term:"HS2027"
}}]), undefined);
for (const patch of [{ areaId: "../folder" }, { lectureId: "" }, { areaOrder: 0 }, { blockOrder: -1 },
  { term: "2026" }, { term: "HS26" }, { term: 42 }, { term: "HS2026 " },
  { blockTitle: "a::b" }, { areaName: " " }, { lectureOrder: 0.4 }, { blockId: "a/b" }]) {
  const psychology = { ...raw.psychology, ...patch };
  assert.equal(psychologyPlacement(psychology), undefined);
  assert(!validateAssessment({ ...raw, psychology }).ok);
  assert(!normalizeLoadedAssessmentSummaries([{ ...summary, psychology }])[0].assessment);
}
assert(!validateAssessment({ ...raw, block: "Block 1" }).ok);
const legacy = { ...summary, id: "psy_legacy", psychology: undefined };
const med = { ...summary, id: "assessment_other", block: "Block 1", psychology: undefined };
const more = sample(1, 2).summary, singleton = sample(2, 1).summary;
const groups = psychologyGroups([med, legacy, singleton, more, summary]);
assert.deepEqual(groups.legacy, [legacy]);
assert.deepEqual(groups.blocks[0].areas.map(a => a.items), [[summary, more], [singleton]]);
assert(matchesPsychology(summary, "Kurs G1V1 Uberprufung"));
assert(!matchesPsychology(med, "G1V1"));
assert(!matchesPsychology(summary, "Fremdgebiet"));
assert.equal(psychologyLibraryLink(summary.psychology), "/psychology/assessments?gebiet=course%2Farea_1");
assert.equal(placementConflict(summary, [more, singleton]), undefined);
assert(placementConflict(summary, [{...more, questionIds: summary.questionIds}]));
assert(placementConflict(summary, [{...more, psychology: summary.psychology}]));
assert(placementConflict(summary, [{...more, psychology: {...more.psychology, areaOrder: 2}}]));
assert(placementConflict(summary, [{...singleton, psychology: {...singleton.psychology, areaOrder: 1}}]));

for (const q of createSessionQuestions(value.questions)) {
  const chosen = q.type === "A" ? {selected:optionKey(q.options.find(o=>o.correct))} :
    {kprim:Object.fromEntries(q.options.map(o=>[optionKey(o),o.correct]))};
  assert.equal(evaluateQuestion(q, chosen).points, 1);
  const saved = stableAnswer(q, chosen);
  const [reopened] = restoreSessionQuestions(value.questions,[q.id],{[q.id]:q.options.map(o=>o.originalId).reverse()});
  assert.equal(evaluateQuestion(reopened, saved).points, 1);
  if(q.type === "KPRIM") {
    for (const [j,o] of reopened.options.entries()) {
      saved.kprim[optionKey(o)] = !o.correct;
      assert.equal(evaluateQuestion(reopened, saved).points, j ? 0 : .5);
    }
  }
}
const media = bytes => "data:image/png;base64," + Buffer.alloc(bytes).toString("base64");
assert(isQuestionImageSource(media(MAX_EMBEDDED_QUESTION_IMAGE_BYTES)));
assert(!isQuestionImageSource(media(MAX_EMBEDDED_QUESTION_IMAGE_BYTES+1)));
const sampleProgress = id => ({ assessmentId: id, questionStats: {
  [id+"_q0"]:{seen:1,correct:1,wrong:0,lastCorrect:true,firstCorrect:true}},attempts:[],errorTags:{} });
const rows = {[value.id]: sampleProgress(value.id), [med.id]:sampleProgress(med.id)};
assert.equal(catalogInsights([summary],rows).totals.seen,1);
assert.equal(catalogInsights([more],rows).totals.seen,0);
assert.equal(catalogInsights([more,summary],rows).totals.total,4);
console.log("Psychologie · Hierarchie, Reihenfolge, Altsätze, Suche, Konflikte, Medien, Fortschritte, Antwortwechsel und K-prim geprüft.");
