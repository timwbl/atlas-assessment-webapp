const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const modules = new Map();
const editorial = process.env.ATLAS_EDITORIAL === "1";
let withAdminSession = false;
if (editorial) process.env.ADMIN_SESSION_SECRET = require("node:crypto").randomUUID();
let stored = null;
let testManifest = null, failAccess = false, failCatalog = false, offlinePath = "";
const protectedReads = [];
const testVersions = new Map();
const ekpStorage = new Map();
const selfTestReads = { full:0, unchanged:0 };
const reports = new Map();
const dailyRows = new Map();
const dailyStore = {
  getWithMetadata: async key => dailyRows.get(key) || null,
  setJSON: async (key,data,guard)=>{
    const old=dailyRows.get(key);
    if (old ? old.etag!==guard.onlyIfMatch : !guard.onlyIfNew) return {modified:false};
    dailyRows.set(key,{data,etag:String(Number(old?.etag || 0)+1)});
    return {modified:true};
  }
};
let isPaid=false;
let grantFor=null;
const reportStore = {
  list: async () => ({ blobs: [...reports.keys()].map((key) => ({ key })) }),
  get: async (key) => reports.get(key),
  getWithMetadata: async (key) => ({ data: reports.get(key), etag: "1" }),
  setJSON: async (key, value) => { reports.set(key, value); return { modified: true }; }
};

function load(file) {
  const filename = path.resolve(root, file);
  if (modules.has(filename)) return modules.get(filename).exports;
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  }).outputText;
  const module = { exports: {} };
  modules.set(filename, module);
  const localRequire = (name) => {
    if (name === "server-only") return {};
    if (name === "next/headers") return {cookies:async()=>({get:key=>
      withAdminSession && key==="atlas-admin-session" ? {value:load("lib/adminSession.ts").createAdminSessionToken()} : undefined
    })};
    if (name === "@netlify/blobs") return {
      getStore: ({ name }) => name === "atlas-editorial" ? {
        getWithMetadata: async (key,opts) => { assert.equal(key,"active");assert.equal(opts.type,"json");return testManifest; },
        get: async key => testVersions.get(key)
      } : name === "atlas-daily-rounds" ? dailyStore : name === "atlas-question-reports" ? reportStore : ({
        get: async (key) => key === "hs2026-mc1" ? stored : ekpStorage.get(key) ?? null,
        getWithMetadata: async (key, options) => {
          protectedReads.push(key);
          if (failCatalog) throw new Error("test read failed");
          assert.equal(options.type, "text");
          const value = key === "hs2026-mc1" ? stored : ekpStorage.get(key);
          if (value == null) return null;
          const data = JSON.stringify(value);
          const etag = require("node:crypto").createHash("sha256").update(data).digest("hex");
          if (options.etag === etag) {
            if (key === "altfragen_j4_ekp_selbsttest") selfTestReads.unchanged++;
            return {data:null, etag};
          }
          if (key === "altfragen_j4_ekp_selbsttest") selfTestReads.full++;
          return {data, etag};
        },
        setJSON: async (_key, value, options) => {
          assert.equal(options.onlyIfNew, true);
          if (_key !== "hs2026-mc1") {
            if (ekpStorage.has(_key)) return {modified:false};
            ekpStorage.set(_key,value);
            return {modified:true};
          }
          if (stored) return { modified: false };
          stored = value;
          return { modified: true };
        },
      }),
    };
    if (name.startsWith("@/")) return load(name.slice(2) + ".ts");
    if (name.endsWith(".json")) return require(path.resolve(path.dirname(filename), name));
    if (name.startsWith(".")) return load(path.resolve(path.dirname(filename), name + ".ts"));
    return require(name);
  };
  Function("require", "module", "exports", output)(localRequire, module, module.exports);
  return module.exports;
}

async function main() {
  const { currentQuestionStats } = load("lib/currentQuestionStats.ts");
  const previous = { questionStats: Object.fromEntries(Array.from({length:20},(_,i)=>["q"+i,{seen:1,wrong:i}])) };
  const currentIds = ["q1", "q2", "q3", ...Array.from({length:10},(_,i)=>"new"+i)];
  const visible = currentQuestionStats(currentIds,previous);
  assert.equal(visible.length,3);
  assert.equal(Math.round(100*visible.length/currentIds.length),23);
  assert.equal(currentQuestionStats(["q1","q1"],previous).length,1);
  assert.equal(currentQuestionStats(["unseen"],previous).length,0);
  assert.equal(Object.keys(previous.questionStats).length,20);
  const { initialEditorSelection } = load("lib/questionQualityReviewStore.ts");
  const target = { assessmentId: "private", questionId: "q42" };
  const items = [{ id: "other",questions:[] }, { id: "private",questions:[{id:"q42"}] }];
  assert.deepEqual(initialEditorSelection([], null), { assessment: null, questionId: "" });
  assert.deepEqual(initialEditorSelection([], target), { assessment: null, questionId: "" });
  assert.deepEqual(initialEditorSelection(items, null), { assessment: items[0], questionId: "" });
  assert.deepEqual(initialEditorSelection(items, target), { assessment: items[1], questionId: "q42" });
  assert.deepEqual(initialEditorSelection(items.slice(0,1), target), { assessment: null, questionId: "" });
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://auth.fixture.invalid";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fixture-anon-key";
  global.fetch = async (input, options) => {
    const url = new URL(input);
    const role = options.headers.Authorization.slice(7);
    assert.equal(url.hostname, "auth.fixture.invalid");
    if (url.pathname === offlinePath) return Response.json({}, {status:503});
    if (!["admin", "approved", "pending", "circle", "no-profile"].includes(role)) {
      return Response.json({}, { status: 401 });
    }
    if (url.pathname === "/auth/v1/user") return Response.json({ id: role });
    if (url.pathname === "/rest/v1/profiles") {
      if (role === "no-profile") return Response.json([]);
      assert.ok(url.searchParams.get("select").split(",").includes("atlas_plus_free"));
      return Response.json([{ id: role, role: role === "admin" ? "admin" : "student", close_circle:role==="circle", atlas_plus_free:grantFor===role }]);
    }
    if (url.pathname === "/rest/v1/atlas_semester_orders")return Response.json(isPaid?[{status:"paid"}]:[]);
    assert.equal(url.pathname, "/rest/v1/altfragen_access_requests");
    if (failAccess) return Response.json({}, {status:503});
    return Response.json([{ status: role === "approved" ? "approved" : "pending" }]);
  };

  const list = load("app/api/altfragen/kataloge/route.ts");
  const detail = load("app/api/assessments/[id]/route.ts");
  const { MC1_CATALOGS } = load("lib/mc1Altfragen.ts");
  const {
    altfragenBlockAccent, altfragenCatalogBlockLabel, altfragenCatalogBlocks, altfragenCatalogExam,
  } = load("lib/altfragenCatalog.ts");
  const { blockColor } = load("lib/blockColors.ts");
  const j1Exams = ["eMC1", "eMC2", "eMC2", "eMC2", "eMC3", "eMC4", "eMC3", "eMC3", "eMC4"];
  for (const [index, exam] of j1Exams.entries()) {
    const number = index + 1;
    const fixture = JSON.parse(fs.readFileSync(
      path.join(root, "archive/assessments", `Altfragen_Block_${number}_ATLAS_Assessment.json`), "utf8"
    ));
    const blocks = altfragenCatalogBlocks(fixture);
    assert.deepEqual(blocks, [`block${number}`]);
    assert.equal(altfragenCatalogBlockLabel(fixture), `Block ${number}`);
    assert.equal(altfragenCatalogExam(fixture), exam);
    assert.equal(altfragenBlockAccent(blocks), blockColor(`block${number}`));
  }
  for (const catalog of MC1_CATALOGS) {
    const fixture = { id: catalog.id, title: "MC1", lectureCode: "ALT-J2-MC1", block: "Altfragen" };
    const blocks = altfragenCatalogBlocks(fixture);
    assert.deepEqual(blocks, catalog.blocks);
    assert.equal(altfragenCatalogExam(fixture), "eMC1");
    assert.equal(altfragenBlockAccent(blocks), blockColor(blocks.length === 1 ? blocks[0] : "Altfragen"));
  }
  for (const [title, lectureCode] of [
    ["J2 · Sammlung 2026", "ALT-2026"],
    ["Altfragen Block 1–3", "ALT-BLOCK-1"],
    ["Altfragen Block 5 und Block 7", "ALT-BLOCK-5"],
    ["Altfragen Block 2", "ALT-BLOCK-3"],
  ]) {
    const fixture = { id: "unzugeordnet", title, lectureCode, block: "Altfragen" };
    assert.equal(altfragenCatalogExam(fixture), null);
    assert.equal(altfragenCatalogBlockLabel(fixture), null);
    assert.equal(altfragenBlockAccent(altfragenCatalogBlocks(fixture)), "#8e8e93");
  }
  if (process.argv[2]) {
    const payload = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
    const { validateMc1Catalogs } = load("lib/serverMc1Altfragen.ts");
    assert.equal(validateMc1Catalogs(payload).flatMap((catalog) => catalog.questions).length, 185);
  }
  const example = (catalog) => ({
    id: catalog.id, block: "Altfragen", title: "Synthetischer Katalog",
    lectureCode: catalog.id, learningObjectives: [{ id: "lo", text: "Testlernziel" }],
    questions: Array.from({ length: catalog.count }, (_, index) => ({
      blockId:catalog.id.includes("mischserie") ? "j2-block"+(index%3+1) : undefined, id: `${catalog.id}-${index}`, stem: `Frage ${index} aus ${catalog.id}`, type: "A",
      learningObjectiveId: "lo", explanation: "Synthetische Begründung",
      options: [{ id: "A", text: "Richtig", correct: true }, { id: "B", text: "Falsch", correct: false }],
    })),
  });
  const catalogs = MC1_CATALOGS.map(example);
  const request = (token, body) => new Request("https://atlas.fixture.invalid", {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
  });
  const params = { params: Promise.resolve({ id: catalogs[0].id }) };
  const [pastSpec,selfSpec] = load("lib/ekpAltfragen.ts").EKP_CATALOGS;
  function ekpSample(spec,active=true) {
    const item=example({...spec,count:20});
    item.active=active;
    item.questions.forEach(q=>Object.assign(q,{
      tags:[spec.tag],reviewStatus:"reviewed",
      structuredExplanation:{correctReasoning:"Begründung",wrongAnswerExplanations:{B:"Begründung"},
        references:[{title:"Testquelle",url:"https://fixture.invalid/"}]}
    }));
    return item;
  }
  {
    const summary=load("app/api/assessments/ekp-summary/route.ts");
    const get=(role,id=selfSpec.id)=>detail.GET(request(role),{params:Promise.resolve({id})});
    const self=ekpSample(selfSpec);
    const past=ekpSample(pastSpec);
    ekpStorage.set(selfSpec.id,self);
    ekpStorage.set(pastSpec.id,past);
    assert.equal((await summary.GET(request())).status,401);
    assert.equal((await get()).status,401);
    assert.equal((await get("invalid")).status,401);
    assert.equal(selfTestReads.full,0);
    const index=await summary.GET(request("pending"));
    assert.equal(index.status,200);
    assert.match(index.headers.get("cache-control"),/private, no-store/);
    const {assessment}=await index.json();
    assert.equal(assessment.id,selfSpec.id);
    assert.equal(assessment.block,"EKP");
    assert.ok(!("questions" in assessment));
    const detailSelf=await (await get("pending")).json();
    assert.equal(detailSelf.assessment.id,selfSpec.id);
    assert.deepEqual(detailSelf.assessment.questions.map(q=>q.id),self.questions.map(q=>q.id));
    assert.deepEqual(selfTestReads,{full:1,unchanged:1});
    assert.equal((await get("no-profile")).status,401);
    assert.equal((await summary.GET(request("no-profile"))).status,401);
    ekpStorage.set(selfSpec.id,ekpSample({...selfSpec},true));
    ekpStorage.get(selfSpec.id).questions[0].stem = "Aktualisierte Frage";
    assert.equal((await (await get("pending")).json()).assessment.questions[0].stem,"Aktualisierte Frage");
    assert.equal(selfTestReads.full,2);
    ekpStorage.delete(selfSpec.id);
    assert.equal((await get("pending")).status,404);
    ekpStorage.set(selfSpec.id,self);
    assert.equal((await get("pending",pastSpec.id)).status,403);
    assert.equal((await get("approved",pastSpec.id)).status,200);
    const catalog=await list.GET(new Request("https://atlas.fixture.invalid/?family=ekp",{headers:{Authorization:"Bearer approved"}}));
    assert.deepEqual((await catalog.json()).assessments.map(row=>row.assessment.id),[pastSpec.id]);
    ekpStorage.set(selfSpec.id,ekpSample(selfSpec,false));
    assert.equal((await get("pending")).status,404);
    assert.equal((await summary.GET(request("admin"))).status,404);
    assert.equal((await get("admin")).status,200);
    ekpStorage.set(selfSpec.id,self);
    ekpStorage.delete(pastSpec.id);
    console.log("EKP access, active self-test only, IDs, summaries and draft isolation passed.");
  }
  {
    const api=load("app/api/plus/route.ts");
    const {localDay,quota}=load("lib/dailyRounds.ts");
    const {randomUUID}=require("node:crypto");
    const {loadAssessmentFiles}=load("lib/serverAssessments.ts");
    const {blockIdForContent}=load("lib/studyProgram.ts");
    const bank=(await loadAssessmentFiles()).map(row=>row.assessment).filter(Boolean);
    const target=bank.find(a=>a.block==="Block 1" && a.questions.length>=5) ||
      bank.find(a=>blockIdForContent(a)==="block1" && !a.block.includes("Altfragen") && a.questions.length>=5);
    const selected=blockIdForContent(target);
    process.env.ATLAS_BILLING_MODE="test";
    process.env.ATLAS_PLUS_PREVIEW="true";
    assert.equal((await api.GET(request())).status,401);
    assert.equal((await (await api.GET(request("circle"))).json()).mode,"included");
    assert.equal((await (await api.GET(request("admin"))).json()).mode,"included");
    for (const role of ["pending","approved"]) {
      grantFor=role;
      assert.deepEqual(await (await api.GET(request(role))).json(),{mode:"plus",approved:role==="approved"});
      const other=role==="approved"?"pending":"approved";
      assert.equal((await (await api.GET(request(other))).json()).mode,"free");
    }
    grantFor=null;
    isPaid=true;
    for (const role of ["pending","approved"]) {
      assert.deepEqual(await (await api.GET(request(role))).json(),{mode:"plus",approved:role==="approved"});
    }
    isPaid=false;
    const call=(kind,target,attempt=randomUUID(),user="approved")=>api.POST(request(user,{kind,target,attempt}));
    const state=async()=> (await api.GET(request("approved"))).json();
    assert.equal((await state()).mode,"free");
    assert.equal((await call("practice",catalogs[0].id)).status,404);
    assert.equal((await call("practice",pastSpec.id,randomUUID(),"pending")).status,404);
    const dailySelf=await (await call("practice",selfSpec.id,randomUUID(),"pending")).json();
    assert.ok(dailySelf.id);
    const dailyAttempt=await (await call("open",dailySelf.id,randomUUID(),"pending")).json();
    assert.ok(dailyAttempt.assessment.questions.every(q=>q.sourceAssessmentId===selfSpec.id));
    assert.equal((await call("practice",selfSpec.id,randomUUID(),"pending")).status,409);
    const ekpQuick=await (await call("short",selfSpec.id,randomUUID(),"pending")).json();
    const shortSelf=await (await call("open",ekpQuick.id,randomUUID(),"pending")).json();
    assert.equal(shortSelf.assessment.questions.length,5);
    assert.ok(shortSelf.assessment.questions.every(q=>q.sourceAssessmentId===selfSpec.id));
    ekpStorage.clear();
    const same=randomUUID();
    const simultaneous=await Promise.all([call("practice",target.id,same),call("practice",target.id,same)]);
    const a=await simultaneous[0].json(),b=await simultaneous[1].json();
    assert.ok(a.id && a.id===b.id);
    assert.equal((await call("practice",target.id)).status,409);
    const opened=await (await call("open",a.id)).json();
    assert.equal(opened.assessment.questions.length,target.questions.length);
    assert.equal((await call("open",a.id,randomUUID(),"pending")).status,404);
    const burst=await Promise.all(Array.from({length:7},()=>call("short",selected)));
    assert.equal(burst.filter(row=>row.status===200).length,5);
    assert.equal(burst.filter(row=>row.status===409).length,2);
    const day=await state();
    assert.equal(day.rounds.length,6);
    assert.ok(!JSON.stringify(day).includes("refs"));
    const visited=new Set();
    for(const round of day.rounds.filter(r=>r.kind==="short")) {
      const {assessment}=await (await call("open",round.id)).json();
      assert.equal(assessment.questions.length,5);
      for(const q of assessment.questions) {
        assert.ok(!visited.has(q.id));
        visited.add(q.id);
        const src=bank.find(x=>x.id===q.sourceAssessmentId);
        assert.equal(blockIdForContent(src),selected);
        assert.ok(!src.block.includes("Altfragen"));
      }
      assert.equal((await call("finish",round.id)).status,200);
      assert.equal((await call("open",round.id)).status,409);
    }
    assert.equal((await call("short",selected)).status,409);
    assert.equal(localDay(Date.parse("2027-01-31T23:00:00Z")),"2027-02-01");
    assert.equal(localDay(Date.parse("2027-05-31T22:00:00Z")),"2027-06-01");
    assert.equal((await quota("approved",undefined,Date.now()+86400000)).grants.length,0);
    delete process.env.ATLAS_PLUS_PREVIEW;
    delete process.env.ATLAS_BILLING_MODE;
    console.log("ATLAS+ daily quota, retries, concurrency, account isolation, Close Circle and source mapping passed.");
  }

  assert.equal((await list.GET(request())).status, 401);
  assert.equal((await list.GET(request("pending"))).status, 403);
  assert.equal((await detail.GET(request(), params)).status, 401);
  assert.equal((await detail.GET(request("pending"), params)).status, 403);
  assert.equal((await list.POST(request("approved", catalogs))).status, 403);
  if (editorial) {
    assert.equal((await list.POST(request("admin", catalogs))).status,401);
    withAdminSession=true;
  }
  assert.equal((await list.POST(request("admin", catalogs.slice(1)))).status, 400);
  const count = await (await list.POST(request("admin", catalogs))).json();
  assert.deepEqual(count, { catalogCount: 6, questionCount: 185 });
  assert.equal((await list.POST(request("admin", catalogs))).status, 200);
  assert.equal((await list.POST(request("admin", [{ ...catalogs[0], title: "Anderer Titel" }, ...catalogs.slice(1)]))).status, 409);

  const catalog = await list.GET(request("approved"));
  assert.equal(catalog.status, 200);
  assert.match(catalog.headers.get("cache-control"), /private, no-store/);
  const { assessments } = await catalog.json();
  assert.equal(assessments.length, 13);
  assert.ok(assessments.every(({ assessment }) => !("questions" in assessment)));
  const score = (token,family="mc1")=>list.GET(new Request(
    "https://atlas.fixture.invalid/?view=readiness&family="+family,{headers:request(token).headers}));
  protectedReads.length=0;
  assert.equal((await score()).status,401);
  assert.equal((await score("no-profile")).status,401);
  assert.equal((await score("invalid")).status,401);
  for (offlinePath of ["/auth/v1/user","/rest/v1/profiles"]) {
    assert.equal((await score("approved")).status,503);
  }
  offlinePath="";
  assert.equal((await score("approved","all")).status,400);
  assert.deepEqual(await (await score("pending")).json(),{access:false,assessments:[]});
  failAccess=true;
  assert.equal((await score("approved")).status,503);
  assert.equal(protectedReads.length,0);
  assert.equal((await score("admin")).status,200);
  failAccess=false;
  assert.deepEqual(protectedReads,["hs2026-mc1"],"no solution edition for MC1 Readiness");
  failCatalog=true;
  assert.equal((await score("approved")).status,503,"no stale IDs on failed revalidation");
  failCatalog=false;
  for (const [family, expected] of [["mc1",4], ["mc2",0], ["j3mc1",0], ["j3mc2",0], ["year1",9], ["ekp",0]]) {
    const filtered = token => new Request(`https://atlas.fixture.invalid?family=${family}`, { headers:request(token).headers });
    assert.equal((await list.GET(filtered("pending"))).status,403);
    const response = await list.GET(filtered("approved"));
    assert.equal(response.status,200);
    assert.match(response.headers.get("cache-control"),/private, no-store/);
    const full=(await response.json()).assessments;
    assert.equal(full.length,expected);
    const compact=await score("approved",family);
    assert.equal(compact.status,200);
    assert.match(compact.headers.get("cache-control"),/private, no-store/);
    assert.match(compact.headers.get("vary"),/Authorization/);
    const body=await compact.json();
    assert.equal(body.access,true);
    const identities=rows=>rows.map(({assessment:a})=>[a.id,a.questionCount,...a.questionIds]);
    assert.deepEqual(identities(body.assessments),identities(full));
    assert.doesNotMatch(JSON.stringify(body),/"(questions|tags|options|contentVersion|stem|correct|sourceSummary|explanation|reviewQuestionIds)":/);
  }
  if (editorial) {
    const {empty,digest}=load("lib/editorial/storage.ts");
    const data=empty();
    testManifest={etag:"test",data};
    const { managedCatalogs } = load("lib/managedAltfragen.ts");
    const semesterFour = managedCatalogs.filter(s=>s.family==="mc2");
    const { family, study } = load("lib/editorial/model.ts");
    const { isProtectedAltfragenCatalog, catalogMatchesExam } = load("lib/altfragenCatalog.ts");
    const { activeCreated } = load("lib/editorial/storage.ts");
    const { loadServerAssessmentById, loadAssessmentSummaries } = load("lib/serverAssessments.ts");
    const get = (id, role) => detail.GET(request(role), { params: Promise.resolve({id}) });
    const springList = async () => (await (await score("approved", "mc2")).json()).assessments.map(r=>r.assessment);
    assert.deepEqual(semesterFour.map(s=>s.blockId), ["j2-block4","j2-block5","j2-block6"]);
    assert.deepEqual(semesterFour.map(s=>blockColor(s.blockId)), ["#1E7022","#005B4D","#007783"]);
    for (const {catalogId:id,catalogBlock:block,blockId} of semesterFour) {
      const entry = {...ekpSample({id,tag:"Altfrage"}),block};
      const hash = digest(entry);
      testVersions.set("v/"+hash,entry);
      const state = data.sets[id] = {created:hash, draft:hash};
      assert.equal(family(id),"Altfrage");
      assert.equal(study(entry).term,"4. Fachsemester");
      assert.equal(study(entry).block,blockId);
      assert.ok(isProtectedAltfragenCatalog(id));
      assert.ok(catalogMatchesExam(entry,"year2","eMC2"));
      assert.ok(!catalogMatchesExam(entry,"year1","eMC2") && !catalogMatchesExam(entry,"year2","eMC1"));
      assert.equal((await get(id,"approved")).status,404,"draft stays private");
      assert.ok(!(await springList()).some(row=>row.id===id));
      state.published=hash;
      assert.equal((await get(id)).status,401);
      assert.equal((await get(id,"pending")).status,403);
      assert.equal((await get(id,"approved")).status,200);
      assert.equal(await activeCreated(id,data),null,"private catalogue in public loader");
      assert.equal(await loadServerAssessmentById(id),null);
      state.paused=[entry.questions[0].id];
      assert.equal((await springList()).find(row=>row.id===id).questionCount,19);
      state.hidden=true;
      assert.equal((await get(id,"approved")).status,404);
      assert.ok(!(await springList()).some(row=>row.id===id));
      state.hidden=false;
    }
    assert.equal((await springList()).length,3);
    const fullSpring=await list.GET(new Request("https://atlas.fixture.invalid?family=mc2", {headers:request("approved").headers}));
    assert.deepEqual((await fullSpring.json()).assessments.map(r=>r.assessment.id),semesterFour.map(s=>s.catalogId));
    assert.ok(!(await loadAssessmentSummaries()).some(row=>row.assessment?.id.startsWith("altfragen_j2_mc2_")));
    const mixed=await get("altfragen_mix_year2_eMC2","approved");
    assert.equal(mixed.status,200);
    const mixedItems=(await mixed.json()).assessment.questions;
    assert.equal(mixedItems.length,57);
    assert.ok(mixedItems.every(q=>semesterFour.some(s=>s.catalogId===q.sourceAssessmentId)));
    assert.equal((await get("altfragen_mix_year2_eMC2","pending")).status,403);
    for (const slot of semesterFour) delete data.sets[slot.catalogId];
    assert.deepEqual(await springList(),[]);
    const yearThree = managedCatalogs.filter(s=>s.year==="year3");
    assert.equal(yearThree.length,11);
    for (const slot of yearThree) {
      const id=slot.catalogId;
      const entry={...ekpSample({id,tag:"Altfrage"}),block:slot.catalogBlock};
      const hash=digest(entry);
      testVersions.set("v/"+hash,entry);
      const state=data.sets[id]={created:hash,draft:hash};
      assert.equal(study(entry).term,slot.exam==="eMC1"?"5. Fachsemester":"6. Fachsemester");
      assert.equal(study(entry).block,slot.blockId);
      assert.equal(family(id),"Altfrage");
      assert.equal((await get(id,"approved")).status,404);
      state.published=hash;
      assert.equal((await get(id,"pending")).status,403);
      assert.equal((await get(id,"approved")).status,200);
      assert.equal(await loadServerAssessmentById(id),null);
    }
    assert.deepEqual(await springList(),[]);
    for(const [key,exam,count] of [["j3mc1","eMC1",5],["j3mc2","eMC2",6]]) {
      const ids=yearThree.filter(s=>s.exam===exam).map(s=>s.catalogId);
      assert.equal(ids.length,count);
      assert.deepEqual((await (await score("approved",key)).json()).assessments.map(r=>r.assessment.id),ids);
      const pool="altfragen_mix_year3_"+exam;
      assert.equal((await get(pool,"pending")).status,403);
      const rows=(await (await get(pool,"approved")).json()).assessment.questions;
      assert.equal(rows.length,count*20);
      assert.ok(rows.every(q=>ids.includes(q.sourceAssessmentId)));
    }
    assert.ok(!(await loadAssessmentSummaries()).some(row=>row.assessment?.id.startsWith("altfragen_j3_")));
    for (const slot of yearThree) delete data.sets[slot.catalogId];
    const [a,b,c]=assessments.map(row=>row.assessment);
    data.sets[a.id]={hidden:true};
    data.sets[b.id]={paused:[b.questionIds[0]]};
    const published={...catalogs[2],title:"Publizierte Fassung",questions:catalogs[2].questions.slice(0,2)};
    const key=digest(published);
    data.sets[c.id]={published:key};
    testVersions.set("v/"+key,published);
    const rows=(await (await score("approved")).json()).assessments.map(row=>row.assessment);
    assert.ok(!rows.some(row=>row.id===a.id));
    assert.deepEqual(rows.find(row=>row.id===b.id).questionIds,b.questionIds.slice(1));
    assert.deepEqual(rows.find(row=>row.id===c.id).questionIds,published.questions.map(q=>q.id));
    testVersions.clear();
    assert.equal((await score("approved")).status,503);
    testManifest=null;
  }
  const authorized = await detail.GET(request("approved"), params);
  assert.equal(authorized.status, 200);
  assert.match(authorized.headers.get("cache-control"), /private, no-store/);
  assert.equal((await authorized.json()).assessment.questions.length, catalogs[0].questions.length+24);
  assert.equal((await detail.GET(request("pending"), params)).status, 403);
  const reportApi = load("app/api/question-reports/route.ts");
  const issue = { assessmentId: catalogs[0].id, questionId: catalogs[0].questions[0].id,
    reason: "Unklare Formulierung", note: "Test" };
  assert.equal((await reportApi.POST(request("pending", issue))).status, 403);
  assert.equal((await reportApi.POST(request("approved", { ...issue, reason: "" }))).status, 400);
  assert.equal((await reportApi.POST(request("approved", { ...issue, questionId: "missing" }))).status, 404);
  for (let i = 0; i < 2; i++) assert.equal((await reportApi.POST(request("approved", issue))).status, 200);
  assert.equal((await reportApi.GET(request("approved"))).status, 403);
  const inbox = await (await reportApi.GET(request("admin"))).json();
  assert.equal(inbox.reports.length, 1);
  const change = { ...inbox.reports[0], resolved: true };
  assert.equal((await reportApi.PATCH(request("approved", change))).status, 403);
  assert.equal((await reportApi.PATCH(request("admin", { ...change, updatedAt: "old" }))).status, 409);
  if (editorial) {
    assert.equal((await reportApi.PATCH(request("admin", change))).status, 409);
    assert.equal((await (await reportApi.GET(request("admin"))).json()).reports[0].resolved, false);
    withAdminSession=false;
    assert.equal((await reportApi.GET(request("admin"))).status,401);
    withAdminSession=true;
  } else {
    assert.equal((await reportApi.PATCH(request("admin", change))).status, 200);
    assert.equal((await (await reportApi.GET(request("admin"))).json()).reports[0].resolved, true);
  }
  const { examPoolId, examPool, catalogMatchesExam, ROUND_SIZE } = load("lib/altfragenCatalog.ts");
  const { fisherYatesShuffle, createSessionQuestions, restoreSessionQuestions } = load("lib/sessionQuestions.ts");
  const { questionState, optionKey, buildResultRows, toStoredQuestionResult, toggleStatement,
    isAnswered, updateAnswer, reviewState } = load("lib/score.ts");
  const { analyzeAssessmentResults } = load("lib/assessmentAnalysis.ts");
  assert.equal(examPool("altfragen_mix_year4_EKP"), null);
  assert.equal(examPool("altfragen_mix_year2_eMC4"), null);
  const local = new Map();
  global.window = {
    localStorage: { getItem: (key) => local.get(key), setItem: (key, value) => local.set(key, value) },
    sessionStorage: { getItem: () => null }, addEventListener() {}, dispatchEvent() {}
  };
  const login = (id) => local.set("atlas-supabase-session-v1", JSON.stringify({ access_token: "fixture", user: { id } }));
  login("one");
  {
    const { practiceHistory, practiceView } = load("lib/practiceHistory.ts");
    const { semesterPeriod } = load("lib/studyProgram.ts");
    assert.equal(semesterPeriod(new Date(2027,0,31)).semester,"hs");
    assert.equal(semesterPeriod(new Date(2027,1,1)).semester,"fs");
    const examples = ["short","full","unused"].map(id=>({ id, title:id, block:"Block 1", questionCount:20, questionIds:Array.from({length:20},(_,i)=>String(i)) }));
    const stats = (n, wrong, date) => Array.from({length:n},(_,i)=>({
      seen:1, lastCorrect:i>=wrong, lastAnsweredAt:date, markedForReview:n===2 && i===0
    }));
    const rows = practiceHistory(examples,{
      short:{ questionStats:stats(2,2,"2026-12-15"),activeSession:{lastOpenedAt:"2026-12-10"} },
      full:{ questionStats:stats(20,18,"2026-12-14"),lastScore:0 }
    });
    assert.equal(rows.length,2);
    assert.equal(rows[0].assessment.id,"short");
    assert.equal(rows[0].score,null);
    assert.equal(rows[1].score,0);
    assert.equal(practiceView(rows,"wrong")[0].wrong,18);
    assert.equal(practiceView(rows,"marked").length,1);
    assert.equal(practiceView(rows,"running")[0].assessment.id,"short");
  }
  const progress = load("lib/progressStore.ts");
  {
    const { learningPhase, profileTerm, activeExam, examTerms, termSettings, profileExams } = load("lib/examSemester.ts");
    const { defaultStudySettings, settingsForSemester } = load("lib/studyProgram.ts");
    const base = defaultStudySettings(true);
    assert.equal(profileTerm(base), undefined);
    const profile = settingsForSemester(base, "hs", "year1");
    const firstTerm = profileTerm(profile);
    assert.deepEqual(firstTerm.exams, ["eMC1","eMC2"]);
    const single = {...profile, examPreparation:{mode:"singleExam",selectedExams:["eMC2"]}};
    assert.equal(activeExam(firstTerm,single),"eMC2");
    assert.equal(activeExam(firstTerm,single,"eMC1"),"eMC1");
    const secondTerm = examTerms.find(t=>t.id==="year2-hs");
    assert.deepEqual(profileExams(secondTerm,single),["eMC1"]);
    assert.equal(activeExam(secondTerm,single,"eMC2"),"eMC1");
    const saved = termSettings(single,secondTerm);
    assert.equal(saved.studyYear,"year2");
    assert.equal(saved.ariEnabled,true);
    assert.equal(profileTerm(saved).id,"year2-hs");
    assert.deepEqual(profileTerm(settingsForSemester(base,"fs","year2")).exams,["eMC2"]);
    assert.deepEqual(profileTerm(settingsForSemester(base,"fs","year1")).exams,["eMC3","eMC4"]);
    assert.deepEqual(examTerms.filter(t=>t.year==="year3").map(t=>[t.id,t.exams]),
      [["year3-hs",["eMC1"]],["year3-fs",["eMC2"]]]);
    assert.deepEqual(examTerms.find(t=>t.year==="year4").exams,["EKP"]);
    const { examCountdown } = load("lib/examCountdown.ts");
    const winter = Date.parse("2026-12-20T15:30:00Z");
    const spring = Date.parse("2027-02-01T00:00:00Z");
    const third = { ...base, studyYear:"year3" };
    const fourth = { ...base, studyYear:"year4" };
    const secondFS = settingsForSemester(base, "fs", "year2");
    for (const [target, now, label, date] of [
      [profile, winter, "eMC1 + eMC2", "2027-01-14"],
      [single, winter, "eMC2", "2027-01-14"],
      [saved, winter, "eMC1", "2027-01-25"],
      [third, winter, "MC1", "2027-01-15"],
      [settingsForSemester(base,"hs","year3"), winter, "MC1", "2027-01-15"],
      [settingsForSemester(base,"fs","year3"), spring, "MC2", "2027-06-19"],
      [fourth, winter, "EKP", "2027-01-26"],
      [settingsForSemester(base, "fs", "year1"), spring, "eMC3 + eMC4", "2027-06-21"],
      [secondFS, spring, "eMC2", "2027-06-07"],
      [third, spring, "MC2", "2027-06-19"]
    ]) {
      const exam = examCountdown(target, now);
      assert.equal(exam.label, label);
      assert.equal(exam.date, date);
    }
    assert.equal(examCountdown(saved, winter).remaining, "Noch 36 Tage");
    assert.equal(examCountdown(saved, Date.parse("2027-01-24T22:59:59Z")).remaining, "Morgen");
    assert.equal(examCountdown(saved, Date.parse("2027-01-24T23:00:00Z")).remaining, "Heute");
    assert.equal(examCountdown(saved, Date.parse("2027-01-25T23:00:00Z")), null);
    assert.equal(examCountdown(secondFS, Date.parse("2027-03-27T23:00:00Z")).days, 71);
    assert.equal(examCountdown(secondFS, Date.parse("2027-06-06T22:00:00Z")).remaining, "Heute");
    assert.equal(examCountdown(secondFS, Date.parse("2027-06-07T22:00:00Z")), null);
    for (const [target, now] of [
      [base, winter], [{...base, studyYear:"year1"}, winter], [secondFS, winter], [saved, spring],
      [fourth, spring], [third, Date.parse("2027-01-16")], [saved, Date.parse("2027-12-01")],
      [saved, NaN]
    ]) assert.equal(examCountdown(target, now), null);
    for (const [time,expected] of [
      ["2026-11-30T22:59:59Z",null], ["2026-11-30T23:00:00Z","hs"],
      ["2027-01-31T22:59:59Z","hs"], ["2027-01-31T23:00:00Z",null],
      ["2027-05-14T21:59:59Z",null], ["2027-05-14T22:00:00Z","fs"],
      ["2027-07-31T21:59:59Z","fs"], ["2027-07-31T22:00:00Z",null]
    ]) assert.equal(learningPhase(Date.parse(time)),expected,time);
  }
  {
    const {chooseRound, afterAnswer, learningStage, needsReview} = load("lib/training.ts");
    const {examInsights,catalogInsights,recentAnswers} = load("lib/examInsights.ts");
    const {pendingRelease,dismissRelease} = load("lib/releaseNotice.ts");
    global.localStorage = window.localStorage;
    assert.equal(pendingRelease({id:"first"},"4.9.0"),null);
    assert.equal(pendingRelease({id:"first"},"5.0.0"),"first");
    dismissRelease("first");
    assert.equal(pendingRelease({id:"first"},"5.0.1"),null);
    assert.equal(pendingRelease({id:"first"},"5.1.0"),null);
    assert.equal(pendingRelease({id:"other"},"5.1.0"),"other");
    assert.equal(pendingRelease({id:"other"},"5.0.0"),"other");
    assert.equal(pendingRelease({id:"remote",user_metadata:{atlas_release_5_0_seen:true}},"5.0.0"),null);
    const day = n=>Date.parse("2026-01-01T12:00Z")+n*86400000;
    let learning = {seen:0,wrong:0,correct:0};
    const solve = (n,correct,confidence)=>{
      const time = new Date(day(n)).toISOString();
      Object.assign(learning,afterAnswer(learning,correct,confidence,time),{confidence,lastCorrect:correct,lastAnsweredAt:time});
      learning.seen++;
      if(correct)learning.correct++;else learning.wrong++;
    };
    assert.equal(learningStage(learning,day(0)),"Ungesehen");
    solve(0,false,"sure"); solve(.1,false,"sure");
    assert.equal(learningStage(learning,day(.1)),"Unsicher");
    solve(.2,true,"guess");
    assert.equal(learningStage(learning,day(.2)),"Unsicher");
    solve(1,true); solve(1.5,true,"sure");
    assert.equal(learning.spacedCorrect,1);
    assert.equal(learningStage(learning,day(1.6)),"In Bearbeitung");
    assert.equal(learningStage(learning,day(2)),"Wieder fällig");
    solve(2,true);
    assert.equal(learningStage(learning,day(2)),"Gefestigt");
    assert.equal(needsReview(learning,day(2)),false);
    solve(3,true);
    assert.equal(Date.parse(learning.nextReviewAt),day(5));
    solve(5,true);
    assert.equal(Date.parse(learning.nextReviewAt),day(12));
    solve(6,true,"unsure");
    assert.equal(learning.spacedCorrect,0);
    assert.equal(needsReview(learning,day(6)),true);
    const ids=Array.from({length:20},(_,i)=>String(i));
    const catalog=(id,block)=>({id,block,lectureCode:"Sample",title:"Sample",questionIds:ids});
    const pools=[catalog("prior","Block 1"),catalog("j2","J2 Block 1"),
      catalog("altfragen_j4_ekp_altpruefungen","Altfragen"),catalog("altfragen_j4_ekp_selbsttest","Altfragen")];
    const responses=Array.from({length:200},(_,i)=>({attemptId:String(i),completedAt:new Date(day(i)).toISOString(),
      questionId:String(i%20),correct:i>=100}));
    assert.equal(recentAnswers(responses,responses).length,100);
    const byQuestion = Object.fromEntries(ids.map(id=>[id,{seen:10,correct:5,wrong:5,lastCorrect:true,firstCorrect:false,spacedCorrect:2,nextReviewAt:new Date(day(220)).toISOString()}]));
    const prior = {questionStats:byQuestion,attempts:[],recentResponses:responses};
    const stats = examInsights(pools,{prior},"year1","eMC1");
    assert.deepEqual(stats.first,{known:20,correct:0});
    assert.deepEqual(stats.last,{known:20,correct:20});
    assert.equal(stats.totals.total,20);
    assert.equal(stats.index,85);
    const otherYear = examInsights(pools,{prior},"year2","eMC1");
    assert.equal(otherYear.totals.seen,0);
    assert.equal(otherYear.totals.total,20);
    assert.equal(otherYear.index,1);
    const ekp = examInsights(pools,{},"year4","EKP");
    assert.equal(ekp.past.total,20);
    assert.equal(ekp.self.total,20);
    const open={...pools[3],block:"EKP"};
    const {matchesStudyProfile}=load("lib/studyProgram.ts");
    assert.equal(matchesStudyProfile(open,{studyYear:"year4",semester:null}),true);
    assert.equal(matchesStudyProfile(open,{studyYear:"year2",semester:"hs"}),false);
    assert.equal(matchesStudyProfile(pools[0],{studyYear:"year4",semester:null}),false);
    const scored=(known,right,solid=right)=>({
      attempts:[],questionStats:Object.fromEntries(ids.slice(0,known).map((id,i)=>[id,{
        seen:2,firstCorrect:i<right,correct:i<right?2:0,wrong:i<right?0:2,lastCorrect:i<right,
        spacedCorrect:i<solid?2:0,nextReviewAt:new Date(day(220)).toISOString()
      }])),recentResponses:ids.slice(0,known).map((id,i)=>({questionId:id,attemptId:"r",
        completedAt:new Date(day(200)).toISOString(),correct:i<right}))
    });
    const weighted=(past,self)=>examInsights([pools[2],open,open],{[pools[2].id]:past,[open.id]:self},"year4","EKP");
    const split=weighted(scored(20,16),scored(20,8));
    assert.equal(split.sources.past.index,92);
    assert.equal(split.sources.practice.index,76);
    assert.equal(split.index,84);
    assert.equal(split.totals.total,40);
    assert.equal(weighted(scored(20,20),scored(20,0)).index,80);
    assert.equal(weighted(scored(20,0),scored(20,20)).index,80);
    assert.equal(weighted(scored(20,20),scored(19,19)).index,98);
    assert.equal(weighted(undefined,undefined).index,1);
    assert.equal(weighted(scored(20,0),scored(20,0)).index,60);
    assert.equal(weighted(scored(20,20),scored(20,20)).index,100);
    assert.equal(weighted(undefined,scored(20,20)).index,50);
    assert.equal(weighted(scored(20,20),undefined).index,50);
    assert.equal(weighted(scored(20,20),scored(1,0)).index,52);
    assert.deepEqual(split.points,{coverage:60,latest:15,first:9});
    // No personal Altfragen approval: the exercise score stands on its own.
    const exercise=(p,size=20)=>catalogInsights([{...open,questionIds:ids.slice(0,size)}],{[open.id]:p});
    assert.equal(exercise(scored(20,20)).index,100);
    assert.equal(exercise(scored(4,4),4).index,100);
    assert.equal(exercise(scored(4,4),4).early,false);
    assert.equal(exercise(scored(1,1,0)).index,5);
    assert.equal(exercise(scored(19,19,0)).index,95);
    assert.equal(exercise(scored(20,20,0)).index,100);
    assert.equal(exercise(scored(19,19,0)).early,true);
    assert.equal(exercise(scored(20,20,0)).early,false);
    const repeated=scored(1,1,0);
    repeated.recentResponses=Array.from({length:100},(_,i)=>({...repeated.recentResponses[0],attemptId:String(i)}));
    assert.equal(exercise(repeated).index,5);
    const legacy=scored(10,7,0);
    delete legacy.recentResponses;
    assert.equal(exercise(legacy).index,44);
    const recovered=scored(20,0);
    recovered.questionStats["0"].lastCorrect=true;
    assert.deepEqual(exercise(recovered).points,{coverage:60,latest:1.25,first:0});
    const unsure=scored(20,20,0);
    for (const entry of Object.values(unsure.questionStats)) {
      entry.confidence="unsure";
      entry.nextReviewAt=new Date(day(0)).toISOString();
    }
    assert.deepEqual(exercise(unsure).points,{coverage:60,latest:25,first:15});
    for(let n=0;n<=20;n++) {
      const next=exercise(scored(n,n,0));
      assert.ok(Number.isInteger(next.index) && next.index>=1 && next.index<=100);
      if(n) {
        const before=exercise(scored(n-1,n-1,0)).index;
        assert.ok(next.index>=before && next.index-before<=5);
      }
    }
    console.log("Readiness 1–100, early estimates, source contributions, small pools and account scopes passed.");
    assert.equal(weighted(undefined,scored(20,20)).sources.practice.index,100);
    assert.equal(examInsights([open],{[open.id]:prior},"year4","EKP").index,85);
    const large=Array.from({length:10},(_,i)=>catalog("a"+i,"Block 1"));
    const small={...catalog("past","Altfragen"),title:"Block 1"};
    const combined=examInsights([...large,small,pools[1],open],
      {past:prior,...Object.fromEntries(large.map(c=>[c.id,scored(20,0)]))},"year1","eMC1");
    assert.equal(combined.totals.total,220);
    assert.equal(combined.sources.practice.last.known,200);
    assert.deepEqual(combined.sources.past.last,{known:20,correct:20});
    assert.equal(combined.index,73);
    const afterFirstSet=catalogInsights(large,{[large[0].id]:scored(20,20,0)});
    assert.deepEqual(afterFirstSet.points,{coverage:6,latest:5,first:3});
    assert.equal(afterFirstSet.index,14);
    assert.equal(afterFirstSet.early,true);
    assert.ok(ekp.today.id.startsWith("altfragen_j4_ekp_"));
    const sample = Array.from({length:50},(_,n) => ({ n, seen:n<10 ? 0 : 2, correct:2, spacedCorrect:2,
      lastAnsweredAt: n>=20 && n<30 ? "2020-01-01" : "2030-01-01", lastCorrect:n<10 || n>=20,
      confidence: n===10 ? "sure" : n>=40 ? "guess" : undefined }));
    for(let run=0;run<100;run++) {
      const draw = chooseRound(sample,q=>q,"adaptive",20,Date.parse("2026-01-01"));
      assert.equal(new Set(draw).size,20);
      assert.deepEqual([0,1,2,3].map(i=>draw.filter(q=>Math.floor(q.n/10)===i).length),[8,6,4,2]);
      assert.ok(draw.includes(sample[10]));
    }
    assert.equal(chooseRound(sample,q=>q,"unseen").length,10);
    assert.equal(chooseRound(sample,q=>q,"weak").length,20);
    assert.equal(chooseRound(sample.slice(0,7),q=>q,"adaptive").length,7);
    assert.equal(chooseRound(sample,()=>undefined,"adaptive").length,20);
  }
  for (const [year, exam] of [["year1","eMC1"], ["year1","eMC2"], ["year1","eMC3"], ["year1","eMC4"], ["year2","eMC1"]]) {
    const id = examPoolId(year, exam);
    const args = { params: Promise.resolve({ id }) };
    assert.equal((await detail.GET(request(), args)).status, 401);
    assert.equal((await detail.GET(request("pending"), args)).status, 403);
    const response = await detail.GET(request("approved"), args);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /private, no-store/);
    const { assessment } = await response.json();
    const sourceRequest = new Request("https://atlas.fixture.invalid?view=round", { headers:request("approved").headers });
    const manifest = await detail.GET(sourceRequest, args);
    assert.equal(manifest.status,200);
    assert.match(manifest.headers.get("cache-control"), /private, no-store/);
    const data = await manifest.json();
    assert.deepEqual(Object.keys(data),["sources"]);
    assert.deepEqual(data.sources.flatMap(s=>s.questionIds.map(q=>s.id+":"+q)),assessment.questions.map(q=>q.id));
    const {roundCounts,chooseRound} = load("lib/training.ts");
    const fake = {};
    for (const [i,q] of assessment.questions.entries()) {
      const row = fake[q.sourceAssessmentId] ||= {questionStats:{}};
      if (i>3) row.questionStats[q.sourceQuestionId]={seen:1,lastCorrect:i!==4,confidence:i===5?"unsure":"sure"};
    }
    const counts = roundCounts(data.sources, fake);
    assert.deepEqual(counts,{random:20,adaptive:20,weak:2,unseen:4});
    for (const kind of Object.keys(counts)) {
      assert.equal(chooseRound(assessment.questions, q=>fake[q.sourceAssessmentId].questionStats[q.sourceQuestionId],kind).length,counts[kind]);
    }
    if (year === "year2") assert.equal(assessment.questions.length, 185);
    const fromFiles = (await load("lib/serverAssessments.ts").loadAssessmentFiles()).flatMap((file) =>
      file.assessment ? [file.assessment] : []);
    const sources = [...fromFiles, ...await load("lib/serverMc1Altfragen.ts").loadStudyCatalogs(null)].filter((a) => catalogMatchesExam(a, year, exam));
    assert.ok(assessment.questions.every((q) => sources.some((a) =>
      a.id === q.sourceAssessmentId && a.questions.some((item) => item.id === q.sourceQuestionId))));
    for (let count = 0; count < 50; count++) {
      const draw = fisherYatesShuffle(assessment.questions).slice(0, ROUND_SIZE);
      assert.equal(new Set(draw.map((q) => q.id)).size, 20);
    }
    const questions = createSessionQuestions(assessment.questions.slice(0, 20));
    const q = questions.find((item) => item.type === "A");
    const correct = { selected: optionKey(q.options.find((o) => o.correct)) };
    const wrong = { selected: optionKey(q.options.find((o) => !o.correct)) };
    assert.equal(questionState(q, wrong, "training", false), "answered");
    assert.equal(questionState(q, wrong, "training", true), "incorrect");
    assert.equal(questionState(q, correct, "review", true), "correct");
    assert.equal(questionState(q, correct, "exam", true), "answered");
    assert.equal(questionState(q, wrong, "exam", true), "answered");
    assert.deepEqual(updateAnswer({ [q.id]: correct }, q.id, {}), {});
    const rows = buildResultRows(questions, { [q.id]: wrong });
    const result = rows.map(toStoredQuestionResult);
    const attempt = { id, assessmentId: id, completedAt: new Date().toISOString(), score: 0, questionResults: result };
    result.find(r=>r.questionId===q.id).confidence="sure";
    const recorded = progress.recordAttempt(assessment, attempt, rows);
    assert.equal(recorded.questionHistory[q.id][0].confidence,"sure");
    assert.equal(progress.getProgress(q.sourceAssessmentId).questionStats[q.sourceQuestionId].confidence,"sure");
    const regular = {id:"practice_"+year+exam,block:"Block 1"};
    progress.saveActiveQuizSession(regular.id,{assessmentId:regular.id,mode:"training",lastOpenedAt:attempt.completedAt});
    const single = progress.recordAttempt(regular,attempt,rows,true);
    assert.equal(single.activeSession.mode,"training");
    assert.equal(single.questionHistory[q.id][0].confidence,"sure");
    const source = progress.getProgress(q.sourceAssessmentId);
    assert.equal(source.questionStats[q.sourceQuestionId].seen, 1);
    assert.equal(source.attempts.length, 0);
    assert.equal(recorded.questionHistory[q.id].length, 1);
    assert.equal(Object.keys(recorded.questionStats).length, 1);
    const saved = result.find((entry) => entry.questionId === q.id);
    const [restored] = restoreSessionQuestions(assessment.questions, [q.id], { [q.id]: saved.optionOrder });
    assert.equal(questionState(restored, saved.answer, "training", true), "incorrect");
    assert.equal(progress.mergeProgress(source, source).questionHistory[q.sourceQuestionId].length, 1);
    login("two");
    assert.equal(progress.getProgress(id).attempts.length, 0);
    assert.equal(progress.getProgress(regular.id).attempts.length,0);
    assert.equal(progress.getProgress(q.sourceAssessmentId).questionHistory, undefined);
    login("one");
  }
  const k = { id: "k", type: "KPRIM", tags: ["Selbsttest"], options:
    [true, false, true, false].map((correct, i) => ({ id: String(i), correct })) };
  const full = { kprim: { 0: true, 1: false, 2: true, 3: false } };
  const open = toggleStatement(full, "1", false);
  assert.deepEqual(open.kprim, { 0: true, 2: true, 3: false });
  assert.equal(isAnswered(k, open), false);
  assert.equal(isAnswered(k, full), true);
  assert.equal(questionState(k, toggleStatement(full, "1", true), "training", true), "partial");
  const [row] = buildResultRows([k], { k: open });
  assert.equal(reviewState(row), "open");
  assert.equal(row.points, 0.5);
  assert.equal(analyzeAssessmentResults({ learningObjectives: [] }, [row]).weaknesses.length, 0);
  console.log("Quiz, Altfragen, Jahresfilter, Freigaben, 250 Runden, Kontotrennung und Verlauf geprüft.");
  {
    const {examFocus}=load("lib/examFocus.ts");
    const {includeMc1History}=load("lib/progressStore.ts");
    const {normalizeLoadedAssessmentSummaries}=load("lib/assessmentSummary.ts");
    const {retiredSimulationExam}=load("lib/studyProgram.ts");
    const {practiceHref,practiceExamId,practiceScope}=load("lib/practicePool.ts");
    const now=Date.parse("2026-12-15T12:00:00Z");
    const sample=(id,block,count)=>({id,block,title:"Block 1",lectureCode:"KV01",questionIds:Array.from({length:count},(_,n)=>id+n)});
    const responses=(c,n,date=now)=>({questionStats:Object.fromEntries(c.questionIds.map((q,i)=>
      [q,{seen:9,lastCorrect:i>=n,lastAnsweredAt:new Date(date).toISOString()}]))});
    const c=sample("basic","Block 1",12), other=sample("other","J2 Block 1",20);
    const past=sample("altfragen_block_1_hs_v1","Altfragen",8);
    const hint=(items,progress)=>examFocus(items,progress,"year1","eMC1",now);
    assert.equal(hint([c],{}),null);
    assert.equal(hint([other],{other:responses(other,17)}),null);
    assert.equal(hint([c,c],{basic:responses(c,3)}),null);
    assert.equal(hint([c],{basic:responses(c,8,now-31*86400000)}),null);
    assert.equal(hint([{...c,questionIds:Array(20).fill("basic1")}],{basic:responses(c,9)}),null);
    const focus=hint([c,c],{basic:responses(c,5)});
    assert.equal(focus.total,12);
    assert.equal(focus.missed,5);
    assert.equal(focus.block,"block1");
    assert.equal(focus.href,practiceHref("block-readiness:block1"));
    assert.equal(hint([c],{basic:responses(c,0)}),null);
    const both=hint([c,past],{basic:responses(c,1),[past.id]:responses(past,5)});
    assert.equal(both.total,20);
    assert.equal(both.href,"/assessment/"+past.id);
    assert.equal(hint([c,past],{basic:responses(c,6),[past.id]:responses(past,0)}),null);
    assert.equal(examFocus([c],{basic:responses(c,8)},"year4","EKP",now),null);
    for(const n of [3,4]){
      const id="assessment_pruefungssimulationen_emc"+n+"_total_60_v1";
      const exam=retiredSimulationExam(id);
      assert.equal(exam,"eMC"+n);
      assert.equal(practiceScope(practiceExamId("year1",exam)).exam,exam);
      assert.deepEqual(normalizeLoadedAssessmentSummaries([{...c,id,questionCount:12}]),[]);
    }
    const id="altfragen_j2_mc1_mischserie_a",qid=id+"_a01",dest="altfragen_j2_mc1_block_3";
    const history={[id]:{assessmentId:id,attempts:[],questionStats:{[qid]:{seen:1,correct:0,wrong:1,lastCorrect:false}},
      errorTags:{},questionHistory:{[qid]:[{attemptId:"a",status:"incorrect",completedAt:new Date(now).toISOString()}]}}};
    includeMc1History(history);
    includeMc1History(history);
    assert.equal(history[dest].questionStats[qid].seen,1);
    assert.equal(history[dest].questionHistory[qid].length,1);
    assert.equal(history[dest].recentResponses.length,1);
    assert.equal(history[dest].attempts.length,0);
    assert.equal(history[id].questionHistory[qid].length,1);
    console.log("Dashboard signal, sample, dates, year, weights, retired exams and legacy progress verified.");
  }
  // Optional private fixtures are never checked into the source repository.
  if(process.argv[2] && process.argv[3]){
    const api=load("lib/serverMc1Altfragen.ts");
    const base=api.validateMc1Catalogs(JSON.parse(fs.readFileSync(process.argv[2],"utf8")));
    const release=JSON.parse(fs.readFileSync(process.argv[3],"utf8"));
    stored=base;
    for(const [family,counts] of [["year1",[47,10,33,48,20,34,19,30,43]],["mc1",[65,73,39,8]]]){
      const input=request("approved");
      const response=await list.GET(new Request(input.url+"?family="+family,{headers:input.headers}));
      assert.equal(response.status,200);
      const {normalizeLoadedAssessmentSummaries}=load("lib/assessmentSummary.ts");
      const rows=normalizeLoadedAssessmentSummaries((await response.json()).assessments);
      assert.deepEqual(rows.map(r=>r.assessment?.questionCount),counts);
    }
    const ids=api.groupMc1Catalogs(base);
    assert.deepEqual(ids.map(c=>c.questions.length),[65,73,39,8]);
    assert.equal(new Set(ids.flatMap(c=>c.questions.map(q=>q.id))).size,185);
    assert.equal(release.digest,api.mc1Digest(base));
    assert.equal((await list.POST(request("approved",release))).status,403);
    assert.equal((await list.POST(request("admin",{...release,digest:"wrong"}))).status,400);
    const bad=structuredClone(release);
    bad.firstYear[0].questions[0].structuredExplanation.wrongAnswerExplanations={};
    assert.equal((await list.POST(request("admin",bad))).status,400);
    const first=await list.POST(request("admin",release));
    assert.equal(first.status,200,await first.text());
    const retry=await list.POST(request("admin",release));
    assert.equal(retry.status,200);
    const all=await api.loadStudyCatalogs(null);
    const totals=[];
    const {explanationErrors}=load("lib/assessmentValidator.ts");
    const {createSessionQuestions}=load("lib/sessionQuestions.ts");
    for(const catalog of all){
      assert.deepEqual(explanationErrors(catalog),[]);
      assert.equal((await detail.GET(request("pending"),{params:Promise.resolve({id:catalog.id})})).status,403);
      const read=await detail.GET(request("approved"),{params:Promise.resolve({id:catalog.id})});
      assert.equal(read.status,200);
      const item=(await read.json()).assessment;
      assert.equal(item.questions.length,catalog.questions.length);
      for(const q of createSessionQuestions(item.questions)){
        const reasons=q.structuredExplanation.wrongAnswerExplanations;
        for(const o of q.options) if(!o.correct||q.type==="KPRIM") assert.ok(reasons[o.originalId]);
      }
    }
    for(const year of ["year1","year2"]) for(const exam of year==="year1"?["eMC1","eMC2","eMC3","eMC4"]:["eMC1"]) {
      const pool=await load("lib/serverExamPool.ts").loadExamPool("altfragen_mix_"+year+"_"+exam);
      const expected=all.filter(c=>catalogMatchesExam(c,year,exam)).flatMap(c=>c.questions).length;
      assert.equal(pool.questions.length,expected);
      totals.push(expected);
    }
    const original=new Map(base.flatMap(c=>c.questions.map(q=>[q.id,q])));
    for(const c of all.slice(0,4))for(const q of c.questions){
      const {structuredExplanation,...rest}=q;
      assert.deepEqual(rest,original.get(q.id));
    }
    console.log("Private release round-trip, auth, original IDs/options/keys and distractors verified",totals);
  }

}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
