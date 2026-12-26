// Verify the actual direct-entry script emitted by a local production build,
// before React takes over. No external host or personal account is involved.
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { base, client, launch, origins, url, target, selectors } = require("./lab.cjs");
const ordinary = process.argv.includes("--ordinary");
const server = ordinary ? origins[4] : base;
const sessionKey = "atlas-supabase-session-v1";
const account = { access_token: "local-fixture", user: { id: "A" } };
const menu = "/api/assessments/" + target.id + "?view=menu";
const api = ordinary ? menu : "/api/plus";
const date = "2026-12-26T01:00:00+01:00";

async function earlyCode() {
  const page = await fetch(server + url.detail, {redirect: "error"});
  assert.equal(page.status, 200);
  const html = await page.text();
  const code = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    .map(m => m[1]).filter(s => s.trimStart().startsWith("try {") && s.includes("__atlasLaunch"));
  assert.equal(code.length, 1, "expect one direct-entry script");
  return new vm.Script(code[0]);
}

function run(script, path = url.detail, session = account, tab = false) {
  let time = Date.parse(date);
  const calls = [], window = new EventTarget(), timers = new Set();
  const storage = {getItem: k => k === sessionKey && JSON.stringify(session)};
  const blank = {getItem: () => null};
  const location = new URL(path, server);
  const env = {
    Date: {now: () => time}, location, window, localStorage: tab ? blank : storage,
    sessionStorage: tab ? storage : blank, AbortSignal,
    document: {createElement: () => ({}), head: {appendChild(){}}},
    setTimeout: cb => { timers.add(cb); return cb; }, clearTimeout: cb => timers.delete(cb),
    fetch: async (route, opts) => {
      calls.push({route, opts});
      return {status:403};
    },
  };
  script.runInNewContext(env);
  return {calls, window, location, timers, take:window.__atlasLaunch, advance: () => { time += 10001; }};
}

async function guards() {
  const script = await earlyCode();
  for (const session of [null, {}, {user:{id:"A"}}, {...account, expires_at:1},
      {...account, expires_at:Date.parse(date)/1000+30}, {...account, user:{id:25}}]) {
    assert.equal(run(script, url.detail, session).calls.length, 0);
  }
  for (const path of ["/admin", "/auth/callback", "/altfragen", "/quiz/altfragen_j2_mc1_block_1",
      "/assessment/altfragen_j4_ekp_altpruefungen", "/quiz/atlas_day_x", "/quiz/exam-readiness%3Ax",
      url.detail+"#access_token=anything", url.detail+"?code=x", url.quiz+"&extra=1", url.detail+"%2Ftest"]) {
    assert.equal(run(script, path).calls.length, 0, path);
  }
  for (const [path,expected] of [[url.detail,menu],[url.quiz,menu.split("?")[0]],[url.resume,menu.split("?")[0]]]) {
    const {calls,take,window,timers} = run(script, path, account, true);
    assert.equal(calls.length,1);
    const {route, opts} = calls[0];
    assert.equal(route, ordinary ? expected : "/api/plus");
    assert.equal(opts.headers.Authorization, ordinary ? undefined : "Bearer local-fixture");
    assert.equal(opts.headers["x-atlas-practice-only"], ordinary ? "1" : undefined);
    assert.equal(opts.mode, "same-origin");
    assert.equal(opts.redirect, "error");
    assert.equal(opts.cache, "no-store");
    assert.equal(opts.method || "GET", "GET");
    assert.equal((await take(route,"A",account.access_token)).status,403);
    assert.equal(take(route,"A",account.access_token),undefined);
    assert.equal(window.__atlasLaunch,undefined);
    assert.equal(timers.size,0);
  }
  const claim = t => t.take(api,"A",account.access_token);
  const fourth = { ...account, user:{ id:"A", user_metadata:{
    atlas_study_settings:{studyYear:"year4",semester:null},
  }}};
  const ekp = run(script,"/",fourth);
  assert.deepEqual(ekp.calls.map(c=>c.route),[
    ...(ordinary ? [] : ["/api/plus"]), "/api/assessments/summaries?semester=EKP",
  ]);
  assert.ok(!ekp.calls.at(-1).opts.headers?.Authorization);
  for (const invalidate of [
    t => t.advance(),
    t => { t.location.pathname = "/"; },
    t => { t.location.search = "?other"; },
    t => { t.location.hash = "#callback"; },
    t => assert.equal(t.take("/elsewhere","A",account.access_token),undefined),
    t => assert.equal(t.take(api,"B",account.access_token),undefined),
    t => assert.equal(t.take(api,"A","changed"),undefined),
    ...["storage","pagehide","popstate","atlas-auth-session-changed","atlas-altfragen-access-changed",
      "atlas-daily-rounds-changed"].map(name => t => t.window.dispatchEvent(new Event(name))),
  ]) {
    const t = run(script);
    invalidate(t);
    assert.equal(claim(t),undefined);
    assert.equal(t.timers.size,0);
  }
  console.log("OK · Routen, Sitzungen, Ablauf, Wechsel und einmalige Übernahme");
}

async function navigation(wk) {
  const browser = await launch(wk);
  try {
    for (const route of ["detail","quiz","resume"]) {
      // Starting a new quiz with an open round correctly prompts for a choice.
      // The resume case exercises that saved session separately.
      const p = await client(browser,{date, role:"approved",open:route==="resume",block:true});
      const calls = [];
      p.on("request", r => {
        const u = new URL(r.url());
        if (u.pathname === "/api/plus" || u.pathname === menu.split("?")[0]) calls.push(u.pathname+u.search);
      });
      await p.goto(server+url[route],{waitUntil:"domcontentloaded"});
      await p.locator(selectors[route]).first().waitFor({state:"visible",timeout:12500});
      await p.waitForTimeout(150);
      assert.equal(calls.filter(c=>c==="/api/plus").length,ordinary?0:1,JSON.stringify(calls));
      assert.equal(calls.filter(c=>c===(route==="detail"?menu:menu.split("?")[0])).length,1,JSON.stringify(calls));
      assert.equal(await p.evaluate(()=>typeof window.__atlasLaunch),"undefined");
      assert.deepEqual(p.errors,[]);
      await p.done();
      console.log("OK ·", wk?"WebKit":"Chrome", route, calls.join(" "));
    }
  } finally { await browser.close(); }
}
(async () => {
  assert.ok(process.argv.includes("--after"));
  await guards();
  for (const wk of [false,true]) await navigation(wk);
})().catch(e=>{ console.error(e); process.exitCode=1; });
