// A deterministic, isolated Swiss exam week. Only used in the local browser test.
const {database,admin,id}=require("./db.cjs");
const snapshot="2026-12-23T19:34:27.000Z";
const clock=Date.parse(snapshot);
const midnight=Date.parse("2026-12-22T23:00:00Z");
const minute=60000,day=1440*minute;
const names=["Alina","Andrin","Chiara","David","Elin","Fabian","Giulia","Jonas","Lara","Levin","Mia","Nils","Nora","Noé","Sarina","Thierry","Yara","Zoe","Julian","Flurina","Ali","Sofia","Lea","Amir","Erik","Sophie","Janis","Marion","Elia","Samira","Livia","Luca","Noemi","Enya","Yusuf","Leonie","Sandro","Carla","Emil","Dario"];
const surnames=["Berger","Meier","Keller","Moser","Roth","Hofmann","Baumann","Dubois","Steiner","Gerber","Kaufmann","Wirth","Schärer","Frei","Koch","Morel","Studer","Wagner","Schmid","Brunner","Christen","Zimmermann","Kunz","Jost","Haller","Aebischer","Favre","Weber","Bieri","Nguyen","Müller","Blanc","Rossi","Graf","Suter","Wyss","Günes","Fischer","Ali","Traber","Schenk"];
const catalog=[
  ["KV16 · Herzmetabolismus","questions","j2-block1",2,"eMC1"],
  ["Altfragen · Herz und Kreislauf","past","j2-block1",2,"eMC1"],
  ["KV04 · Glomeruläre Filtration","questions","j2-block3",2,"eMC1"],
  ["Kurztraining · Verdauung","practice","j2-block2",2,"eMC1"],
  ["Altfragen · Niere","past","j2-block3",2,"eMC1"],
  ["KV09 · Säure-Basen-Haushalt","questions","j2-block3",2,"eMC1"],
  ["KV22 · Leberstoffwechsel","questions","j2-block2",2,"eMC1"],
  ["Zufallsrunde · eMC1","past","mixed",2,"eMC1"],
  ["KV07 · Zellbiologie","questions","block1",1,"eMC1"],
  ["Altfragen · Bewegungsapparat","past","block3",1,"eMC2"],
  ["Kurzrunde · 5 Fragen","daily","block2",1,"eMC2"],
  ["KV12 · Aktionspotenzial","questions","block1",1,"eMC1"],
  ["EKP · Selbsttestfragen","self",null,4,"EKP"],
  ["EKP · Altprüfungsfragen","past",null,4,"EKP"]
];
const iso=t=>new Date(t).toISOString();
const guid=n=>"f0000000-aaaa-4000-8000-"+String(n).padStart(12,"0");
async function buildFixture({scale=1}={}){
  const {db,as,call,report}=await database({snapshot});
  let seed=431;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const pick=arr=>arr[Math.floor(random()*arr.length)];
  const users=[],rounds=[],spans=[],events=[];
  let uid=1;
  const gid=()=>guid(uid++);
  const account=(i,y,name,age)=>{
    const created=midnight-age*day+Math.floor(random()*12)*60*minute;
    users.push({person:id(i),created:iso(created),signed:iso(Math.max(created,midnight-(1+Math.floor(random()*6))*day+(482+i*37%641)*minute)),y,name});
  };
  account(1,2,"Administration",100);
  for(let i=2;i<=320*scale;i++) {
    const n=i-2;
    const name=names[n%names.length]+" "+surnames[(n*7+Math.floor(n/names.length))%surnames.length];
    const y=n%10<6?2:n%10<9?1:4;
    account(i,y,name,i<=65 ? 86 : Math.floor(random()*110));
  }
  const span=(user,begin,end,area,rid=null,input=0)=>{
    if(begin>=clock||begin>=end)return;
    spans.push({person:user.person,stream:gid(),seq:1,begins:iso(begin),ends:iso(end),last_input:iso(input||Math.max(begin,Math.min(clock-16000,end-24000))),
      last_beat:iso(Math.min(clock-1000,end)),closed:end>clock?null:"hidden",area,school_year:user.y,semester:"hs",round_id:rid});
  };
  const event=(user,at,action,rid=null)=>{
    if(at>=clock)return;
    events.push({person:user.person,event_id:gid(),happened:iso(at),action,area:rid?"quiz":"home",
      round_id:rid,school_year:user.y,semester:"hs"});
  };
  function exercise(user,begin,end,index,mode="training",completed=true,resume=null,lastInput=0,restart=false) {
    const [title,kind,block,year,exam]=catalog[index],rid=gid();
    if (kind==="daily") mode="training";
    const quick=index===10||index===7?"random":kind==="practice"?"adaptive":"";
    const finish=completed&&end<clock;
    rounds.push({person:user.person,round_id:rid,catalog:"test-catalog-"+index,title,kind,mode,quick,school_year:user.y,
      content_year:year,semester:"hs",block,exam,started_at:iso(begin),completed_at:finish?iso(end):null,
      last_at:iso(finish?end:(resume||begin)),restart});
    event(user,begin,restart?"restart":"start",rid);
    if(resume) {
      span(user,begin,Math.min(begin+7*minute,resume-2*minute),"quiz",rid);
      event(user,resume,"resume",rid);
    }
    span(user,resume||begin,end,"quiz",rid,lastInput);
    if(finish)event(user,end,"finish",rid);
  }
  const pool=user=>user.y===2?[0,1,1,2,2,2,3,4,5,6,7]:user.y===1?[8,8,9,10,11]:[12,12,13];
  const peak=midnight+(19*60+42)*minute;
  for(const user of users.slice(2)) {
    for(let back=29;back>=0;back--){
      const base=midnight-back*day;
      const intensity=(back<7?.48:back<14?.415:.38)*(user.y===4?.62:1);
      if(base<Date.parse(user.created)||random()>intensity*(back%7===3||back%7===4?.78:1))continue;
      const sessions=1+(random()<.58?1:0)+(random()<.21?1:0);
      const morning=420+Math.floor(random()*245),afternoon=745+Math.floor(random()*229),evening=1040+Math.floor(random()*245);
      const candidates=sessions===1?[pick([morning,afternoon,evening,evening,evening])]:sessions===2?[pick([morning,afternoon]),evening]:[morning,afternoon,evening];
      for(const offset of candidates){
        const start=base+offset*minute+Math.floor(random()*59000);
        if(back===0 && start>peak-89*minute)continue;
        const length=(9+Math.floor(random()*33))*minute;
        const index=pick(pool(user));
        event(user,start,"open");
        span(user,start,start+2*minute,"home");
        if(random()>.17){
          const mode=pick(["training","training","training","review","exam"]);
          exercise(user,start+2*minute,start+length,index,mode,random()>.24);
          if(random()<.38)exercise(user,start+length+2*minute,start+length+15*minute,pick(pool(user)),mode,random()>.24);
        } else span(user,start+2*minute,start+length,pick(["documents","progress","exercises"]));
      }
    }
  }
  if(scale===1){
    for(let i=2;i<=39;i++){
      const user=users[i-1];
      const start=i===39 ? peak : peak-(3+Math.floor(random()*32))*minute;
      const end=i===38 ? peak+4*minute : peak+(6+Math.floor(random()*24))*minute;
      if(i===2){
        event(user,midnight+1143*minute,"open");
        span(user,midnight+1143*minute,midnight+1145*minute,"home");
        exercise(user,midnight+1145*minute,midnight+1158*minute,0);
        exercise(user,midnight+1161*minute,midnight+1189*minute,1,"exam",true,peak-5*minute);
      } else {
        exercise(user,start,end,pick(pool(user)),pick(["training","training","review","exam"]));
      }
    }
    for(let i=2;i<=13;i++) {
      const user=users[i-1],start=clock-(i===2?14:Math.floor(random()*14)+1)*minute-Math.floor(random()*50000);
      const last=clock-Math.min(clock-start-500,Math.floor(random()*135000)+1200);
      if(i===8||i===11) {
        event(user,start,"open");span(user,start,clock+40000,i===8?"progress":"documents",null,last);
      }else exercise(user,start,clock+40000,i===2?2:pick(pool(user)),i===2?"training":pick(["training","training","review","exam"]),
        false,i===2?clock-5*minute:null,last);
    }
    for(let i=20;i<=23;i++) exercise(users[i-1],clock-(i-6)*minute,clock-(i-16)*minute,pick(pool(users[i-1])));
    for(const user of users.slice(1,12))for(let back=1;back<30;back++){
      if((back+Number(user.person.slice(-2)))%5===0) continue;
      const start=midnight-day*back+Math.floor(490+random()*700)*minute;
      event(user,start,"open");span(user,start,start+2*minute,"home");
      exercise(user,start+2*minute,start+(13+Math.floor(random()*44))*minute,pick(pool(user)));
    }
  }
  await db.exec("update atlas_activity.policy set started_at='2026-11-20T00:00:00Z'");
  await db.query("insert into auth.users(id,email,created_at,last_sign_in_at,email_confirmed_at,encrypted_password)"+
    " select person,'demo.'||right(person::text,4)||'@example.invalid',created,signed,created,'synthetic' from jsonb_to_recordset($1) as t(person uuid,created timestamptz,signed timestamptz)",[JSON.stringify(users)]);
  await db.query("insert into public.profiles(id,display_name,study_year,role) select person,name,y,case when person=$1 then 'admin' else 'student' end"+
    " from jsonb_to_recordset($2) as t(person uuid,name text,y integer)",[admin,JSON.stringify(users)]);
  async function insert(table,rows){
    const columns=Object.keys(rows[0]).join(",");
    for(let i=0;i<rows.length;i+=1800)await db.query("insert into atlas_activity."+table+"("+columns+") select "+columns+
      " from jsonb_populate_recordset(null::atlas_activity."+table+",$1)",[JSON.stringify(rows.slice(i,i+1800))]);
  }
  await insert("rounds",rounds);await insert("spans",spans);await insert("events",events);
  await db.exec("analyze");
  await as();
  return {db,call,report,as,size:{users:users.length,rounds:rounds.length,spans:spans.length,events:events.length}};
}
module.exports={buildFixture,snapshot};
if(require.main===module) (async()=>{
  const {report,size,db,as}=await buildFixture({scale:Number(process.argv[2]||1)});
  console.log(size);
  for(const [op,params] of [["overview",{period:"week"}],["live",{}],["person",{period:"month",target:id(2)}],["history",{period:"month"}],["details",{period:"month",metric:"starts"}]]){
    const ms=performance.now();
    const data=await report(op,params);
    console.log(op,Math.round(performance.now()-ms)+"ms",Buffer.byteLength(JSON.stringify(data)),data.series?.peak||"",data.headline||"");
  }
  await as(null,null);
  const usage=await db.query("select relname,pg_total_relation_size(oid)::integer as bytes from pg_class where relnamespace='atlas_activity'::regnamespace and relkind='r' order by 1");
  console.log("Activity tables with indexes",usage.rows,usage.rows.reduce((a,b)=>a+b.bytes,0),"bytes");
  await db.close()
})().catch(e=>{console.error(e.message,e.detail,e.where?.slice(-1100),e.stack?.slice(0,440));process.exit(1)});
