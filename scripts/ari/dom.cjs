const {JSDOM, VirtualConsole}=require("jsdom");
const fs=require("node:fs"),assert=require("node:assert/strict");
const html=fs.readFileSync(".atlas-build/ari/ATLAS-ARI.html","utf8");
const messages=[];
const output=new VirtualConsole();
output.on("jsdomError",e=>{if(!e.message.includes("CSS")) messages.push(e.cause?.stack||e.stack)});
output.on("error",e=>messages.push(e?.stack||String(e)));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const dom=new JSDOM(html,{url:"https://demo.invalid/",runScripts:"dangerously",pretendToBeVisual:true,virtualConsole:output,beforeParse(w) {
  if(process.argv.includes("--exam")) {
    w.ariTestPage=2;
    new w.MutationObserver(entries=>{
      for(const e of entries)for(const n of e.addedNodes)
        if(n.matches?.(".ari-companion")||n.querySelector?.(".ari-companion"))messages.push("exam flash");
    }).observe(w.document,{childList:true,subtree:true});
  }
  w.innerWidth=1440;w.innerHeight=960;
  if(process.argv.includes("--scroll")) {
    w.visualViewport=Object.assign(new w.EventTarget(),{width:1440,height:960,offsetLeft:0,offsetTop:0});
  }
  w.matchMedia=query=>Object.assign(new w.EventTarget(),{matches:false,media:query});
  w.ResizeObserver=w.IntersectionObserver=class {observe(){}disconnect(){}unobserve(){}};
  const proto=w.HTMLElement.prototype;
  proto.scrollIntoView=proto.scrollBy=proto.scrollTo=w.scrollTo=w.scrollBy=()=>{};
  proto.setPointerCapture=proto.releasePointerCapture=()=>{};
  proto.hasPointerCapture=()=>false;
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
  w.HTMLDialogElement.prototype.close=function(){this.open=false};
  proto.animate=()=>({cancel(){},finish(){},finished:Promise.resolve()});
  w.Range.prototype.getClientRects=()=>[];
  Object.defineProperties(proto,{offsetWidth:{get(){return this.id==="ari-actions"?this.childElementCount*44+8:108}},offsetHeight:{get(){return this.id==="ari-actions"?52:82}}});
  const computed=w.getComputedStyle;
  w.getComputedStyle=(el)=>el?.classList?.contains("ari-companion")?{paddingLeft:"0",paddingRight:"0",paddingTop:"0",paddingBottom:"0"}:computed(el);
  proto.getBoundingClientRect=function(){
    return this.id==="demo"?new w.DOMRect(0,0,1440,59):new w.DOMRect(270,95,815,620);
  };
}});
const w=dom.window,d=w.document,one=selector=>d.querySelector(selector),all=s=>Array.from(d.querySelectorAll(s));
const fox=()=>one(".ari-companion"),button=()=>one(".ari-companion button"),pose=()=>fox()?.dataset.pose;
const tab=name=>all("#demo button").find(b=>b.textContent===name).click();
const press=async (s,delay=45)=>{const target=one(s);assert(target,s);target.click();await wait(delay)};
function pointer(type,x,y,id=1){
  button().dispatchEvent(new w.PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,isPrimary:id===1,clientX:x,clientY:y}));
}
async function tests() {
  await wait(780);
  if(process.argv.includes("--exam")){
    assert(one(".quiz-mode-exam"));assert(!fox());await press(".question-option");
    assert(!fox());console.log("First-render exam lock passed, including DOM mutation check.");return;
  }
  assert(fox(),"initial mount");
  console.log("Dashboard",pose(),fox().style.transform);
  assert.equal(fox().style.visibility,"visible");
  if(process.argv.includes("--scroll")){
    const root=fox(),same=()=>{assert.equal(fox(),root);assert.equal(root.style.visibility,"visible")};
    const before=root.style.transform;
    const hidden=[];
    const observer=new w.MutationObserver(changes=>{
      for(const c of changes)if(c.oldValue?.includes("visibility: hidden"))hidden.push(c.oldValue);
    });
    observer.observe(root,{attributes:true,attributeFilter:["style"],attributeOldValue:true});
    const scroll=target=>target.dispatchEvent(new w.Event("scroll"));
    scroll(w);same();
    const content=one(".demo-instructions"),original=content.getBoundingClientRect;
    content.getBoundingClientRect=()=>new w.DOMRect(1190,810,245,138);
    for(const target of [w,d,one("main"),w.visualViewport,w,d]){
      scroll(target);await wait(40);same();assert.equal(root.style.transform,before);
    }
    await wait(260);same();assert.equal(root.style.transform,before,"no snap after scroll");
    content.classList.add("updated");await wait(50);same();assert.equal(root.style.transform,before);
    content.getBoundingClientRect=original;
    scroll(w);await wait(230);same();
    await press('.ari-companion button');await press('[aria-label="Platz wählen"]');
    await press('[aria-label="Oben rechts"]');await press('.ari-companion button');
    const fixed=root.style.transform,bar=one("#ari-actions");
    for(const target of [w,d,w.visualViewport]){
      scroll(target);await wait(65);same();
      assert.equal(root.style.transform,fixed);assert.equal(bar.getAttribute("aria-hidden"),"false");
    }
    await wait(250);same();assert.equal(root.style.transform,fixed);
    assert.equal(bar.getAttribute("aria-hidden"),"false");
    observer.disconnect();assert.deepEqual(hidden,[]);
    scroll(w);tab("Prüfung");await wait(250);assert(!fox());
    console.log("Window, nested and visual viewport scroll: same element, position and menu, no hidden frame or stale exam timer.");
    return;
  }
  if(process.argv.includes("--flight")){
    const parts=name=>one('.ari-companion [data-part="'+name+'"]');
    const position=()=>fox().style.transform.match(/translate3d\(([\d.]+)px,\s*([\d.]+)px/).slice(1).map(Number);
    let previous;
    for(let i=0;i<2;i++){
      tab("Ballonflug");await wait(2200);
      assert.equal(pose(),"balloon");
      assert.equal(parts("line").getAttribute("opacity"),"1");
      const colour=parts("latex").getAttribute("fill");
      assert(colour&&colour!==previous);previous=colour;
      const origin=name=>parts(name).getAttribute("transform").split(")")[0];
      assert.equal(origin("line"),origin("grip"));
    }
    const held=position();
    for(let i=0;i<6;i++){
      w.dispatchEvent(new w.Event("scroll"));await wait(48);
      assert.equal(fox().style.visibility,"visible");assert.equal(pose(),"balloon");
      assert.deepEqual(position(),held);assert.equal(parts("line").getAttribute("opacity"),"1");
    }
    await wait(270);
    const [x,y]=position();
    assert(y<held[1] && held[1]-y<100,"ascent continues without catch-up");
    assert(y<820);
    pointer("pointerdown",x+54,y+41);pointer("pointerup",x+54,y+41);await wait(100);
    assert.deepEqual(position(),[x,y]);assert.equal(pose(),"look");
    assert.equal(parts("line").getAttribute("opacity"),"0");
    assert.equal(one("#ari-actions").getAttribute("aria-hidden"),"false");
    tab("Prüfung");await wait(150);assert(!fox());
    console.log("Balloon grip, colour change, airborne tap, menu and exam transition passed.");
    return;
  }
  if(process.argv.includes("--tour")){
    const seen=new Set(), notes=new Set();
    const mutations=new w.MutationObserver(()=>{
      if(pose())seen.add(pose());
      notes.add(one(".demo-instructions")?.textContent);
    });
    mutations.observe(d.body,{subtree:true,childList:true,attributes:true,attributeFilter:["data-pose"]});
    tab("Ablauf zeigen");
    await wait(32900);mutations.disconnect();
    console.log("Tour",Array.from(seen),Array.from(notes));
    for(const state of ["walk","lie","sleep","wake","pet","correct","partial","encourage"])assert(seen.has(state),state);
    assert(fox());assert(one(".companion-settings button")?.getAttribute("aria-checked")==="true");
    return;
  }
  pointer("pointerdown",1200,810);
  pointer("pointermove",1010,720);
  assert.equal(fox().dataset.drag,"true");
  pointer("pointercancel",1010,720);
  assert.equal(fox().dataset.drag,undefined);
  pointer("pointerdown",1200,810);pointer("pointermove",1010,720);pointer("pointerdown",1100,710,2);
  assert.equal(fox().dataset.drag,undefined);
  pointer("pointerdown",1200,810);pointer("pointermove",1010,720);pointer("lostpointercapture",1010,720);
  assert.equal(fox().dataset.drag,undefined);
  pointer("pointerdown",1200,810);pointer("pointermove",1010,720);pointer("pointerup",1010,720);
  await wait(45);
  assert.equal(button().getAttribute("aria-expanded"),"false");
  pointer("pointerdown",1010,720);pointer("pointerup",1010,720);
  await wait(45);
  assert(one('[aria-label="Freilaufen"]'));
  await press('[aria-label="Freilaufen"]');
  await press('.ari-companion button');
  assert.equal(d.activeElement.getAttribute("aria-label"),"Streicheln");
  await press('[aria-label="Streicheln"]');
  assert.equal(pose(),"pet");
  d.dispatchEvent(new w.KeyboardEvent("keydown",{key:"Escape",bubbles:true}));
  await wait(30);assert.equal(d.activeElement,button());
  for (const corner of ["Oben links","Oben rechts","Unten rechts","Unten links","Oben per Drag"]) {
    if(corner==="Oben per Drag") {
      pointer("pointerdown",59,914);pointer("pointermove",59,20);pointer("pointerup",59,20);
      await wait(45);
    } else {
      await press('.ari-companion button');await press('[aria-label="Platz wählen"]');
      await press('[aria-label="'+corner+'"]');
    }
    const [,x,y]=fox().style.transform.match(/translate3d\(([\d.]+)px,\s*([\d.]+)px/).map(Number);
    pointer("pointerdown",x+54,y+41);pointer("pointerup",x+54,y+41);await wait(45);
    const bar=one("#ari-actions");
    for (const view of ["actions","places"]) {
      if(view==="places")await press('[aria-label="Platz wählen"]');
      assert.equal(bar.getAttribute("aria-hidden"),"false");
      assert.equal(bar.offsetWidth,view==="places"?228:184);
      const top=y+parseFloat(bar.style.top),left=x+parseFloat(bar.style.left);
      assert(top>=one("#demo").getBoundingClientRect().bottom,corner+" hidden behind header");
      assert(left>=0&&left+bar.offsetWidth<=w.innerWidth&&top+bar.offsetHeight<=w.innerHeight);
      assert(corner.startsWith("Oben")?top>=y+fox().offsetHeight:top+bar.offsetHeight<=y,corner+" wrong side");
    }
    d.dispatchEvent(new w.KeyboardEvent("keydown",{key:"Escape",bubbles:true}));await wait(30);
  }
  console.log("Tap after placement, header clearance and both menu widths passed in all four corners.");
  await press('.ari-companion button');
  const save=w.demo.save;
  w.demo.save=async()=>{throw Error("Offline")};
  await press('[aria-label="Ausblenden"]');
  assert.equal(fox(),null);
  tab("Mein Profil");await wait(60);
  assert(one(".companion-settings").textContent.includes("Abgleich ausstehend"));
  w.demo.save=save;
  await press(".companion-settings button");assert(fox());
  await press(".companion-settings button:nth-child(2)");
  assert.equal(fox().dataset.reduced,"true");
  await press(".companion-settings button:nth-child(2)");
  console.log("Drag, cancel, second pointer, lost capture, keyboard, placement, failed sync and recovery passed");
  tab("Prüfung");await wait(100);
  assert(one(".quiz-mode-exam"));assert(!fox(),"exam lock");
  await press(".question-option");assert(!fox());
  tab("Training");await wait(160);
  assert(one(".quiz-mode-training"));assert(fox());
  const next=".quiz-action-buttons .btn-primary";
  for(let i=0;i<20;i++){
    const k=i%5===1;
    if(k){
      const rows=all(".kprim-toggle-group");
      assert.equal(rows.length,4);
      for(const [j,row] of rows.entries()){
        if(i===6&&j===3)continue;
        row.children[i===1||j!==2?0:1].click();await wait(12);
      }
    }else {
      await press(".question-option",15);await press(".question-option",15);
      await press(i>=2&&i<=5?".learn-choice:nth-child(2) .question-option":".question-option",15);
    }
    assert(!one(".quiz-feedback"));assert(!["correct","encourage","partial","paw"].includes(pose()));
    await press(next,280);
    const expected=i===6?"idle":i===1?"partial":i===4?"paw":(i>=2&&i<=5)?"encourage":"correct";
    assert(one(".quiz-feedback"),"feedback "+i);
    assert.equal(pose(),expected,"question "+i);
    await press(next,70);
    if(i===19&&one("dialog")){const btn=one("dialog .btn-primary");btn.click();await wait(280)}
  }
  assert(one(".assessment-review-shell"));assert.equal(pose(),"wave");
  console.log("20 questions, K-prim partial/incomplete, error streak, result and exam lock passed.");
  w.demo.member=null;w.demo.redraw();await wait(70);
  assert(!fox());
  tab("Mein Profil");await wait(50);assert(!one(".companion-settings"));
  console.log("Revocation passed.");
  w.demo.member={ari:{defaultOn:true,owner:"ari-local"}};w.demo.session.user.id="other";w.demo.study.profile.id="other";
  w.demo.redraw();await wait(80);assert(!fox());assert(!one(".companion-settings"));
  delete w.demo.study.ariChoice;
  w.demo.member.ari={defaultOn:false,owner:"other"};w.demo.redraw();await wait(80);
  assert(!fox());assert.equal(one(".companion-settings button").getAttribute("aria-checked"),"false");
  await press(".companion-settings button");assert(fox());
  w.demo.session=null;w.demo.redraw();await wait(80);assert(!fox());assert(!one(".companion-settings"));
  console.log("Account switch, stale membership, opt-in and logout passed.");
}
tests().then(()=>assert.equal(messages.length,0)).catch(e=>{console.error(e.stack?.slice(0,650),d.body.innerText?.slice(0,300)||one("#root")?.textContent.slice(-400));process.exitCode=1})
.finally(()=>{if(messages.length)console.error(messages.slice(0,3).map(x=>x.slice(0,800)));w.close()});
