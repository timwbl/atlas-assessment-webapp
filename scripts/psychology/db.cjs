const { PGlite } = require("@electric-sql/pglite"),
  fs = require("fs"),
  a = require("node:assert/strict");
(async () => {
  const pg = new PGlite();
  await pg.exec(
    `create schema auth;create role authenticated;create role anon;
 create table auth.users (id int primary key, raw_user_meta_data jsonb,raw_app_meta_data jsonb);
 create function auth.jwt() returns jsonb language sql stable as $$select current_setting('demo.claims')::jsonb$$;
 grant usage on schema auth to authenticated;
 ` +
      [
        "summary_links",
        "summary_downloads",
        "assessment_block_recommendations",
        "assessment_reviews",
        "altfragen_access_requests",
        "atlas_download_events",
        "user_progress",
      ]
        .map(
          (t) =>
            `create table public.${t}(assessment_id text);alter table ${t} enable row level security;grant all on ${t} to authenticated;create policy demo on ${t} using(true);insert into ${t} values('med_1'),('psy_1');`,
        )
        .join(""),
  );
  const sql = fs.readFileSync("supabase/psychology.sql", "utf8");
  await pg.exec(sql);
  await pg.exec(sql);
  await pg.exec(`insert into auth.users values(1,'{}','{"provider":"email"}'),(2,'{"atlas_registration":"psychology"}','{"provider":"email"}'),(3,'{"atlas_registration":"psychology"}',null);
 update auth.users set raw_user_meta_data='{}',raw_app_meta_data='{}' where id=2;
 update auth.users set raw_user_meta_data='{"atlas_registration":"psychology"}' where id=1;`);
  a.deepEqual(
    (await pg.query("select raw_app_meta_data->>'atlas_area' as area from auth.users order by id")).rows.map(
      (r) => r.area,
    ),
    [null, "psychology", "psychology"],
  );
  await pg.exec(`set role authenticated;set demo.claims='{"app_metadata":{"atlas_area":"psychology"}}'`);
  a.deepEqual((await pg.query("select * from user_progress")).rows, [{ assessment_id: "psy_1" }]);
  a.equal((await pg.query("select * from summary_downloads")).rows.length, 0);
  await a.rejects(pg.exec("insert into user_progress values('med_2')"));
  await pg.exec("insert into user_progress values('psy_2');set demo.claims='{}'");
  a.equal((await pg.query("select * from summary_downloads")).rows.length, 2);
  await pg.close();
  console.log("SQL: multiple accounts, protected role, progress and medical isolation passed");
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
