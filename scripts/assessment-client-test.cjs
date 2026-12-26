const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const compiled = path.resolve(process.argv[2]);
const {validateAssessment} = require(path.join(compiled, 'assessmentValidator.js'));
const {summarizeAssessment, normalizeLoadedAssessmentSummaries} = require(path.join(compiled, 'assessmentSummary.js'));
const clientPath = path.join(compiled, 'assessmentClient.js');
const cache = require(path.join(compiled, 'assessmentCache.js'));
const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '../public/assessments/J2_Block1_KV02_03_ATLAS_Assessment.json')));
const validated = validateAssessment(raw);
assert.equal(validated.ok, true);
const full = {file:'sample.json', assessment:validated.value, errors:[], warnings:[]};
const summary = { ...full, assessment:summarizeAssessment(validated.value) };

// Reproduce the production incident: a full response cached as a summary.
const recovered = normalizeLoadedAssessmentSummaries([full]);
assert.deepEqual(recovered, [summary]);
assert.equal(recovered[0].assessment.questionCount, 20);
assert.ok(Array.isArray(recovered[0].assessment.tags));
assert.deepEqual([...recovered[0].assessment.tags], summary.assessment.tags);
assert.equal('questions' in recovered[0].assessment, false);
assert.deepEqual(normalizeLoadedAssessmentSummaries([summary]), [summary]);
assert.deepEqual(normalizeLoadedAssessmentSummaries(null), []);
assert.equal(normalizeLoadedAssessmentSummaries([{...full,assessment:null}])[0].assessment,null);
assert.equal(normalizeLoadedAssessmentSummaries([{...summary,assessment:{...summary.assessment,active:false}}])[0].assessment,null);
assert.equal(normalizeLoadedAssessmentSummaries([{...summary,assessment:{...summary.assessment,questionCount:NaN,questionIds:[]}}])[0].assessment,null);
const missingTags = normalizeLoadedAssessmentSummaries([{...summary,assessment:{...summary.assessment,tags:undefined}}]);
assert.deepEqual(missingTags[0].assessment.tags,[]);

const questionImages = [
  { src: "/assets/atlas-diagram.png", alt: "Messkurve mit drei Punkten", caption: "Messreihe A" },
  { src: "data:image/png;base64,iVBORw0KGgo=", alt: "Eingebettetes Diagramm" }
];
const withImages = validateAssessment({
  ...raw,
  questions: [{ ...raw.questions[0], images: questionImages }, ...raw.questions.slice(1)]
});
assert.equal(withImages.ok, true);
assert.deepEqual(withImages.value.questions[0].images, questionImages);
assert.equal("images" in validated.value.questions[0], false);
for (const image of [
  { src: "//untrusted.example/image.png", alt: "Abbildung" },
  { src: "data:image/svg+xml;base64,PHN2Zz4=", alt: "Abbildung" },
  { src: "/assets/atlas-diagram.png", alt: "" }
]) {
  const invalid = validateAssessment({ ...raw, questions: [{ ...raw.questions[0], images: [image] }] });
  assert.equal(invalid.ok, false);
  assert.match(invalid.errors.join(" "), /questions\[0\]\.images\[0\]/);
}

// Every currently shipped full assessment must be safe for overview consumers.
for (const file of fs.readdirSync(path.join(__dirname,'../public/assessments')).filter(x=>x.endsWith('.json'))) {
 const source=JSON.parse(fs.readFileSync(path.join(__dirname,'../public/assessments',file)));
 const v=validateAssessment(source);
 if(!v.ok || v.value.active===false)continue;
 const item=normalizeLoadedAssessmentSummaries([{file,assessment:v.value}])[0];
 assert.ok(item.assessment,file);
 assert.equal(item.assessment.questionCount,v.value.questions.length,file);
 assert.ok(Array.isArray(item.assessment.tags),file);
 assert.ok(Array.isArray(item.assessment.questionIds),file);
}

function client(){delete require.cache[require.resolve(clientPath)];return require(clientPath);}

async function selfTestRequests() {
 const {EKP_SELF_TEST_ID:id}=require(path.join(compiled,'ekpAltfragen.js'));
 const {publishPlan}=require(path.join(compiled,'plusClient.js'));
 const {saveSession}=require(path.join(compiled,'supabaseClient.js'));
 const storage=new Map();
 global.window=Object.assign(new EventTarget(),{
   localStorage:{getItem:key=>storage.get(key)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
   sessionStorage:{getItem:()=>null,removeItem:()=>{}}
 });
 const api=client();
 const login=user=>saveSession(user ? {user:{id:user},access_token:user} : null);
 const self={...full.assessment,id,block:'EKP',active:true};
 const index=summarizeAssessment(self);
 const originalNow=Date.now;
 let now=Date.now(), summaries=0, details=0;
 Date.now=()=>now;
 try {
   global.fetch=async(url,options)=>{
     assert.equal(options.cache,'no-store');
     assert.ok(options.headers.Authorization);
     if(url==='/api/assessments/ekp-summary'){
       summaries++;
       return Response.json({assessment:index});
     }
     assert.equal(url,'/api/assessments/'+id);
     details++;
     return Response.json({assessment:self});
   };
   assert.equal(await api.loadEkpSelfTestSummary(),null);
   login('one');
   const cards=await Promise.all([api.loadEkpSelfTestSummary(),api.loadEkpSelfTestSummary()]);
   assert.equal(cards[0].id,id);
   assert.equal(api.previewEkpSelfTestSummary(),cards[1]);
   assert.equal(summaries,1);
   assert.equal(details,0);
   api.prepareEkpSelfTest();
   await Promise.all([api.loadStudyAssessment(id),api.loadStudyAssessment(id)]);
   assert.equal((await api.loadStudyAssessment(id)).questions.length,self.questions.length);
   assert.equal(details,1);
   await api.loadAssessmentById(id); // Fresh editor view.
   assert.equal(details,2);
   now+=46_000;
   await api.loadStudyAssessment(id);
   assert.equal(details,3);
   assert.equal(await api.loadEkpSelfTestSummary(),cards[0]);
   now+=15_000;
   assert.equal(api.previewEkpSelfTestSummary(),undefined);
   await api.loadEkpSelfTestSummary();
   assert.equal(summaries,2);
   login('two');
   assert.equal(api.previewEkpSelfTestSummary(),undefined);
   await api.loadStudyAssessment(id);
   assert.equal(details,4);
   publishPlan({mode:'free'});
   api.prepareEkpSelfTest();
   assert.equal(await api.loadStudyAssessment(id),null);
   assert.equal(details,4);
   assert.equal((await api.loadEkpSelfTestSummary()).id,id);
   publishPlan({mode:'off'});
   api.clearEkpSelfTest();
   let finish;
   global.fetch=()=>new Promise(resolve=>{finish=resolve;});
   const pending=api.loadStudyAssessment(id);
   await Promise.resolve();
   login('three');
   finish(Response.json({assessment:self}));
   await assert.rejects(pending);
   for(const invalid of [{...self,active:false},{...self,block:'Altfragen'},{...self,id:'other'}]){
     global.fetch=async()=>Response.json({assessment:invalid});
     await assert.rejects(api.loadStudyAssessment(id));
   }
   global.fetch=async()=>Response.json({},{status:503});
   await assert.rejects(api.loadEkpSelfTestSummary());
   await assert.rejects(api.loadStudyAssessment(id));
   for (const invalid of [null, {...index,id:"other"}, {...index,block:"Altfragen"}, {...index,questionIds:[]}]) {
     global.fetch=async()=>Response.json({assessment:invalid});
     await assert.rejects(api.loadEkpSelfTestSummary(),/unvollständig/);
     assert.equal(api.previewEkpSelfTestSummary(),undefined);
   }
   global.fetch=async()=>Response.json({},{status:404});
   assert.equal(await api.loadEkpSelfTestSummary(),null);
   global.fetch=async()=>Response.json({assessment:self});
   assert.equal((await api.loadStudyAssessment(id)).id,id);
   login(null);
   await assert.rejects(api.loadStudyAssessment(id));
   console.log('EKP request sharing, expiry, draft exclusion, retries and session boundaries passed.');
 } finally {
   api.clearEkpSelfTest();
   delete global.window;
   Date.now=originalNow;
   publishPlan({mode:'off'});
 }
}

async function main(){
 const originalFetch=global.fetch;
 const originalRead=cache.readCachedAssessmentSummaries;
 try {
  cache.readCachedAssessmentSummaries=async()=>[];
  for(const response of [[summary],[full]]){
   global.fetch=async url=>{
    assert.equal(url,'/api/assessments/summaries');
    return {ok:true,json:async()=>({assessments:response})};
   };
   assert.deepEqual(await client().loadAssessmentSummaries(),[summary]);
  }
  // Existing offline caches may have the same legacy full-response shape.
  cache.readCachedAssessmentSummaries=async()=>[full];
  global.fetch=async()=>{throw new Error('offline');};
  assert.deepEqual(await client().loadAssessmentSummaries(),[summary]);
  // Reject malformed network data and let a later request recover.
  cache.readCachedAssessmentSummaries=async()=>[];
  global.fetch=async()=>({ok:true,json:async()=>({assessments:[{assessment:{id:'broken'}}]})});
  const retry=client();
  await assert.rejects(retry.loadAssessmentSummaries(),/unvollständig/);
  for (const invalid of [summary, {assessment:null}, {assessment:{...summary.assessment,id:"abc",questionIds:[]}}]) {
    global.fetch=async()=>Response.json({assessments:[summary,invalid]});
    await assert.rejects(retry.loadAssessmentSummaries(),/unvollständig/);
  }
  global.fetch=async()=>({ok:true,json:async()=>({assessments:[summary]})});
  assert.deepEqual(await retry.loadAssessmentSummaries(),[summary]);
  await selfTestRequests();
  console.log('Assessment client regression tests passed (HTTP shapes, offline cache, retry, all shipped sets).');
 } finally {global.fetch=originalFetch;cache.readCachedAssessmentSummaries=originalRead;}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
