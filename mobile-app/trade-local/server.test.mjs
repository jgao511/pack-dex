import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { startServers } from "./server.mjs";

function api(url, key, action, args = {}, origin=url.origin) {
  return fetch(url.origin + "/lab/api", {
    method:"POST", headers:{"Content-Type":"application/json", "X-Trade-Session":key, origin},
    body: JSON.stringify({ action, args })
  });
}

test("one-use links, isolated session keys, host and origin checks, two distinct identities", async t => {
  const lab = await startServers();
  t.after(() => lab.stop());
  const [a,b] = lab.links.map(url => new URL(url));
  assert.notEqual(a.origin,b.origin);
  const ticket=a.hash.slice(1);
  assert.equal((await api(a,ticket,"connect",{},b.origin)).status,403);
  const alice=(await (await api(a,ticket,"connect")).json()).session;
  const bob=(await (await api(b,b.hash.slice(1),"connect")).json()).session;
  assert.ok(alice && bob && alice !== bob);
  assert.equal((await api(a,ticket,"connect")).status,403);
  assert.equal((await api(a,bob,"status")).status,403);
  assert.equal((await api(b,alice,"read")).status,403);
  assert.equal((await api(a,alice,"read")).status,409);
  assert.equal((await fetch(a.origin+"/server.mjs")).status,403);
  const seed={collection:[],wishlist:[],identity:"test",demo:true,packs:90,samplePacks:50};
  assert.equal((await api(a,alice,"join",seed)).status,200);
  assert.match((await (await api(b,bob,"join",seed)).json()).error,/different account/);
  const r=await api(b,bob,"join",{ ...seed,identity:"second",eligiblePacks:49 });
  assert.equal(r.status,200);
  const first=await (await api(a,alice,"read")).json();
  const second=await (await api(b,bob,"read")).json();
  assert.equal(first.slot,"lab-A");
  assert.equal(second.slot,"lab-B");
  assert.equal(first.collection.length,5);
  assert.equal(first.packs,90);
  assert.equal(first.eligiblePacks,0);
  assert.equal(second.eligiblePacks,49);
  assert.deepEqual((await (await api(b,bob,"home")).json()).listings,[]);
  assert.equal((await fetch(a.origin+"/public-config.json")).status,404);
  assert.equal((await fetch(a.origin+"/server.mjs")).status,404);
});

test("sample collectors independently start at 50 or 49 and a local pull unlocks exactly once", async t => {
  const lab=await startServers();
  t.after(()=>lab.stop());
  const [a,b]=await Promise.all(lab.links.map(async link=>{
    const url=new URL(link);
    const {session}=await (await api(url,url.hash.slice(1),"connect")).json();
    return async (action,args)=>(await api(url,session,action,args)).json();
  }));
  const seed={collection:[],wishlist:[]};
  assert.equal((await a("join",{...seed,identity:"sample-A"})).ok,true);
  assert.equal((await b("join",{...seed,identity:"sample-B",samplePacks:49})).ok,true);
  assert.equal((await a("read")).eligiblePacks,50);
  assert.equal((await a("home")).listings.length,3);
  assert.equal((await b("read")).eligiblePacks,49);
  assert.deepEqual((await b("home")).listings,[]);
  const pack={eventId:"fiftieth",setId:"151",cardIds:["151-1-bulbasaur"]};
  assert.equal((await b("pull",pack)).duplicate,false);
  assert.equal((await b("pull",pack)).duplicate,true);
  assert.equal((await b("read")).packs,50);
  assert.equal((await b("read")).eligiblePacks,50);
  assert.equal((await b("home")).eligiblePacks,50);
  assert.equal((await b("list",{setId:"151",cardId:"151-8-wartortle"})).ok,true);
});

test("join imports only exact non-welcome counts, with bounded read-only requests", async () => {
  const script=await readFile(new URL("./join.js",import.meta.url),"utf8");
  const form={querySelector:()=>({}),elements:{email:{value:""},password:{value:""},extras:{checked:true}}};
  const nodes={form,"#sample-packs":{value:"50"},"#error":{}};
  const identity=crypto.randomUUID();
  let joined, signedOut=0, packReads=0, eventResponse;
  // Run the actual login script with a mock transport. No remote requests or credentials.
  const mock={
    URLSearchParams, location:{hash:""}, history:{replaceState(){}}, sessionStorage:{getItem(){}},
    document:{querySelector:name=>nodes[name]??={}},
    async fetch(path,options) {
      if(path==="/lab/api") {
        const {action,args}=JSON.parse(options.body);
        if(action==="status")return Response.json({slot:"A",config:{url:"https://example.test",key:"public"}});
        assert.equal(action,"join");
        joined=args;
        return Response.json({ok:true});
      }
      const url=new URL(path);
      if(url.pathname==="/auth/v1/token")return Response.json({user:{id:identity},access_token:"mock"});
      if(url.pathname==="/auth/v1/logout") { signedOut++;return new Response(null,{status:204}); }
      assert.equal(url.searchParams.get("user_id"),"eq."+identity);
      if(url.pathname==="/rest/v1/user_pack_open_events") {
        packReads++;
        assert.equal(options.headers.Prefer,"count=exact");
        assert.equal(url.searchParams.get("client_event_id"),"not.like.welcome-god-pack:%");
        assert.equal(url.searchParams.get("limit"),"1");
        assert.equal(url.searchParams.get("select"),"id");
        return eventResponse(options.method);
      }
      assert.equal(options.method??"GET","GET");
      return Response.json(url.pathname.endsWith("user_profile_stats")?[{packs_opened:90}]:[]);
    }
  };
  await runInNewContext(script,mock);
  for(const [range,count] of [["0-0/49",49],["*/0",0],["0-0/77",77]]) {
    eventResponse=method=>{
      assert.equal(method,"HEAD");
      return new Response(null,{headers:{"Content-Range":range}});
    };
    await mock.join(false);
    assert.equal(nodes["#error"].textContent,"");
    assert.deepEqual(joined,{identity,collection:[],wishlist:[],packs:90,eligiblePacks:count,demo:true});
  }
  eventResponse=method=>method==="HEAD"?new Response(null,{status:405}):Response.json([]);
  await mock.join(false);
  assert.equal(nodes["#error"].textContent,"");
  assert.equal(joined.eligiblePacks,0);
  assert.equal(packReads,5);
  joined=null;
  eventResponse=()=>new Response(null,{status:403});
  await mock.join(false);
  assert.match(nodes["#error"].textContent,/verify pack history/);
  assert.equal(joined,null);
  assert.equal(signedOut,5);
});
