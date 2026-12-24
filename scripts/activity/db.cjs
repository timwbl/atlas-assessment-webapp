// Synthetic PostgreSQL only. No remote URL, credentials or application env file.
const {PGlite} = require("@electric-sql/pglite");
const fs = require("node:fs");
const admin = "00000000-0000-4000-8000-000000000001";
const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12,"0");
async function database({snapshot,repeat=false}={}) {
  const db = new PGlite();
  await db.exec("set timezone = 'UTC';"+'\
    create role anon; create role authenticated; create schema auth; create schema cron; \
    create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default \'{}\',\
       created_at timestamptz default now(),last_sign_in_at timestamptz,email_confirmed_at timestamptz,encrypted_password text); \
    create table auth.identities(user_id uuid,provider text); \
    create table public.profiles(id uuid primary key references auth.users on delete cascade,email text,display_name text, \
      study_year int,role text default \'student\',close_circle boolean default false,atlas_plus_free boolean default false); \
    create table public.online_presence(session_id text); \
    create table public.user_progress(user_id uuid,assessment_id text,updated_at timestamptz,progress jsonb); \
    create table public.altfragen_access_requests(user_id uuid,status text,updated_at timestamptz); \
    create table public.assessment_reviews(approved boolean); \
    create table public.atlas_semester_orders(user_id uuid,semester_id text,status text,livemode boolean); \
    create function auth.uid() returns uuid stable language sql as $$select nullif(current_setting(\'request.jwt.claim.sub\',true),\'\')::uuid$$; \
    create function public.is_admin(who uuid) returns boolean stable security definer language sql as $$select exists(select 1 from public.profiles where id=who and role=\'admin\')$$; \
    create function cron.schedule(text,text,text) returns int language sql as $$select 1$$;');
  await db.exec(fs.readFileSync("supabase/admin-insights.sql","utf8"));
  for(let iteration=0;iteration<(repeat?2:1);iteration++){
    for(const file of ["activity","activity-reports"]){
      let sql=fs.readFileSync("supabase/"+file+".sql","utf8").replace("create extension if not exists pg_cron with schema pg_catalog;","");
      if(snapshot) sql=sql.replaceAll("now()","timestamptz '"+new Date(snapshot).toISOString()+"'");
      if(!sql.trim().endsWith("commit;")) sql+="\ncommit;";
      try { await db.exec(sql); } catch(e){
        const line=sql.slice(0,e.position).split("\n").length;
        console.error(file,line,e.message,e.detail,e.where,sql.split("\n").slice(line-2,line+1)); throw e;
      }
    }
  }
  const call = async (fn,params=[]) => (await db.query("select "+fn+"("+params.map((_,i)=>"$"+(i+1)).join(",")+") as result",params)).rows[0].result;
  async function as(user=admin,role="authenticated"){
    await db.exec("reset role;");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user || ""]);
    if(role) await db.exec("set role "+role);
  }
  return {db,call,as,report:(op,f={})=>call("atlas_admin_activity",[op,JSON.stringify(f)])};
}
module.exports = {database,admin,id};
if(require.main===module) database({repeat:true}).then(({db})=>db.close()).then(()=>console.log("Migrations OK")).catch(()=>process.exit(1));
