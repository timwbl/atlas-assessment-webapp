// In-memory authentication and Netlify fixture. No writes to a deployed app.
require("../editorial/load.cjs");
const assert = require("node:assert/strict");
const { NextRequest } = require("next/server");
const { middleware } = require("../../middleware.ts");
const { authenticateRequest, authenticatePsychology } = require("../../lib/serverAuth.ts");
const { psychologyAction, publishedPsychology } = require("../../lib/psychology.ts");
const { catalogInsights } = require("../../lib/examInsights.ts");
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:47961";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "local-fixture";
process.env.ATLAS_EDITORIAL_FIXTURE = "local-only";
process.env.ATLAS_BILLING_MODE = "off";
delete process.env.NETLIFY;
const rows = new Map();
let revision = 0;
global.fetch = async (url, init) => {
  const route = new URL(url);
  assert.equal(route.origin, process.env.NEXT_PUBLIC_SUPABASE_URL);
  const user = init?.headers?.Authorization?.split(" ")[1];
  if (route.pathname === "/auth/v1/user")
    return Response.json({
      id: user,
      email_confirmed_at: user === "pending" ? null : "2026-10-01",
      app_metadata: { atlas_area: user === "psy" || user === "pending" ? "psychology" : null },
      user_metadata: { atlas_area: "psychology", role: "admin" },
    });
  if (route.pathname === "/rest/v1/profiles")
    return Response.json([{ id: user, role: user === "admin" ? "admin" : "student" }]);
  if (route.pathname === "/rest/v1/app_settings") return Response.json([]);
  assert.match(route.pathname, /^\/test\/atlas-psychology\//);
  const key = route.pathname;
  const prior = rows.get(key);
  if (init.method === "GET") return Response.json(prior || null);
  const { data, options } = JSON.parse(init.body);
  if ((options.onlyIfNew && prior) || (options.onlyIfMatch && prior?.etag !== options.onlyIfMatch))
    return Response.json({ modified: false });
  rows.set(key, { data, etag: String(++revision) });
  return Response.json({ modified: true });
};
const req = (user, path = "/api/assessments/full") =>
  new NextRequest("https://example.test" + path, {
    headers: user ? { Authorization: "Bearer " + user } : {},
  });
const id = "psy_test";
const set = {
  id,
  lectureCode: "Test",
  title: "Test",
  block: "Psychologie",
  questions: [
    {
      id: "psy_test_a",
      type: "A",
      stem: "Testfrage",
      options: [
        { id: "A", text: "Erste Option", correct: true },
        { id: "B", text: "Zweite Option", correct: false },
      ],
      explanation: "Testauswertung",
    },
  ],
};
async function test() {
  for (const user of ["", "psy", "admin", "student", "pending"]) {
    assert.equal(!!(await authenticatePsychology(req(user))), ["admin", "psy"].includes(user));
    assert.equal(!!(await authenticateRequest(req(user))), ["admin", "student"].includes(user));
    for (const path of [
      "/api/assessments/full",
      "/api/assessments/assessment_01",
      "/api/assessments/summaries",
    ]) {
      assert.equal(
        (await middleware(req(user, path))).status,
        ["admin", "student"].includes(user) ? 200 : 401,
      );
    }
  }
  const admin = (action, version = "", data = set) =>
    psychologyAction(true, { action, id, version, set: data });
  const student = (action) => psychologyAction(false, { action, id, set });
  for (const action of ["import", "publish", "hide", "preview"]) await assert.rejects(student(action));
  await assert.rejects(admin("import", "", { ...set, id: "assessment_test" }));
  await assert.rejects(admin("import", "", { ...set, block: "Block 1" }));
  const draft = await admin("import");
  assert.equal(draft.entries.length, 1);
  assert.deepEqual((await student("list")).catalog, []);
  assert.equal((await admin("preview")).assessment.id, id);
  await assert.rejects(student("open"));
  await assert.rejects(admin("publish"));
  const pub = await admin("publish", draft.version);
  const { catalog } = await student("list");
  assert.equal(catalog.length, 1);
  assert.equal(catalogInsights(catalog, {}).totals.total, 1);
  assert.equal((await student("open")).assessment.title, "Test");
  assert.equal((await publishedPsychology(id)).id, id);
  assert.equal(await publishedPsychology("assessment_med"), null);
  const updated = await admin("import", pub.version, { ...set, title: "Neu" });
  assert.equal((await student("open")).assessment.title, "Test");
  await admin("hide", updated.version);
  assert.equal(await publishedPsychology(id), null);
  await assert.rejects(student("open"));
  // Seed a pre-hierarchy 6.6.1 draft directly in the ephemeral fixture.
  const { digest } = require("../../lib/editorial/storage.ts");
  const oldId = "psy_hs26_diag_irt2";
  const old = { ...set, id: oldId, lectureCode: "IRT2", questions: [{...set.questions[0], id: oldId + "_q01"}] };
  const key = digest(old);
  const oldIndex = rows.get("/test/atlas-psychology/index");
  const oldSummary = { ...old, questions: undefined, questionIds: [old.questions[0].id], questionCount: 1, tags: [] };
  oldIndex.data[oldId] = { draft: { key, summary: oldSummary }};
  rows.set("/test/atlas-psychology/" + encodeURIComponent("revision/" + key), { data: old, etag: "prior" });
  const before = await admin("list");
  const restored = before.entries.find(e => e.summary.id === oldId);
  assert.equal(restored.summary.psychology.areaId, "irt");
  assert.equal(restored.summary.psychology.term, "HS2026");
  assert.equal(restored.live, false);
  assert.equal(await publishedPsychology(oldId), null);
  const draftPreview = (await psychologyAction(true, {action:"preview", id:oldId})).assessment;
  assert.deepEqual(draftPreview.psychology, restored.summary.psychology);
  assert.equal(draftPreview.contentVersion, key);
  await psychologyAction(true, {action:"publish", version:before.version, id:oldId});
  assert.deepEqual(await publishedPsychology(oldId, key), draftPreview);
  assert.equal(digest(old), key);
  assert.equal(old.psychology, undefined);
  console.log(
    "Access, direct links, independent drafts, revision checks, publication, Readiness and withdrawal passed",
  );
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
