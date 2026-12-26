const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
const { NextRequest } = require('next/server');
function load(path, mocks = {}, globals = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: (name) => mocks[name] || require(name), Request, Response, URL, process, crypto: globalThis.crypto, TextEncoder, Uint8Array, btoa, ...globals });
  return module.exports;
}
(async () => {
  for (const legacy of [true, false]) {
    const reviews = load('lib/assessmentReviews.ts', {
      './cloudProgress': {},
      './supabaseClient': {
        isSupabaseConfigured: () => true,
        restRequest: async (path, init) => {
          if (path === 'rpc/atlas_approved_reviews') {
            if (legacy) throw new Error('Missing procedure');
            assert.equal(JSON.parse(init.body).p_assessment_id, 'test');
          } else {
            assert.equal(legacy, true);
            assert.match(path, /^assessment_reviews\?select=rating,comment&assessment_id=eq.test&approved=eq.true/);
          }
          return [{rating:4,comment:'Gut',user_email:'email@example.com',user_id:'private',display_name:'Private'}];
        }
      }
    });
    const rows = await reviews.loadApprovedAssessmentReviews('test');
    assert.equal(JSON.stringify(rows), JSON.stringify([{rating:4,comment:'Gut'}]));
  }
  // Older installations configured a Supabase REST endpoint instead of the project origin.
  // Exercise the actual admin login handler with fake credentials and a local fetch stub.
  for (const suffix of ["", "/rest/v1/", "/auth/v1"]) {
    const origin = "https://fixture.supabase.invalid";
    const env = { NEXT_PUBLIC_SUPABASE_URL: origin + suffix, NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture" };
    const globals = { process: { env }, fetch: async (input, init) => {
      const url = new URL(input);
      assert.equal(url.origin, origin);
      const id = init.headers.Authorization.slice(7);
      if (url.pathname === "/auth/v1/user") return Response.json({ id });
      assert.equal(url.pathname, "/rest/v1/profiles");
      assert.equal(url.searchParams.get("id"), "eq." + id);
      return Response.json([{ id, role: id === "admin" ? "admin" : "student",
        atlas_plus_free: id === "grant", close_circle: id === "circle" }]);
    }};
    const api = load("lib/serverAuth.ts", { "./altfragenBlock": {}, "./altfragenCatalog":{}, "./ekpAltfragen":{} }, globals);
    const admin = load("lib/adminSession.ts", { "./serverAuth": api }, globals);
    const login = load("app/api/admin/access/route.ts", { "@/lib/adminSession": admin, "@/lib/editorial/storage": {enabled:()=>false,fixture:()=>false} }, globals);
    for (const id of ["admin", "student", "circle", "grant"]) {
      const response = await login.POST(new NextRequest("https://atlas.test/api/admin/access", {
        method: "POST", headers: { Authorization: "Bearer " + id }, body: "{}"
      }));
      assert.equal(response.ok, id === "admin", "role " + id + ", configured path " + suffix);
    }
  }
  const { brandVariant } = load("lib/brandAssets.ts");
  const student = { role: "student", closeCircle: false, priority: false };
  assert.equal(brandVariant(null, false), "standard");
  assert.equal(brandVariant(student, true), "plus");
  assert.equal(brandVariant({ ...student, freePlus: true }, false), "plus");
  assert.equal(brandVariant({ ...student, freePlus: true, closeCircle: true }, false), "circle");
  assert.equal(brandVariant({ ...student, heartBadge: true }, false), "standard");
  for (const plus of [true, false]) {
    const circle = { ...student, closeCircle: true, priority: true };
    assert.equal(brandVariant(circle, plus), "circle");
    assert.equal(brandVariant({ ...circle, heartBadge: true }, plus), "heart");
    assert.equal(brandVariant({ ...circle, role: "admin" }, plus), "admin");
  }
  const access = load('lib/memberAccess.ts');
  for (const profile of [null, {}, { role: 'student', close_circle: false }, { role: 'student', close_circle: 'true' }]) assert.equal(access.hasPriorityAccess(profile), false);
  assert.equal(access.hasPriorityAccess({ role: 'admin' }), true);
  assert.equal(access.hasPriorityAccess({ role: 'student', close_circle: true }), true);
  for (const path of ['//evil.test', '/\\evil.test', '/maintenance?returnTo=/', 'https://evil.test']) assert.equal(access.safeReturnPath(path), '/');
  assert.equal(access.safeReturnPath('/assessments?year=2'), '/assessments?year=2');
  let auth = null;
  let enabled = true;
  const server = { authenticateRequest: async (request) => request.headers.get('authorization') === 'Bearer valid' ? auth : null };
  const { middleware } = load('middleware.ts', {
    './lib/serverAuth': server, './lib/memberAccess': access,
    './lib/semesterBilling': { semesterAccessRequired: () => false }, './lib/semesterAccess': {},
    './lib/maintenance': { getMaintenanceStatus: async () => ({ enabled, source: 'database' }), maintenanceEnabled: () => false }
  });
  const request = (cookie = '', path = '/') => new NextRequest(`https://atlas.test${path}`, { headers: cookie ? { cookie: `${access.MEMBER_SESSION_COOKIE}=${cookie}` } : {} });
  assert.equal((await middleware(request())).status, 307);
  assert.equal((await middleware(request('forged'))).status, 307);
  auth = { token: 'valid', profile: { role: 'student', close_circle: false, atlas_plus_free: true } };
  assert.equal(access.hasPriorityAccess(auth.profile), false);
  assert.equal((await middleware(request('valid'))).status, 307, 'a free grant must not bypass maintenance');
  auth.profile.atlas_plus_free = false;
  assert.equal((await middleware(request('valid'))).status, 307);
  auth.profile.close_circle = true;
  assert.equal((await middleware(request('valid'))).status, 200);
  auth.profile.close_circle = false;
  assert.equal((await middleware(request('valid'))).status, 307, 'revocation must apply to existing cookies');
  auth.profile.role = 'admin';
  assert.equal((await middleware(request('valid'))).status, 200);
  auth = null;
  assert.equal((await middleware(request('valid'))).status, 307, 'expired token must fail closed');
  assert.equal((await middleware(request('', '/auth/callback'))).status, 200);
  assert.equal((await middleware(request('', '/api/maintenance/member'))).status, 200);
  for (const path of ['/datenschutz', '/nutzungsbedingungen']) assert.equal((await middleware(request('', path))).status, 200);
  enabled = false;
  assert.equal((await middleware(request())).status, 200);
  const billingEnv = {};
  const legal = load('lib/legal.ts', {}, { process: { env: billingEnv } });
  const billing = load('lib/semesterBilling.ts', { './legal': legal }, { process: { env: billingEnv } });
  const route = load('app/api/maintenance/member/route.ts', { '@/lib/ariAccess': load('lib/ariAccess.ts'), '@/lib/heartProfile': load('lib/heartProfile.ts'), '@/lib/serverAuth': server, '@/lib/memberAccess': access, '@/lib/semesterBilling': billing });
  const post = () => route.POST(new Request('https://atlas.test/api/maintenance/member', { method: 'POST', headers: { Authorization: 'Bearer valid' } }));
  assert.equal((await post()).status, 401);
  auth = { token: 'valid', user: { id: 'student' }, profile: { role: 'student', close_circle: false } };
  assert.match((await post()).headers.get('set-cookie'), /Max-Age=0/i);
  auth.profile.atlas_plus_free = true;
  const grantedMember = await (await post()).json();
  assert.equal(grantedMember.freePlus, true);
  assert.equal(grantedMember.priority, false);
  assert.equal(grantedMember.closeCircle, false);
  auth.profile.atlas_plus_free = false;
  billingEnv.ATLAS_BILLING_MODE = 'live';
  billingEnv.ATLAS_BILLING_PREVIEW_USER_ID = 'preview';
  assert.equal(billing.publicSemesterCheckoutAvailable(), false);
  assert.equal(billing.canUseSemesterCheckout('student'), false);
  assert.match((await post()).headers.get('set-cookie'), /Max-Age=0/i);
  auth.user.id = 'preview';
  billingEnv.NEXT_PUBLIC_ATLAS_SEMESTER_PAYWALL = 'true';
  billingEnv.ATLAS_PUBLIC_CONTACT_ADDRESS = '  ';
  assert.equal(billing.canUseSemesterCheckout('preview'), false);
  assert.equal(billing.semesterAccessRequired(), false);
  billingEnv.ATLAS_PUBLIC_CONTACT_ADDRESS = 'Testadresse';
  assert.equal(billing.plusActive(billing.PLUS_START), false);
  Object.assign(billingEnv, {
    STRIPE_SECRET_KEY:'rk_live_fixture', STRIPE_WEBHOOK_SECRET:'whsec_fixture',
    ATLAS_BILLING_ORIGIN:'https://atlas-app.ch',STRIPE_SEMESTER_PRICE_ID:'price_fixture',SUPABASE_SECRET_KEY:'test'
  });
  assert.equal(billing.plusActive(Date.parse('2027-01-31T22:59:59Z')),false);
  assert.equal(billing.plusActive(Date.parse('2027-01-31T23:00:00Z')),true);
  billingEnv.ATLAS_PUBLIC_CONTACT_ADDRESS = '';
  assert.equal(billing.plusActive(billing.PLUS_START+1),false);
  billingEnv.ATLAS_PUBLIC_CONTACT_ADDRESS = 'Testadresse';
  billingEnv.ATLAS_PLUS_PAUSED='true';
  assert.equal(billing.plusActive(billing.PLUS_START+1),false);
  billingEnv.NEXT_PUBLIC_ATLAS_SEMESTER_PAYWALL = 'false';
  assert.equal(billing.canUseSemesterCheckout('preview'), false);
  assert.match((await post()).headers.get('set-cookie'), /Max-Age=0/i);
  auth.profile.close_circle = true;
  const response = await post();
  assert.equal((await response.json()).priority, true);
  assert.match(response.headers.get('set-cookie'), /HttpOnly/i);
  assert.match(response.headers.get('set-cookie'), /SameSite=lax/i);
  assert.match((await route.DELETE()).headers.get('set-cookie'), /Max-Age=0/i);
  console.log('Member access: ordinary/admin/close-circle, revocation, invalid sessions, cookies and safe redirects passed.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
