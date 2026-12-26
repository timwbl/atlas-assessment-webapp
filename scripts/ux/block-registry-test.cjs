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
} = require("../../lib/studyProgram");
const { practiceScope, blockPoolId } = require("../../lib/practicePool");
const { assessmentMatchesLibraryBlock } = require("../../lib/assessmentCatalog");
const { exerciseLibraryHref } = require("../../lib/librarySelection");
const {
  altfragenCatalogBlocks,
  catalogMatchesExam,
  isProtectedAltfragenCatalog,
  examSelection,
} = require("../../lib/altfragenCatalog");
const {
  getSummaryBlock,
  getAltfragenDocumentBlock,
  downloadBlocksForSemester,
} = require("../../lib/summaryDownloads");
const { examTerms } = require("../../lib/examSemester");

assert.deepEqual(
  ["HS2025", "FS2026", "HS2026", "FS2027"].map((t) => downloadBlocksForSemester(t).length),
  [4, 5, 3, 3],
);
assert.equal(blockRegistry.length, 15);
assert.equal(blockAreas.length, 4);
for (const key of ["id", "atlasId", "downloadId", "catalogId", "name"]) {
  assert.equal(new Set(blockRegistry.map((b) => b[key])).size, blockRegistry.length, key);
}
for (const b of blockRegistry) {
  const { year, number, term, studyYear, exam, atlasId, id } = b;
  assert.equal(id, "j" + year + "-block" + number);
  assert.equal(atlasId, year === 1 ? "block" + number : id);
  const old = (year === 1 ? "" : "J2 ") + "Block " + number;
  for (const value of [id, atlasId, b.downloadId, b.catalogId, old, b.label, blockTitle(id)]) {
    assert.equal(registeredBlock(value), b, value);
    assert.equal(normalizedBlockId(value), atlasId, value);
    assert.equal(formatBlockLabel(value), b.label + " · " + b.name);
    assert.equal(blockColor(value), b.color);
  }
  const profile = studyProfileForLegacyId(term);
  assert.equal(profile.studyYear, studyYear);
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
  assert.equal(examSelection(past), blockHref("past", b));
  assert.ok(catalogMatchesExam(past, studyYear, exam));
  assert.ok(!catalogMatchesExam(past, year === 1 ? "year2" : "year1", exam));
  for (const other of blockRegistry) {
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
  "J3 Block 1",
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
console.log(
  "15 blocks, 60 menu routes, 225 document assignments, legacy scopes, names and protected catalogue IDs verified.",
);
