"use strict";
const $=q=>document.querySelector(q);
const form=$("form"),demo=$("#demo"),statusLine=$("#status"),errorBox=$("#error");
const samples=$("#samples"), samplePacks=$("#sample-packs");
const ticket=location.hash.slice(1);
history.replaceState(null,"", "/");
let config, slot;
async function api(action,args={},key=sessionStorage.getItem("pd-lab")) {
  const r=await fetch("/lab/api",{method:"POST",headers:{"Content-Type":"application/json","X-Trade-Session":key||""},body:JSON.stringify({action,args})});
  if(!r.ok) throw new Error("Restart the launcher to open a fresh session.");
  const data=await r.json();
  if(data.error)throw new Error(data.error);
  return data;
}
async function show(){
  const current=await api("status");
  slot=current.slot;
  $("#slot").textContent="LOCAL · "+slot;
  document.title="PackDex · Collector "+slot;
  if(current.ready){location.replace("/mobile-app/?tab=collection");return}
  if(current.registered) {
    form.hidden=samples.hidden=true;
    $("#title").textContent="Collector "+slot+" is ready";
    $("#lead").textContent="Choose a collector in the other window.";
    statusLine.textContent="Waiting for collector "+(slot==="A"?"B":"A")+"…";
    setTimeout(()=>show().catch(report),1000);
    return;
  }
  config=current.config;
  $("#title").textContent="Collector "+slot;
  form.hidden=!config;samples.hidden=false;
  statusLine.textContent=config?"or":"Sample mode · No cloud connection";
}
function report(err){errorBox.textContent=err.message;statusLine.textContent=""}
// Match welcomeReward.js. Never infer eligibility from the lifetime profile total.
async function countEligible(identity, headers) {
  const query=new URLSearchParams({select:"id",user_id:"eq."+identity,client_event_id:"not.like.welcome-god-pack:%",limit:"1"});
  const url=config.url+"/rest/v1/user_pack_open_events?"+query;
  for(const method of ["HEAD","GET"]) {
    const response=await fetch(url,{method,headers:{...headers,Prefer:"count=exact"},
      redirect:"error",credentials:"omit",cache:"no-store"});
    if(response.status===404)return 0; // A legacy schema without pack events cannot establish eligibility.
    if(response.ok) {
      const match=response.headers.get("Content-Range")?.match(/\/(\d+)$/);
      if(match)return Number(match[1]);
      if(method==="GET" && (await response.json()).length===0)return 0;
    } else if(response.status!==405)break;
  }
  throw new Error("Could not verify pack history. Please try again.");
}
async function join(sample) {
  demo.disabled=samplePacks.disabled=form.querySelector("button").disabled=true;
  errorBox.textContent="";
  try {
    let identity="sample-"+slot,collection=[],wishlist=[],packs,eligiblePacks;
    if(!sample){
      statusLine.textContent="Signing in with PackDex…";
      const password=form.elements.password.value;
      form.elements.password.value="";
      // Only this login request carries the password. No cloud client or refresh token is persisted.
      const auth=await fetch(config.url+"/auth/v1/token?grant_type=password",{
        method:"POST",redirect:"error",cache:"no-store",credentials:"omit",
        headers:{apikey:config.key,"Content-Type":"application/json"},
        body:JSON.stringify({email:form.elements.email.value.trim(),password})});
      if(!auth.ok)throw new Error("Sign-in failed. Check the test account and try again.");
      const session=await auth.json();
      form.elements.email.value="";
      identity=session.user.id;
      statusLine.textContent="Reading this collector’s cards…";
      const headers={apikey:config.key,Authorization:"Bearer "+session.access_token};
      async function read(table,cols,order) {
        const rows=[];
        for(let offset=0;;offset+=1000) {
          const query=new URLSearchParams({select:cols,user_id:"eq."+identity,order,offset:String(offset),limit:"1000"});
          const page=await fetch(config.url+"/rest/v1/"+table+"?"+query,{headers,redirect:"error",credentials:"omit",cache:"no-store"});
          if(!page.ok)throw new Error("Could not copy this collection. No changes were made.");
          const items=await page.json(); rows.push(...items);
          if(items.length<1000)return rows;
        }
      }
      try {
        const stats=await Promise.all([read("user_collection","set_id,card_id,quantity","id.asc"),
          read("user_wishlist","set_id,card_id","set_id.asc,card_id.asc"),
          read("user_profile_stats","packs_opened","user_id.asc"),
          countEligible(identity,headers)]);
        [collection,wishlist]=stats;
        eligiblePacks=stats[3];
        packs=stats[2][0]?.packs_opened??eligiblePacks;
      } finally {
        await fetch(config.url+"/auth/v1/logout?scope=local",{method:"POST",headers,redirect:"error",credentials:"omit"}).catch(()=>{});
      }
    }
    statusLine.textContent="Preparing local trading…";
    await api("join",{identity,collection,wishlist,packs,eligiblePacks,
      samplePacks:sample?Number(samplePacks.value):undefined,demo:sample||form.elements.extras.checked});
    await show();
  } catch(e){report(e)}
  finally {demo.disabled=samplePacks.disabled=form.querySelector("button").disabled=false}
}
demo.onclick=()=>join(true);
form.onsubmit=e=>{e.preventDefault();join(false)};
(async()=>{
  if(ticket) sessionStorage.setItem("pd-lab",(await api("connect",{},ticket)).session);
  await show();
})().catch(report);
