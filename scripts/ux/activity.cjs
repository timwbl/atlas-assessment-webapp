// Run the three unchanged browser suites against this worktree's server and
// in-memory data only. These constants are hardcoded in the upstream fixtures.
const Module=require("node:module"),fs=require("node:fs"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const names=["shortcut-browser","quiz-browser","browser"];
const name=process.argv[2];
const folder=path.resolve(process.env.UX_OUTPUT||"../outputs/ATLAS-UX","protokolle","activity");
fs.mkdirSync(folder,{recursive:true});
process.env.ACTIVITY_OUTPUT=folder;
if(!names.includes(name)){
  for(const script of names) {
    console.log("Running",script);
    const child=spawnSync(process.execPath,[__filename,script,...process.argv.slice(2),...(script==="browser"?["--axe"]:[])],{stdio:"inherit"});
    if(child.status!==0)process.exitCode=1;
  }
} else {
  const file=require.resolve("../activity/"+name+".cjs");
  const contents=fs.readFileSync(file,"utf8").replaceAll("127.0.0.1:47960","127.0.0.1:49382").replaceAll("127.0.0.1:47961","127.0.0.1:49381");
  process.argv.splice(1,2,file);
  const local=new Module(file,module);
  local.filename=file;
  local.paths=Module._nodeModulePaths(path.dirname(file));
  local._compile(contents,file);
}
