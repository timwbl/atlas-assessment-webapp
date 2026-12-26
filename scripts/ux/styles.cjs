// Compare file sizes. Browser transfer samples are collected independently in load.cjs.
const fs=require("node:fs"),path=require("node:path"),{gzipSync}=require("node:zlib");
const out=path.resolve(process.env.UX_OUTPUT||"../outputs/ATLAS-UX","messungen");
function scan(root){
  const dist=path.join(root,".next");
  const manifest=JSON.parse(fs.readFileSync(path.join(dist,"app-build-manifest.json"))).pages;
  const global=["globals.css","atlas-design-system.css","atlas-interface.css"].map(file=>{
    const source=fs.readFileSync(path.join(root,"app",file),"utf8");
    return {file,lines:(source.match(/\n/g)||[]).length,important:(source.match(/!important/g)||[]).length,bytes:Buffer.byteLength(source)};
  });
  const routes={};
  for(const route of ["/page","/assessments/page","/train/page","/progress/page","/assessment/[id]/page","/quiz/[id]/page"]){
    if(!manifest[route])throw Error("Fehlend: "+route);
    const data={js:{raw:0,gzip:0,files:0},css:{raw:0,gzip:0,files:0},assets:[]};
    for(const file of new Set([...manifest["/layout"],...manifest[route]])){
      const stat=data[path.extname(file).slice(1)];
      if(!stat)continue;
      const input=fs.readFileSync(path.join(dist,file));
      const raw=input.length,gzip=gzipSync(input).length;
      data.assets.push({file,raw,gzip});stat.files++;stat.raw+=raw;stat.gzip+=gzip;
    }
    routes[route]=data;
    console.log(route,data.js.raw,data.js.gzip,data.css.raw,data.css.gzip);
  }
  return {global,lines:global.reduce((n,x)=>n+x.lines,0),important:global.reduce((n,x)=>n+x.important,0),routes};
}
fs.mkdirSync(out,{recursive:true});
for(const [phase,root] of [["vorher",process.env.UX_BASE||"../tmp/atlas-ux-lab/base"],["nachher",process.env.UX_BUILD||"."]]){
  const data=scan(root);
  console.log(phase,data.lines,data.important);
  fs.writeFileSync(path.join(out,phase+"-dateien.json"),JSON.stringify(data,null,2));
}
