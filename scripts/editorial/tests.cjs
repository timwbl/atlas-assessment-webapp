require("./load.cjs");
const assert = require("node:assert/strict");
const { database, admin, id } = require("../activity/db.cjs");
const { example, progress, fixtureId } = require("./fixtures.cjs");
const { operations } = require("./operations.cjs");
const { validateAssessment } = require("../../lib/assessmentValidator");
const { createSessionQuestions, restoreSessionQuestions } = require("../../lib/sessionQuestions");
const { evaluateQuestion, stableAnswer, optionKey } = require("../../lib/score");
const { liveKey } = require("../../lib/editorial/storage");
const { checkSet } = require("../../lib/editorial/validation");
const { analyzeAssessmentQuality } = require("../../lib/questionQuality");
const { readFileSync } = require("node:fs");
function checkEkpPractice() {
  const { EKP_PRACTICE_ID, ekpCatalog, isEkpSelfTest } = require("../../lib/ekpAltfragen");
  const { family, study, effective } = require("../../lib/editorial/model");
  const a = { ...example(EKP_PRACTICE_ID, 24, "Übungsfrage"), block: "EKP", lectureCode: "EKP" };
  assert.equal(ekpCatalog(a.id), undefined);
  assert.equal(isEkpSelfTest(a.id), false);
  assert.equal(family(a.id), "Übung");
  assert.deepEqual(study(a), { year: "J4", term: "EKP", exam: "EKP", block: "", scope: "EKP" });
  const { limit, order, template } = effective({}, a).values;
  assert.deepEqual([limit, order, template], [20, "zufällig", "Sonderserie"]);
  assert.equal(effective({ ["set/" + a.id]: { limit: 12 } }, a).values.limit, 12);
  assert.deepEqual(checkSet(a).errors, []);
  assert.ok(checkSet(a, a, {}, true, true).errors.some((m) => m.includes("Interner Nachweis")));
  assert.ok(checkSet({ ...a, block: "J2 Block 1" }, a).errors.some((m) => m.includes("EKP")));
  for (const tag of ["Selbsttest", "Altfrage"]) {
    const b = structuredClone(a);
    b.questions[0].tags.push(tag);
    assert.ok(checkSet(b, a).errors.some((m) => m.includes("Kennzeichnung")));
  }
}
function checkMc1Provenance() {
  const { mc1ImportEvidence } = require("../../lib/editorial/validation");
  const a = example("altfragen_j2_mc1_block_1", 2, "Altfrage");
  Object.assign(a.questions[0], { id: a.id + "_h01", sourceQuestionId: "H01" });
  Object.assign(a.questions[1], { id: "altfragen_j2_mc1_mischserie_a_a03", sourceQuestionId: "A03" });
  assert.deepEqual(checkSet(a).errors, []);
  const blocked = (b, base = a, first = false) =>
    assert.ok(checkSet(b, base, {}, false, first).errors.some((m) => m.includes("Mischrunde")));
  blocked(a, a, true);
  blocked(a, { ...a, questions: [] });
  for (const patch of [{ sourceQuestionId: "H02" }, { sourceQuestionId: undefined },
    { sourceAssessmentId: a.id }, { sourceVersion: "v1" }, { stem: "Anderer Stamm?" }]) {
    const b = structuredClone(a);
    Object.assign(b.questions[0], patch);
    blocked(b);
  }
  const wrong = { ...a, id: "altfragen_j2_mc1_block_2" };
  blocked(wrong, wrong);
  const extra = { ...a.questions[0], id: "new", sourceQuestionId: undefined };
  const next = { ...a, questions: [...a.questions, extra] };
  const proof = { source: "S. 1", date: "2026-01-01" };
  const entries = mc1ImportEvidence(a, next, { new: proof, [a.questions[0].id]: proof, unknown: proof });
  assert.deepEqual(Object.keys(entries), ["new"]);
  assert.ok(checkSet(next, a, {}, true).errors.some(m => m.includes("Nachweis")));
  assert.deepEqual(checkSet(next, a, entries, true).errors, []);
  assert.equal(mc1ImportEvidence(a, next, { new: { ...proof, date: "invalid" } }).new, undefined);
}
async function run() {
  checkMc1Provenance();
  checkEkpPractice();
  for (const a of [
    example(),
    example("altfragen_j4_ekp_selbsttest", 6, "Selbsttest"),
    example("altfragen_j4_ekp_altpruefungen", 6, "Altfrage"),
    example("altfragen_j2_mc1_block_1", 6, "Altfrage"),
  ]) {
    const k = a.questions[1];
    const score = (vals) =>
      evaluateQuestion(k, { kprim: Object.fromEntries(k.options.map((o, i) => [o.id, vals[i]])) }).points;
    assert.deepEqual(
      [
        [true, true, false, false],
        [true, true, true, false],
        [true, true, true, true],
      ].map(score),
      [1, 0.5, 0],
    );
    k.options.forEach((o) => (o.correct = false));
    const valid = validateAssessment(a);
    assert.ok(valid.ok);
    assert.ok(valid.warnings.some((x) => x.includes("4 falsche")));
    assert.ok(analyzeAssessmentQuality(a).questions[1].flags.includes("all_false_kprim"));
    assert.equal(score([false, false, false, false]), 1);
    assert.equal(checkSet(a).errors.length, 0);
    for (const adapt of [
      (v) => (v.options[0].correct = "false"),
      (v) => (v.type = "foo"),
      (v) => (v.options[2].id = v.options[1].id),
      (v) => (v.structuredExplanation.references[0].url = "invalid"),
      (v) => (v.images = [{ src: "/img.png", alt: "" }]),
    ]) {
      const b = structuredClone(a);
      adapt(b.questions[0]);
      assert.equal(validateAssessment(b).ok, false);
    }
    a.questions[0].images = [
      {
        src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==",
        alt: "Testbild",
        caption: "A",
      },
    ];
    const parsed = validateAssessment(JSON.parse(JSON.stringify(a)));
    assert.ok(parsed.ok, parsed.errors?.join(" "));
    const q = parsed.value.questions[0];
    assert.deepEqual(q.images, a.questions[0].images);
    for (let i = 0; i < 20; i++) {
      for (const item of createSessionQuestions(parsed.value.questions)) {
        const order = item.options.map((o) => o.originalId);
        const restored = restoreSessionQuestions(parsed.value.questions, [item.id], { [item.id]: order })[0];
        assert.deepEqual(
          restored.options.map((o) => o.text),
          item.options.map((o) => o.text),
        );
        for (const o of item.options)
          assert.ok(item.structuredExplanation.wrongAnswerExplanations[o.originalId]);
        const choice =
          item.type === "A"
            ? { selected: optionKey(item.options.find((o) => o.correct)) }
            : { kprim: Object.fromEntries(item.options.map((o) => [optionKey(o), o.correct])) };
        assert.equal(evaluateQuestion(item, choice).points, 1);
        assert.equal(evaluateQuestion(restored, stableAnswer(item, choice)).points, 1);
      }
    }
  }
  const { zurich } = require("../../lib/editorial/time");
  assert.equal(zurich("2026-03-29T02:30"), "");
  assert.equal(zurich("2026-10-25T02:30"), "");
  assert.equal(zurich("2026-12-25T11:30"), "2026-12-25T10:30:00.000Z");
  const plan = {
    published: "old",
    pending: { version: "new", start: "2026-01-01T00:00:00Z", end: "2026-02-01T00:00:00Z" },
  };
  assert.deepEqual(
    [Date.parse(plan.pending.start) - 1, Date.parse(plan.pending.start), Date.parse(plan.pending.end)].map(
      (t) => liveKey(plan, t),
    ),
    ["old", "new", "old"],
  );
  console.log(
    "Vier Katalogarten, defekte Importe, alle falsch, 1/0.5/0, Mischen, Wiederaufnahme, Bild, JSON und Zeitgrenzen bestanden.",
  );
  const state = await database(),
    { as, call, db } = state;
  try {
    await db.exec(
      "insert into auth.users(id) select ('00000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid from generate_series(1,60) i;",
    );
    await db.query(
      "insert into public.profiles(id,role,email) select id,case when id=$1 then 'admin' else 'student' end,'fixture@example.invalid' from auth.users",
      [admin],
    );
    await progress(state);
    await operations(state);
    const get = (q = "test-1", mode = "", d = 0, attempt = "first") =>
      call("atlas_editorial_stats", [fixtureId, q, mode, d, attempt]);
    const ops = (task, params = {}) => call("atlas_editorial_operations", [task, JSON.stringify(params)]);
    await as(null, null);
    assert.equal(
      (await db.query("select public.atlas_editorial_time('2026-02-31T12:34:56Z') as invalid")).rows[0].invalid,
      null,
    );
    await db.query("insert into atlas_activity.tests(person) values ($1)", [id(3)]);
    await as(admin);
    assert.equal((await get())[0].stats.n, 49);
    await as(null, null);
    await db.query("delete from atlas_activity.tests where person=$1", [id(3)]);
    await as(admin);
    const first = (await get())[0].stats;
    assert.equal(first.n, 50);
    assert.equal(first.options.C.chosen, first.full);
    assert.equal(first.accountCount, 50);
    assert.equal(first.comparable, 39);
    assert.equal((await get("test-1", "", 7)).length, 0);
    assert.equal((await get("test-1", "", 7, "repeat"))[0].stats.n, 50);
    assert.equal((await get("test-1", "training"))[0].stats.n, 10);
    assert.equal((await get("test-1", "exam"))[0].stats.n, 40);
    const k = (await get("test-2"))[0].stats;
    assert.equal(k.n, 49);
    assert.equal(k.part, 2);
    assert.equal(k.options.D.missing, 2);
    assert.equal(k.full + k.half + k.zero, k.n);
    assert.ok(k.mean >= k.rate / 100);
    await as(id(2));
    await assert.rejects(get());
    await assert.rejects(ops("orders"));
    await assert.rejects(db.exec("select * from atlas_editorial.assets"));
    await as(null, "anon");
    await assert.rejects(get());
    await assert.rejects(ops("decisions"));
    await as(null, null);
    await db.exec(
      "delete from public.user_progress where user_id::text>'00000000-0000-4000-8000-000000000010'",
    );
    await as(admin);
    assert.deepEqual(await get(), []);
    console.log(
      "PostgreSQL · 50 Konten, Dubletten, Zeitfilter vor Wiederholung, Modi, Teilantworten, Trennschärfe, Rechte und Mindestgruppe bestanden.",
    );
    const [orders, links] = await Promise.all([ops("orders"), ops("links")]);
    const test = orders.find((x) => !x.live),
      live = orders.find((x) => x.live);
    assert.equal(test.issues.length, 1);
    assert.equal(test.reserved, 1);
    assert.equal(test.sold, 3);
    assert.equal(test.refunds, 400);
    assert.equal(test.remaining, 46);
    assert.equal(live.remaining, 50);
    assert.equal(live.sold, 0);
    assert.equal(links.missing.length, 1);
    await as(null, null);
    const stamp = (
      await db.query("select updated_at::text stamp from public.altfragen_access_requests where id='request-2'")
    ).rows[0].stamp;
    await as(admin);
    const decision = { id: "request-2", expected: stamp, status: "approved", reason: "Testfall geprüft" };
    await assert.rejects(ops("decide", { ...decision, reason: "" }));
    await ops("decide", decision);
    await assert.rejects(ops("decide", decision));
    assert.equal((await ops("decisions", { id: "request-2" })).length, 1);
    for (const ref of [
      { area: "download", id: "doc" },
      { area: "recommendation", id: "HS2026:j2-block1" },
    ]) {
      const history = await ops("versions", ref);
      assert.equal(history.versions.length, 1);
      assert.equal(history.scheduled, false);
      assert.equal(history.canSchedule, true);
      const request = { ...ref, expected: history.at, version: history.versions[0].id };
      await ops("restore", request);
      await assert.rejects(ops("restore", request));
      assert.equal((await ops("versions", ref)).versions.length, 2);
    }
    await as(null, null);
    assert.equal((await db.query("select count(*) from cron.job")).rows[0].count, 0);
    await db.exec("update atlas_editorial.decisions set happened=now()-interval '31 days'");
    await as(admin);
    const ref = { area: "download", id: "doc" };
    const schedule = async (startClock = false) => {
      const h = await ops("versions", ref);
      return ops("plan", {
        ...ref,
        version: h.versions[0].id,
        expected: h.at,
        start: new Date(Date.now() + 60000),
        end: new Date(Date.now() + 120000),
        reason: "Testfenster",
        startClock,
      });
    };
    await assert.rejects(schedule());
    await schedule(true);
    assert.equal((await ops("versions", ref)).scheduled,true);
    await as(null, null);
    assert.equal((await db.query("select count(*) from cron.job")).rows[0].count,1);
    assert.equal((await db.query("select count(*) from atlas_editorial.decisions")).rows[0].count,0);
    const current = async () =>
      (await db.query("select version from public.summary_downloads where id='doc'")).rows[0].version;
    assert.equal(await current(), "1.0");
    const start =
      "update atlas_editorial.plans set starts=now()-interval '1 minute' where state='waiting';select atlas_editorial.tick();";
    const end =
      "update atlas_editorial.plans set ends=now()-interval '1 second' where state='running';select atlas_editorial.tick();";
    await db.exec(start);
    assert.equal(await current(), "2.0");
    await db.exec(end);
    assert.equal(await current(), "1.0");
    await as(admin);
    await schedule();
    await as(null, null);
    await db.exec("update public.summary_downloads set version='3.0',updated_at=clock_timestamp();" + start);
    assert.equal(await current(), "3.0");
    assert.equal(
      (await db.query("select count(*) from atlas_editorial.plans where state='conflict'")).rows[0].count,
      1,
    );
    await db.exec(readFileSync("supabase/editorial-operations-rollback.sql", "utf8"));
    await db.exec(readFileSync("supabase/editorial-rollback.sql", "utf8"));
    await as(admin);
    await assert.rejects(get());
    await assert.rejects(ops("orders"));
    console.log(
      "Anfragen und Protokoll, Bestellungen, defekter Link, beide Bibliotheken, Terminwechsel, automatischer Rückweg, Konflikt und SQL-Rollback bestanden.",
    );
  } finally {
    await db.close();
  }
}
run().catch((e) => {
  console.error(e.message.slice(0, 600), e.where, e.stack.split("\n").slice(-7).join("\n"));
  process.exitCode = 1;
});
