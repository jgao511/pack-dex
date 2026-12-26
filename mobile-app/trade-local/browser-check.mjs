import {startServers} from "./server.mjs";

import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
const pw=createRequire(import.meta.url)("playwright");
const lab=await startServers();
const browser=await pw.chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
const ctx=await browser.newContext({viewport:{width:405,height:850},isMobile:true,hasTouch:true,deviceScaleFactor:process.env.TRADE_SCREENSHOTS?2:1, reducedMotion:"reduce"});
const [a,b]=await Promise.all([ctx.newPage(),ctx.newPage()]);
const errors=[];
const buttons=(page,name)=>page.getByRole("button",{name,exact:typeof name==="string"});
const click=(page,name)=>buttons(page,name).click();
const expectText=(page,name)=>page.getByText(name,{exact:true}).first().waitFor({state:'visible'});
const pick=async (page,name)=>page.locator(".tr-grid .tr-card").filter({hasText:name}).getByRole("button").click();
const screen=async (page,name)=>{if(process.env.TRADE_SCREENSHOTS)await page.screenshot({path:name+".png"});};
const sample=!process.argv.includes("--mock-import");
let signins=0,signouts=0;
try{
 await Promise.all([a,b].map(async(page,i)=>{
  page.setDefaultTimeout(11000);
  await page.addInitScript(() => {
    Object.defineProperty(navigator,"share",{configurable:true,value:async ({text})=>{window.invite=text;}});
    Object.defineProperty(navigator,"clipboard",{value:{writeText:async text=>{window.copied=text;}}});
  });
  page.on("response", r=>{if(r.url().endsWith("lab/api")&&r.status()!==200)console.log("lab api",r.status(),r.request().postDataJSON()?.action)})
  page.on("pageerror",e=>{errors.push(e.message);console.log("PAGE ERROR",e.message.slice(0,130))});
  await page.route("https://**/*",async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===new URL(lab.links[i]).origin)return route.continue();
    if(url.hostname==="assets.pack-dex.com"){
      const cardFile=(process.env.TRADE_CARDS || import.meta.dirname+"/cards")+"/"+url.pathname.split("/").pop();
      if(existsSync(cardFile))return route.fulfill({path:cardFile,contentType:"image/png"});
    }
    if(url.hostname.endsWith(".supabase.co")&&!sample){
      const userId='00000000-0000-0000-0000-00000000000'+(i+1);
      if(url.pathname==='/auth/v1/token'){signins++;return route.fulfill({json:{access_token:'test-session',user:{id:userId}}})}
      if(url.pathname==='/auth/v1/logout'){signouts++;return route.fulfill({status:204})}
      if(req.method()==="HEAD" && url.pathname.endsWith("/user_pack_open_events")){
        assert.equal(url.searchParams.get("client_event_id"),"not.like.welcome-god-pack:%");
        return route.fulfill({status:206,headers:{"Content-Range":"0-0/50","Access-Control-Expose-Headers":"Content-Range"}});
      }
      if(req.method()==='GET'  && url.pathname.startsWith('/rest/v1/') && url.searchParams.get('user_id')==='eq.'+userId){
        const data = url.pathname.endsWith('user_collection')?[{set_id:'151',card_id:'151-3-venusaur-ex',quantity:1}]:[];
        return route.fulfill({json:data});
      }
      errors.push("Unrecognized request");
    }
    return route.abort();
  });
  await page.goto(lab.links[i]);
  await expectText(page,"Collector "+(i?"B":"A"));
  if(sample)await click(page,"Use sample collector instead");
  else {
    await page.getByLabel("Email").fill('fixture'+i+'@example.test');
    await page.getByLabel("Password").fill(crypto.randomUUID());
    await click(page,"Sign in & copy collection");
  }
  await page.locator(".tr-code").waitFor({timeout:25000});
  await expectText(page,i?"B2B2-B2B2":"A1A1-A1A1");
 }));
 assert.equal(signins,sample?0:2);assert.equal(signouts,signins);
 console.log("Separate collector sessions established");
 const grid=page=>page.locator(".tr-grid .tr-card");
 const gridCard=(page,name)=>grid(page).filter({hasText:name});
 const saved=async (page,name)=>{
   await page.getByLabel("Display name",{exact:true}).fill(name);
   await click(page,"Save name");
   await page.locator(".tr-name").waitFor({state:"hidden"});
 };
 const home=page=>click(page,"‹ Trade");
 const pending=(page,n)=>expectText(page,n+" pending");
 const inbox=async (pattern)=>{
   await click(b,/Incoming offers/);
   const offered=b.locator(".tr-offer").filter({hasText:pattern});
   await offered.first().click();
 };
 const listing=async (page,name)=>{
   await click(page,/My trade cards/);
   await pick(page,name);
   await gridCard(page,name).getByText("Remove",{exact:true}).waitFor();
   await home(page);
 };
 const checkLast=async(page,name,label)=>{
   const action=buttons(page,label);
   await action.waitFor();
   assert.equal(await action.isEnabled(),false);
   await expectText(page,"Owned 1 → 0");
   await screen(page,"pd-last-"+(page===a?"a":"b"));
   await page.getByRole("checkbox",{name:new RegExp("Trade my last "+name)}).check();
   assert.equal(await action.isEnabled(),true);
 };
 async function send(get,give,{first=false,last=false,offers=1}={}) {
   if(first) {
     await click(b, "Share");
     const invite=await b.evaluate(()=>window.invite);
     await a.locator("#tr-friend").evaluate((input,message)=>{
       const clipboardData=new DataTransfer();
       clipboardData.setData("text/plain",message);
       input.dispatchEvent(new ClipboardEvent("paste",{clipboardData,bubbles:true,cancelable:true}));
     },invite);
     assert.equal(await a.locator("#tr-friend").inputValue(),"B2B2-B2B2");
     await screen(a,"pd-pasted");
   } else await click(a,"Use other window’s ID");
   await click(a,"View trade cards");
   if(first){
     await click(a,"Wishlist");
     assert.equal(await grid(a).count(),2);
     await click(a,"Missing");
   }
   await pick(a,get);await pick(a,give);await expectText(a,"Review offer");
   if(first) {
     assert.equal(await buttons(a,"Send offer").count(),0);
     await screen(a,"pd-first-name");await saved(a,"Aster");
   }
   if(last)await checkLast(a,give,"Send offer");
   else await expectText(a,"Owned 2 → 1");
   await screen(a,'pd-offer');
   await click(a,'Send offer');await expectText(a,'Offer sent');
   assert.equal(await buttons(a,"Cancel offer").count(),0);
   await screen(a,'pd-sent');
   await pending(b,offers);
   await expectText(b,offers+" pending");
   assert.equal(await b.locator('.tr-dot').count(),2);
 }
 await a.evaluate(()=>document.fonts.ready);
 const appFont=await a.locator(".tr-copy .tr-label").evaluate(e=>getComputedStyle(e).fontFamily);
 assert.match(appFont,/Space Grotesk/);
 assert.equal(await a.locator(".tr-code strong").evaluate(e=>getComputedStyle(e).fontFamily),appFont);
 assert.equal(await a.locator(".tr-copy .tr-label").innerText(),"Your Trade ID");
 await screen(a,'pd-start');
 await click(a,"How to trade");await expectText(a,"How to trade");assert.equal(await a.locator(".tr-help-dialog li").count(),4);assert.equal(await a.locator(".tr-help-dialog li span").count(),0);await screen(a,"pd-help");await click(a,"Got it");
 await click(a,"Share");assert.equal(await a.evaluate(()=>window.invite),"Let’s trade on PackDex! My Trade ID is\nA1A1-A1A1");
 await a.locator(".tr-copy strong").click();await expectText(a,"ID copied");
 assert.equal(await a.evaluate(()=>window.copied),"A1A1-A1A1");
 await a.evaluate(()=>{window.copied="";});
 await a.locator(".tr-copy svg").click();assert.equal(await a.evaluate(()=>window.copied),"A1A1-A1A1");
 await a.evaluate(()=>Object.defineProperty(navigator,"share",{value:undefined}));
 await click(a,"Share");await expectText(a,"Invite copied");
 assert.equal(await a.evaluate(()=>window.copied),await a.evaluate(()=>window.invite));
 await click(a,/My trade cards/);await expectText(a,"Ivysaur");
 assert.ok((await grid(a).first().innerText()).includes("Owned ×2"));
 await screen(a,"pd-cards");
 await click(a,"Listed");assert.equal(await grid(a).count(),3);
 await click(a,"Unlisted");await click(a,"Filter and sort");
 await a.getByLabel("Duplicates only").check();assert.equal(await grid(a).count(),1);
 await a.getByLabel("Duplicates only").uncheck();await click(a,"All");
 const option=label=>a.getByRole("combobox",{name:label,exact:true});
 await option("Rarity").selectOption({label:"Uncommon"});
 await option("Set").selectOption("151");
 await option("Era").selectOption({index:1});
 await option("Sort by").selectOption("name");
 await screen(a,"pd-filters");
 assert.equal(await grid(a).count(),1);
 await click(a,"Reset");await click(a,"Filter and sort");
 await a.getByLabel("Search trade cards").fill("#150");
 await pick(a,"Mewtwo");await gridCard(a,"Mewtwo").getByText("Remove").waitFor();
 await pick(a,"Mewtwo");await gridCard(a,"Mewtwo").getByText("Mark for trade").waitFor();
 await home(a);
 console.log("Invite, clipboard fallback, help, search, filters and private singles passed");
 await send("Charmander","Bulbasaur",{first:true});await screen(b,"pd-notification");
 await inbox(/Bulbasaur/);
 await b.getByRole("heading",{name:"Offer from Aster"}).waitFor();
 assert.ok((await b.locator('.tr-pair .tr-card').first().innerText()).includes('Charmander'));
 const roles=b.locator(".tr-pair .tr-label");
 assert.deepEqual(await roles.allInnerTexts(),["You give","You get"]);
 assert.ok(await roles.evaluateAll((els,font)=>els.every(e=>getComputedStyle(e).fontFamily===font),appFont));
 await screen(b,'pd-incoming');
 await click(b,'Accept trade');await saved(b,"Luna");await expectText(b,"Confirm trade?");
 await screen(b,"pd-confirm");
 assert.equal(await buttons(b,"Accept trade").count(),0);
 assert.ok(await b.locator("button.tr-confirm").isEnabled());
 await click(b,"Tap again to confirm");await expectText(b,"Trade complete!");
 assert.equal(await b.locator(".tr-done .tr-label").innerText(),"Added to collection");
 const swap=b.locator(".tr-swap");
 assert.equal(await swap.count(),0,"Reduced motion skips the swap");
 await expectText(a,"Completed");await screen(b,'pd-done');
 await click(b,"View in collection");await expectText(b,"Owned in PackDex x1");await click(b,"Close card details");
 await click(b,"Profile");await expectText(b,"1 card");await expectText(b,"Luna");
 await click(b,"Edit display name");await saved(b,"Aster");await expectText(b,"Aster");
 await click(b,"Edit display name");await saved(b,"Nova");await screen(b,"pd-profile");await click(b,/Trades/);
 await a.reload();await expectText(a,"A1A1-A1A1");
 await click(a,/My trade cards/);
 await gridCard(a,"Bulbasaur").getByText("Owned ×1").waitFor();
 await gridCard(a,"Bulbasaur").getByText("Mark for trade").waitFor();
 await home(a);
 console.log("Two-sided exchange, names, remaining single, collection and wishlist passed");
 await send("Squirtle","Pikachu");await inbox(/Pikachu/);await click(b,'Decline');await expectText(a,"Declined");
 await click(a,"Back to Trade");await home(b);
 await send("Blastoise ex","Charizard ex");await click(a,"Back to Trade");
 await click(a,/My trade cards/);
 let warning="";
 a.once("dialog",async dialog=>{warning=dialog.message(); await dialog.dismiss();});
 await pick(a,"Charizard ex");
 assert.match(warning,/close 1 pending offer/);
 await home(a);await click(a,/Sent offers/);
 await a.locator(".tr-offer").first().click();await click(a,"Cancel offer");await click(a,"Keep offer");
 await click(a,"Cancel offer");await click(a,"Yes, cancel offer");await expectText(a,"Trade history");
 await b.locator(".tr-dot").first().waitFor({state:"hidden"});
 await click(b,/Trade history/);await b.locator(".tr-offer").filter({hasText:"Canceled"}).waitFor();
 await home(a);await home(b);
 console.log("Decline, cancel confirmation, badges and history passed");
 await listing(a,"Ivysaur");await listing(b,"Wartortle");
 await send("Squirtle","Ivysaur",{last:true});
 await click(a,"Back to Trade");
 await send("Wartortle","Ivysaur",{last:true,offers:2});
 await inbox(/Wartortle/);
 await b.emulateMedia({reducedMotion:"no-preference"});
 await click(b,"Accept trade");
 const pill=b.locator("button.tr-confirm");
 await pill.waitFor();
 assert.equal(await pill.locator("svg").count(),0);
 assert.ok(await pill.evaluate(button=>{
   const style=getComputedStyle(button);
   return style.animationName!=="none" && parseFloat(style.animationDuration)>0;
 }),"The confirmation pill animates on the first tap");
 await checkLast(b,"Wartortle","Tap again to confirm");
 await click(b,"Go back");
 assert.equal(await swap.count(),0);
 await click(b,"Accept trade");
 assert.equal(await buttons(b,"Tap again to confirm").isEnabled(),false);
 await checkLast(b,"Wartortle","Tap again to confirm");
 const brand=b.locator(".mobile-brand-header");
 const brandPosition=await brand.boundingBox();
 const [accepted]=await Promise.all([
   b.waitForResponse(r=>r.url().endsWith("/lab/api") && r.request().postDataJSON()?.action==="accept"),
   click(b,"Tap again to confirm")
 ]);
 assert.equal((await accepted.json()).ok,true);
 await swap.waitFor({state:"visible"});
 const started=performance.now();
 assert.equal(await swap.locator("img:visible").count(),2);
 assert.equal((await swap.textContent()).trim(),"");
 assert.deepEqual(await brand.boundingBox(),brandPosition);
 assert.ok(await brand.evaluate(header=>["img",".mobile-wordmark"].every(selector=>{
   const rect=header.querySelector(selector).getBoundingClientRect();
   return header.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2));
 })),"The same PackDex icon and wordmark stay above the animated cards");
 await swap.waitFor({state:"detached",timeout:3500});
 assert.deepEqual(await brand.boundingBox(),brandPosition);
 assert.ok(performance.now()-started>1000,"The card exchange stays visible for the animation");
 await expectText(b,"Trade complete!");await expectText(a,"Completed");
 await click(a,"Back to Trade");await click(a,/Trade history/);await a.locator(".tr-offer").filter({hasText:/Squirtle for Ivysaur.*Card unavailable/}).waitFor();
 await home(a);await click(a,/My trade cards/);
 await gridCard(a,"Wartortle").getByText("Owned ×1").waitFor();
 assert.equal(await gridCard(a,"Ivysaur").count(),0);
 await home(a);await click(b,"Back to Trade");
 assert.equal(await b.locator(".tr-dot").count(),0);
 for(const width of [320,375,430,960]){
   await a.setViewportSize({width,height:width===320?694:820});
   assert.equal(await a.locator(".screen-content").evaluate(n=>n.scrollWidth<=n.clientWidth+1),true);
   if(width===320)await screen(a,"pd-small");
 }
 assert.deepEqual(errors,[]);
 console.log("Explicit final-copy confirmations, competing offer retirement, new inventory and narrow layout passed");
} catch(err) {
 for(const [index,page] of [a,b].entries()) {
   const ui=await page.locator(".screen-content").innerText({timeout:1000}).catch(()=>"");
   console.log(index,ui.slice(0,420));await screen(page,"pd-fail"+index);
 }
 console.log(err.name,err.stack.split("\n").filter(line=>line.includes("browser-check.mjs")).slice(-2));process.exitCode=1;
}finally{await browser.close();await lab.stop()}
