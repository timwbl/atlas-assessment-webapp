const http = require("node:http"),
  { admin, id } = require("../activity/db.cjs");
const { buildFixture } = require("../activity/fixture.cjs");
const { seed, progress } = require("./fixtures.cjs");
const origin = "http://127.0.0.1:47960";
async function start() {
  const state = await buildFixture();
  await progress(state);
  await require("./operations.cjs").operations(state);
  // Fixtures only. Grant exactly the columns used by the three existing account controls.
  await state.as(null, null);
  await state.db.exec(
    "grant usage on schema auth to authenticated;grant select(id,close_circle,atlas_plus_free,atlas_supporter), update(close_circle,atlas_plus_free,atlas_supporter) on public.profiles to authenticated;grant update(approved,updated_at) on public.assessment_reviews to authenticated",
  );
  await state.as(admin);
  let storage = seed(),
    resets = 10,
    maintenance = false;
  let transitionAt;
  const user = {
    "fixture-admin": admin,
    "fixture-plus": id(2),
    "fixture-approved": id(3),
    "fixture-user": id(4),
  };
  const service = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1:47961"),
      p = url.pathname;
    const done = (data, code = 200) => {
      res.writeHead(code, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Headers":
          "authorization, apikey, content-type, prefer, range, accept, x-client-info",
        "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
      });
      res.end(JSON.stringify(data));
    };
    if (req.headers.origin && req.headers.origin !== origin) return done({}, 403);
    if (req.method === "OPTIONS") return done({});
    let body = "";
    // Large imports can split a multi-byte character across network chunks.
    req.setEncoding("utf8");
    for await (const chunk of req) body += chunk;
    const token = req.headers.authorization?.slice(7),
      person = user[token],
      role = person === admin ? "admin" : "student";
    try {
      const args = body ? JSON.parse(body) : {};
      if (p === "/reset" && !req.headers.origin) {
        storage = seed();
        transitionAt = "2026-12-01T00:00:00.123456+00:00";
        maintenance = false;
        storage.get("atlas-editorial/active").etag = String((resets += 500));
        return done({});
      }
      if (p.startsWith("/test/") && !req.headers.origin) {
        const key = decodeURIComponent(p.slice(6)),
          item = storage.get(key);
        if (req.method === "GET") {
          if (key.endsWith("/"))
            return done({
              blobs: [...storage.keys()]
                .filter((x) => x.startsWith(key))
                .map((x) => ({ key: x.slice(key.length) })),
            });
          return done(item || null);
        }
        if (
          (args.options?.onlyIfNew && item) ||
          (args.options?.onlyIfMatch && item?.etag !== args.options.onlyIfMatch)
        )
          return done({ modified: false });
        storage.set(key, { data: args.data, etag: String(1 + Number(item?.etag || 0)) });
        return done({ modified: true });
      }
      if (p === "/rest/v1/app_settings") {
        if (req.method === "POST" && role === "admin") maintenance = args[0].value.enabled;
        return done([{ value: { enabled: maintenance }, updated_at: new Date().toISOString() }]);
      }
      if (!person) return done({}, 401);
      if (p === "/auth/v1/user") return done({ id: person, email: role + "@example.invalid" });
      if (req.method === "PATCH" && p === "/rest/v1/altfragen_access_requests") {
        if (role !== "admin") return done({}, 403);
        if (args.status !== "approved" || !args.updated_at || req.headers.prefer !== "return=representation" ||
            url.searchParams.get("select") !== "id") return done({}, 400);
        if (url.searchParams.get("id") !== "eq.transition" ||
            url.searchParams.get("updated_at") !== "eq." + transitionAt) return done([]);
        transitionAt = args.updated_at;
        return done([{ id: "transition" }]);
      }
      if (req.method === "PATCH" && p === "/rest/v1/profiles") {
        if (role !== "admin") return done({}, 403);
        const [field] = Object.keys(args);
        const id = url.searchParams.get("id")?.replace(/^eq\./, "");
        if (
          !["close_circle", "atlas_plus_free", "atlas_supporter"].includes(field) ||
          Object.keys(args).length !== 1 ||
          typeof args[field] !== "boolean" ||
          !id ||
          id === admin
        )
          return done({}, 400);
        const values = await state.db.query(
          "update public.profiles set " + field + "=$2 where id=$1 returning id," + field,
          [id, args[field]],
        );
        return done(values.rows);
      }
      if (req.method === "PATCH" && p === "/rest/v1/assessment_reviews") {
        if (role !== "admin") return done({}, 403);
        const id = url.searchParams.get("id")?.replace(/^eq\./, "");
        if (!id || typeof args.approved !== "boolean") return done({}, 400);
        const values = await state.db.query(
          "update public.assessment_reviews set approved=$2,updated_at=now() where id=$1 returning *",
          [id, args.approved],
        );
        return done(values.rows);
      }
      if (!p.startsWith("/rest/v1/rpc/") && !["GET", "HEAD"].includes(req.method))
        return done({ message: "In der isolierten Vorschau ist dieser Schreibweg nicht eingerichtet." }, 405);
      if (p === "/rest/v1/profiles")
        return done([
          {
            id: person,
            email: role + "@example.invalid",
            display_name: "Testkonto",
            role,
            study_year: 2,
            close_circle: false,
            atlas_plus_free: token === "fixture-plus" || token === "fixture-approved",
          },
        ]);
      if (
        role === "admin" &&
        [
          "altfragen_access_requests",
          "summary_downloads",
          "assessment_reviews",
          "assessment_block_recommendations",
        ].includes(p.split("/").pop())
      ) {
        const table = p.split("/").pop();
        const result = await state.db.query("select *,updated_at::text as updated_at from public." + table);
        return done(
          result.rows.filter((x) => {
            if (table !== "summary_downloads") return true;
            const name=url.searchParams.get("file_name"), block=url.searchParams.get("block_id");
            const deck=/\.apkg$/i.test(x.file_name);
            if (name==="ilike.*.apkg" && !deck) return false;
            if (name==="not.ilike.*.apkg" && deck) return false;
            if (block==="not.like.altfragen-*" && x.block_id.startsWith("altfragen-")) return false;
            if (block==="like.*altfragen-*" && !x.block_id.includes("altfragen-")) return false;
            return true;
          }),
        );
      }
      if (p === "/rest/v1/altfragen_access_requests")
        return done(token === "fixture-approved" ? [{ status: "approved" }] : []);
      if (p.startsWith("/rest/v1/rpc/")) {
        if (role !== "admin") return done({}, 403);
        const fn = p.split("/").pop();
        if (fn === "atlas_admin_activity") return done(await state.report(args.view_name, args.params));
        if (fn === "atlas_editorial_operations" && args.params?.id === "transition")
          return done({ code: "PGRST202", message: "Could not find the function public.atlas_editorial_operations in the schema cache" }, 404);
        if (fn === "atlas_editorial_operations" && args.params?.id === "restricted")
          return done({ code: "42501", message: "permission denied for function atlas_editorial_operations" }, 403);
        if (fn === "atlas_editorial_operations")
          return done(await state.call(fn, [args.task, JSON.stringify(args.params)]));
        if (fn === "atlas_editorial_stats")
          return done(
            await state.call(fn, [
              args.catalog,
              args.question,
              args.selected_mode,
              args.days,
              args.attempt_kind,
            ]),
          );
        if (fn === "atlas_download_history") return done({ events: [], total: 0, pageSize: 5 });
        if (
          ![
            "atlas_admin_overview",
            "atlas_activity_directory",
            "atlas_activity_test_account",
            "atlas_admin_people",
            "atlas_admin_person",
          ].includes(fn)
        )
          return done({}, 404);
        return done(
          await state.call(
            fn,
            Object.values(args).map((v) => (typeof v === "object" ? JSON.stringify(v) : v)),
          ),
        );
      }
      return done([]);
    } catch (e) {
      console.error("fixture", p, e.message, e.where?.slice(0, 240));
      return done({}, 500);
    }
  });
  service.listen(47961, "127.0.0.1", () => console.log("Local fixture ready", state.size));
}
start().catch((e) => {
  console.error(e.message, e.detail, e.where, e.stack?.slice(0, 400));
  process.exit(1);
});
