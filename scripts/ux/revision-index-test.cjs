// No network, account, real catalogue files or build output. Run with node --test.
require("./ts-loader.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const ts = require("typescript");
const { validateAssessment } = require("../../lib/assessmentValidator");
const { summarizeAssessment } = require("../../lib/assessmentSummary");
const { identity } = require("../../lib/editorial/model");

function sample(id = "example", block = "Block 1") {
  const result = validateAssessment({
    id, lectureCode: "KV01", title: "Test", block, active: true,
    questions: ["a", "b"].map(id => ({
      id, type: "A", stem: "Frage " + id, tags: ["Test"],
      options: [..."ABCDE"].map(id => ({ id, text: "Antwort " + id, correct: id === "A" })),
      structuredExplanation: { coreIdea: "Test", correctReasoning: "Test", sourceNote: "private", reviewNote: "internal" }
    }))
  });
  assert(result.ok, JSON.stringify(result.errors));
  return result.value;
}

// Inject only the I/O boundaries. Exercise the real storage, index, validation and server loaders.
const compiled = new Map();
function load(name, mocks, now) {
  const file = require.resolve("../../lib/" + name + ".ts");
  if (!compiled.has(file)) compiled.set(file, new Function("exports", "require", "process", "fetch", "Date",
    ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true
    }}).outputText));
  const out = {}, local = createRequire(file);
  compiled.get(file)(out, id => mocks[id] || local(id),
    { env: { NODE_ENV: "production", ATLAS_EDITORIAL: "1" }, cwd: () => "/fixture" },
    () => assert.fail("unexpected request"), class extends Date { static now() { return now.value; } });
  return out;
}
function fixture(bases = [sample()]) {
  const reads = [], blobs = new Map(), now = { value: 1000 };
  const backend = {
    async getWithMetadata(key) {
      assert.equal(key, "active");
      reads.push(key);
      return { data: structuredClone(manifest), etag: "test" };
    },
    async get(key) { reads.push(key); return structuredClone(blobs.get(key)); }
  };
  const storage = load("editorial/storage", { "@netlify/blobs": { getStore: () => backend } }, now);
  const manifest = storage.empty();
  const rows = bases.map(base => {
    const revision = storage.digest(base);
    manifest.sets[base.id] = { revision: 1, published: revision, history: [] };
    return { file: base.id + ".json", assessment: summarizeAssessment(base), revision, errors: [], warnings: [] };
  });
  const disk = { promises: { async readFile(filename) {
    const file = path.basename(filename);
    reads.push(file);
    if (file === "assessments.json") return JSON.stringify(rows);
    const found = bases.find(b => b.id + ".json" === file);
    assert(found, file);
    return JSON.stringify(found);
  }}};
  const index = load("assessmentIndex", { "node:fs": disk }, now);
  const api = load("serverAssessments", { fs: disk, "./assessmentIndex": index, "./editorial/storage": storage }, now);
  function put(a) {
    const key = storage.digest(a);
    blobs.set("v/" + key, a);
    return key;
  }
  return { api, storage, manifest, rows, bases, now, reads, blobs, put };
}

test("60 identical releases use only the index and one fresh manifest per summary request", async () => {
  const { api, rows, reads, manifest } = fixture(Array.from({ length: 60 }, (_, i) => sample("set" + i)));
  const summaries = await api.loadAssessmentSummaries("semester");
  assert.equal(summaries.length, 60);
  for (const [i, row] of summaries.entries())
    assert.deepEqual(row.assessment, { ...rows[i].assessment, contentVersion: rows[i].revision });
  assert.deepEqual(reads, ["assessments.json", "active"]);
  manifest.sets.set0.hidden = true;
  assert.equal((await api.loadAssessmentSummaries()).length, 59);
  assert.deepEqual(reads.slice(2), ["active"]);
});

test("matching content still applies pauses, current rules and private-note removal", async () => {
  const { api, reads, manifest, storage, bases } = fixture();
  manifest.sets.example.paused = ["b"];
  manifest.rules["set/example"] = { shuffle: false, mode: "exam" };
  manifest.rules["question/" + identity("example", "a")] = { shuffle: true };
  const [summary] = await api.loadAssessmentSummaries();
  assert.deepEqual(summary.assessment.questionIds, ["a"]);
  const full = await api.loadServerAssessmentById("example");
  assert.deepEqual(summarizeAssessment(full), summary.assessment);
  assert.equal(full.contentVersion, storage.digest(bases[0]));
  assert.equal(full.quiz.mode, "exam");
  assert(!full.quiz.shuffle && full.questions[0].shuffleOptions);
  assert.equal(full.questions[0].structuredExplanation.needsReview, true);
  assert(!JSON.stringify(full).includes("private") && !JSON.stringify(full).includes("internal"));
  manifest.sets.example.hidden = true;
  assert.equal(await api.loadServerAssessmentById("example"), null);
  assert.equal((await storage.active(bases[0], manifest, true)).questions.length, 2);
  assert.deepEqual(reads, ["assessments.json", "active", "example.json", "active", "active"]);
});

test("an exact local version keeps pool filters; a changed block is fetched and still eligible", async () => {
  const { api, manifest, reads, put } = fixture([sample(), sample("other", "Block 2")]);
  assert.deepEqual(await api.loadRoundCandidates(), []);
  assert.deepEqual((await api.loadDailyCandidates({ block: "block1" })).map(a => a.id), ["example"]);
  assert.deepEqual(reads, ["assessments.json", "active", "active", "example.json"]);
  const release = put(sample("other", "Block 1"));
  manifest.sets.other.published = release;
  const candidates = await api.loadDailyCandidates({ block: "block1" });
  assert.deepEqual(candidates.map(a => a.id), ["example", "other"]);
  assert.equal(candidates[1].contentVersion, release);
  assert.deepEqual(reads.slice(-3), ["active", "other.json", "v/" + release]);
  assert.deepEqual((await api.loadRoundCandidates(["example::a"])).map(a => a.id), ["example"]);
  assert.equal(reads.at(-1), "active");
});

test("scheduled editions override the local release only within the half-open interval", async () => {
  const { api, manifest, now, reads, put, rows } = fixture();
  const version = put(sample("example", "Block 3"));
  manifest.sets.example.pending = { start: new Date(2000).toISOString(), end: new Date(3000).toISOString(), version };
  for (const time of [1999, 2000, 2999, 3000]) {
    now.value = time;
    const scheduled = time >= 2000 && time < 3000;
    const [row] = await api.loadAssessmentSummaries();
    assert.equal(row.assessment.contentVersion, scheduled ? version : rows[0].revision);
    assert.equal(row.assessment.block, scheduled ? "Block 3" : "Block 1");
  }
  assert.equal(reads.filter(k => k === "active").length, 4);
  assert.deepEqual(reads.filter(k => k.startsWith("v/")), ["v/" + version, "v/" + version]);
});

test("historical reads retain original and published versions and reject drafts", async () => {
  const { api, storage, manifest, put, reads } = fixture();
  const original = put(sample("example", "Block 2"));
  const release = put(sample("example", "Block 3"));
  const draft = put(sample("example", "Block 4"));
  Object.assign(manifest.sets.example, { original, draft, history: [{ action: "publish", version: release }] });
  const current = await api.loadServerAssessmentById("example");
  assert.equal((await storage.historical(current, original)).contentVersion, original);
  assert.equal((await storage.historical(current, release)).contentVersion, release);
  assert.equal(await storage.historical(current, draft), null);
  assert.deepEqual(reads.filter(k => k.startsWith("v/")), ["v/" + original, "v/" + release]);
});

test("new sets outside the index still use the private store", async () => {
  const { manifest, put, api, reads } = fixture();
  const version = put(sample("new"));
  manifest.sets.new = { created: version, published: version, history: [] };
  assert.deepEqual((await api.loadAssessmentSummaries()).map(r => r.assessment.id), ["example", "new"]);
  assert.equal((await api.loadServerAssessmentById("new")).contentVersion, version);
  assert.deepEqual(reads.filter(k => k.startsWith("v/")), ["v/" + version, "v/" + version]);
});

test("a mismatch never trusts the summary or falls back to a stale base on corrupt data", async () => {
  const { api, manifest, storage, bases, put, blobs, reads } = fixture();
  const version = put(sample("example", "Block 3"));
  manifest.sets.example.published = version;
  const misleading = { ...bases[0], contentVersion: version };
  assert.equal((await storage.active(misleading, manifest)).block, "Block 3");
  blobs.set("v/" + version, sample("example", "Block 4"));
  await assert.rejects(api.loadAssessmentSummaries(), { status: 503 });
  blobs.clear();
  await assert.rejects(api.loadServerAssessmentById("example"), { status: 503 });
  assert.equal(reads.filter(k => k.startsWith("v/")).length, 3);
});

test("an approved J3 base keeps the exact old round, including mixed sources, after five introductions", async () => {
  const now = { value: 1000 };
  const seed = sample("lecture", "J3 Block 1");
  const questions = Array.from({ length: 25 }, (_, i) => ({
    ...seed.questions[0], id: i < 5 ? "g" + i : "q" + (i - 5),
  }));
  const current = { ...seed, questions };
  const original = { ...seed, questions: questions.slice(5) };
  let base = current;
  const manifest = { sets: {}, rules: {} };
  const backend = {
    async getWithMetadata(key) {
      assert.equal(key, "active");
      return { data: structuredClone(manifest), etag: "test" };
    },
    async get() { assert.fail("A local base revision must not read unrelated versions"); },
  };
  const approvals = { j3Hashes: { "lecture.json": "verified" }, j3Introductions: {} };
  const storage = load("editorial/storage", {
    "@netlify/blobs": { getStore: () => backend },
    "../assessmentFiles": approvals,
    "../assessmentIndex": { async indexedBase(row) {
      assert.deepEqual(row, { file: "lecture.json", assessment: { id: "lecture" }, revision: "verified" });
      return base;
    } },
  }, now);
  const expected = storage.digest(original);
  approvals.j3Introductions.lecture = { file: "lecture.json", revision: expected };
  const live = await storage.active(current, manifest);
  const before = await storage.active(original, manifest);
  assert.equal(live.questions.length, 25);
  assert.equal(before.questions.length, 20);
  assert.deepEqual(await storage.historical(live, expected), before);
  assert.deepEqual(await storage.pinSources([live], { lecture: expected }), [before]);
  assert.equal(await storage.historical(live, "0".repeat(32)), null);
  assert.equal(await storage.historical({ ...live, id: "other" }, expected), null);
  assert.equal(await storage.historical(live, live.contentVersion), live);
  manifest.sets.lecture = { paused: ["q1"], history: [] };
  const paused = await storage.historical(live, expected);
  assert.equal(paused.questions.length, 19);
  assert(!paused.questions.some(q => q.id === "q1"));
  manifest.sets.lecture.hidden = true;
  assert.equal(await storage.historical(live, expected), null);
  await assert.rejects(storage.pinSources([live], { lecture: expected }), { status: 409 });
  delete manifest.sets.lecture;
  base = { ...current, questions: current.questions.map(q => q.id === "q0" ? { ...q, stem: "changed" } : q) };
  assert.equal(await storage.historical(live, expected), null);
});

test("compressed private sets preserve their JSON bytes and reject invalid or oversized data", () => {
  const { gzipSync } = require("node:zlib");
  const { assessmentBytes } = require("../../lib/assessmentFiles");
  const source = Buffer.from(JSON.stringify(sample("lecture", "J3 Block 1")));
  assert.deepEqual(assessmentBytes("local.json", source), source);
  assert.deepEqual(assessmentBytes("lecture.json.gz", gzipSync(source)), source);
  assert.throws(() => assessmentBytes("lecture.json.gz", Buffer.from("uncompressed")));
  const oversized = gzipSync(Buffer.alloc(8 * 1024 * 1024 + 1));
  assert.throws(() => assessmentBytes("lecture.json.gz", oversized), { code: "ERR_BUFFER_TOO_LARGE" });
});
