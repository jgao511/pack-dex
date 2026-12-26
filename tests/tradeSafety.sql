-- Run only against the isolated trading fixture with the safety migration.
do $test$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  ac text; bc text; args jsonb; res jsonb; oid uuid; i int;
begin
  insert into auth.users(id) values (a),(b);
  update public.trade_profiles set display_name=case when user_id=a then 'Alice' else 'Bob' end where user_id in (a,b);
  select code into ac from public.trade_profiles where user_id=a;
  select code into bc from public.trade_profiles where user_id=b;
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.trade_api('block',jsonb_build_object('code',bc))->>'ok'='false';
  insert into public.user_pack_open_events select u,g.i::text from unnest(array[a,b]) u cross join generate_series(1,49) as g(i);
  assert public.trade_api('lookup',jsonb_build_object('code',bc))->>'ok'='false';
  insert into public.user_pack_open_events values (a,'50'),(b,'50');
  insert into public.user_collection(user_id,set_id,card_id,quantity) values(a,'s','a',2),(b,'s','b',2);
  insert into public.trade_listings(user_id,set_id,card_id) values(a,'s','a'),(b,'s','b');
  args := jsonb_build_object('code',bc,'give','{"setId":"s","cardId":"a"}'::jsonb,'get','{"setId":"s","cardId":"b"}'::jsonb);
  res := public.trade_api('send',args);
  oid := (res->>'id')::uuid;
  assert oid is not null, res::text;
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.trade_api('report',jsonb_build_object('code',ac,'displayName','Fake'))->>'ok'='false';
  assert public.trade_api('report',jsonb_build_object('code',bc,'displayName','Bob'))->>'ok'='false';
  assert public.trade_api('report',jsonb_build_object('code',ac,'displayName','Alice','block',true))->>'ok'='true';
  assert public.trade_api('report',jsonb_build_object('code',ac,'displayName','Alice'))->>'ok'='false';
  assert (select count(*)=1 from public.trade_name_reports where reporter=b and target=a and reported_name='Alice');
  assert (select decision='cancelled' from public.trade_offers where id=oid);
  assert public.trade_api('home')->'blocked' ? ac;
  assert public.trade_api('home')#>>'{offers,0,partnerName}' is null;
  assert public.trade_api('accept',jsonb_build_object('id',oid))->>'ok'='false';
  assert public.trade_api('lookup',jsonb_build_object('code',ac))->>'ok'='false';
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.trade_api('lookup',args)->>'ok'='false';
  assert public.trade_api('send',args)->>'ok'='false';
  perform public.trade_api('unblock',args);
  assert public.trade_api('send',args)->>'ok'='false';
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform public.trade_api('unblock',jsonb_build_object('code',ac));
  assert public.trade_api('lookup',jsonb_build_object('code',ac))->>'displayName'='Alice';
  for i in 1..3 loop
    update public.trade_profiles set display_name='Alice'||i where user_id=a;
    res := public.trade_api('report',jsonb_build_object('code',ac,'displayName','Alice'||i));
    assert (res->>'ok')::boolean=(i<3), res::text;
  end loop;
  assert public.trade_api('block',jsonb_build_object('code',ac))->>'ok'='true';
  assert (select sum(quantity)=4 from public.user_collection where user_id in (a,b));
  assert not has_table_privilege('authenticated','public.trade_name_reports','select');
  assert not has_table_privilege('anon','public.trade_blocks','insert');
  perform public.trade_api('unblock',jsonb_build_object('code',ac));
  insert into public.trade_suspensions(user_id) values(a);
  assert public.trade_api('lookup',jsonb_build_object('code',ac))->>'ok'='false';
  perform set_config('request.jwt.claim.sub',a::text,true);
  assert public.trade_api('send',args)->>'ok'='false';
  delete from public.trade_suspensions where user_id=a;
  res := public.trade_api('send',args);
  assert res->>'id' is not null, res::text;
  perform set_config('request.jwt.claim.sub',b::text,true);
  assert public.trade_api('accept',jsonb_build_object('id',res->>'id'))->>'ok'='true';
  perform public.trade_api('block',jsonb_build_object('code',ac));
  assert (select decision='accepted' from public.trade_offers where id=(res->>'id')::uuid);
  assert (select quantity=1 from public.user_collection where user_id=b and card_id='a');
  delete from auth.users where id=a;
  assert not exists(select from public.trade_name_reports where reporter=b);
  assert not exists(select from public.trade_blocks where blocker=b);
end
$test$;
