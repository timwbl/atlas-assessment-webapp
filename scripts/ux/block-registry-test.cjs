// No session, protected records, network or browser needed.
require("./ts-loader.cjs");
const assert = require("node:assert/strict");
const { blockRegistry, registeredBlock, blockTitle, examBlocks } = require("../../lib/blockRegistry");
const { blockAreas, blockHref } = require("../../lib/blockNavigation");
const { formatBlockLabel } = require("../../lib/blockLabels");
const { blockColor } = require("../../lib/blockColors");
const {
  normalizedBlockId,
  examForBlock,
  studyProfileForLegacyId,
  semesterConfig,
  legacySemesterId, defaultStudySettings, settingsForSemester, matchesStudyProfile,
} = require("../../lib/studyProgram");
const { practiceScope, blockPoolId } = require("../../lib/practicePool");
const { assessmentMatchesLibraryBlock } = require("../../lib/assessmentCatalog");
const { exerciseLibraryHref } = require("../../lib/librarySelection");
const {
  altfragenCatalogBlocks, altfragenCatalogBlockLabel, examPool,
  catalogMatchesExam,
  isProtectedAltfragenCatalog,
  examSelection,
} = require("../../lib/altfragenCatalog");
const {
  createAltfragenBlockAssignment, getSummaryBlock, DOWNLOAD_SEMESTERS, semesterTitle,
  getAltfragenDocumentBlock,
  downloadBlocksForSemester,
} = require("../../lib/summaryDownloads");
const { examTerms } = require("../../lib/examSemester");

assert.deepEqual(
  ["HS2025", "FS2026", "HS2026", "FS2027", "HS2027", "FS2028"].map((t) => downloadBlocksForSemester(t).length),
  [4, 5, 3, 3, 5, 6],
);
assert.deepEqual(DOWNLOAD_SEMESTERS.map(({shortTitle}) => shortTitle), [
  "1. Studienjahr · HS", "1. Studienjahr · FS",
  "2. Studienjahr · HS", "2. Studienjahr · FS",
  "3. Studienjahr · HS", "3. Studienjahr · FS",
]);
for (const { id, order } of DOWNLOAD_SEMESTERS) {
  const { studyYear, semester } = studyProfileForLegacyId(id);
  const examTerm = examTerms.find(t => t.year === studyYear && t.semester === semester);
  assert.equal(semesterTitle(id), examTerm.label);
  assert.equal(semesterTitle(id), `${studyYear.slice(4)}. Studienjahr · ${order}. Semester (${semester.toUpperCase()})`);
}
assert.equal(blockRegistry.length, 26);
assert.equal(blockAreas.length, 4);
for (const key of ["id", "atlasId", "downloadId", "catalogId", "name"]) {
  assert.equal(new Set(blockRegistry.map((b) => b[key])).size, blockRegistry.length, key);
}
for (const b of blockRegistry) {
  const { year, number, term, studyYear, exam, atlasId, id } = b;
  assert.equal(id, "j" + year + "-block" + number);
  assert.equal(atlasId, year === 1 ? "block" + number : id);
  const old = (year === 1 ? "" : "J" + year + " ") + "Block " + number;
  for (const value of [id, atlasId, b.downloadId, b.catalogId, old, b.label, blockTitle(id)]) {
    assert.equal(registeredBlock(value), b, value);
    assert.equal(normalizedBlockId(value), atlasId, value);
    assert.equal(formatBlockLabel(value), b.label + " · " + b.name);
    assert.equal(blockColor(value), b.color);
  }
  const profile = studyProfileForLegacyId(term);
  assert.equal(profile.studyYear, studyYear);
  assert.equal(legacySemesterId(profile.semester, studyYear), term);
  const settings = settingsForSemester(defaultStudySettings(), profile.semester, studyYear);
  assert.equal(normalizedBlockId("KV01 · " + old + " · Test"),atlasId);
  assert.equal(examPool("altfragen_mix_" + studyYear + "_" + exam).year, studyYear);
  assert.equal(examForBlock(old), exam);
  assert.ok(examBlocks(studyYear, exam).includes(b));
  assert.ok(semesterConfig(profile.semester, studyYear).exams[exam].blocks.includes(atlasId));
  const file = getSummaryBlock(b.downloadId);
  assert.equal(file.subtitle, b.name);
  assert.equal(file.canonicalBlockId, atlasId);
  assert.equal(getAltfragenDocumentBlock("altfragen-" + b.downloadId).canonicalBlockId, atlasId);
  assert.equal(practiceScope(blockPoolId(atlasId)).year, studyYear);
  assert.ok(isProtectedAltfragenCatalog(b.catalogId));
  assert.equal(exerciseLibraryHref({ id: "exercise", block: old }), blockHref("exercises", b));
  const past = { id: b.catalogId, block: "Altfragen", title: "", lectureCode: "" };
  assert.deepEqual(altfragenCatalogBlocks(past), [atlasId]);
  assert.equal(altfragenCatalogBlockLabel(past), "Block " + number);
  assert.equal(createAltfragenBlockAssignment(["altfragen-" + b.downloadId]).blockTitle, "Block " + number);
  assert.deepEqual(altfragenCatalogBlocks({...past,id:"legacy",block:"Altfragen · " + old}), [atlasId]);
  assert.equal(examSelection(past), blockHref("past", b));
  assert.ok(catalogMatchesExam(past, studyYear, exam));
  assert.ok(!catalogMatchesExam(past, year === 1 ? "year2" : "year1", exam));
  for (const other of blockRegistry) {
    assert.equal(matchesStudyProfile({block:other.atlasId,title:"",lectureCode:""},settings),other.term===term);
    assert.equal(assessmentMatchesLibraryBlock({ block: other.id }, file), other === b);
  }
  for (const area of blockAreas) {
    const url = new URL(blockHref(area.id, b), "https://atlas.test");
    const q = url.searchParams;
    assert.equal(url.pathname, area.path);
    assert.equal(q.get("focus"), b.id);
    assert.ok(!blockHref(area.id, b, false).includes("focus="));
    if (area.id === "progress") {
      const entry = examTerms.find((t) => t.id === q.get("term"));
      assert.equal(entry.year, studyYear);
      assert.equal(entry.semester, profile.semester);
    } else assert.equal(q.get("year"), studyYear);
    if (["files", "exercises"].includes(area.id)) {
      assert.equal(q.get("semester"), term);
      assert.equal(q.get("exam"), "all");
    } else assert.equal(q.get("exam"), exam);
  }
}
assert.equal(registeredBlock("j1-block3").icon, "pulse");
assert.equal(registeredBlock("j1-block4").icon, "atom");
assert.equal(registeredBlock("j2-block2").icon, "metabolism");
for (const invalid of [
  "j2-block7",
  "HS2026-block-5",
  "J3 Block 9",
  "J3 Block 11",
  "J3 Block 9c",
  "TB9",
  "j2-block9a",
  "Block 10",
  "J4 Block 2",
  "2. Jahr · Block 8",
  "eMC1",
  "KV 1",
  "EKP",
  "Block 11",
]) {
  assert.equal(registeredBlock(invalid), undefined);
  assert.equal(normalizedBlockId(invalid), null, invalid);
}
assert.deepEqual(examBlocks("year4", "EKP"), []);
const third = blockRegistry.filter(b=>b.year===3);
assert.deepEqual(third.map(b=>b.number),[1,2,3,4,5,6,7,8,"9a","9b",10]);
assert.deepEqual(third.map(b=>b.color), [
  "#A40848","#BF1818","#ED5E00","#F89E15","#1E7022","#005B4D","#007783","#0957B9","#182588","#351796","#5C0D8F",
]);
const {exerciseExamPools,practiceExamId}=require("../../lib/practicePool");
const {resolveTerm}=require("../../lib/learningLocation");
const {managedCatalog,catalogFamily}=require("../../lib/managedAltfragen");
const {blockChoices}=require("../../lib/editorial/model");
for (const b of third) {
  const n=b.number;
  assert.ok(blockChoices.includes("J3 Block "+n));
  assert.equal(registeredBlock("TB"+n),b);
  assert.equal(normalizedBlockId("TB"+n+" - "+b.name),b.atlasId);
  assert.equal(normalizedBlockId("assessment_j3_block"+n+"_kv01"),b.atlasId);
  assert.equal(catalogFamily(b.studyYear,b.exam),managedCatalog(b.catalogId).family);
  assert.equal(practiceScope(practiceExamId("year3",b.exam)).year,"year3");
  assert.deepEqual(resolveTerm(new URL(blockHref("files",b),"https://atlas.test").searchParams,defaultStudySettings()),
    {year:"year3",semester:b.term});
}
const samples=blockRegistry.map(b=>({id:"exercise-"+b.id,block:b.atlasId,active:true,lectureCode:"KV01",title:"",questionIds:["q"]}));
assert.deepEqual(exerciseExamPools("FS2028",null,samples)[0].blocks,["6","7","8","9a","9b","10"]);
assert.deepEqual(exerciseExamPools("HS2027",null,[]),[]);
assert.throws(()=>createAltfragenBlockAssignment(["altfragen-HS2027-block-2","altfragen-FS2028-block-9a"]));
assert.deepEqual(altfragenCatalogBlocks({id:"legacy",block:"Altfragen · J3 Block 9a",title:"TB9a/9b",lectureCode:""}),[]);
console.log("26 blocks, 104 menu routes, 676 document assignments, semester filters, legacy scopes and protected catalogue IDs verified.");

// A cross-block discipline is a filter, not an additional source of questions.
{
  const {
    assessmentSubjectsForBlock, availableAssessmentSubjects, librarySubjectsForAssessment, normalizeAssessmentSubject,
  } = require("../../lib/assessmentCatalog");
  const { searchLectures } = require("../../lib/lectureSearch");
  const { catalogInsights } = require("../../lib/examInsights");
  const make = (lectureCode, n, subject) => ({
    id: "exercise-" + lectureCode, title: lectureCode, lectureCode, block: "J3 Block " + n,
    active: true, tags: [], questionIds: [lectureCode + "-q1"], questionCount: 1,
    subject: normalizeAssessmentSubject(subject, { block: "J3 Block " + n, lectureCode }),
  });
  const pathology = make("PAT05/PAT06", 1, "Pathologie");
  const mechanism = make("PNA01", 2, "Pathophysiologie");
  const first = make("PHA01", 1, "Pharmakologie");
  const later = make("PHA10", 3, "Pharmakologie");
  const early = make("HAE01 FP", 3, "Hämatologie");
  const all = [later, first, mechanism, early, pathology];
  const transfusion = make("HAE02 FP", 3, "Hämatologie");
  const coagulation = make("HAE2", 3, "Hämatologie");
  const dual = make("NEP02/PAT16", 4, "Nephrologie");
  const shared = make("SPM/PSM", 1, "Public Health / Epidemiologie");
  const extra = [transfusion, coagulation, dual, shared];
  dual.tags = ["Nephrologie", "Pathologie", "Pathologie", "Physiologie der Niere"];
  shared.tags = ["Psychosoziale Medizin"];
  assert.deepEqual(librarySubjectsForAssessment(dual), ["Nephrologie", "Pathologie"]);
  assert.deepEqual(availableAssessmentSubjects([dual]), ["Pathologie", "Nephrologie"]);
  assert.deepEqual(librarySubjectsForAssessment(shared), ["Public Health / Epidemiologie", "Psychosoziale Medizin"]);
  assert.deepEqual(librarySubjectsForAssessment({ ...first, block: "J2 Block 3", subject: "Histologie", tags: ["Pathologie"] }), ["Histologie"]);
  assert.deepEqual(librarySubjectsForAssessment({ ...first, block: "J3 Block 6", subject: "Sonstiges", tags: ["Immunologie"] }), ["Sonstiges"]);
  // Text search includes block titles. The subject filter keeps only subject matches.
  const byText = searchLectures(extra, "Pathologie");
  assert.deepEqual(byText, [dual, shared]);
  assert.deepEqual(byText.filter(item => librarySubjectsForAssessment(item).includes("Pathologie")), [dual]);
  assert.deepEqual(searchLectures(extra, "PAT16 Pathologie"), [dual]);
  assert.equal(catalogInsights([dual, dual], {}).totals.total, 1);
  assert.deepEqual(searchLectures(extra, "HAE02"), [transfusion]);
  assert.deepEqual(searchLectures(extra, "HAE2"), [coagulation]);
  assert.deepEqual(searchLectures(extra, "PAT16"), [dual]);
  assert.deepEqual(searchLectures(extra, "PAT"), [dual]);
  assert.deepEqual(searchLectures(extra, "PSM"), [shared]);
  assert.equal(mechanism.subject, "Pathophysiologie");
  assert.equal(pathology.subject, "Pathologie");
  assert.equal(early.subject, "Hämatologie");
  for (const b of ["J3 Block 1", "TB2", "j3-block5"]) {
    for (const name of assessmentSubjectsForBlock(b)) {
      assert.equal(normalizeAssessmentSubject(name, { block: b }), name);
    }
  }
  for (const b of ["Block 1", "J2 Block 3", "J3 Block 6", "EKP"]) {
    assert(!assessmentSubjectsForBlock(b).includes("Pathophysiologie"));
    assert.equal(normalizeAssessmentSubject("Pathophysiologie", { block: b }), "Physiologie");
  }
  assert.deepEqual(searchLectures(all, "PAT 6"), [pathology]);
  assert.deepEqual(searchLectures(all, "PAT05/06"), [pathology]);
  assert.deepEqual(searchLectures(all, "PHA1"), [first]);
  assert.deepEqual(searchLectures(all, "HAE01"), [early]);
  assert.deepEqual(searchLectures(all, "Pharmakologie"), [first, later]);
  assert.deepEqual(searchLectures([later, early], ""), [early, later]);
  assert.deepEqual(availableAssessmentSubjects([first, later]), ["Pharmakologie"]);
  assert.equal(catalogInsights([...all, first, later], {}).totals.total, 5);
  assert.deepEqual(exerciseExamPools("HS2027", "eMC1", all)[0].sources, all);
  assert.deepEqual(exerciseExamPools("HS2026", "eMC1", all), []);
  assert.deepEqual(exerciseExamPools("FS2028", null, all), []);
  assert.equal(new URL(exerciseLibraryHref(early), "https://atlas.test").searchParams.get("focus"), "j3-block3");
}
