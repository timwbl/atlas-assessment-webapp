const assert = require("node:assert/strict");
const {randomUUID} = require("node:crypto");
const {database,admin,id} = require("./db.cjs");
const instant="2026-12-23T19:30:00.000Z";
const date=instant.slice(0,10);
const iso = (hm,day=date)=>day+"T"+hm+":00Z";
const local=(hm,day=date)=>day+"T"+hm+":00+01:00";
const isoMs=x=>new Date(x).toISOString();
const round={id:randomUUID(),catalog:"questions_16",title:"KV16 · Herzmetabolismus",year:2,
  semester:"hs",block:"j2-block1",exam:"eMC1",kind:"questions",mode:"training",quick:""};
const a=id(2), b=id(3),c=id(4),test=id(5),another=id(6);
const fixture=async(snapshot=instant)=>{
  const client=await database({snapshot,repeat:true});
  const {db}=client;
  await db.exec("insert into auth.users(id,email,created_at,last_sign_in_at,raw_user_meta_data) values "+
    [admin,a,b,c,test,another].map((person,i)=>"('"+person+"','test"+i+"@example.invalid','2026-01-01','2026-03-01','{\"atlas_study_settings\":{\"semester\":\"hs\"}}')").join(",")+
    ";insert into public.profiles(id,display_name,role,study_year) select id,left(email,5),case when id='"+admin+
    "' then 'admin' else 'student' end,case when id='"+c+"' then 1 else 2 end from auth.users;");
  return client;
};
async function testIntervals(){
  const {db,as,report,call}=await fixture();
  await as(admin);
  assert.equal((await report("overview")).coverage,null);
  await as(a);
  assert.equal((await call("atlas_activity_config")).enabled,false);
  await assert.rejects(report("person",{target:b}),/Admin account required/);
  await assert.rejects(call("atlas_activity_test_account",[b,true]),/Admin account required/);
  await assert.rejects(call("atlas_admin_person",[b]),/Admin account required/);
  await assert.rejects(call("atlas_activity_directory",["","all","all","all","all","activity",0,"{}"]),/Admin account required/);
  await assert.rejects(db.query("select * from atlas_activity.spans"),/permission denied/);
  await as(null,"anon");
  await assert.rejects(report("overview"),/permission denied/);
  await assert.rejects(call("atlas_activity_config"),/permission denied/);
  await assert.rejects(call("atlas_activity_record",[randomUUID(),"[]"]),/permission denied/);
  await assert.rejects(db.query("select * from public.online_presence"),/permission denied/);
  await as(null,null);
  await db.exec("update atlas_activity.policy set started_at='2026-11-22';"+
    "update auth.users set created_at='"+local("10:00")+"' where id='"+b+"';"+
    "update auth.users set created_at='"+local("22:00","2026-12-22")+"' where id='"+c+"';");
  async function span(person,from,to,rid=null,area="home"){
    await db.query("insert into atlas_activity.spans(person,stream,seq,begins,ends,last_input,last_beat,area,school_year,round_id) values($1,gen_random_uuid(),1,$2,$3,$2,$2,$4,2,$5)",[person,from,to,area,rid]);
  }
  for(const [person,from,to] of [[a,"18:00","18:10"],[b,"18:05","18:20"],[c,"18:15","18:30"],
    [a,"18:01","18:09"],[test,"18:00","18:30"],[admin,"18:00","18:30"]]){
    await span(person,local(from),local(to));
  }
  await as();
  await call("atlas_activity_test_account",[test,true]);
  let r=await report("overview");
  assert.equal(r.series.active,3);
  assert.equal(r.series.peak.value,2);
  assert.equal(isoMs(r.series.peak.at),isoMs(local("18:05")));
  assert.equal(isoMs(r.series.peak.end),isoMs(local("18:10")));
  assert.equal(r.headline.now,0);
  assert.equal(r.headline.day,3);
  assert.equal(r.headline.week,3);
  assert.equal(r.series.registrations,1); assert.equal(r.previous.registrations,0,"yesterday only through 20.30");
  assert.equal(r.insights.sessions,3);
  assert.equal(r.insights.new,1);assert.equal(r.insights.returning,0);
  assert.equal(r.insights.mean,800); assert.equal(r.insights.median,900);
  assert.equal(r.insights.accounts,4);
  const cell=r.heat.find(h=>h.day===3 && h.hour===18);
  assert.equal(cell.active,3); assert.equal(cell.concurrent,0.667); assert.equal(cell.samples,1);
  assert.ok(r.heat.find(h=>h.day===3 && h.hour===20).partial);
  assert.equal(r.heat.find(h=>h.hour===21),undefined);
  assert.equal((await report("overview",{includeStaff:true})).series.peak.value,4);
  assert.equal((await report("overview",{year:"2"})).series.active,2);
  assert.equal((await report("overview",{mode:"exam"})).series.active,0);
  const peak=await report("details",{metric:"concurrent",from:r.series.peak.at,to:"2026-12-23T17:05:00.001Z"});
  assert.deepEqual(peak.rows.items.map(row=>row.id).sort(),[a,b]);
  assert.equal((await report("details",{metric:"active",weekday:3,hour:18})).rows.total,3);
  assert.equal((await report("details",{metric:"registrations"})).rows.total,1);
  assert.equal((await report("person",{target:admin})).excluded,true);
  assert.equal((await report("person",{target:a})).profile.seconds,600);
  assert.equal((await report("timeline",{target:a})).feed.items[0].event,"estimated");
  const directory=await call("atlas_activity_directory",["","all","all","all","all","lastActive",0,'{"period":"month"}']);
  assert.equal(directory.total,6); assert.equal(directory.people[0].id,c);
  const account=await call("atlas_admin_person",[test]);
  assert.equal(account.testAccount,true);
  await as(null,null);
  assert.ok((await db.query("select * from atlas_activity.audit where target=$1",[a])).rows.length>=2);
  // Two visits <15 min apart belong to one session, their gap never counts.
  await span(a,local("18:24"),local("18:25"));
  await span(a,local("18:40"),local("18:41"));
  await span(a,local("23:57","2026-12-22"),local("00:04"));
  await as();
  assert.equal((await report("overview")).insights.returning,1);
  const p=(await report("person",{target:a})).profile;
  assert.equal(p.sessions,3);assert.equal(p.seconds,960);assert.equal(p.days,1);
  const calendar=(await report("person",{period:"week",target:a})).profile.calendar;
  assert.equal(calendar.at(-2).seconds,180);assert.equal(calendar.at(-1).seconds,960);
  await as(null,null);
  await db.exec("update atlas_activity.policy set started_at='2026-12-23T17:12:00Z';");
  const valid={id:"known",assessmentId:"legacy",startedAt:"2026-12-23T15:31:00.000Z",completedAt:"2026-12-23T15:34:00.000Z",answers:["private"]};
  const attempts=[valid,valid,{...valid,id:"future",completedAt:"2026-12-23T19:00:00.000Z"},
    {...valid,id:"reversed",startedAt:valid.completedAt,completedAt:valid.startedAt},
    {...valid,id:"invalid",startedAt:"2026-11-31T14:55:00.000Z"},
    {...valid,id:"old",startedAt:"2026-11-01T15:31:00.000Z"},
    {...valid,id:"yesterday",startedAt:"2026-12-22T15:31:00.000Z",completedAt:"2026-12-22T16:00:00.000Z"}];
  await db.query("insert into user_progress values ($1,'legacy',now(),$2)",[a,JSON.stringify({attempts})]);
  await as();
  const legacy=(await report("person",{target:a})).profile.legacy;
  assert.deepEqual(legacy.map(x=>x.id),["known"]);
  assert.ok(!JSON.stringify(legacy).includes("private"));
  assert.equal((await report("person",{target:a,period:"week"})).profile.legacy.length,2);
  assert.equal((await report("person",{target:a,kind:"past"})).profile.legacy.length,0);
  await as(null,null);
  await db.query("insert into user_progress values ($1,'ongoing',now(),$2)",[a,JSON.stringify({
    activeSession:{assessmentId:"ongoing",startedAt:"2026-12-23T16:00:00.000Z",answers:{test:"secret"}}
  })]);
  await as();
  const historical=(await report("person",{target:a})).profile.legacy;
  assert.equal(historical[0].completed,null);assert.equal(historical[0].catalog,"ongoing");
  assert.ok(!JSON.stringify(historical).includes("secret"));
  r=await report("overview");
  assert.equal(r.previous.active,null);assert.equal(r.series.points[0].concurrent,null);
  assert.equal(r.heat.find(h=>h.hour===18).partial,true);
  assert.equal(r.heat.find(h=>h.hour===19).active,0);
  assert.equal(r.heat.find(h=>h.hour===17),undefined);
  await db.close();
  console.log("Intervals, exact peak 3 / 2, duplicates, filters, scopes, partial coverage, sessions, audit and roles OK");
}
async function testIngest(){
  const {db,as,call,report}=await fixture();
  await db.exec("update atlas_activity.policy set started_at='2026-12-22T13:00Z'");
  await as(a);
  const {epoch}=await call("atlas_activity_config");
  const record=(...items)=>call("atlas_activity_record",[epoch,JSON.stringify(items)]);
  const stream=randomUUID();
  let serial=0;
  const msg=(ms,action,meta=round,tab=stream)=>({
    stream:tab,seq:++serial,at:Date.parse(instant)+ms,input:Date.parse(instant)+ms,area:meta?"quiz":"home",
    ...(action?{event:action,key:randomUUID()}:{}),...(meta?{round:meta}:{})
  });
  const start=msg(-900000,"start");
  assert.equal(await call("atlas_activity_record",[randomUUID(),JSON.stringify([start])]),false);
  await assert.rejects(record({...start,user_id:b}),/invalid_parameter_value|22023/);
  await assert.rejects(record({...start,round:{...round,answers:["private"]}}),/invalid_parameter_value|22023/);
  await assert.rejects(record({...start,round:{...round,title:["private"]}}),/invalid_parameter_value|22023/);
  await assert.rejects(record({...start,round:{...round,kind:undefined}}),/invalid_parameter_value|22023/);
  await assert.rejects(record(...Array(33).fill(start)),/invalid_parameter_value|22023/);
  assert.equal(await record(start),true);
  await record(start,{...start,key:randomUUID()});
  await record(msg(-870000),msg(-840000),{...msg(-835000),hidden:true});
  const resume=msg(-700000,"resume");
  const done=msg(-665000,"finish");
  await record(resume,resume,done,done);
  const next={...round,id:randomUUID(),mode:"review",quick:"random"};
  await record(msg(-520000,"restart",next),msg(-490000,null,next));
  await record(msg(-500000,null,next));
  const offline={...round,id:randomUUID(),catalog:"offline"};
  const offlineStart=msg(-350000,"start",offline,randomUUID()),offlineEnd=msg(-310000,"finish",offline,offlineStart.stream);
  await record(offlineEnd,offlineStart);
  const last=msg(-32000,"resume",next);
  await record(last,msg(-15000,null,next,randomUUID()));
  await as();
  const f={period:"today",kind:"questions",year:"2",semester:"hs",block:"j2-block1",exam:"eMC1"};
  const r=await report("overview",f);
  assert.equal(r.headline.now,1);assert.equal(r.series.active,1);
  assert.equal(r.series.starts,3);assert.equal(r.series.finishes,2);assert.equal(r.insights.closed,2);
  assert.equal((await report("history",{kind:"random"})).series.starts,1);
  assert.equal((await report("history",{exercise:"herzMETABOLISMUS"})).series.starts,3);
  assert.equal((await report("history",{exercise:"absent"})).series.starts,0);
  assert.equal((await report("details",{metric:"starts",kind:"random",format:"questions"})).rows.total,1);
  assert.equal((await report("details",{metric:"starts",kind:"random",format:"past"})).rows.total,0);
  assert.equal((await report("timeline",{target:a,profileHour:3})).feed.items.length,0);
  const rows=(await report("details",{...f,metric:"starts"})).rows;
  assert.equal(rows.total,3);
  const finished=rows.items.find(row=>row.roundId===round.id);
  assert.equal(finished.resumes,1);assert.equal(finished.seconds,100);
  assert.equal(rows.items.find(row=>row.roundId===next.id).completed,null);
  assert.equal(rows.items.find(row=>row.roundId===next.id).restart,true);
  const timeline=(await report("timeline",{target:a})).feed.items;
  assert.equal(timeline.filter(row=>row.event==="restart").length,1);
  assert.equal(timeline.filter(row=>row.event==="start").length,2);
  assert.equal(timeline.filter(row=>row.event==="finish").length,2);
  assert.equal(timeline.filter(row=>row.event==="resume").length,2);
  assert.ok(!JSON.stringify(timeline).includes("answers"));
  assert.equal((await report("live")).live.total,1);
  assert.equal((await report("live",{mode:"exam"})).live.total,0);
  await as(b);
  const hidden={...msg(-9000,null,null),hidden:true};
  await record(hidden,{...hidden,seq:hidden.seq-1,at:hidden.at-1000,hidden:false});
  await as(c);
  const old=msg(-301000,"open",null);
  await record(old,{...msg(-6200,null,null),input:old.at});
  await as(another);
  await record(msg(-76000,"open",null));
  await as();
  assert.equal((await report("live")).live.total,1,"hidden, idle or missing heartbeats cannot renew presence");
  await as(null,null);
  await db.exec("insert into atlas_activity.audit(actor,target,scope,accessed_at) select id,null,'old','2026-10-01' from auth.users;select atlas_activity.purge()");
  assert.equal((await db.query("select * from atlas_activity.audit where scope='old'")).rows.length,0);
  await db.exec(`insert into atlas_activity.spans(person,stream,seq,begins,ends,last_input,last_beat,area)
     select id,gen_random_uuid(),1,'2026-11-23 19:29Z','2026-11-23 19:31Z','2026-11-23 19:29Z','2026-11-23 19:29Z','progress' from auth.users;
     insert into atlas_activity.rounds(person,round_id,catalog,title,kind,mode,quick,started_at,last_at)
     select id,'expired','one','old','past','exam','','2026-10-01','2026-10-01' from auth.users;
     insert into atlas_activity.events(person,event_id,happened,action,area)
     select id,gen_random_uuid(),'2026-10-01','open','home' from auth.users;
     select atlas_activity.purge();`);
  assert.equal((await db.query("select * from atlas_activity.rounds where round_id='expired'")).rows.length,0);
  assert.equal((await db.query("select * from atlas_activity.events where happened<'2026-11-23 19:30Z'")).rows.length,0);
  assert.equal((await db.query("select * from atlas_activity.spans where begins<'2026-11-23 19:30Z' or last_input<'2026-11-23 19:30Z' or last_beat<'2026-11-23 19:30Z'")).rows.length,0);
  await db.query("delete from auth.users where id=$1",[a]);
  for (const name of ["spans","events","rounds"]) assert.equal((await db.query("select * from atlas_activity."+name+" where person=$1",[a])).rows.length,0);
  assert.equal((await db.query("select * from atlas_activity.audit where target=$1",[a])).rows.length,0);
  await db.close();
  console.log("Lifecycle, stale/out-of-order delivery, replays, active time, deletion and TTL OK");
}
// Compare SQL ranges against an independent second-by-second reference. The
// first intervals include an exact handover and an overlapping second tab.
async function testUnion() {
  const {db,as,report}=await fixture();
  await db.exec("update atlas_activity.policy set started_at='2026-12-01';");
  const base=Date.parse(local("18:00"));
  const stamp=s=>new Date(base+s*1000).toISOString();
  const timeline=Array.from({length:7200},()=>new Set());
  const spans=[];
  const add=(person,lo,hi)=>{
    spans.push({person,starts:stamp(lo),ends:stamp(hi)});
    for(let s=lo;s<hi;s++)timeline[s].add(person);
  };
  add(a,0,250);add(a,71,185);add(b,250,460);add(c,170,540);
  let state=251;
  function random(n){
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return Math.floor((state/4294967296)*n);
  }
  for(const person of [a,b,c,another])for(let i=0;i<26;i++){
    const t=600+random(6550);add(person,t,Math.min(7200,t+1+random(390)));
  }
  await db.query("insert into atlas_activity.spans (person,stream,seq,begins,ends,last_input,last_beat,area) "+
    "select person,gen_random_uuid(),1,starts,ends,starts,starts,'home' from jsonb_to_recordset($1) as t(person uuid,starts timestamptz,ends timestamptz)",[JSON.stringify(spans)]);
  await as();
  const r=await report("overview");
  for(let bin=0;bin<12;bin++){
    const section=timeline.slice(bin*600,(bin+1)*600);
    const peak=Math.max(...section.map(x=>x.size));
    const expected=new Set(section.flatMap(x=>[...x]));
    const p=r.series.points.find(p=>Date.parse(p.at)===base+bin*600000);
    assert.equal(p.concurrent,peak);assert.equal(p.active,expected.size);
    if(!peak)continue;
    const offset=section.findIndex(x=>x.size===peak);
    assert.equal(isoMs(p.peakAt),stamp(bin*600+offset));
    const list=await report("details",{metric:"concurrent",from:p.peakAt,to:p.peakEnd});
    assert.deepEqual(list.rows.items.map(x=>x.id).sort(),[...section[offset]].sort());
  }
  for(const person of [a,b,c,another]){
    const profile=(await report("person",{target:person})).profile;
    assert.equal(profile.seconds,timeline.filter(x=>x.has(person)).length);
  }
  for(const hour of [18,19]){
    const seconds=timeline.slice((hour-18)*3600,(hour-17)*3600).reduce((n,x)=>n+x.size,0);
    const cell=r.heat.find(x=>x.day===3 && x.hour===hour);
    assert.ok(Math.abs(cell.concurrent-seconds/3600)<=0.000501);
  }
  await db.close();
  console.log("108 intervals vs 7,200 independent samples: unique, concurrent, drill-down, hours and durations OK");
}

async function dst(){
  for(const [day,clock,hours] of [["2026-03-29","2026-03-30T10:15:00Z",23],["2026-10-25","2026-10-26T11:15:00Z",25]]){
    const {db,as,report}=await fixture(clock);
    await db.exec("update atlas_activity.policy set started_at='2026-01-01';");
    await as();
    const r=await report("overview",{period:"custom",start:day,end:day});
    assert.equal((Date.parse(r.to)-Date.parse(r.from))/3600000,hours);
    assert.equal(r.series.points.length,hours*6);
    assert.equal(r.heat.length,Math.min(24,hours));
    if(hours===25) assert.equal(r.heat.find(h=>h.hour===2).samples,1);
    const long=(await report("history",{period:"month"})).series.points;
    const clockFormatter=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Zurich",hour:"2-digit",hourCycle:"h23"});
    assert.ok(long.every(item=>Number(clockFormatter.format(new Date(item.at)))%4===0),"4 hour ticks aligned to civil day");
    const today=await report("overview");
    assert.equal(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Zurich",timeStyle:"short"}).format(new Date(today.previous.hi)),"12:15");
    await db.close();
  }
  console.log("Zurich spring 23h and fall 25h, comparable day cutoffs OK");
}
(async()=>{await testIntervals();await testUnion();await testIngest();await dst()})().catch(e=>{
 console.error(e.message,e.detail,e.stack?.slice(0,750),e.where?.slice(-1300),e.hint);process.exit(1)
});
