const { readFileSync } = require("node:fs");
const { id, admin } = require("../activity/db.cjs");
const read = (file) => readFileSync("supabase/" + file + ".sql", "utf8");
async function operations({ db, as }) {
  await as(null, null);
  const schema = read("schema");
  await db.exec(
    schema.slice(
      schema.indexOf("create table if not exists public.summary_downloads"),
      schema.indexOf("create table if not exists public.assessment_reviews"),
    ),
  );
  await db.exec(
    "alter table public.altfragen_access_requests add column id text unique,add column user_email text,add column display_name text,add column study_year int,add column created_at timestamptz; alter table public.atlas_semester_orders add column attempt_id uuid; create table public.atlas_xmas27(account uuid,live boolean,attempt uuid,slot smallint,state text,refunded int,expires_at timestamptz);create table cron.job(jobname text,active boolean,command text,jobid int,schedule text);create or replace function cron.schedule(text,text,text) returns int language sql as $$insert into cron.job values($1,true,$3,1,$2) returning jobid$$;create function cron.unschedule(int) returns boolean language sql as $$select true$$;",
  );
  await db.exec(
    "alter table public.assessment_reviews add column id text unique, add column assessment_id text,add column assessment_title text,add column lecture_code text,add column user_id uuid,add column user_email text,add column display_name text,add column rating int,add column comment text,add column updated_at timestamptz,add column created_at timestamptz;",
  );
  await db.exec(read("editorial-operations"));
  await db.exec(read("editorial-operations"));
  await db.exec(`
 insert into public.altfragen_access_requests(id,user_id,user_email,display_name,study_year,status,created_at,updated_at) select 'request-'||v,('00000000-0000-4000-8000-'||lpad(v::text,12,'0'))::uuid,'test-'||v||'@example.invalid',case when v<4 then 'Luca Muster' else 'Alex Beispiel' end,2,case when v=3 then 'approved' else 'pending' end,now()-interval '1 day'*v,now() from generate_series(2,4) v;
 insert into public.assessment_reviews values(false,'comment-demo','test-j2-kv16','Volumenstrom und Einheiten','KV16','${id(5)}','demo@example.invalid','Anna Beispiel',3,'Bei Frage 3 fehlt die Messreihe.',now(),now());
 insert into public.summary_downloads(id,title,semester,block_id,block_title,version,file_name,file_type,file_size,file_path) values('doc','Testskript Einheiten','HS2026','j2-block1','Block 1','1.0','KV16.pdf','application/pdf',2048,'test-v1.pdf');
 update public.summary_downloads set file_path='test-v2.pdf',version='2.0',updated_at=clock_timestamp() where id='doc';
 insert into public.summary_links(id,assessment_id,lecture_code,assessment_title,summary_id,block_id) values('broken','test-j2-kv16','KV16','Volumenstrom und Einheiten','missing','j2-block1');
 insert into public.assessment_block_recommendations values('HS2026:j2-block1','HS2026','j2-block1','Block 1',8,'Beispiel A',now());
 update public.assessment_block_recommendations set rating=9,comment='Beispiel B',updated_at=clock_timestamp();
 insert into public.atlas_xmas27 values ('${id(6)}',false,'${id(200)}',1,'paid',0,now()),('${id(5)}',false,'${id(201)}',2,'paid',0,now()),('${id(3)}',false,'${id(202)}',3,'refunded',400,now()),('${id(8)}',false,'${id(203)}',4,'open',0,now()+interval '5 minutes');
 insert into public.atlas_semester_orders(user_id,livemode,semester_id,attempt_id,status) values ('${id(6)}',false,'FS2027','${id(200)}','paid'),('${id(3)}',false,'FS2027','${id(202)}','refunded');
 `);
  await db.exec(
    "grant select on public.altfragen_access_requests,public.assessment_reviews,public.summary_downloads,public.assessment_block_recommendations to authenticated",
  );
  await as(admin);
}
module.exports = { operations };
