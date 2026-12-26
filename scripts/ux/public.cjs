// Read-only HTTP comparison. Both installations must be local production builds.
const {assert,base,origins,log,fs,out,path,target}=require("./browser.cjs");
const {make}=require("./fixture.cjs");
require("./ts-loader.cjs");
const {renderAssessmentPdf,renderAssessmentReviewPdf}=require("../../lib/assessmentPdf");
const {sourceDetails,learningDescription}=require("../../lib/learningSources");
const {pdfFigures}=require("../../lib/assessmentPdfFigures");
const sources=require("../../lib/lectureSources.json");
const identity={"Accept-Encoding":"identity"};
const list="/api/assessments/summaries";
const stripped=({sourceSummary,scopeNote,sourceCitation,...remaining})=>remaining;
async function get(path,site=base,headers={}) {
 const res=await fetch(site+path,{headers,redirect:"error"});
 assert.equal(res.status,200,path);
 return res.json();
}
async function main(){
 const previous=(await get(list,origins[0])).assessments.filter(r=>r.assessment);
 const next=(await get(list)).assessments;
 assert.deepEqual(next.map(r=>r.assessment),previous.map(r=>stripped(r.assessment)));
 assert.ok(next.every(r=>!r.file&&!r.assessment.questions&&!r.assessment.sourceSummary));
 for(const [opt,compressed] of [["gzip","gzip"],["identity",null],["br, gzip;q=0","br"],["gzip;q=0.8, br","br"],["br;q=0.6, gzip","gzip"],["br;q=0,gzip;q=0",null],["identity,br;q=0.4",null]]){
  const res=await fetch(base+list,{headers:{"Accept-Encoding":opt}});
  assert.equal(res.headers.get("content-encoding"),compressed);
  assert.match(res.headers.get("vary"),/Accept-Encoding/i);
  assert.deepEqual((await res.json()).assessments,next);
 }
 // Since 6.0 the public API intentionally omits file names. Use the private
 // build index for this local test, never add the paths back to a response.
 const names=new Map(JSON.parse(fs.readFileSync(".atlas-build/assessments.json","utf8"))
   .filter(r=>r.assessment).map(r=>[r.assessment.id,r.file]));
 const files=previous.map(({file,assessment})=>({file:file || names.get(assessment.id),id:assessment.id}));
 assert.ok(files.every(r=>r.file));
 const report={sets:0,questions:0,urls:0,statements:0,curated:0,withCitation:0,withDescription:0,withScope:0,notes:0,reviewNotes:0,references:0,pdf:[]};
 const examples=new Map();
 const diagrams=new Map();
 let longest=0,marker;
 for(let i=0;i<files.length;i+=4){
  await Promise.all(files.slice(i,i+4).map(async({file,id})=>{
   const route="/api/assessments/"+encodeURIComponent(id);
   const [ref,readable,direct]=await Promise.all([get(route,origins[0]),get(route),get("/assessments/"+encodeURIComponent(file))]);
   report.urls+=3;
   assert.deepEqual(stripped(readable.assessment),stripped(ref.assessment),id);
   const a=readable.assessment;
   assert.deepEqual(direct,a,"direct URL "+file);
   assert.equal(learningDescription(a),a.sourceSummary);
   assert.doesNotMatch(a.sourceSummary,/untertitel/i);
   assert.doesNotMatch(JSON.stringify([a.sourceSummary,...sourceDetails(a)]),/einzeln gelesen|bearbeitungsbericht|\.pdf\b|\.srt\b/i);
   if(sources[id]){
     assert.equal(a.sourceCitation,sources[id].sourceCitation);assert.equal(a.sourceSummary,"");
     report.curated++;
   }
   report.sets++;
   report.questions+=a.questions.length;
   report.withCitation+=Number(!!a.sourceCitation);
   report.withDescription+=Number(!!a.sourceSummary);
   report.withScope+=Number(!!a.scopeNote);
   if(id==="assessment_j2_block1_kv01_intro_hk_v1")examples.set("Abbildung",a);
   for(const question of a.questions)for(const image of question.images||[])diagrams.set(image.src,image);
   if(id===target.id)examples.set("KV16",a);
   let n=0;
   for(const {structuredExplanation:s,options} of a.questions){
    report.statements+=options.length;
    n+=JSON.stringify(s||{}).length;
    report.references+=s?.references?.length||0;
    if(s?.sourceNote){report.notes++;if(id.includes("kv22_23"))examples.set("Quellenhinweis",a)}
    if(s?.reviewNote)report.reviewNotes++;
   }
   if(n>longest){marker=a;longest=n;}
  }));
 }
 assert.equal(report.curated,Object.keys(sources).length);
 examples.set("Lang",marker);
 for(const file of ["Niemals-vorhanden","altfragen_j4_ekp_selbsttest","altfragen_j4_ekp_altpruefungen"]){
   const res=await fetch(base+"/assessments/"+file+".json",{headers:identity});assert.equal(res.status,404);
 }
 for(const id of ["altfragen_j4_ekp_selbsttest","altfragen_j4_ekp_altpruefungen"]){
   const res=await fetch(base+"/api/assessments/"+id,{headers:identity});
   assert.equal(res.status,401);assert.match(res.headers.get("cache-control"),/no-store/);
 }
 console.log(report);log("integritaet",report);
 for(const src of diagrams.keys()) {
   const figures=await pdfFigures([{images:[diagrams.get(src)]}]);
   assert.ok(figures.has(src),"Bild fehlt "+src);
   assert.ok(figures.get(src).width<=476 && figures.get(src).height<=231);
 }
 report.diagrams=diagrams.size;
 assert.ok(examples.has("Abbildung"));
 const dir=path.join(out,"protokolle","pdf");fs.mkdirSync(dir,{recursive:true});
 for(const [name,a] of examples){
   const kinds=name==="KV16"?["questions","solutions","review"]:name==="Abbildung"?["questions","solutions"]:["solutions"];
   for(const kind of kinds){
    const data=kind==="review"?await renderAssessmentReviewPdf(a,make().rows.find(item=>item.assessment_id===a.id).progress.attempts[0]):await renderAssessmentPdf(a,kind);
    const file=name+"-"+kind+".pdf";
    assert.equal(data.subarray(0,4).toString(),"%PDF");
    fs.writeFileSync(path.join(dir,file),data);
    report.pdf.push({file,bytes:data.length,diagrams:a.questions.flatMap(q=>q.images||[]).length,id:a.id,source:a.sourceCitation,notes:a.questions.map(q=>q.structuredExplanation?.sourceNote).filter(Boolean)});
    console.log(file,data.length);
   }
 }
 log("integritaet",report);
}
main().catch(e=>{console.error(String(e.stack||e).slice(0,1100));process.exitCode=1});
