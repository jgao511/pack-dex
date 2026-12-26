import { test, after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
const db = new PGlite()
const migrate = async () => db.exec(await readFile(new URL('trading.sql',import.meta.url),'utf8'))
const users = [1,2,3].map(n => '00000000-0000-0000-0000-00000000000' + n)
const [alice,bob,cora] = users
const card = (setId,cardId) => ({setId,cardId})
const a = card('fire','1')
const b = card('water','2')
const c = card('grass','3')
const one = card('fire','solo')
const extra = card('water','other')
const sql = async (query, params = []) => (await db.query(query,params)).rows
const rpc = async (user,action,args = {}) => db.transaction(async tx => {
  await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[user || ''])
  await tx.exec('set local role authenticated')
  return (await tx.query('select public.trade_api($1,$2::jsonb) as data',[action,JSON.stringify(args)])).rows[0].data
})
const ok = async (...args) => {
  const result = await rpc(...args)
  assert.equal(result.ok,true,JSON.stringify(result))
  return result.id
}
const rejected = async (...args) => {
  const result = await rpc(...args)
  assert.equal(result.ok,false,JSON.stringify(result))
  assert.deepEqual(Object.keys(result).sort(),['error','ok'])
  assert.equal(typeof result.error,'string')
  return result.error
}
const put = async (owner,{setId,cardId},n) => {
  await sql('insert into user_collection(user_id,set_id,card_id,quantity) values($1,$2,$3,$4)',[owner,setId,cardId,n])
}
const inventory = () => sql('select user_id,set_id,card_id,quantity from user_collection order by user_id,set_id,card_id')
const pending = async user => (await rpc(user,'home')).offers.filter(o => o.status === 'pending')
const status = async (user,id) => (await rpc(user,'home')).offers.find(o => o.id === id)?.status
let aa,bb,cc
const send = (who,code,give,get) => ok(who,'send',{code,give,get})
const codeFor = async user => (await rpc(user,'home')).code
const setName = (user,displayName) => ok(user,'name',{displayName})
const setPacks = async (user,n) => {
  await sql('delete from user_pack_open_events where user_id = $1',[user])
  await sql("insert into user_pack_open_events select $1,'pack:'||i from generate_series(1,$2::int) i",[user,n])
}

before(async () => {
  await db.exec(await readFile(new URL('fixture.sql',import.meta.url),'utf8'))
  await sql('insert into auth.users(id,is_anonymous,deleted_at) values ($1,null,null),($2,true,null),($3,false,now())',users)
  await sql('insert into auth.users(id) select gen_random_uuid() from generate_series(1,3000)')
  await migrate()
  assert.deepEqual(await sql(`select count(*)::int as profiles, count(distinct code)::int as codes
    from trade_profiles`), [{profiles:3001,codes:3001}])
  assert.deepEqual(await sql('select * from trade_profiles where user_id in ($1,$2)',[bob,cora]),[])
  const [existing] = await sql('select * from trade_profiles where user_id=$1',[alice])
  assert.match(existing.code,/^[0-9A-F]{8}$/)
  assert.equal(existing.display_name,null)
})
beforeEach(async () => {
  await db.exec('truncate auth.users cascade')
  for (const [i,user] of users.entries()) {
    await sql('insert into auth.users values ($1)',[user])
    await sql('insert into user_profile_stats(user_id,packs_opened,total_cards_pulled) values($1,27,305)',[user])
    await setPacks(user,50)
    await setName(user,['Alice','Bob','Cora'][i])
  }
  await put(alice,a,2)
  await put(alice,one,1)
  await put(alice,b,1)
  await put(bob,b,3)
  await put(bob,extra,8)
  await put(cora,c,2)
  aa = await codeFor(alice)
  bb = await codeFor(bob)
  cc = await codeFor(cora)
})
after(async () => db.close())

test('RLS, grants, sign-in and owner identity',async () => {
  for (const role of ['anon','authenticated']) {
    for (const name of ['trade_profiles','trade_offers','trade_listings','trade_available_listings','trade_offer_state']) {
      const [row] = await sql("select has_table_privilege($1::text,$2::text,'select,insert,update,delete') as granted",[role,name])
      assert.equal(row.granted,false)
    }
    const [row] = await sql("select has_function_privilege($1::text,'public.trade_api(text,jsonb)','execute') as granted",[role])
    assert.equal(row.granted,role === 'authenticated')
    for (const fn of ['trade_is_permanent(uuid)','trade_assign_id(uuid)','trade_eligible_packs(uuid)','trade_new_account()','trade_retire_listing()']) {
      const [helper] = await sql("select has_function_privilege($1::text,$2::text,'execute') as granted",[role,fn])
      assert.equal(helper.granted,false)
    }
  }
  await assert.rejects(db.transaction(async tx => {
    await tx.exec("set local role anon; select public.trade_api('home')")
  }), {code:'42501'})
  await assert.rejects(db.transaction(async tx => {
    await tx.exec('set local role authenticated; select * from public.trade_offers')
  }), {code:'42501'})
  await assert.rejects(db.transaction(async tx => {
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[alice])
    await tx.exec("set local role authenticated; insert into user_pack_open_events values(auth.uid(),'forged')")
  }), {code:'42501'})
  await rejected(null,'home')
  await rejected(alice,'invalid')
  await rejected(alice,'lookup',{code:aa})
  await rejected(alice,'lookup',{code:'missing'})
  assert.equal(new Set([aa,bb,cc]).size,3)
  assert.match(aa,/^[A-F0-9]{8}$/)
  assert.equal(await codeFor(alice),aa)
  assert.deepEqual(await rpc(alice,'home',{user_id:bob}),{code:aa,displayName:'Alice',eligiblePacks:50,listings:[],offers:[],lastSwapId:null})
})

test('rerunning the migration repairs missing IDs and preserves codes, names, listings and offers',async () => {
  await ok(alice,'list',a)
  await ok(bob,'list',b)
  const id = await send(alice,bb,a,b)
  const before = await rpc(alice,'home')
  // Model a pre-existing collector who missed an earlier backfill.
  await sql('delete from trade_profiles where user_id=$1',[cora])
  await migrate()
  const repaired = await codeFor(cora)
  assert.match(repaired,/^[A-F0-9]{8}$/)
  await migrate()
  assert.equal(await codeFor(cora),repaired)
  assert.deepEqual(await rpc(alice,'home'),before)
  assert.equal(await codeFor(bob),bb)
  assert.equal(await status(bob,id),'pending')
  await ok(bob,'accept',{id})
})

test('anonymous upgrades get a stable ID before first use and deleted accounts cannot trade',async () => {
  const user = crypto.randomUUID()
  await sql('insert into auth.users(id,is_anonymous) values ($1,true)',[user])
  await setPacks(user,50)
  const profile = () => sql('select code from trade_profiles where user_id=$1',[user])
  assert.deepEqual(await profile(),[])
  await rejected(user,'home')
  await sql('update auth.users set is_anonymous=false where id=$1',[user])
  const [{code}] = await profile()
  assert.match(code,/^[A-F0-9]{8}$/)
  await sql('update auth.users set is_anonymous=false where id=$1',[user])
  assert.equal(await codeFor(user),code)
  await sql('update auth.users set deleted_at=now() where id=$1',[user])
  await rejected(user,'home')
  await rejected(alice,'lookup',{code})
  await sql('update auth.users set deleted_at=null where id=$1',[user])
  assert.equal(await codeFor(user),code)
})

test('a forced ID collision retries without reassigning either collector',async () => {
  const user = crypto.randomUUID()
  await db.exec(`
    create temporary sequence forced_attempts;
    create function pg_temp.duplicate_first() returns trigger language plpgsql as $$
    begin
      if nextval('pg_temp.forced_attempts') = 1 then
        new.code := (select code from public.trade_profiles order by user_id limit 1);
      end if;
      return new;
    end;
    $$;
    create trigger duplicate_first before insert on public.trade_profiles
      for each row execute function pg_temp.duplicate_first();`)
  try {
    await sql('insert into auth.users(id) values ($1)',[user])
    assert.equal((await sql('select last_value >= 2 as retried from pg_temp.forced_attempts'))[0].retried,true)
    const own = await codeFor(user)
    assert.match(own,/^[0-9A-F]{8}$/)
    assert.equal(new Set([aa,bb,cc,own]).size,4)
    await sql('select public.trade_assign_id($1)',[user])
    assert.equal(await codeFor(user),own)
    assert.equal(await codeFor(alice),aa)
  } finally {
    await db.exec('drop trigger duplicate_first on public.trade_profiles')
  }
})

test('automatic ID and optional editable names are independent of pack eligibility',async () => {
  const user = crypto.randomUUID()
  await sql('insert into auth.users values ($1)',[user])
  const [{code}] = await sql('select code from trade_profiles where user_id = $1',[user])
  assert.match(code,/^[A-F0-9]{8}$/)
  assert.deepEqual(await rpc(user,'home'),{code,displayName:null,eligiblePacks:0,listings:[],offers:[],lastSwapId:null})
  await ok(user,'name',{displayName:'  Alice  ',user_id:bob,code:bb})
  assert.equal((await rpc(user,'home')).displayName,'Alice')
  assert.equal((await rpc(bob,'home')).displayName,'Bob')
  for (const displayName of [null,42,{},['Alice'],'', '    ','  x ', 'x'.repeat(21),
      'Line\nbreak','Hi\tthere','\u00a0\u3000','A\u202eB','X\u2069Y','\u200B\u200B','\ufeffA']) {
    assert.match(await rejected(user,'name',{displayName}),/display name/)
  }
  assert.equal((await rpc(user,'home')).displayName,'Alice')
  await setName(user,'小明')
  assert.equal((await rpc(user,'home')).displayName,'小明')
  await setName(user,'a'.repeat(20))
  assert.equal(await codeFor(user),code)
})

test('only eligible pack receipts unlock trading, with no lookup or decisions below 50',async () => {
  await setPacks(alice,49)
  await sql("insert into user_pack_open_events values ($1,'welcome-god-pack:123')",[alice])
  await sql('update user_profile_stats set packs_opened=500 where user_id=$1',[alice])
  assert.equal((await rpc(alice,'home')).eligiblePacks,49)
  await ok(bob,'list',b)
  for(const action of ['lookup','list','unlist','send','accept','cancel','decline']) {
    assert.match(await rejected(alice,action,{...a,code:bb,give:a,get:b,eligiblePacks:50}),/50 packs/)
  }
  await setName(alice,'Alice 2')
  await sql("insert into user_pack_open_events values ($1,'another-pack')",[alice])
  assert.equal((await rpc(alice,'home')).eligiblePacks,50)
  await ok(alice,'list',a)
  await setPacks(bob,49)
  assert.match(await rejected(alice,'send',{code:bb,give:a,get:b}),/unlocked/)
  await setPacks(bob,51)
  assert.equal((await rpc(bob,'home')).eligiblePacks,50)
  const id = await send(alice,bb,a,b)
  await setPacks(alice,49)
  await rejected(bob,'accept',{id})
  await rejected(alice,'cancel',{id})
  await ok(bob,'decline',{id})
})

test('unnamed collectors can list, look up, decline or cancel but must name themselves to send or accept',async () => {
  await sql('update trade_profiles set display_name=null')
  await ok(alice,'list',a)
  await ok(bob,'list',b)
  assert.deepEqual(await rpc(alice,'lookup',{code:bb}),{code:bb,displayName:null,listings:[b]})
  assert.match(await rejected(alice,'send',{code:bb,give:a,get:b,displayName:'Fake'}),/display name/)
  await setName(alice,'Alice')
  const first = await send(alice,bb,a,b)
  assert.equal((await pending(alice))[0].partnerName,null)
  assert.match(await rejected(bob,'accept',{id:first}),/display name/)
  await ok(bob,'decline',{id:first})
  const second = await send(alice,bb,a,b)
  await sql('update trade_profiles set display_name=null where user_id=$1',[alice])
  await ok(alice,'cancel',{id:second})
  await setName(alice,'Alice')
  const third = await send(alice,bb,a,b)
  await setName(alice,'Alex')
  await setName(bob,'Alex')
  assert.equal((await pending(alice))[0].partnerName,'Alex')
  assert.equal((await pending(bob))[0].partnerName,'Alex')
  await ok(bob,'accept',{id:third})
})

test('listing, privacy and send filters use actual collection quantities',async () => {
  const zero = card('fire','empty')
  await put(alice,zero,0)
  await rejected(alice,'list',{...zero,quantity:99})
  await rejected(alice,'list',{...c,user_id:cora})
  await rejected(alice,'list',{})
  await rejected(alice,'send',{code:bb,give:a,get:b})
  await ok(bob,'list',b)
  await rejected(alice,'send',{code:bb,give:a,get:b})
  await ok(alice,'list',a)
  await ok(alice,'list',a)
  await ok(cora,'list',c)
  await rejected(alice,'send',{code:bb,give:a,get:extra})
  await rejected(alice,'send',{code:aa,give:a,get:a})
  await rejected(alice,'send',{code:bb,give:b,get:b})
  const pretty = bb.toLowerCase().match(/.{4}/g).join(' - ')
  assert.deepEqual(await rpc(alice,'lookup',{code:pretty}),{code:bb,displayName:'Bob',listings:[b]})
  assert.deepEqual(await rpc(bob,'lookup',{code:aa}),{code:aa,displayName:'Alice',listings:[a]})
})

function withListings(name, run) {
  test(name, async () => {
    await ok(alice,'list',a)
    await ok(bob,'list',b)
    await ok(cora,'list',c)
    await run()
  })
}

withListings('viewer perspective, recipient-only decision, sender-only cancellation and replay',async () => {
  const original = await inventory()
  const id = await send(alice,bb,a,b)
  const [out] = await pending(alice)
  const [incoming] = await pending(bob)
  assert.equal(Date.parse(out.expiresAt)-Date.parse(out.createdAt),48*3600*1000)
  assert.deepEqual(out,{id,direction:'outgoing',partner:bb,partnerName:'Bob',give:a,get:b,status:'pending',createdAt:out.createdAt,expiresAt:out.expiresAt})
  assert.deepEqual(incoming,{...out,direction:'incoming',partner:aa,partnerName:'Alice',give:b,get:a})
  assert.deepEqual(await pending(cora),[])
  await rejected(alice,'send',{code:bb,give:a,get:b})
  await rejected(bob,'send',{code:aa,give:b,get:a})
  await rejected(alice,'accept',{id,user_id:bob})
  await rejected(alice,'decline',{id})
  await rejected(bob,'cancel',{id})
  for(const action of ['accept','cancel','decline']) await rejected(cora,action,{id})
  await rejected(bob,'accept',{id:'bad'})
  await ok(bob,'decline',{id})
  assert.equal(await status(alice,id),'declined')
  await rejected(bob,'accept',{id})
  const retry = await send(alice,bb,a,b)
  await ok(alice,'cancel',{id:retry})
  assert.equal(await status(bob,retry),'cancelled')
  await rejected(bob,'accept',{id:retry})
  assert.deepEqual(await inventory(),original)
})

withListings('48-hour expiry and unlist/relist never revive old offers',async () => {
  const id = await send(alice,bb,a,b)
  await sql("update trade_offers set expires_at = now() - interval '1 second' where id = $1",[id])
  assert.equal(await status(alice,id),'expired')
  await rejected(bob,'accept',{id})
  const retry = await send(alice,bb,a,b)
  await ok(bob,'unlist',b)
  assert.deepEqual((await rpc(alice,'lookup',{code:bb})).listings,[])
  await ok(bob,'list',b)
  assert.equal(await status(bob,retry),'unavailable')
  await rejected(bob,'accept',{id:retry})
})

withListings('ten outgoing offers per collector, pending only',async () => {
  const ids = []
  for (let i=0;i<11;i++) {
    const alt = card('other','other-' + i)
    await put(cora,alt,2)
    await ok(cora,'list',alt)
    if (i < 10) ids.push(await send(alice,cc,a,alt))
    else {
      assert.match(await rejected(alice,'send',{code:cc,give:a,get:alt}),/10/)
      await ok(alice,'cancel',{id:ids.shift()})
      ids.push(await send(alice,cc,a,alt))
    }
  }
  assert.equal((await pending(alice)).length,10)
  for (const id of ids) await ok(alice,'cancel',{id})
})

withListings('acceptance rechecks the last copy and rolls back both sides on a late write failure',async () => {
  const id = await send(alice,bb,a,b)
  await sql("update user_collection set quantity = 1 where user_id = $1 and set_id = 'fire' and card_id = '1'",[alice])
  await rejected(bob,'accept',{id})
  assert.deepEqual((await rpc(bob,'lookup',{code:aa})).listings,[])
  await ok(alice,'unlist',a)
  await sql("update user_collection set quantity = 2 where user_id = $1 and set_id = 'fire' and card_id = '1'",[alice])
  await ok(alice,'list',a)
  const next = await send(alice,bb,a,b)
  const original = await inventory()
  await db.exec('alter table user_profile_stats add constraint test_rollback check (unique_cards = 0)')
  await rejected(bob,'accept',{id:next})
  assert.deepEqual(await inventory(),original)
  assert.equal(await status(alice,next),'pending')
  await db.exec('alter table user_profile_stats drop constraint test_rollback')
  await ok(alice,'cancel',{id:next})
})

withListings('transfer exactly one each, close conflicts, preserve totals and remove received wishes only',async () => {
  await sql("insert into user_wishlist(user_id,set_id,card_id) values($1,'water','2'),($2,'fire','1'),($2,'grass','3')",[alice,bob])
  const id = await send(alice,bb,a,b)
  const conflict = await send(cora,aa,c,a)
  const other = await send(bob,cc,b,c)
  const before = await inventory()
  await ok(bob,'accept',{id,quantity:500,give:c,get:c})
  const expected = before.map(row => {
    if(row.user_id === alice && row.set_id === a.setId && row.card_id === a.cardId) row.quantity--
    if(row.user_id === alice && row.set_id === b.setId) row.quantity++
    if(row.user_id === bob && row.set_id === b.setId && row.card_id === b.cardId) row.quantity--
    return row
  })
  expected.splice(expected.findIndex(row => row.user_id === bob),0,
    {user_id:bob,set_id:'fire',card_id:'1',quantity:1})
  assert.deepEqual(await inventory(),expected)
  assert.equal(await status(alice,id),'accepted')
  assert.equal(await status(bob,id),'accepted')
  assert.equal(await status(cora,conflict),'unavailable')
  assert.equal(await status(cora,other),'pending')
  assert.deepEqual((await rpc(alice,'home')).listings,[])
  assert.deepEqual((await rpc(bob,'home')).listings,[b])
  await rejected(bob,'accept',{id})
  await rejected(alice,'accept',{id:conflict})
  assert.deepEqual(await inventory(),expected)
  assert.deepEqual(await sql('select user_id,set_id,card_id from user_wishlist'),[{user_id:bob,set_id:'grass',card_id:'3'}])
  assert.deepEqual(await sql('select unique_cards,total_cards_pulled,packs_opened from user_profile_stats where user_id in ($1,$2)',[alice,bob]),
    Array(2).fill({unique_cards:3,total_cards_pulled:305,packs_opened:27}))
})

test('each last copy needs its own explicit approval; exhausted rows and conflicts disappear atomically',async () => {
  await sql("update user_collection set quantity=1 where user_id=$1 and card_id='2'",[bob])
  await ok(alice,'list',one)
  await ok(bob,'list',b)
  await ok(cora,'list',c)
  const original = await inventory()
  const receipts = () => sql('select * from user_pack_open_events order by user_id,client_event_id')
  const history = await receipts()
  const invalid = [undefined,null,false,1,'true',{},[true]]
  for (const confirmLast of invalid) {
    assert.match(await rejected(alice,'send',{code:bb,give:one,get:b,confirmLast}),/last copy/)
  }
  const id = await ok(alice,'send',{code:bb,give:one,get:b,confirmLast:true})
  const conflictA = await send(cora,aa,c,one)
  const conflictB = await send(cora,bb,c,b)
  for (const confirmLast of invalid) {
    assert.match(await rejected(bob,'accept',{id,confirmLast}),/last copy/)
  }
  assert.deepEqual(await inventory(),original)
  assert.equal(await status(alice,id),'pending')
  await ok(bob,'accept',{id,confirmLast:true})
  await rejected(bob,'accept',{id,confirmLast:true})
  assert.equal(await status(cora,conflictA),'unavailable')
  assert.equal(await status(cora,conflictB),'unavailable')
  assert.deepEqual((await rpc(alice,'home')).listings,[])
  assert.deepEqual((await rpc(bob,'home')).listings,[])
  assert.deepEqual(await inventory(),[
    {user_id:alice,set_id:'fire',card_id:'1',quantity:2},
    {user_id:alice,set_id:'water',card_id:'2',quantity:2},
    {user_id:bob,set_id:'fire',card_id:'solo',quantity:1},
    {user_id:bob,set_id:'water',card_id:'other',quantity:8},
    {user_id:cora,set_id:'grass',card_id:'3',quantity:2},
  ])
  assert.deepEqual(await receipts(),history)
  assert.deepEqual(await sql('select unique_cards,total_cards_pulled,packs_opened from user_profile_stats where user_id in ($1,$2)',[alice,bob]),
    Array(2).fill({unique_cards:2,total_cards_pulled:305,packs_opened:27}))
})

withListings('a listed single that grows into a duplicate and drops to one loses prior authorizations',async () => {
  await ok(alice,'list',one)
  const original = await ok(alice,'send',{code:bb,give:one,get:b,confirmLast:true})
  await sql("update user_collection set quantity=2 where user_id=$1 and card_id='solo'",[alice])
  const other = await send(alice,cc,one,c)
  await ok(cora,'accept',{id:other})
  assert.equal(await status(bob,original),'unavailable')
  assert.deepEqual((await rpc(alice,'home')).listings,[a])
  await ok(alice,'list',one)
  await rejected(bob,'accept',{id:original,confirmLast:true})
  assert.match(await rejected(alice,'send',{code:bb,give:one,get:b}),/last copy/)
})

withListings('a failed mixed swap restores the deleted single, listing, wishes and competing offers',async () => {
  await ok(alice,'list',one)
  const id = await ok(alice,'send',{code:bb,give:one,get:b,confirmLast:true})
  const other = await send(cora,aa,c,one)
  await sql("insert into user_wishlist(user_id,set_id,card_id) values($1,'fire','solo')",[bob])
  const original = await inventory()
  await db.exec('alter table user_profile_stats add constraint test_rollback check (unique_cards = 0)')
  try {
    await rejected(bob,'accept',{id})
    assert.deepEqual(await inventory(),original)
    assert.equal(await status(alice,id),'pending')
    assert.equal(await status(cora,other),'pending')
    assert.deepEqual(await sql('select card_id from user_wishlist'),[{card_id:'solo'}])
  } finally {
    await db.exec('alter table user_profile_stats drop constraint test_rollback')
  }
  await ok(bob,'accept',{id})
  assert.equal(await status(cora,other),'unavailable')
  assert.deepEqual((await rpc(bob,'home')).listings,[b])
  assert.deepEqual(await sql('select card_id from user_wishlist'),[])
})

withListings('account deletion cascades without exposing old partner data',async () => {
  await send(alice,bb,a,b)
  assert.equal((await pending(bob)).length,1)
  await sql('delete from auth.users where id = $1',[alice])
  await rejected(cora,'lookup',{code:aa})
  assert.ok((await rpc(bob,'home')).offers.every(o => o.partner !== aa))
})

withListings('accepting a long-pending offer refreshes both collectors beyond the history limit',async () => {
  const id = await send(alice,bb,a,b)
  await sql(`insert into trade_offers(sender_id,recipient_id,give_set,give_card,get_set,get_card,
      give_listing,get_listing,sender_confirmed_last,expires_at,decision)
    select sender_id,recipient_id,give_set,give_card,get_set,get_card,give_listing,get_listing,
      sender_confirmed_last,expires_at,'cancelled' from trade_offers cross join generate_series(1,55)
    where id=$1`,[id])
  await ok(bob,'accept',{id})
  for (const user of [alice,bob]) {
    const home=await rpc(user,'home')
    assert.equal(home.lastSwapId,id)
    assert.equal(home.offers[0].id,id)
    assert.equal(home.offers.length,50)
  }
  assert.equal((await rpc(cora,'home')).lastSwapId,null)
  assert.equal('lastSwapId' in await rpc(cora,'lookup',{code:aa}),false)
})

withListings('cross-set ID conflict is rejected before any transfer',async () => {
  await put(bob,card('old',a.cardId),1)
  const id=await send(alice,bb,a,b)
  const before=await inventory()
  await rejected(bob,'accept',{id})
  assert.deepEqual(await inventory(),before)
  assert.equal((await rpc(bob,'home')).lastSwapId,null)
})

test('a failed auxiliary trigger cannot block sign-up and the signed-in home request repairs it',async () => {
  const user=crypto.randomUUID()
  await db.exec(`
    create function pg_temp.profile_unavailable() returns trigger language plpgsql as $$
    begin raise exception 'Simulated interruption'; end; $$;
    create trigger profile_unavailable before insert on public.trade_profiles
      for each row execute function pg_temp.profile_unavailable();`)
  try {
    await sql('insert into auth.users(id) values($1)',[user])
    assert.deepEqual(await sql('select code from trade_profiles where user_id=$1',[user]),[])
  } finally {
    await db.exec('drop trigger profile_unavailable on public.trade_profiles')
  }
  const id=await codeFor(user)
  assert.match(id,/^[A-F0-9]{8}$/)
  assert.equal(await codeFor(user),id)
  assert.equal((await rpc(user,'home')).eligiblePacks,0)
})
