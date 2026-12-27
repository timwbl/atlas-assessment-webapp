// Run the actual route and server functions against in-memory fixtures only.
const fs = require("node:fs");
const ts = require("typescript");

function loadModule(path, mocks) {
  const source = fs.readFileSync(path, "utf8");
  const result = ts.transpileModule(source, {
    fileName: path, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  });
  if (result.diagnostics?.length) throw new Error(ts.formatDiagnostics(result.diagnostics, {
    getCanonicalFileName: name => name, getCurrentDirectory: process.cwd, getNewLine: () => "\n"
  }));
  function isolatedRequire(name) {
    if (!Object.hasOwn(mocks, name)) throw new Error("Unexpected dependency: " + name);
    return mocks[name];
  }
  const output = {};
  new Function("require", "exports", "process", result.outputText)(
    isolatedRequire, output, { env: { SUPABASE_SECRET_KEY: "mock-key" } }
  );
  return output;
}

async function run(loadModule) {
  let checks = 0;
  function check(value, label) {
    if (!value) throw new Error("Profile preview: " + label);
    checks++;
  }
  const adminId = "11111111-1111-4111-a111-111111111111";
  const personId = "22222222-2222-4222-a222-222222222222";
  const admin = { user: { id: adminId }, profile: { id: adminId, role: "admin" }, token: "TEST-SECRET" };
  const person = {
    id: personId, displayName: "Test Person", email: "TEST-PRIVATE", role: "student",
    closeCircle: false, freePlus: false, supporter: true, semesterOrders: [], altfragenStatus: "approved",
    learning: { catalogs: 1, lastSyncAt: null, recent: ["TEST-PRIVATE"] }
  };
  const catalog = { id: "demo", block: "Block 1", lectureCode: "KV1", title: "Demo",
    questionIds: ["TEST-QUESTION", "other"], questionCount: 2 };
  const rows = [{ assessment_id: "demo", stats: {
    "TEST-QUESTION": { seen: 1, lastCorrect: false, markedForReview: true },
    "TEST-ARCHIVED": { seen: 1, lastCorrect: false, markedForReview: true }
  }, recent: [], opened: "2026-01-01T01:00:00Z" }];
  const events = [], deleted = [], audit = [];
  let actor = admin, target = person, auditOK = true, paidMode = false, metadataId = personId;
  const now = Date.now();
  const aged = "opens/" + (now - 31 * 86400000) + "-old";
  const store = {
    async setJSON(key, record, options) {
      check(options.onlyIfNew && key.startsWith("opens/" + record.openedAt + "-"), "append-only key");
      if (auditOK) audit.push(record);
      events.push("log");
      return { modified: auditOK };
    },
    async list() { return { blobs: [{ key: aged }, { key: "opens/" + now + "-fresh" }, { key: "other" }] }; },
    async delete(key) { deleted.push(key); }
  };
  const serverAuth = {
    authenticateRequest: async () => actor,
    supabaseConfig: () => ({ url: "https://example.invalid" }),
    async supabaseServerRestRequest(path, token, init) {
      check(token === admin.token, "read with admin identity");
      if (path === "rpc/atlas_admin_person") {
        check(events.at(-1) === "log" && JSON.parse(init.body).person_id === personId, "audit precedes read");
        events.push("profile");
        return target;
      }
      check(!init && path.startsWith("user_progress?") && path.includes("user_id=eq." + personId), "read one profile");
      check(!/questionHistory|attempts|journal|answers|select=\*/i.test(path), "minimal progress projection");
      events.push("progress");
      return rows;
    }
  };
  const contract = loadModule("lib/profilePreview.ts", {});
  const overview = loadModule("lib/readinessPreview.ts", {
    "./examInsights": {}, "./readinessScore": {}, "./supabaseClient": {}
  });
  let semester = "hs", springReads = 0;
  const source = { index: 5, total: 2, seen: 1, private: "TEST-PRIVATE" };
  const server = loadModule("lib/serverProfilePreview.ts", {
    "server-only": {}, "node:crypto": { randomUUID: () => "test-" + events.length },
    "@netlify/blobs": { getStore: opts => {
      check(opts.region === "eu-central-1" && opts.consistency === "strong", "audit region and consistency");
      return store;
    } },
    "@supabase/supabase-js": { createClient: (url, key, opts) => {
      check(key === "mock-key" && !opts.auth.persistSession && !opts.auth.autoRefreshToken, "no target session");
      return { auth: { admin: { getUserById: async id => {
        check(id === personId, "metadata target");
        events.push("metadata");
        return { data: { user: { id: metadataId, user_metadata: {
          atlas_study_settings: { studyYear: "year2", semester }, private: "TEST-PRIVATE"
        } } } };
      } } } };
    } },
    "./assessmentSummary": { summarizeAssessment: c => c },
    "./brandAssets": loadModule("lib/brandAssets.ts", {}),
    "./currentQuestionStats": loadModule("lib/currentQuestionStats.ts", {}),
    "./ekpAltfragen": { EKP_CATALOGS: [] },
    "./examInsights": { examInsights: () => ({ ...source, totals: source, self: source, split: false,
      sources: { past: source, practice: source }, points: { first: 0, latest: 0, coverage: 5 }, options: ["TEST-PRIVATE"] }) },
    "./examSemester": { profileExams: () => [semester === "fs" ? "eMC2" : "eMC1"], profileTerm: () => ({ id: "year2-" + semester, year: "year2", semester }) },
    "./heartProfile": { isHeartProfile: () => false },
    "./mc1Altfragen": { isLegacyMc1Series: () => false, isYearOneCatalog: () => false },
    "./profilePreview": contract, "./readinessPreview": overview,
    "./semesterBilling": { academicSemester: () => ({ acceptedIds: ["current"] }), plusActive: () => paidMode },
    "./serverAssessments": { loadAssessmentSummaries: async () => [{ assessment: catalog }] },
    "./serverAuth": serverAuth, "./serverEkpAltfragen": {},
    "./serverManagedAltfragen": { loadManagedCatalogs: async () => { springReads++; return []; } },
    "./serverMc1Altfragen": { loadStudyCatalogs: async () => [{ id: "past", block: "Altfragen" }] },
    "./studyProgram": {
      examLabel: x => x, isAltfragenValue: x => x === "Altfragen", isThreeDContent: () => false,
      matchesStudyProfile: c => c.id === "demo", normalizeStudySettings: s => s, retiredSimulationExam: () => false
    }
  });
  const route = loadModule("app/api/admin/profile-preview/route.ts", {
    "next/server": { NextResponse: { json: (body, { status = 200, headers }) => ({ body, status, headers }) } },
    "@/lib/serverAuth": serverAuth, "@/lib/serverProfilePreview": server
  });
  async function call(status, body = { personId }, site = "same-origin", type = "application/json") {
    const result = await route.POST({
      headers: { get: k => ({ "content-type": type, "sec-fetch-site": site })[k] },
      json: async () => body
    });
    check(result.status === status, "expected HTTP " + status + ", got " + result.status);
    check(result.headers["Cache-Control"].includes("no-store") &&
      result.headers["Netlify-CDN-Cache-Control"] === "no-store", "no cache");
    check(!JSON.stringify(result).includes("TEST-"), "no account secrets or question data");
    return result.body;
  }
  actor = null;
  await call(401);
  actor = { ...admin, profile: { ...admin.profile, role: "student" } };
  await call(403);
  check(await server.openProfilePreview(actor, personId) === null, "defence in depth");
  actor = { ...admin, profile: { ...admin.profile, id: personId } };
  await call(403);
  actor = admin;
  await call(400, null);
  await call(400, { personId: adminId });
  await call(400, { personId: "malformed" });
  await call(400, { personId, role: "admin" });
  await call(400, { personId }, "cross-site");
  await call(400, { personId }, "same-origin", "text/plain");
  check(!events.length, "reject invalid requests before reads");
  auditOK = false;
  await call(503);
  check(events.join() === "log", "no access when log fails");
  auditOK = true;
  target = { ...person, role: "admin" };
  await call(404);
  target = { ...person, id: adminId };
  await call(404);
  target = null;
  await call(404);
  check(!events.includes("metadata") && !events.includes("progress"), "no secondary reads for rejected targets");
  target = person;
  const snapshot = await call(200);
  check(snapshot.targetId === personId && snapshot.expiresAt - snapshot.openedAt === 900000, "identity and lifetime");
  check(snapshot.learning.wrong === 1 && snapshot.learning.marked === 1 && snapshot.learning.active === 1 &&
    snapshot.learning.recent[0].seen === 1 && snapshot.learning.exams[0].data.totals.seen === 1, "current aggregate");
  check(snapshot.variant === "standard" && snapshot.pastAccess, "normal access");
  check(deleted.length > 0 && deleted.every(key => key === aged), "30-day retention");
  check(audit.length === 4 && audit.every(x => x.actorId === adminId && x.targetId === personId &&
    Object.keys(x).length === 3 && x.openedAt >= now), "minimal audit");
  semester = "fs";
  check((await call(200)).learning.exams[0].name === "eMC2" && springReads === 1, "empty spring catalogue");
  paidMode = true;
  check(!(await call(200)).pastAccess, "free tier");
  check(springReads === 1, "no protected spring read without access");
  semester = "hs";
  target = { ...person, semesterOrders: [{ status: "paid", semester: "current" }] };
  check((await call(200)).variant === "plus", "paid tier");
  target = { ...person, freePlus: true, altfragenStatus: "denied" };
  const free = await call(200);
  check(!free.pastAccess && free.variant === "plus", "independent archive access");
  target = { ...person, closeCircle: true };
  check((await call(200)).variant === "circle", "close circle");
  target = { ...person, learning: { catalogs: 2 } };
  await call(503);
  metadataId = adminId;
  const missing = await call(200);
  check(missing.settings === null && missing.learning === null, "metadata mismatch");
  const remaining = contract.previewRemaining;
  check(remaining(900000, 0, 0) === 900000 && remaining(900000, 899999, 0) === 1 &&
    remaining(900000, 900000, 0) === 0 && remaining(900000, -50000, 900001) === 0, "expiry and clock rollback");
  return checks;
}

run(loadModule).then(checks => console.log("Profile preview passed", checks, "checks")).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
