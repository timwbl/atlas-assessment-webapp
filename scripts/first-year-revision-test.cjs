// Isolated documents with fake Auth and storage. No browser or network.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const compile = fileName => ts.transpileModule(fs.readFileSync(require.resolve(fileName), "utf8"), {
  fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }
}).outputText;
const code = compile("../lib/firstYearRevision.ts");
const providerCode = compile("../components/study/UserStudyProvider.tsx");
const flag = "atlas_j1_hs2025_revision_seen";
const key = flag + ":a";
const settingsKey = "atlas:user-study-settings:v1:a";
const user = { id: "a", user_metadata: { atlas_study_settings: { studyYear: "year1" } } };
const profile = { id: "a", role: "student", study_year: 1 };
const saved = { id: "a", user_metadata: { ...user.user_metadata, [flag]: true } };
const settle = () => new Promise(resolve => setImmediate(resolve));

function tab(storage = new Map()) {
  const window = new EventTarget();
  window.localStorage = {
    getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k)
  };
  const state = {
    session: { user, access_token: "token-a" }, requests: [], save: async () => saved,
    online: () => window.dispatchEvent(new Event("online")),
    restore: () => window.dispatchEvent(new Event("pageshow")),
    storageEvent: (key, newValue) => window.dispatchEvent(Object.assign(new Event("storage"), { key, newValue }))
  };
  const auth = {
    getStoredSession: () => state.session,
    ensureSession: async () => state.session,
    authRequest: (path, options, token) => {
      state.requests.push({ path, options, token });
      return state.save();
    }
  };
  const api = {};
  vm.runInNewContext(code, {
    exports: api, window, AbortSignal,
    localStorage: window.localStorage,
    require: name => { assert.equal(name, "./supabaseClient"); return auth; }
  });
  return Object.assign(state, api, { window, auth });
}

test("only authenticated first-year students with matching profile and study settings qualify", () => {
  const t = tab();
  const pending = t.pendingFirstYearRevision;
  for (const [u, p, year] of [
    [null, profile, "year1"], [user, null, "year1"], [user, { ...profile, role: "admin" }, "year1"],
    [user, { ...profile, id: "b" }, "year1"], [user, { ...profile, study_year: 2 }, "year1"],
    [user, { ...profile, study_year: null }, "year1"], [user, profile, null], [user, profile, "year2"]
  ]) assert.equal(pending(u, p, year), null);
  for (const metadata of [undefined, {}, { atlas_study_settings: null }, { atlas_study_settings: "year1" },
    { atlas_study_settings: {} }, { atlas_study_settings: { studyYear: "year2" } }])
    assert.equal(pending({ id: "a", user_metadata: metadata }, profile, "year1"), null);
  assert.equal(pending(user, profile, "year1"), "a");
  assert.equal(pending(user, profile, "year1"), "a");
  t.session = null;
  assert.equal(pending(user, profile, "year1"), null);
  assert.equal(t.requests.length, 0);
});

test("dismissal is local immediately, writes only the dedicated field and follows the account", async () => {
  const storage = new Map();
  const t = tab(storage);
  t.acknowledgeFirstYearRevision("a");
  t.acknowledgeFirstYearRevision("a");
  assert.equal(storage.get(key), "1");
  assert.equal(t.pendingFirstYearRevision(user, profile, "year1"), null);
  await settle();
  assert.equal(t.requests.length, 1);
  const { path, options, token } = t.requests[0];
  assert.equal(path, "user");
  assert.equal(token, "token-a");
  assert.equal(options.method, "PUT");
  assert.equal(options.keepalive, true);
  assert.deepEqual(JSON.parse(options.body), { data: { [flag]: true } });
  const other = tab();
  assert.equal(other.pendingFirstYearRevision(saved, profile, "year1"), null);
  assert.equal(other.requests.length, 0);
  t.session = { user: { ...user, id: "b" }, access_token: "token-b" };
  assert.equal(t.pendingFirstYearRevision(t.session.user, { ...profile, id: "b" }, "year1"), "b");
});

test("failed writes retry online, coalesce, and stop only after confirmed persistence", async () => {
  const t = tab();
  t.watchFirstYearRevision("a", () => {});
  for (const reply of [new Error("offline"), { id: "a" }, { ...saved, id: "b" }, saved]) {
    t.save = async () => { if (reply instanceof Error) throw reply; return reply; };
    if (!t.requests.length) t.acknowledgeFirstYearRevision("a");
    t.online();
    t.online();
    await settle();
  }
  t.online();
  await settle();
  assert.equal(t.requests.length, 4);
});

test("a new document retries a local acknowledgement, even if the old tab was closed", async () => {
  const t = tab(new Map([[key, "1"]]));
  assert.equal(t.pendingFirstYearRevision(user, profile, "year1"), null);
  await settle();
  assert.equal(t.requests.length, 1);
});

test("a blocked storage backend still allows in-memory suppression and account sync", async () => {
  const t = tab(null);
  t.acknowledgeFirstYearRevision("a");
  assert.equal(t.pendingFirstYearRevision(user, profile, "year1"), null);
  await settle();
  assert.equal(t.requests.length, 1);
});

test("an account or token change while checking the session cancels an obsolete write", async () => {
  for (const next of [null, { user: { id: "b" }, access_token: "token-b" }, { user, access_token: "new" }]) {
    const t = tab();
    t.acknowledgeFirstYearRevision("a");
    t.session = next;
    await settle();
    assert.equal(t.requests.length, 0);
  }
});

test("a late acknowledgement after an account switch cannot confirm the new session", async () => {
  const t = tab();
  t.watchFirstYearRevision("a", () => {});
  const original = t.session;
  t.save = async () => { t.session = { user: { id: "b" }, access_token: "token-b" }; return saved; };
  t.acknowledgeFirstYearRevision("a");
  await settle();
  t.online();
  await settle();
  assert.equal(t.requests.length, 1);
  t.session = original;
  t.save = async () => saved;
  t.online();
  await settle();
  assert.deepEqual(t.requests.map(r => r.token), ["token-a", "token-a"]);
});

test("closing in a second tab is scoped to the account, including the subscription gap", () => {
  const storage = new Map();
  const t = tab(storage);
  let closed = 0;
  const off = t.watchFirstYearRevision("a", () => closed++);
  t.storageEvent(flag + ":b", "1");
  t.storageEvent(key, null);
  assert.equal(closed, 0);
  storage.set(key, "1");
  t.storageEvent(key, "1");
  off();
  t.storageEvent(key, "1");
  assert.equal(closed, 1);
  tab(storage).watchFirstYearRevision("a", () => closed++);
  assert.equal(closed, 2);
  assert.equal(t.requests.length, 0);
});

test("a restored page catches a missed dismissal", () => {
  const storage = new Map();
  const t = tab(storage);
  let closed = 0;
  t.watchFirstYearRevision("a", () => closed++);
  storage.set(key, "1");
  t.restore();
  assert.equal(closed, 1);
});

test("a remount can read the local flag without writing or syncing", async () => {
  const storage = new Map([[key, "1"]]);
  const t = tab(storage);
  assert.equal(t.firstYearRevisionSeen("a"), true);
  assert.equal(t.firstYearRevisionSeen("b"), false);
  await settle();
  assert.deepEqual([...storage], [[key, "1"]]);
  assert.equal(t.requests.length, 0);
  const blocked = tab(null);
  blocked.acknowledgeFirstYearRevision("a");
  assert.equal(blocked.firstYearRevisionSeen("a"), true);
});

// Run the provider's actual load and event handlers. Advance renders explicitly.
function mount(t, data = {}) {
  const hooks = [], effects = [];
  let cursor = 0;
  function memo(fn, deps) {
    const i = cursor++;
    if (!hooks[i] || deps.some((v, j) => v !== hooks[i].deps[j]))
      hooks[i] = { value: fn(hooks[i]?.value), deps };
    return hooks[i].value;
  }
  const react = {
    createContext: () => ({ Provider: "context" }),
    useRef: current => hooks[cursor++] ??= { current },
    useState(init) {
      const slot = hooks[cursor++] ??= { value: typeof init === "function" ? init() : init };
      return [slot.value, v => { slot.value = typeof v === "function" ? v(slot.value) : v; }];
    },
    useCallback: (fn, deps) => memo(() => fn, deps),
    useMemo: (fn, deps) => memo(() => fn(), deps),
    useEffect(fn, deps) {
      memo(old => {
        const effect = {};
        effects.push(() => { old?.off?.(); effect.off = fn(); });
        return effect;
      }, deps);
    }
  };
  const reads = { identity: 0, profile: 0 };
  const mocks = {
    react, "react/jsx-runtime": { jsx: (_, props) => props.value },
    "@/lib/studyProgram": {
      defaultStudySettings: () => ({ studyYear: null }), normalizeStudySettings: v => v || { studyYear: null },
      semesterPeriod: () => null, studySettingsForContent: v => v
    },
    "@/lib/cloudProgress": {
      getCurrentUser: async () => { reads.identity++; return data.identity ? data.identity() : t.session?.user || null; },
      getCurrentProfile: async () => { reads.profile++; return data.profile ? data.profile() : profile; },
      updateCurrentUserStudySettings: async () => null
    },
    "@/lib/supabaseClient": { ...t.auth, AUTH_SESSION_CHANGED_EVENT: "auth" },
    "@/lib/firstYearRevision": t, "@/lib/semesterAnnouncement": { getSemesterAnnouncement: () => null },
    "@/lib/releaseNotice": { pendingRelease: () => null }, "@/lib/appVersion": {}, "@/lib/learningLocation": {},
    "../companion/companionStorage": { parseChoice: () => undefined }
  };
  const api = {};
  vm.runInNewContext(providerCode, {
    exports: api, window: t.window,
    require: name => { assert.ok(Object.hasOwn(mocks, name), name); return mocks[name]; }
  });
  function render() {
    cursor = 0;
    const value = api.UserStudyProvider({});
    for (const commit of effects.splice(0)) commit();
    return value;
  }
  render();
  return { render, reads, unmount: () => hooks.forEach(hook => hook.value?.off?.()) };
}

test("an account-local year cannot qualify until the cloud confirms it", async () => {
  const storage = new Map([[settingsKey, JSON.stringify({ studyYear: "year1" })]]);
  const t = tab(storage);
  const data = { identity: () => ({ id: "a" }) };
  const ui = mount(t, data);
  await settle();
  assert.equal(ui.render().settings.studyYear, "year1");
  assert.equal(ui.render().firstYearRevisionUser, null);
  data.identity = () => user;
  t.window.dispatchEvent(new Event("auth"));
  await settle();
  assert.equal(ui.render().firstYearRevisionUser, "a");
  ui.unmount();
});

test("a year change in another tab withdraws only this account's prompt without confirming it", async () => {
  const t = tab();
  const ui = mount(t);
  await settle();
  assert.equal(ui.render().firstYearRevisionUser, "a");
  const year2 = JSON.stringify({ studyYear: "year2" });
  t.storageEvent("atlas:user-study-settings:v1:b", year2);
  t.storageEvent(settingsKey, JSON.stringify({ studyYear: "year1", semester: "fs" }));
  assert.equal(ui.render().firstYearRevisionUser, "a");
  t.storageEvent(settingsKey, year2);
  assert.equal(ui.render().firstYearRevisionUser, null);
  assert.equal(t.firstYearRevisionSeen("a"), false);
  assert.equal(t.firstYearRevisionSeen("b"), false);
  assert.equal(t.requests.length, 0);
  assert.equal(ui.reads.identity, 1);
  ui.unmount();
});

test("an old response cannot restore a notice or overwrite a newer year from another tab", async () => {
  const storage = new Map();
  const t = tab(storage);
  let resolve;
  const ui = mount(t, { identity: () => new Promise(done => { resolve = done; }) });
  const year2 = JSON.stringify({ studyYear: "year2" });
  storage.set(settingsKey, year2);
  t.storageEvent(settingsKey, year2);
  resolve(user);
  await settle();
  assert.equal(ui.render().firstYearRevisionUser, null);
  assert.equal(storage.get(settingsKey), year2);
  assert.equal(t.firstYearRevisionSeen("a"), false);
  ui.unmount();
});

for (const failure of ["identity", "profile"]) {
  test("an offline " + failure + " read retries once on reconnect for the same account only", async () => {
    const t = tab();
    const data = { [failure]: () => { if (failure === "profile") throw new Error("offline"); return null; } };
    const ui = mount(t, data);
    await settle();
    assert.equal(ui.render().firstYearRevisionUser, null);
    const original = t.session;
    t.session = { user: { ...user, id: "b" }, access_token: "token-b" };
    t.online();
    assert.equal(ui.reads.identity, 1);
    t.session = original;
    delete data[failure];
    t.online();
    t.online();
    await settle();
    assert.equal(ui.render().firstYearRevisionUser, "a");
    t.online();
    await settle();
    assert.deepEqual(ui.reads, { identity: 2, profile: 2 });
    assert.equal(t.requests.length, 0);
    ui.unmount();
  });
}

test("guests, healthy accounts and unmounted providers skip reconnect reads", async () => {
  for (const mode of ["guest", "healthy", "unmounted"]) {
    const t = tab();
    if (mode === "guest") t.session = null;
    const ui = mount(t, mode === "unmounted" ? { identity: () => null } : {});
    await settle();
    ui.render();
    if (mode === "unmounted") ui.unmount();
    t.online();
    await settle();
    assert.equal(ui.reads.identity, 1, mode);
    if (mode !== "unmounted") ui.unmount();
  }
});

test("a reconnect before the original read settles only retries a failed request", async () => {
  for (const reply of [null, user]) {
    const t = tab();
    let resolve;
    const data = { identity: () => new Promise(done => { resolve = done; }) };
    const ui = mount(t, data);
    delete data.identity;
    t.online();
    assert.equal(ui.reads.identity, 1);
    resolve(reply);
    await settle();
    assert.equal(ui.render().firstYearRevisionUser, "a");
    assert.equal(ui.reads.identity, reply ? 1 : 2);
    ui.unmount();
  }
});
