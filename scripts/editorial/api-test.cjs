// Run only against scripts/editorial/local.cjs and the isolated Next fixture.
require("./load.cjs");
const assert = require("node:assert/strict");
const { identity } = require("../../lib/editorial/model");
const { digest } = require("../../lib/editorial/storage");
const { fixtureId: id, example } = require("./fixtures.cjs");
const host = "http://127.0.0.1:47960",
  db = "http://127.0.0.1:47961";
const self = "altfragen_j4_ekp_selbsttest",
  protectedIds = ["altfragen_j4_ekp_altpruefungen", "altfragen_j2_mc1_block_1", "altfragen_block_1_hs_v1"];
const key = identity(id, "test-1");
const auth = (role) => (role ? { Authorization: "Bearer fixture-" + role } : {});
let count = 0,
  cookie = "",
  cookie2 = "";
async function login() {
  const r = await fetch(host + "/api/admin/access", { method: "POST", headers: auth("admin") });
  assert.equal(r.status, 200);
  return r.headers.get("set-cookie").split(";")[0];
}
async function api(data, status = 200, role = "admin", session = cookie) {
  const res = await fetch(host + "/api/admin/editorial", {
    method: "POST",
    body: JSON.stringify(data),
    headers: { cookie: session, ...auth(role), "content-type": "application/json" },
  });
  const v = await res.json();
  assert.match(res.headers.get("cache-control"), /no-store/);
  assert.equal(
    res.status,
    status,
    JSON.stringify([data.op, data.field, data.action, v.error, res.status, status]),
  );
  count++;
  return v;
}
async function read(id, role = "user", status = 200, version = "", pdf = false) {
  const res = await fetch(host + "/api/assessments/" + id + (pdf ? "/export/solutions-pdf" : ""), {
    headers: { ...auth(role), "x-atlas-version": version },
  });
  assert.equal(res.status, status, [role, id, status, res.status].join(" "));
  count++;
  if (status === 200) {
    assert.match(res.headers.get("cache-control"), /no-store/);
    if (pdf) {
      const bytes = Buffer.from(await res.arrayBuffer());
      assert.equal(bytes.toString("ascii", 0, 4), "%PDF");
      return bytes.length;
    }
    return (await res.json()).assessment;
  }
}
const detail = (k = key, session = cookie) => api({ op: "detail", key: k }, 200, "admin", session);
const write = (d, op, extra = {}, status = 200) =>
  api(
    {
      key: d.row.key,
      op,
      reason: "Test · Beleg geprüft",
      version: d.row.version,
      revision: d.state.revision,
      ...extra,
    },
    status,
  );
const evidence = {
  "test-1": {
    source: "Testskript · Folie 4",
    date: "2026-12-24",
    anki: "KV16 · 24.12.",
    comparison: "Unterschiedliche Rechenwege",
  },
};
async function test() {
  assert.ok((await fetch(db + "/reset", { method: "POST" })).ok);
  cookie = await login();
  cookie2 = await login();
  await api({ op: "overview" }, 401, "admin", "");
  const previous = { id: "transition", expected: "2026-12-01T00:00:00.123456+00:00", status: "approved" };
  const decide = { op: "operations", task: "decide", params: { ...previous, legacy: true } };
  const lookup = { op: "operations", task: "decisions", params: { id: previous.id } };
  assert.deepEqual(await api(lookup), { legacy: true });
  await api(decide, 401, "admin", "");
  await api(decide, 403, "user");
  await api({ ...decide, params: previous }, 409);
  await api({ ...decide, params: { ...decide.params, status: "invalid" } }, 409);
  await api({ ...decide, params: { ...decide.params, id: "restricted" } }, 503);
  assert.deepEqual(await api(decide), { updated: true, legacy: true });
  await api(decide, 409);
  assert.ok(Array.isArray(await api({ ...lookup, params: { id: "request-2" } })));
  for (const role of ["", "user", "plus", "approved"]) {
    for (const op of ["list", "export", "detail", "save", "rules"]) await api({ op, key }, 403, role);
  }
  for (const who of ["", "user", "plus", "approved", "admin"]) {
    await read(self, who, who ? 200 : 401);
    for (const target of protectedIds)
      await read(target, who, !who ? 401 : ["approved", "admin"].includes(who) ? 200 : 403);
    await read(protectedIds[0], who, !who ? 401 : ["approved", "admin"].includes(who) ? 200 : 403, "", true);
  }
  console.log("Zugriff auf Suche, Listen, Exporte, EKP und Originale für fünf Rollen geprüft.");
  const baseFile = require("node:fs")
    .readdirSync("public/assessments")
    .find((f) => f.endsWith(".json"));
  const raw = await fetch(host + "/assessments/" + encodeURIComponent(baseFile));
  assert.equal(raw.status, 404);
  assert.match(raw.headers.get("cache-control"), /no-store/);
  const all = await api({ op: "overview", refresh: true });
  assert.equal(all.data.total, 5200);
  assert.equal(all.data.reports, 6);
  assert.equal(all.data.reported, 5);
  assert.equal(all.data.pending, 1);
  const open = await api({ op: "list", filters: { view: "open" }, all: true });
  assert.equal(open.total, all.data.open);
  assert.equal(new Set(open.matched).size, open.total);
  const p401 = await api({ op: "list", filters: { view: "open" }, page: 16 });
  assert.equal(p401.rows[0].key, open.matched[400]);
  assert.equal((await api({ op: "list", page: 999999 })).rows.at(-1).key, open.matched.at(-1));
  for (const year of ["", "J1", "J2", "J4"]) {
    const { data, urgent, reports, pending, checked, backlog } = await api({
      op: "overview",
      filters: { year },
    });
    for (const view of [
      "all",
      "open",
      "urgent",
      "checked",
      "reports",
      "pending",
      "backlog",
      "j2",
      "solution",
    ]) {
      const filters = { view, year };
      const list = await api({ op: "list", filters, all: true });
      const file = await api({ op: "export", filters });
      assert.equal(list.total, file.total);
      assert.equal(file.csv.split("\r\n").length, list.total + 1);
      assert.equal(list.total, new Set(list.matched).size);
      if (view === "checked") assert.equal(list.total, checked);
      if (view === "backlog") assert.equal(list.total, backlog);
      if (view === "urgent") assert.equal(list.total, urgent);
      if (view === "reports") assert.equal(list.reports, reports);
      if (view === "pending") assert.equal(list.total, pending);
      if (view === "open")
        assert.equal(list.total, year ? data.years.find((x) => x.year === year).open : data.open);
    }
  }
  const ekpKey = identity(self, "test-26");
  const jump = await api({ op: "list", filters: { view: "all", id: self, sort: "index" }, target: ekpKey });
  assert.equal(jump.page, 1);
  assert.equal(jump.rows[0].q, "test-26");
  assert.equal(jump.rows[0].block, "");
  assert.ok((await api({ op: "list", target: "unknown" })).error);
  await api({ op: "detail", key: "unknown" }, 404);
  for (const year of ["J1", "J2"]) {
    const b = await api({ op: "list", filters: { view: "all", scope: year + " · Block 1" } });
    assert.ok(b.total > 0 && b.rows.every((r) => r.year === year));
  }
  assert.deepEqual(open.facets.year, ["J1", "J2", "J4"]);
  assert.ok(!open.facets.objectives);
  const extended = await api({ op: "facets" });
  assert.ok(extended.facets.objectives.length);
  console.log(
    "Zähler, Filter und CSV in 36 Kombinationen, Treffer 401 und letzter, J1/J2, EKP Nr. 26 und unbekanntes Ziel geprüft.",
    all.data.total,
    open.total,
  );
  let d = await detail();
  assert.equal(d.reports.length, 2);
  assert.equal(d.row.count, 2);
  assert.equal(d.stats.n, 50);
  const original = await read(id);
  assert.equal(original.contentVersion, d.row.version);
  await write(d, "review", { action: "note" });
  await write(d, "review", { action: "mark" }, 409);
  d = await detail(key, cookie2);
  assert.equal(d.review.action, "note");
  assert.deepEqual(await read(id), original);
  const fixed = { action: "fixed", reports: d.reports.map((r) => r.id), stamp: d.reportStamp };
  await write(d, "resolve", fixed, 400);
  const broken = structuredClone(d.assessment);
  broken.questions[0].options[0].correct = true;
  await write(d, "save", { draft: broken, evidence });
  d = await detail();
  assert.ok(d.errors.length);
  await write(d, "publish", {}, 422);
  assert.deepEqual(await read(id), original);
  await read(id, "admin", 404, d.state.draft);
  const changed = structuredClone(d.assessment);
  changed.questions[0].structuredExplanation.correctReasoning += " Der Zeitbezug bleibt gleich.";
  changed.questions[0].structuredExplanation.sourceNote = "Privater Testbeleg";
  await write(d, "save", { draft: changed, evidence });
  d = await detail();
  assert.equal(d.errors.length, 0, d.errors.join(" "));
  assert.equal(d.row.pending, true);
  assert.equal(d.row.count, 2);
  assert.deepEqual(await read(id), original);
  const published = await write(d, "publish");
  const current = await read(id);
  assert.equal(current.contentVersion, published.version);
  assert.notEqual(current.contentVersion, original.contentVersion);
  assert.equal(current.questions[0].structuredExplanation.sourceNote, undefined);
  assert.equal(
    current.questions[0].structuredExplanation.correctReasoning,
    changed.questions[0].structuredExplanation.correctReasoning,
  );
  assert.deepEqual(await read(id, "user", 200, original.contentVersion), original);
  assert.ok((await read(id, "user", 200, original.contentVersion, true)) > 100);
  const review = await fetch(host + "/api/assessments/" + id + "/export/review-pdf", {
    method: "POST",
    headers: {
      ...auth("user"),
      "x-atlas-version": original.contentVersion,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      attempt: {
        id: "demo",
        assessmentId: id,
        completedAt: new Date().toISOString(),
        answers: { "test-1": { selected: "C" } },
        mode: "exam",
        score: 1,
        total: 1,
      },
    }),
  });
  assert.equal(review.status, 200);
  assert.match(review.headers.get("cache-control"), /no-store/);
  assert.equal(Buffer.from(await review.arrayBuffer()).toString("ascii", 0, 4), "%PDF");
  const mix = async (version, status = 200) => {
    const r = await fetch(host + "/api/assessments/block-readiness%3Aj2-block1", {
      method: "POST",
      body: JSON.stringify([id + "::test-1"]),
      headers: { ...auth("user"), "x-atlas-sources": encodeURIComponent(JSON.stringify({ [id]: version })) },
    });
    assert.equal(r.status, status);
    assert.match(r.headers.get("cache-control"), /no-store/);
    if (r.ok) return (await r.json()).assessment.questions[0];
  };
  const old = await mix(original.contentVersion);
  assert.equal(old.sourceAssessmentId, id);
  assert.equal(old.sourceVersion, original.contentVersion);
  assert.equal(
    old.structuredExplanation.correctReasoning,
    original.questions[0].structuredExplanation.correctReasoning,
  );
  await mix("0".repeat(32), 409);
  const savedProof = (await detail()).state.history[0].proof;
  assert.ok(savedProof);
  assert.deepEqual((await api({ op: "proof", key, from: savedProof })).evidence, evidence);
  await api({ op: "proof", key, from: savedProof }, 403, "user");
  assert.equal((await detail()).state.evidence, undefined);
  console.log("Mischrunde, frühere PDF-Auswertung, gesperrter Direktpfad und getrennte Nachweise geprüft.");
  assert.equal(current.questions[1].contentVersion, original.questions[1].contentVersion);
  d = await detail();
  await write(d, "resolve", { ...fixed, stamp: "veraltet" }, 409);
  await write(d, "resolve", fixed);
  d = await detail();
  assert.equal(d.row.count, 0);
  assert.equal(d.state.original, original.contentVersion);
  await write(d, "restore", { from: d.state.original });
  assert.deepEqual(await read(id), original);
  assert.deepEqual(await read(id, "user", 200, published.version), current);
  d = await detail();
  await write(d, "pause");
  assert.equal((await read(id)).questions.length, 7);
  const summaries = await (await fetch(host + "/api/assessments/summaries")).json();
  assert.equal(summaries.assessments.find((r) => r.assessment?.id === id).assessment.questionCount, 7);
  await write(await detail(), "resume");
  await write(await detail(), "archive");
  await read(id, "user", 404);
  await write(await detail(), "activate");
  assert.deepEqual(await read(id), original);
  console.log(
    "Zwei Sitzungen, Konflikt, ungültige und gültige Freigabe, PDF, Wiederherstellung, Pause und Archiv belegt.",
  );
  for (const cat of [...protectedIds, self]) {
    const item = identity(cat, "test-1"),
      first = await detail(item);
    const draft = structuredClone(first.assessment);
    draft.questions[0].trap += " Weitere Begründung im Test.";
    await write(first, "save", { draft, evidence });
    const saved = await detail(item);
    assert.deepEqual(saved.errors, [], cat + " " + saved.errors.join(" "));
    await write(saved, "publish");
    const seen = await read(cat, cat === self ? "user" : "approved");
    assert.equal(seen.questions[0].trap, draft.questions[0].trap);
    const delivered = await detail(item);
    await write(delivered, "restore", { from: delivered.state.original });
    assert.equal((await read(cat, "approved")).questions[0].trap, first.assessment.questions[0].trap);
  }
  console.log("Auslieferung und Wiederherstellung für beide EKP-Kataloge und J1/J2-Originale bestanden.");
  const scope = "block/j2-block1";
  async function rule(scope, field, value) {
    const { ruleRevision: revision } = await api({ op: "rules" });
    const cmd = { scope, field, value, revision, reason: "Test · Wirkung" };
    const p = await api({ op: "rulePreview", ...cmd });
    const result = await api({ op: "ruleSave", ...cmd, stamp: p.token });
    assert.equal(p.count, result.count);
    const confirmed = await api({ op: "rules" }, 200, "admin", cookie2);
    assert.equal(confirmed.rules[scope]?.[field], value ?? undefined);
    return result;
  }
  await rule("question/" + key, "shuffle", true);
  const impact = await rule(scope, "shuffle", false);
  assert.ok(impact.exceptions >= 1);
  assert.ok(impact.count > 1);
  const newRound = await read(id);
  assert.equal(newRound.questions[0].shuffleOptions, true);
  assert.equal(newRound.questions[1].shuffleOptions, false);
  assert.equal((await read(protectedIds[2], "admin")).quiz.shuffle, true);
  await rule(scope, "shuffle", null);
  await rule("question/" + key, "shuffle", null);
  for (const [field, value] of Object.entries({
    limit: 4,
    order: "zufällig",
    mode: "exam",
    feedback: "Abgabe",
    threshold: 35,
    weight: 3,
    minCases: 50,
    profile: "Originaltreue",
  })) {
    const result = await rule("set/" + id, field, value);
    assert.ok(result.count);
    if (["limit", "order", "mode", "feedback"].includes(field))
      assert.equal((await read(id)).quiz[field], value);
    await rule("set/" + id, field, null);
  }
  const real = (await api({ op: "coverage", filters: { view: "all" } })).data.sets.find(
    (s) => s.kind === "Übung" && s.size === 20,
  );
  const template = real.template === "Klassisch 15/5" ? "J2 12/8" : "Klassisch 15/5";
  await rule("set/" + real.id, "template", template);
  assert.equal(
    (await api({ op: "coverage", filters: { view: "all" } })).data.sets.find((s) => s.id === real.id).template,
    template,
  );
  await rule("set/" + real.id, "template", null);
  assert.deepEqual(await read(id), original);
  await api({ op: "rulePreview", scope, field: "limit", value: 199 }, 400);
  await api({ op: "rulePreview", scope: "set/" + self, field: "limit", value: 4 }, 400);
  await api({ op: "rulePreview", scope: "set/" + id, field: "template", value: "J2 12/8" }, 400);
  const batch = {
    op: "batch",
    keys: [open.matched[0], open.matched[400]],
    action: "mark",
    reason: "Test · einmal vormerken",
  };
  const prior = await api(batch);
  assert.equal(prior.changes.length, 2);
  assert.equal((await api({ ...batch, stamp: prior.stamp })).saved.length, 2);
  await api({ ...batch, stamp: prior.stamp }, 409);
  console.log(
    "Zehn Regeln gespeichert, in zweiter Sitzung geladen, Geltungsbereich, Ausnahme und Rücksetzen sowie seitenübergreifende Stapelaktion geprüft.",
  );
  const add = example("test-neue-uebung", 1);
  const created = await api({ op: "create", draft: add, reason: "Zusätzliche Testserie" });
  await api({ op: "create", draft: add, reason: "Kopie" }, 409);
  await read(add.id, "user", 404);
  const added = await detail(created.key);
  assert.ok(added.errors.some((x) => x.includes("Nachweis")));
  await write(added, "publish", {}, 422);
  await write(added, "save", { draft: added.draft, evidence });
  const currentAdd = await detail(created.key);
  await write(currentAdd, "schedule", { start: "2024-01-01", end: "2024-02-01" }, 400);
  const publishedAdd = await write(currentAdd, "publish");
  assert.equal((await read(add.id)).contentVersion, publishedAdd.version);
  const legacyKey = add.id + ":test-1";
  const [known, unknown] = await api({ op: "legacy", keys: [legacyKey, "ungültig"] });
  assert.equal(known.row.key, created.key);
  assert.equal(unknown.row, undefined);
  const transfer = { action: "import", status: "reviewed", flags: [], legacy: new Date().toISOString() };
  await write(await detail(created.key), "review", transfer);
  await write(await detail(created.key), "review", transfer, 409);
  assert.equal((await api({ op: "legacy", keys: [legacyKey] }))[0].review.legacy, transfer.legacy);
  const report = async (sourceVersion, role = "user", set = id, optionId = "C") =>
    fetch(host + "/api/question-reports", {
      method: "POST",
      headers: auth(role),
      body: JSON.stringify({
        assessmentId: set,
        questionId: "test-1",
        reason: "Unklare Formulierung",
        note: "Testmeldung",
        sourceVersion,
        optionId,
      }),
    });
  assert.equal((await report(published.version, "user", protectedIds[0])).status, 403);
  assert.equal((await report(published.version, "user", id, "Z")).status, 409);
  assert.equal((await report(published.version)).status, 200);
  assert.equal((await report(published.version)).status, 200);
  const afterUpdate = await api({ op: "detail", key, refresh: true });
  assert.equal(afterUpdate.row.count, 1);
  assert.equal(afterUpdate.reports[0].version, current.questions[0].contentVersion);
  assert.equal(afterUpdate.reports[0].optionId, "C");
  console.log(
    "Neuanlage, Vorschau, fehlende Nachweise, lokale Alt-Reviews und Versionsbezug wiederholter Meldungen geprüft.",
  );
  console.log(count, "Antworten mit Status und Cachekontrolle geprüft.");
}
test().catch((e) => {
  console.error(e.message.slice(0, 900), e.stack.split("\n").slice(-5).join("\n"));
  process.exitCode = 1;
});
