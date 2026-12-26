// Only for the local build compiled with the UX fixture. Not used in Next or in production.
const http=require("node:http");
const {randomBytes}=require("node:crypto");
const {origins,install}=require("./fixture.cjs");
const secret=()=>randomBytes(24).toString("hex");
function preview({baseline=false,host="127.0.0.1",port=49383}={}){
  const app=origins[baseline?0:process.env.UX_PORT==="49385"?5:process.env.UX_PORT==="49386"?6:2],server=origins[1];
  const origin="http://"+host+":"+port;
  const key=secret(),cookie=secret(),device=host!=="127.0.0.1";
  if(device&&!/^(169\.254|192\.168)\.\d+\.\d+$/.test(host))throw Error("Local address required");
  let pairedIP="";
  async function handle(req,res){
    const deny=()=>res.writeHead(404).end();
    if(req.headers.host!==host+":"+port)return deny();
    const {pathname:p,search,searchParams:q}=new URL(req.url,origin);
    if(p===(device?"/"+key:"/demo")){
      if(device && pairedIP && pairedIP!==req.socket.remoteAddress)return deny();
      pairedIP=req.socket.remoteAddress;
      const kind=q.get("konto");
      const options=kind==="gast"?{role:"guest",size:0}:kind==="neu"?{role:"new",size:0}:
        kind==="leer"?{size:0}:kind==="kurz"?{open:"short"}:kind==="jahr1"?{year:"year1",size:0}:
        kind==="start"?{open:false}:kind==="voll"?{size:180}:{block:false};
      const seed=await(await fetch(server+"/seed",{method:"POST",body:JSON.stringify({...options,preview:true})})).json();
      const landing=q.get("seite")==="suche"?"/assessments":q.get("seite")==="training"?"/train":"/";
      res.writeHead(200,{"Content-Type":"text/html;charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"no-referrer",
        "Set-Cookie":"ux-test="+cookie+"; Path=/; SameSite=Strict; HttpOnly"});
      const code=install.toString().replace(/location\.hostname\s*!==\s*"127\.0\.0\.1"\s*\|\|\s*/,"");
      return res.end('<!DOCTYPE html><html lang="de"><meta name="viewport" content="width=device-width"><title>ATLAS · Lokale Vorschau</title><body><script>'+
        'if(top===self){localStorage.removeItem("atlas-supabase-session-v1");localStorage.removeItem("atlas-assessment-library-selection-v1");('+
        code+')('+JSON.stringify(seed).replaceAll("<","\\u003c")+');location.replace("'+landing+'")}</script></body></html>');
    }
    if(device&&(!req.headers.cookie?.split("; ").includes("ux-test="+cookie)||req.socket.remoteAddress!==pairedIP))return deny();
    if(!device&&!req.headers.cookie?.split("; ").some(value=>value.startsWith("ux-test="))&&p==="/")return res.writeHead(302,{Location:"/demo"}).end();
    if(!/^\/(?:$|_next\/|auth\/|rest\/|assets\/|google-sign-in-mark\.png|abo$|datenschutz$|nutzungsbedingungen$|icons\/|images\/|question-images\/|atlas-|favicon|manifest|sw\.js|assessment[s]?(?:\/|$)|quiz\/|train$|downloads|progress|settings|altfragen|api\/(?:version|maintenance\/member|plus|assessments|altfragen|billing\/christmas|question-reports|assessment-reviews))/.test(p)||p.includes(".."))return deny();
    if(p.startsWith("/api/") && req.method!=="GET" && !/^\/api\/(maintenance\/member|assessments\/(?:[^/]+\/export\/review-pdf|(?:exam|block)-readiness(?:%3A|:)[^/]+))$/.test(p))return deny();
    if(p.startsWith("/admin")||p.startsWith("/api/admin")||p.startsWith("/api/billing/")&&req.method!=="GET")return deny();
    const auth=/^\/(?:rest|auth)\/v1\//.test(p);
    const headers={};
    for(const h of ["accept","authorization","content-type","prefer","x-atlas-practice-only","x-atlas-version","x-atlas-sources","rsc","next-router-prefetch","next-router-state-tree","next-url"])if(req.headers[h])headers[h]=req.headers[h];
    if(headers.authorization&&!/^Bearer ux-[\da-f-]{36}$/i.test(headers.authorization))return deny();
    const input=[];for await(const chunk of req)input.push(chunk);
    const upstream=await fetch((auth?server:app)+p+search,{method:req.method,headers,body:input.length?Buffer.concat(input):undefined,redirect:"manual"});
    const mime=upstream.headers.get("Content-Type")||"application/octet-stream";
    const h={"Content-Type":mime,"Cache-Control":"no-store","Referrer-Policy":"no-referrer",
      "Content-Security-Policy":"default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval'; connect-src 'self' "+(device?"":server)+"; frame-ancestors 'none'; form-action 'self'"};
    if(upstream.headers.get("Content-Disposition"))h["Content-Disposition"]=upstream.headers.get("Content-Disposition");
    if(upstream.headers.get("Location")?.startsWith("/"))h.Location=upstream.headers.get("Location");
    let buf=Buffer.from(await upstream.arrayBuffer());
    if(device&&/javascript|text\/html/.test(mime))buf=Buffer.from(buf.toString().replaceAll(server,origin));
    res.writeHead(upstream.status,h);res.end(buf);
  }
  const srv=http.createServer((req,res)=>handle(req,res).catch(e=>{console.error(e.message);res.writeHead(502).end()}));
  srv.listen(port,host);
  return {srv,origin,entry:origin+"/"+(device?key:"demo")};
}
if(require.main===module)console.log(preview().entry);
module.exports={preview};
