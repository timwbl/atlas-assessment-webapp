const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {createHash}=require("node:crypto");
require("../ux/ts-loader.cjs");
const {ariAccess,evaluateAriAccess}=require("../../lib/ariAccess");
const {feedback,sceneAllowed}=require("../../components/companion/feedback");
const {isAnswered,evaluateQuestion}=require("../../lib/score");
const {initialVisibility,store,readAnchor,pendingChoice,readReduction}=require("../../components/companion/companionStorage");
const {nearest,fromAnchor,toAnchor,lanes,excursion,barPosition,planTrip,clearTrip}=require("../../components/companion/space");
const {airFrame,balloonClearance,colours,nextColour}=require("../../components/companion/air");
const {director,timing,gait}=require("../../components/companion/motion");
const {step,stride}=require("../../components/companion/rig");

test("only two synthetic Auth IDs, no role, colour or membership shortcut",()=>{
  const ids=Array.from({length:5},(_,i)=>"00000000-0000-4000-9000-00000000000"+i);
  const [a,b,student,admin,circle]=ids;
  const accounts=new Set([a,b].map(id=>createHash("sha256").update(id).digest("hex")));
  for(const id of [...ids,"","admin","person@example.test"]) {
    assert.equal(evaluateAriAccess(id,"pilot",accounts)?.defaultOn??null, [a,b].includes(id)?true:null);
    assert.equal(evaluateAriAccess(id,"off",accounts),null);
    assert.equal(evaluateAriAccess(id,"invalid",accounts),null);
    assert.equal(evaluateAriAccess(id,"all",accounts)?.defaultOn??null,ids.includes(id)?false:null);
    assert.equal(ariAccess(id),null);
  }
  const bindings=fs.readFileSync("lib/ariAccess.ts","utf8").match(/[a-f0-9]{64}/g);
  assert.equal(bindings.length,2);assert.equal(new Set(bindings).size,2);
  const env={};
  const simulated=fixture("lib/ariAccess.ts",{"node:crypto":{createHash:()=>({
    update:id=>({digest:()=>bindings[ids.indexOf(id)]})
  })}},{process:{env}});
  for(const mode of [undefined,"pilot","off","all","invalid",""]) {
    env.ATLAS_ARI_MODE=mode;
    for(const id of [a,b,student,admin,circle]){
      const grant=(mode===undefined||mode==="pilot")&&[a,b].includes(id);
      assert.equal(simulated.ariAccess(id)?.defaultOn??null,grant?true:null);
    }
  }
  const route=fs.readFileSync("app/api/maintenance/member/route.ts","utf8");
  assert.match(route,/ari: ariAccess\(auth.user.id\)/);
  const first=bindings[0];
  assert(fs.readFileSync("lib/heartProfile.ts","utf8").includes(first));
  for(const file of fs.readdirSync("components/companion"))for(const hash of bindings)assert(!fs.readFileSync("components/companion/"+file,"utf8").includes(hash));
});

test("old false vs intentional false, reload, all, offline and separate accounts",()=>{
  const values=new Map();
  global.localStorage={getItem:key=>values.get(key),setItem:(key,v)=>values.set(key,v),removeItem:key=>values.delete(key)};
  const off={version:1,ariEnabled:false},on={version:1,ariEnabled:true};
  assert(initialVisibility(true,false));
  assert(!initialVisibility(false,false));
  assert(initialVisibility(false,true));
  assert(!initialVisibility(true,false,off));
  assert(initialVisibility(false,false,on));
  store("a","pending",off);store("a","anchor",{x:.3,y:.8});store("a","reduce",true);
  assert(!initialVisibility(true,true,on,pendingChoice("a")));
  assert(initialVisibility(true,false,undefined,pendingChoice("b")));
  assert.deepEqual(readAnchor("a"),{x:.3,y:.8});assert.equal(readAnchor("b"),null);
  assert(readReduction("a"));assert(!readReduction("b"));
  store("a","pending",null);assert(initialVisibility(true,false,on,pendingChoice("a")));
  store("a","anchor",{x:-8,y:5});assert.equal(readAnchor("a"),null);
  global.localStorage={getItem(){throw Error()},setItem(){throw Error()}};
  store("a","pending",off);assert.equal(readAnchor("a"),null);assert(!readReduction("a"));
  delete global.localStorage;
});

test("closed during route resolution, exam, account mismatch, admin and preview",()=>{
  const path="/quiz/q";
  for(const scene of [null,{state:"blocked",owner:"a",path},{state:"training",owner:"b",path},
    {state:"training",owner:"a",path:"/quiz/other"}])assert(!sceneAllowed(path,"a",scene));
  for(const p of ["/admin","/admin/users","/auth/reset","/maintenance"])assert(!sceneAllowed(p,"a",null));
  assert(!sceneAllowed("/","",null));
  for(const state of ["training","result"])assert(sceneAllowed(path,"a",{owner:"a",state,path}));
});

test("score and completeness precede feedback, only third error, review and exam",()=>{
  const q={type:"KPRIM",options:[1,2,3,4].map(id=>({id,correct:true}))};
  const evaluate=(kprim,n=0,mode="training")=>feedback(isAnswered(q,{kprim}),evaluateQuestion(q,{kprim}).status,mode,n);
  assert.equal(evaluateQuestion(q,{kprim:{1:true,2:true,3:true}}).status,"partial");
  assert.deepEqual(evaluate({1:true,2:true,3:true},2),{errors:0});
  assert.deepEqual(evaluate({}),{errors:0});
  assert.deepEqual(evaluate({1:true,2:true,3:true,4:false},2),{errors:0,reaction:"partial"});
  assert.equal(evaluate({1:true,2:true,3:true,4:true}).reaction,"correct");
  assert.equal(evaluate({1:true,2:true,3:true,4:true},2,"review").reaction,"review");
  assert.equal(evaluate({1:true,2:true,3:true,4:true},2,"exam").reaction,undefined);
  let errors=0;
  for(const reaction of ["encourage","encourage","paw","encourage","encourage"]){
    const result=evaluate({1:false,2:false,3:false,4:false},errors);
    assert.equal(result.reaction,reaction); errors=result.errors;
  }
});

test("expanded blocks, uninterrupted route, nearest drop, rotation and four toolbar corners",()=>{
  for(const [width,height] of [[390,844],[844,390],[768,1024],[1440,900],[320,490]]){
    const w=width<=760||height<=500?84:108, h=width<=760||height<=500?64:82;
    const space={width:w,height:h,bounds:{left:6,top:8,right:width-w-6,bottom:height-h-8},
      blocks:[{left:width*.5-w-5,right:width*.5+15,top:100-h,bottom:height-125}]};
    for(const x of [0,1])for(const y of [0,1]){
      const p=fromAnchor({x,y},space);
      assert.deepEqual(toAnchor(p,space),{x,y});
      const bar=barPosition(space,p,228,52);
      assert(p.x+bar.x>=0&&p.x+bar.x+228<=width&&p.y+bar.y>=0&&p.y+bar.y+52<=height);
      assert.equal(bar.below,y===0);
    }
    const blocked=fromAnchor({x:.5,y:.45},space);
    const drop=nearest(space,blocked);assert.notDeepEqual(drop,blocked);
    assert(lanes(space,drop.y).some(([l,r])=>drop.x>=l&&drop.x<=r));
    const x=excursion(space,{x:7,y:blocked.y},1);
    assert(x===null||x<=space.blocks[0].left);
    assert.equal(nearest({...space,blocks:[{left:-500,right:5000,top:-500,bottom:5000}]},blocked),null);
  }
});

test("ARI menus avoid fixed headers, sidebars and docks within the visible viewport",()=>{
  for(const [width,height,w,h,sidebar] of [[320,560,84,64,0],[844,390,84,64,0],[1440,900,108,82,224]]){
    const left=24,top=32,right=left+width,bottom=top+height;
    const space={width:w,height:h,bounds:{left:left+5,top:top+5,right:right-w-5,bottom:bottom-h-5},blocks:[]};
    const header={left,right,top,bottom:top+59},dock={left,right,top:bottom-68,bottom};
    const obstacles=[header,dock];
    if(sidebar)obstacles.push({left,right:left+sidebar,top,bottom});
    for(const x of [left+sidebar+5,space.bounds.right]){
      for(const menuWidth of [140,184,228]){
        for(const [y,below] of [[header.bottom+5,true],[header.bottom+61,true],[header.bottom+62,false],[dock.top-h-5,false]]){
          const bar=barPosition(space,{x,y},menuWidth,52,obstacles);
          assert.equal(bar.below,below);
          assert(x+bar.x>=left+sidebar+5 && x+bar.x+menuWidth<=right-5);
          assert(y+bar.y>=header.bottom+5 && y+bar.y+52<=dock.top-5);
          assert(below?bar.y>=h+5:bar.y+52<=-5);
        }
      }
    }
  }
});

test("stance feet remain planted at normal and quarter speed, both directions",()=>{
  for(const stepMs of [4,16]) for(const direction of [-1,1]){
    let last;
    for(let ms=0;ms<6300;ms+=stepMs){
      const sample=gait(ms,10*stride,224);
      assert(sample.progress>=0&&sample.progress<=1);
      const phase=sample.cycles%1;
      const foot=step(sample.cycles);
      const worldX=direction*(sample.progress*10*stride-foot.x);
      if(last && phase<=.62&&last.phase<=phase&&last.phase<=.62){
        assert(Math.abs(worldX-last.worldX)<1e-7);assert.equal(foot.y,0);
      }
      last={worldX,phase};
    }
  }
});

test("unobstructed ascent, detour to a free edge and conservative jump clearance",()=>{
  const p={x:400,y:620};
  const header={left:-100,right:1100,top:-100,bottom:64};
  const panel={left:220,right:690,top:205,bottom:603};
  const space={bounds:{left:5,right:885,top:5,bottom:632},width:108,height:82,blocks:[header,panel]};
  assert(excursion(space,p,.35,-1)<p.x);
  assert(excursion(space,p,.35,1)>p.x);
  const trip=planTrip(space,p,"balloon",1);
  assert(trip.x<=panel.left && clearTrip(space,trip));
  assert(Math.abs(trip.y-trip.height-space.width*balloonClearance-header.bottom)<.01);
  assert.equal(planTrip(space,p,"jump",1),null);
  const hop=planTrip(space,{...p,x:700},"jump",1);
  assert.equal(hop.dx,0);assert(clearTrip(space,hop));
  assert(planTrip(space,{...p,x:700},"jump",-1).dx>0);
  const blocked={...space,blocks:[header,{...panel,left:-1,right:1000}]};
  assert(!clearTrip(blocked,trip));
  assert.equal(planTrip(blocked,p,"balloon",1),null);
});

test("take-off, mid-air grip, full height, landing and a different colour per flight",()=>{
  let last;
  for(let i=0;i<150;i++){
    const colour=nextColour();assert(colours.includes(colour));assert.notEqual(colour,last);last=colour;
  }
  for(const [kind,height] of [["jump",55],["balloon",90],["balloon",1024]]){
    let max=0,done=false;
    for(let ms=0;ms<=9000;ms+=4){
      const a=airFrame(kind,ms,height,last);
      assert(a.offset>=0&&a.offset<=height);
      if(kind==="balloon"&&a.offset>0){assert.equal(a.grip,1);assert.equal(a.opacity,1);assert.equal(a.release,0)}
      max=Math.max(max,a.offset);
      if(a.done){assert.equal(a.offset,0);assert.equal(a.opacity,0);assert.equal(a.grip,0);done=true;break}
    }
    assert(done&&max>height*.999);
  }
});

test("one clock, interruptible travel, sleep, interaction priority and teardown",()=>{
  const save={performance:global.performance,window:global.window,raf:global.requestAnimationFrame,caf:global.cancelAnimationFrame,random:Math.random,clear:global.clearTimeout};
  let now=0,id=0,point={x:105,y:0},pose="";
  const pending=new Map();
  function add(fn,ms){pending.set(++id,{at:now+ms,fn});return id}
  function advance(ms){
    const until=now+ms;
    while(pending.size){
      assert.equal(pending.size,1);
      const [key,task]=Array.from(pending)[0];
      if(task.at>until)break;
      now=task.at;pending.delete(key);task.fn();
    }
    now=until;
  }
  global.performance={now:()=>now};
  global.window={setTimeout:add};
  global.cancelAnimationFrame=global.clearTimeout=i=>pending.delete(i);
  global.requestAnimationFrame=fn=>add(fn,16);Math.random=()=>0;
  try{
    const d=director({paint:p=>pose=p,move:p=>point=p,width:()=>108,walkTo:()=>5,trip:()=>null,point:()=>point});
    d.resume(true,false);advance(timing.first[0]+1500);
    assert.equal(pose,"walk");assert(point.x<105&&point.x>5);
    const strideStart=point.x;
    d.holdTravel();advance(1000);d.holdTravel();advance(4000);
    assert.equal(point.x,strideStart);assert.equal(pose,"walk");assert.equal(pending.size,0);
    d.resume(true,false);advance(48);
    assert(point.x<strideStart&&point.x>strideStart-5,"walk continues from the frozen stride");
    const caught=point.x;d.interact(true);advance(2000);assert.equal(point.x,caught);
    d.pet(false);d.pet(false);d.react("paw");assert.equal(pose,"pet");
    advance(1100);assert.equal(pose,"look");d.interact(false);
    d.resume(false,false);advance(timing.nap[0]+300);assert.equal(pose,"lie");
    advance(2200);assert.equal(pose,"sleep");d.interact(true);assert.equal(pose,"wake");
    d.interact(false);d.resume(true,true);advance(260000);assert.equal(pose,"idle");assert.equal(pending.size,0);
    d.react("partial");assert.equal(pose,"partial");d.react();assert.equal(pose,"idle");
    d.resume(false,false);d.react("wave");d.pause();advance(300000);
    assert.equal(pending.size,0);d.resume(false,false);assert.equal(pose,"idle");d.pause();
    const seen=new Set(),directions=new Set();
    point={x:600,y:620};
    const space={bounds:{left:5,right:885,top:65,bottom:632},width:108,height:82,blocks:[]};
    const free=director({paint:(p,ms,dir)=>{pose=p;seen.add(p);if(p==="walk"&&ms>500)directions.add(dir)},
      point:()=>point,move:p=>point=p,width:()=>108,walkTo:pref=>excursion(space,point,.2,pref),
      trip:(kind,dir)=>planTrip(space,point,kind,dir)});
    free.resume(true,false);advance(86000);
    for(const p of ["walk","jump","balloon","lie","sleep","wake"])assert(seen.has(p),p);
    assert.equal(directions.size,2);assert(!["lie","sleep","wake"].includes(pose));
    for(let i=0;pose!=="balloon"&&i<900;i++)advance(100);
    assert.equal(pose,"balloon");advance(2100);
    const midair=point.y;assert(midair<600);
    free.holdTravel();advance(1500);free.interact(true);free.resume(true,false);advance(9000);
    assert.equal(pose,"look");assert.equal(point.y,midair);assert.equal(free.trip,null);
    free.pause();assert.equal(pending.size,0);
  }finally{
    global.performance=save.performance;global.window=save.window;global.requestAnimationFrame=save.raf;
    global.cancelAnimationFrame=save.caf;global.clearTimeout=save.clear;Math.random=save.random;
  }
});
function fixture(file,mocks,globals={}) {
  const ts=require("typescript"),vm=require("node:vm"),module={exports:{}};
  const source=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  vm.runInNewContext(source,{module,exports:module.exports,require:name=>mocks[name]||require(name),AbortSignal,Response,process,...globals});
  return module.exports;
}

test("the profile PUT changes one metadata field and rejects old or unconfirmed responses",async()=>{
  let session={user:{id:"pilot"},access_token:"fixture"},reply,body,calls=0;
  const cloud=fixture("lib/cloudProgress.ts",{"./progressSync":{},"./supabaseClient":{
    getStoredSession:()=>session,ensureSession:async()=>session,
    authRequest:async (path,init,token)=>{
      assert.equal(path,"user");assert.equal(init.method,"PUT");assert.equal(token,"fixture");
      calls++;body=JSON.parse(init.body);return reply();
    }
  }});
  const success={id:"pilot",user_metadata:{atlas_ari:{version:1,ariEnabled:false}}};
  reply=()=>success;
  await cloud.saveAriPreference("pilot",false);
  assert.deepEqual(body,{data:{atlas_ari:{version:1,ariEnabled:false}}});
  await assert.rejects(cloud.saveAriPreference("other",true));assert.equal(calls,1);
  await assert.rejects(cloud.saveAriPreference("pilot",true));
  reply=()=>{session=null;return success};
  await assert.rejects(cloud.saveAriPreference("pilot",false));
});

test("a delayed member body cannot migrate to the next token",async()=>{
  let current={user:{id:"pilot"},access_token:"first"};
  const session=fixture("lib/memberSession.ts",{"./supabaseClient":{
    getStoredSession:()=>current,ensureSession:async()=>current
  }},{fetch:async()=>({ok:true,json:async()=>{
    current={user:{id:"other"},access_token:"second"};return {ari:{defaultOn:true}};
  }})});
  assert.equal(await session.syncMemberSession(),null);
});

test("static source art has real alpha in every corner and the live rig has no raster dependencies",async()=>{
  const sharp=require("sharp");
  for(const file of fs.readdirSync("public/assets/ari")){
    if(!file.endsWith(".png"))continue;
    const {data,info}=await sharp("public/assets/ari/"+file).raw().toBuffer({resolveWithObject:true});
    assert.equal(info.channels,4);
    for(const x of [0,info.width-1])for(const y of [0,info.height-1])
      assert.equal(data[(y*info.width+x)*4+3],0,file);
  }
  assert(!fs.readFileSync("components/companion/AriFigure.tsx","utf8").includes("<image"));
});
