const { JSDOM } = require("jsdom");
const { renderToStaticMarkup } = require("react-dom/server");
const { createElement } = require("react");
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");
const { buildSync } = require("esbuild");
const assert = require("node:assert/strict");
const out = ".atlas-build/ari";
fs.mkdirSync(out, {recursive:true});
buildSync({entryPoints:["components/companion/AriFigure.tsx"], format:"cjs",
  bundle:true,jsx:"automatic",external:["react"],outfile:out+"/figure.cjs"});
const {AriFigure} = require(path.resolve(out,"figure.cjs"));
require("../ux/ts-loader.cjs");
const {rig} = require("../../components/companion/rig");
const {airFrame,colours} = require("../../components/companion/air");
const svg = new JSDOM(renderToStaticMarkup(createElement(AriFigure))).window.document.querySelector("svg");
svg.setAttribute("xmlns","http://www.w3.org/2000/svg");
svg.setAttribute("width","448");
svg.setAttribute("height","338");
const paint = rig(svg);

async function render(poses,name,height=172){
  const cells=[];
  for(const [i,args] of poses.entries()){
    paint(...args);
    assert(!/NaN|Infinity/.test(svg.outerHTML));
    cells.push({input:await sharp(Buffer.from(svg.outerHTML)).resize(224).png().toBuffer(),
      left:i%4*224,top:Math.floor(i/4)*height});
  }
  for(const [theme,color] of Object.entries({day:"#fbfbfd",night:"#15181d",pink:"#ffecf5"})){
    await sharp({create:{width:896,height:Math.ceil(poses.length/4)*height,channels:4,background:color}})
      .composite(cells).png().toFile(out+"/"+name+"-"+theme+".png");
  }
}
(async()=>{
  await render([["idle"],["blink",90],["ear",215],["look"],["walk",0,1,.4,1],["walk",0,-1,.1,1],
    ["lie",525],["lie",1370],["sleep"],["wake",200],["pet",490],["correct"],["partial"],["encourage"],
    ["wave",540],["review",640],["paw",640],["walk",205,1,0,0,false,1],["walk",550,-1,0,.5],["sleep",810]],"poses");
  await render(Array.from({length:16},(_,i)=>["walk",0,i<8?1:-1,(i%8)/8,1]),"steps");
  const pose=(kind,ms,index)=>[kind,ms,index%2?-1:1,0,0,false,0,airFrame(kind,ms,kind==="jump"?116:480,colours[index%colours.length])];
  await render([0,135,280,410,605,830,1070,1310].map((ms,i)=>pose("jump",ms,i<4?0:1)),"jumps");
  svg.setAttribute("viewBox","0 -184 224 350");
  svg.setAttribute("height","700");
  await render([270,540,840,1800,2600,3300,3950,5010,6000,6540,6820,6930].map((ms,i)=>pose("balloon",ms,i)),"flights",350);
  console.log("All rig states and both walking directions rendered on three backgrounds.");
})().catch(error=>{console.error(error);process.exitCode=1});
