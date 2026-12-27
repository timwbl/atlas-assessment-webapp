// Run in a fresh Node process after npm run prebuild. Read immutable inputs only.
// The integrated release additionally exercises the real publication functions
// with an in-memory manifest and in-memory version store (no Netlify access).
require("./ts-loader.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const modulePath = (name) => require.resolve("../../lib/" + name);
const { summarizeAssessment } = require(modulePath("assessmentSummary"));
const { toStudyMenu, isStudyMenu } = require(modulePath("studyMenu"));
const { dailyTrainingScope, defaultStudySettings, matchesStudyProfile, settingsForSemester, studyProfileForLegacyId } = require(
  modulePath("studyProgram"),
);
const { assessmentIndex } = require(modulePath("assessmentIndex"));
process.env.NODE_ENV = "production";
process.env.ATLAS_EDITORIAL = "0";
delete process.env.ATLAS_EDITORIAL_FIXTURE;
global.fetch = async () => {
  throw new Error("Netzwerkzugriff im Indextest");
};
const storage = fs.existsSync("lib/editorial/storage.ts");
const reads = [];
let manifest,
  releases = new Map(),
  checks = 0,
  editor;
if (storage) {
  const key = require.resolve("@netlify/blobs");
  require.cache[key] = {
    exports: {
      getStore: () => ({
        getWithMetadata: async (k) => {
          assert.equal(k, "active");
          checks++;
          return { etag: "sample", data: manifest };
        },
        get: async (k) => {
          reads.push(k);
          return releases.get(k);
        },
      }),
    },
  };
  editor = require(modulePath("editorial/storage"));
  manifest = editor.empty();
}
const api = require(modulePath("serverAssessments"));
const source = async () =>
  (await api.loadAssessmentFiles()).map((r) => ({
    ...r,
    assessment: r.assessment && summarizeAssessment(r.assessment),
  }));
const same = async (label) => {
  const index = await api.loadAssessmentSummaries();
  const control = await source();
  assert.equal(index.length, control.length, label);
  for (let i = 0; i < control.length; i++) assert.deepEqual(index[i], control[i], label + ": " + control[i].file);
  const ids = new Set([...control.slice(0,5), ...control.slice(-1)].map(r=>r.assessment?.id).filter(Boolean));
  const selected = (await api.loadAssessmentFiles()).flatMap(r=>r.assessment && ids.has(r.assessment.id) ? [r.assessment] : []);
  const questions = selected.flatMap(a=>a.questions.slice(0,2).map(q=>a.id+"::"+q.id));
  assert.deepEqual(await api.loadRoundCandidates(questions.reverse()),selected,label+" Quellen der Kurzrunde");
  assert.deepEqual(await api.loadDailyCandidates({sources:[...ids]}),selected,label+" Quellen der Tagesrunde");
  const block = dailyTrainingScope(selected[0]);
  assert.ok(block);
  const daily = (await api.loadDailyCandidates({block})).filter(a=>dailyTrainingScope(a)===block);
  const full = (await api.loadAssessmentFiles()).flatMap(r=>r.assessment && dailyTrainingScope(r.assessment)===block ? [r.assessment] : []);
  assert.deepEqual(daily,full,label+" Kurzrunde nach Block");
  assert.deepEqual(await api.loadRoundCandidates(["unbekannt::q","..::q","ohne Quelle"]),[]);
  assert.deepEqual(await api.loadRoundCandidates([]),[]);
  console.log(label, index.length, "Einträge identisch");
};
(async () => {
  assert.ok((await assessmentIndex())?.length);
  await same("Basis");
  const all = (await api.loadAssessmentFiles()).flatMap((row) => (row.assessment ? [row.assessment] : []));
  const classified = new Set();
  for (const term of ["HS2025", "FS2026", "HS2026", "FS2027", "HS2027", "FS2028"]) {
    const p = studyProfileForLegacyId(term);
    const settings = settingsForSemester(defaultStudySettings(), p.semester, p.studyYear);
    const selected = all.filter((a) => matchesStudyProfile(a, settings));
    for (const a of selected) {
      assert.ok(!classified.has(a.id));
      classified.add(a.id);
    }
    console.log(term, selected.length);
  }
  assert.equal(classified.size, all.length);
  let menuBytes = 0,
    fullBytes = 0;
  for (const a of all) {
    const b = await api.loadServerAssessmentById(a.id);
    assert.deepEqual(b, a, a.id);
    const menu = JSON.parse(JSON.stringify(toStudyMenu(a)));
    assert.ok(isStudyMenu(menu, a.id), a.id);
    assert.deepEqual(
      menu.questionIds,
      a.questions.map((q) => q.id),
    );
    assert.equal(menu.typeA + menu.kprim, a.questions.length);
    assert.doesNotMatch(
      JSON.stringify(menu),
      /"(?:questions|options|correct|stem|explanation|structuredExplanation|reviewNote|sourceNote)":/,
    );
    menuBytes += Buffer.byteLength(JSON.stringify(menu));
    fullBytes += Buffer.byteLength(JSON.stringify(a));
  }
  console.log("Menü und Volltext", menuBytes, fullBytes, "Bytes");
  if (!storage) return;
  process.env.ATLAS_EDITORIAL = "1";
  await same("Redaktion aktiv");
  const [a, b, c, d] = all;
  const put = (item) => {
    const key = editor.digest(item);
    releases.set("v/" + key, item);
    return key;
  };
  const make = () => ({ history: [], paused: [] });
  manifest.sets[a.id] = { ...make(), hidden: true };
  manifest.sets[b.id] = { ...make(), paused: [b.questions[1].id] };
  manifest.sets[c.id] = { ...make(), published: put({ ...c, title: "Neuer Titel" }) };
  const start = new Date(Date.now() - 60000).toISOString(),
    end = new Date(Date.now() + 60000).toISOString();
  manifest.sets[d.id] = { ...make(), pending: { start, end, version: put({ ...d, title: "Termin" }) } };
  const added = { ...a, id: "assessment_neu", title: "Neues Set" };
  const created = put(added);
  manifest.sets[added.id] = { ...make(), created, published: created };
  await same("Pausiert, ausgeblendet, geplant, publiziert und neu");
  assert.equal(await api.loadServerAssessmentById(a.id), null);
  assert.equal((await api.loadServerAssessmentById(b.id)).questions.length, b.questions.length - 1);
  manifest.sets[b.id].paused = [];
  assert.equal((await api.loadServerAssessmentById(b.id)).questions.length, b.questions.length);
  assert.equal((await api.loadRoundCandidates([b.id+"::"+b.questions[1].id]))[0].questions.length, b.questions.length);
  manifest.sets[b.id].hidden = true;
  assert.deepEqual(await api.loadRoundCandidates([b.id+"::"+b.questions[1].id]), []);
  manifest.sets[b.id].hidden = false;
  assert.equal((await api.loadServerAssessmentById(d.id)).title, "Termin");
  manifest.sets[d.id].pending.end = start;
  manifest.sets[added.id].hidden = true;
  manifest.sets[a.id].hidden = false;
  await same("Ablauf und Wiederfreigabe");
  assert.equal((await api.loadServerAssessmentById(d.id)).title, d.title);
  assert.equal(await api.loadServerAssessmentById(added.id), null);
  assert.ok(checks >= 10);
  manifest.sets[c.id].published = "0".repeat(32);
  await assert.rejects(api.loadAssessmentSummaries());
  console.log("Fehlende Version abgewiesen. Manifestabrufe", checks);

  // A large imported EKP set must not be downloaded for other semesters.
  const id = require(modulePath("ekpAltfragen")).EKP_PRACTICE_ID;
  const practice = {
    ...a, id, block:"EKP", lectureCode:"EKP", title:"Öffentliche EKP-Übung",
    questions:Array.from({length:500},(_,i)=>({...a.questions[i%a.questions.length],id:"ekp_"+i})),
  };
  manifest=editor.empty();
  const key=put(practice);
  const state=manifest.sets[id]={...make(),created:key,published:key};
  reads.length=0;
  const terms=await api.loadAssessmentSummaries("semester");
  assert.equal(terms.length,all.length);
  assert.ok(terms.every(r=>r.assessment.id!==id));
  await api.loadAssessmentFiles(k=>k!==id);
  assert.deepEqual(reads,[]);
  const startChecks=checks;
  const [only,full,again]=await Promise.all([
    api.loadAssessmentSummaries("ekp"),api.loadServerAssessmentById(id),api.loadAssessmentSummaries(),
  ]);
  assert.equal(checks-startChecks,3);
  assert.deepEqual(reads,["v/"+key]);
  assert.equal(only.length,1);
  assert.deepEqual(only[0].assessment,summarizeAssessment(full));
  assert.equal(only[0].assessment.questionCount,500);
  assert.deepEqual(again.map(r=>r.assessment.id),[...terms.map(r=>r.assessment.id),id]);
  full.questions[0].stem="isoliert";
  assert.notEqual((await api.loadServerAssessmentById(id)).questions[0].stem,"isoliert");
  assert.equal((await api.loadRoundCandidates([id+"::ekp_1"]))[0].questions.length,500);
  state.paused=["ekp_1"];
  assert.equal((await api.loadAssessmentSummaries("ekp"))[0].assessment.questionCount,499);
  state.hidden=true;
  assert.equal(await api.loadServerAssessmentById(id),null);
  assert.deepEqual(await api.loadAssessmentSummaries("ekp"),[]);
  state.hidden=false;
  assert.deepEqual(reads,["v/"+key]);
  const next=put({...practice,title:"Geplante Übung"});
  state.pending={start,end,version:next};
  assert.equal((await api.loadServerAssessmentById(id)).title,"Geplante Übung");
  assert.equal((await api.loadServerAssessmentById(id)).questions.length,499);
  state.pending.end=start;
  assert.equal((await api.loadServerAssessmentById(id)).title,practice.title);
  assert.deepEqual(reads,["v/"+key,"v/"+next,"v/"+key]);
  state.published=undefined;
  assert.equal(await api.loadServerAssessmentById(id),null);
  state.published=next;
  const real=releases.get("v/"+next);
  releases.delete("v/"+next);
  assert.equal((await api.loadAssessmentSummaries("semester")).length,all.length);
  await assert.rejects(api.loadAssessmentSummaries("ekp"));
  releases.set("v/"+next,real);
  assert.equal((await api.loadServerAssessmentById(id)).title,"Geplante Übung");
  const now=Date.now;
  try {
    Date.now=()=>now()+61_000;
    releases.set("v/"+next,{...real,title:"Abweichende Fassung"});
    await assert.rejects(api.loadServerAssessmentById(id));
  } finally { Date.now=now; }
  console.log("EKP: 500 Fragen, keine Fremdabrufe, einmal pro aktiver Fassung, Pause und Sichtbarkeit aktuell.");
})().catch((e) => {
  console.error(e.message.slice(0, 300), e.stack?.split("\n").slice(-3));
  process.exitCode = 1;
});
