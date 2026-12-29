const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fixture.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test";
const rows = new Map();
const requests = [];
let beforeWrite, beforeRead;

async function database(url, options) {
  const { origin, pathname, searchParams: params } = new URL(url);
  assert.equal(origin, "https://fixture.invalid");
  assert.equal(pathname, "/rest/v1/user_progress");
  const user = options.headers.Authorization.slice(7);
  const method = options.method || "GET";
  const fields = params.get("select")?.split(",") || [];
  requests.push([method, ...fields]);
  if (method !== "POST") assert.equal(params.get("user_id"), "eq." + user);
  const filter = params.get("assessment_id");
  if (method === "GET") await beforeRead?.();
  else await beforeWrite?.();
  let selected = [...rows.values()].filter(row => row.user_id === user &&
    (!filter || filter === "eq." + row.assessment_id || filter.includes(JSON.stringify(row.assessment_id))));
  const key = row => user + "/" + row.assessment_id;
  if (method === "POST") {
    assert.match(options.headers.Prefer, /ignore-duplicates/);
    selected = JSON.parse(options.body).filter(row => !rows.has(key(row)));
    for (const row of selected) {
      assert.equal(row.user_id, user);
      rows.set(key(row), row);
    }
  } else if (method === "PATCH") {
    selected = selected.filter(row => params.get("updated_at") === "eq." + row.updated_at);
    for (const row of selected) Object.assign(row, JSON.parse(options.body));
  } else if (method === "DELETE") {
    selected.forEach(row => rows.delete(key(row)));
    return new Response(null, { status: 204 });
  } else {
    assert.equal(method, "GET");
    const offset = Number(params.get("offset"));
    selected = selected.slice(offset, offset + Number(params.get("limit") || 1000));
  }
  return Response.json(selected.map(row => Object.fromEntries(fields.map(field => [field, row[field]]))));
}

function device(storage = new Map()) {
  const window = new EventTarget();
  window.localStorage = {
    getItem: key => storage.get(key) || null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key)
  };
  window.sessionStorage = { getItem: () => null, removeItem() {} };
  const modules = new Map();
  function load(file) {
    const filename = path.resolve(root, file);
    if (modules.has(filename)) return modules.get(filename);
    const exports = {};
    modules.set(filename, exports);
    const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }).outputText;
    const dependencies = name => name.startsWith(".")
      ? load(path.resolve(path.dirname(filename), name + ".ts")) : require(name);
    Function("require", "exports", "window", "fetch", code)(dependencies, exports, window, database);
    return exports;
  }
  const client = load("lib/supabaseClient.ts");
  const login = id => client.saveSession(id ? { user: { id }, access_token: id } : null);
  login("test");
  const store = load("lib/progressStore.ts");
  return { ...store, ...load("lib/progressSync.ts"), storage, login };
}

async function checkSchedule() {
  const window = new EventTarget(), document = new EventTarget(), navigator = { onLine: true };
  document.visibilityState = "visible";
  const timers = new Map(), calls = [];
  let cleanup, user;
  window.setTimeout = window.setInterval = (callback, ms) => {
    timers.set(callback, ms);
    return callback;
  };
  window.clearInterval = window.clearTimeout = timer => timers.delete(timer);
  const dependencies = {
    react: { useEffect: start => { cleanup = start(); } },
    "@/lib/cloudProgress": {
      cloudSyncAvailable: () => true,
      refreshCloudProgress: async pending => { calls.push(pending ? "save" : "check"); }
    },
    "@/lib/supabaseClient": {
      getStoredSession: () => user && { user: { id: user } }, AUTH_SESSION_CHANGED_EVENT: "auth"
    },
    "@/lib/progressStore": { LOCAL_PROGRESS_SAVED_EVENT: "saved" }
  };
  const code = ts.transpileModule(fs.readFileSync(path.join(root, "components/CloudProgressSync.tsx"), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  const exports = {};
  Function("require", "exports", "window", "document", "navigator", code)(
    name => dependencies[name], exports, window, document, navigator
  );
  exports.CloudProgressSync();
  const interval = [...timers.keys()][0];
  assert.equal(timers.get(interval), 60000);
  await interval();
  assert.deepEqual(calls, []);
  user = "student";
  await interval();
  window.dispatchEvent(new Event("saved"));
  window.dispatchEvent(new Event("saved"));
  assert.deepEqual([...timers.values()], [60000, 3000]);
  [...timers.keys()][1]();
  navigator.onLine = false;
  await interval();
  navigator.onLine = true;
  window.dispatchEvent(new Event("online"));
  document.visibilityState = "hidden";
  await interval();
  assert.deepEqual(calls, ["check", "save", "check"]);
  cleanup();
  window.dispatchEvent(new Event("saved"));
  assert.equal(timers.size, 0);
}

async function main() {
  await checkSchedule();
  let phone = device();
  const mac = device();
  const id = "altfragen_test";
  const record = (device, attempt) => device.recordAttempt({ id }, {
    id: attempt, completedAt: "2026-12-15T10:00:0" + attempt + "Z", score: 100
  }, []);
  const attempts = device => device.getProgress(id).attempts.map(row => row.id);

  record(phone, 1);
  beforeWrite = () => { throw new Error("offline"); };
  await assert.rejects(phone.refreshCloudProgress(), /offline/);
  beforeWrite = null;
  phone = device(phone.storage);
  await phone.refreshCloudProgress();
  await mac.refreshCloudProgress();
  assert.deepEqual(attempts(mac), [1]);
  requests.length = 0;
  await mac.refreshCloudProgress();
  await mac.refreshCloudProgress(true);
  assert.deepEqual(requests, [["GET", "assessment_id", "updated_at"]]);

  // Local edits while uploading must remain pending, even after an app restart.
  record(mac, 2);
  beforeWrite = () => { beforeWrite = null; record(mac, 3); };
  await mac.refreshCloudProgress(true);
  assert.deepEqual(mac.pendingProgressIds(), [id]);
  await mac.refreshCloudProgress();
  assert.deepEqual(mac.pendingProgressIds(), []);
  await phone.refreshCloudProgress();
  assert.deepEqual(attempts(phone), [3, 2, 1]);

  // Remote write between read and PATCH forces a second merge.
  // Deterministic collision: the previous write and both new saves share a millisecond.
  const clock = Date.now;
  const instant = Date.parse(rows.get("test/" + id).updated_at);
  Date.now = () => instant;
  record(mac, 4);
  record(phone, 5);
  beforeWrite = async () => { beforeWrite = null; await phone.syncAssessmentProgress(id); };
  await mac.syncAllProgress();
  await phone.refreshCloudProgress();
  assert.deepEqual(attempts(phone), [5, 4, 3, 2, 1]);
  assert.deepEqual(attempts(mac), attempts(phone));
  Date.now = clock;
  mac.toggleQuestionReview(id, "q");
  await mac.refreshCloudProgress(true);
  await phone.refreshCloudProgress();
  assert.equal(phone.getProgress(id).questionStats.q.markedForReview, true);
  phone.toggleQuestionReview(id, "q");
  await phone.refreshCloudProgress(true);
  await mac.refreshCloudProgress();
  assert.equal(mac.getProgress(id).questionStats.q.markedForReview, false);

  phone.saveActiveQuizSession("fast", { lastOpenedAt: "2026-12-15T10:05:00Z", currentQuestionIndex: 7 });
  await phone.refreshCloudProgress(true);
  await mac.refreshCloudProgress();
  assert.equal(mac.getProgress("fast").activeSession.currentQuestionIndex, 7);
  // Discard a partially answered draft, never the scored history. Closing
  // offline must survive reload, a stale remote copy, and a second device.
  const draft = {
    assessmentId: id, roundId: "discard", startedAt: "2026-12-15T10:06:00.000Z",
    lastOpenedAt: "2026-12-15T10:07:00.000Z", currentQuestionIndex: 1,
    questionOrder: ["q","k"], answers: { q: { selected: "a" }, k: { kprim: { a: false } } }
  };
  phone.saveActiveQuizSession(id, draft);
  await phone.refreshCloudProgress(true);
  await mac.refreshCloudProgress();
  const original = mac.getProgress(id);
  const scored = ({ activeSession, activeSessionClearedAt, ...rest }) => JSON.parse(JSON.stringify(rest));
  const other = mac.getProgress("fast");
  assert.equal(mac.clearActiveQuizSession(id, { ...draft, roundId: "wrong" }), false);
  assert.equal(mac.clearActiveQuizSession(id, { ...draft, lastOpenedAt: draft.startedAt }), false);
  assert.equal(mac.clearActiveQuizSession(id, undefined), false);
  assert.equal(mac.clearActiveQuizSession("fast", draft), false);
  assert.deepEqual(mac.pendingProgressIds(), []);
  assert.equal(mac.clearActiveQuizSession(id, original.activeSession), true);
  assert.equal(mac.clearActiveQuizSession(id, original.activeSession), false);
  assert.deepEqual(mac.getProgress("fast"), other);
  assert.deepEqual(mac.pendingProgressIds(), [id]);
  assert.deepEqual(scored(mac.getProgress(id)), scored(original));
  assert.equal(mac.saveActiveQuizSession(id, draft).activeSession, undefined);
  beforeWrite = () => { throw new Error("offline"); };
  await assert.rejects(mac.refreshCloudProgress(true), /offline/);
  beforeWrite = null;
  const reloaded = device(mac.storage);
  await reloaded.refreshCloudProgress();
  await phone.refreshCloudProgress();
  assert.equal(phone.getProgress(id).activeSession, undefined);
  assert.deepEqual(scored(phone.getProgress(id)), scored(original));
  assert.deepEqual(reloaded.pendingProgressIds(), []);
  assert.equal(rows.get("test/" + id).progress.activeSession, undefined);

  // Closing the old revision must not swallow a newer round already on a
  // different device, even when its clock is behind the closing device.
  const newer = { ...draft, roundId: "next", startedAt: "2026-12-15T10:08:00.000Z",
    lastOpenedAt: "2026-12-15T10:09:00.000Z", answers: {} };
  assert.deepEqual(phone.saveActiveQuizSession(id, newer).activeSession, newer);
  assert.equal(phone.clearActiveQuizSession(id, draft), false);
  await phone.refreshCloudProgress(true);
  await mac.refreshCloudProgress();
  assert.deepEqual(mac.getProgress(id).activeSession, newer);
  assert.deepEqual(attempts(mac), [5,4,3,2,1]);
  assert.equal(mac.getProgress(id).lastScore, 100);

  // A reserved daily slot can appear before the quiz first autosaves.
  const dailyId = "atlas_day_reserved";
  assert.equal(phone.clearActiveQuizSession(dailyId, undefined), true);
  assert.equal(phone.clearActiveQuizSession(dailyId, undefined), false);
  await phone.refreshCloudProgress(true);
  await mac.refreshCloudProgress();
  assert.ok(mac.getProgress(dailyId).activeSessionClearedAt);
  assert.deepEqual(mac.getProgress(dailyId).attempts, []);
  assert.equal(mac.saveActiveQuizSession(dailyId, { ...draft, assessmentId: dailyId,
    lastOpenedAt: "2099-12-01T10:00:00.000Z" }).activeSession, undefined);
  console.log("Passed: discard without grading, revision guard, offline close, new round and daily slot.");

  beforeRead = () => { beforeRead = null; mac.login("other"); };
  assert.equal(await mac.syncAssessmentProgress(id), false);
  assert.deepEqual(mac.getAllProgress(), {});
  mac.login(null);
  requests.length = 0;
  await mac.refreshCloudProgress();
  assert.equal(requests.length, 0);
  mac.login("test");
  mac.resetProgress(id);
  await mac.resetCloudProgress(id);
  await Promise.all([mac.refreshCloudProgress(), phone.refreshCloudProgress(), phone.syncAllProgress()]);
  assert.equal(rows.has("test/" + id), false);
  assert.deepEqual(attempts(mac), []);
  console.log("Passed: offline recovery, delta polling, concurrent edits, two devices, review flags, fast quiz, sign-out, account isolation and reset.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
