// For a regular test session or CI only. The common launcher stops restricted macOS runs.
const {launchBrowser}=require("../test-browser.cjs");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const html=fs.readFileSync(".atlas-build/ari/ATLAS-ARI.html","utf8");
async function run(){
  const browser=await launchBrowser(process.argv.includes("--webkit")?"webkit":"chromium",{headless:true});
  try{
    for(const [width,height] of [[390,844],[844,390],[810,1080],[1440,960]]){
      for(const colorScheme of ["light","dark"]){
        const touch=width<1000;
        const page=await browser.newPage({viewport:{width,height},hasTouch:touch,colorScheme});
        const issues=[];
        page.on("pageerror",err=>issues.push(err.message));
        await page.route("**/*",r=>r.abort());
        await page.setContent(html);
        const fox=page.getByRole("button",{name:"ARI, Lernbegleiter"});
        const action=name=>page.getByRole("button",{name,exact:true});
        await fox.waitFor({state:"attached"});
        for(const theme of ["pink","blue"]){
          if(theme==="blue")await action("Blau").click();
          await page.screenshot({path:".atlas-build/ari/"+[width,colorScheme,theme].join("-")+".png"});
          if(!await fox.isVisible()){
            console.log("No free space, check screenshot",width,height,theme,colorScheme);
            if(width>=1200)throw Error("Desktop dashboard should have room");
            continue;
          }
          for(const corner of ["Oben links","Oben rechts","Unten links","Unten rechts"]){
            if(touch)await fox.tap();else await fox.press("Enter");
            await action("Platz wählen").click();
            const bar=await page.locator("#ari-actions").boundingBox();
            assert(bar && bar.x>=0&&bar.y>=0&&bar.x+bar.width<=width+1&&bar.y+bar.height<=height+1);
            await action(corner).click();
            const box=await fox.boundingBox();
            assert(box&&box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=height+1);
            if(touch)await fox.tap();else await fox.click();
            const header=await page.locator("#demo").boundingBox();
            for(const view of ["actions","places"]){
              if(view==="places")await action("Platz wählen").click();
              const buttons=page.locator("#ari-actions button");
              for(const button of await buttons.all())await button.click({trial:true});
              const menu=await page.locator("#ari-actions").boundingBox();
              assert(menu&&menu.y>=header.y+header.height-1,corner+" behind the header");
              assert(menu.x>=0&&menu.x+menu.width<=width+1&&menu.y+menu.height<=height+1);
            }
            await page.keyboard.press("Escape");
          }
          await fox.press("Enter");await action("Freilaufen").click();
        }
        await page.emulateMedia({reducedMotion:"reduce"});
        await page.addStyleTag({content:"html{font-size:125% !important}"});
        await action("Training").click();
        await page.locator(".quiz-question-card").waitFor();
        await page.locator(".question-option").first().click();
        await action("Lösung zeigen").click();
        await page.locator(".quiz-feedback").waitFor();
        await page.screenshot({path:".atlas-build/ari/quiz-"+width+"-"+colorScheme+".png"});
        await action("Prüfung").first().click();
        await page.locator(".quiz-mode-exam").waitFor();
        assert.equal(await page.locator(".ari-companion").count(),0);
        assert.deepEqual(issues,[]);
        await page.close();
      }
    }
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1});
