set local lock_timeout = '3s';
-- Keep access behind trade_api. Only the operator reviews reports or suspends trading.
create table public.trade_blocks (
  blocker uuid references public.trade_profiles(user_id) on delete cascade,
  target uuid references public.trade_profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(blocker,target), check (blocker<>target)
);
create index trade_blocks_target on public.trade_blocks(target);
create table public.trade_name_reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null references public.trade_profiles(user_id) on delete cascade,
  target uuid not null references public.trade_profiles(user_id) on delete cascade,
  reported_name text not null,
  created_at timestamptz not null default now(),
  notified_at timestamptz,
  reviewed_at timestamptz,
  check (reporter<>target)
);
create unique index trade_reports_once on public.trade_name_reports(reporter,target,reported_name);
create index trade_reports_target on public.trade_name_reports(target);
create table public.trade_suspensions (
  user_id uuid primary key references public.trade_profiles(user_id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.trade_blocks enable row level security;
alter table public.trade_name_reports enable row level security;
alter table public.trade_suspensions enable row level security;
revoke all on public.trade_blocks, public.trade_name_reports, public.trade_suspensions from public, anon, authenticated;

create or replace function public.trade_api(p_action text, p_args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  partner_id uuid;
  current_name text;
  target_code text;
  profile public.trade_profiles%rowtype;
  eligible_packs integer;
  give_quantity integer;
  requested_id uuid;
  lock_key bigint;
  offer public.trade_offers%rowtype;
  current_status text;
  result jsonb;
  sent_at timestamptz;
  changed integer;
  invalid_offer constant jsonb := '{"ok":false,"error":"This offer is no longer available."}';
  invalid_card constant jsonb := '{"ok":false,"error":"Choose a listed card from each collection."}';
  invalid_name constant jsonb := '{"ok":false,"error":"Choose a display name with 2–20 visible characters."}';
  confirm_last constant jsonb := '{"ok":false,"error":"Confirm that you want to trade your last copy."}';
begin
  if me is null or not public.trade_is_permanent(me) then
    return '{"ok":false,"error":"Sign in to trade."}';
  end if;
  if p_action is null or p_action not in ('home','name','lookup','list','unlist','send','accept','decline','cancel','report','block','unblock')
      or jsonb_typeof(p_args) is distinct from 'object' then
    return '{"ok":false,"error":"Invalid trade request."}';
  end if;

  -- Check eligibility before any lookup to avoid exposing partner information.
  select * into profile from public.trade_profiles where user_id = me;
  if not found and p_action = 'home' then
    perform public.trade_assign_id(me);
    select * into profile from public.trade_profiles where user_id = me;
  end if;
  if not found then return '{"ok":false,"error":"Sign in to trade."}'; end if;
  eligible_packs := public.trade_eligible_packs(me);
  if eligible_packs < 50 and p_action not in ('home','name') then
    return '{"ok":false,"error":"Open 50 packs to unlock trading."}';
  end if;
  if p_action in ('send','accept') and profile.display_name is null then
    return '{"ok":false,"error":"Choose a display name before sending or accepting an offer."}';
  end if;

  if p_action in ('lookup','send','report','block','unblock') then
    target_code := upper(regexp_replace(p_args->>'code', '[[:space:]-]', '', 'g'));
    select user_id into partner_id from public.trade_profiles where code = target_code;
    if partner_id is null or not public.trade_is_permanent(partner_id) then
      return '{"ok":false,"error":"Trade ID not found. Check the ID and try again."}';
    end if;
    if partner_id = me then
      return '{"ok":false,"error":"Enter another collector’s Trade ID."}';
    end if;
  elsif p_action in ('accept','decline','cancel') then
    if coalesce(p_args->>'id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      return invalid_offer;
    end if;
    requested_id := (p_args->>'id')::uuid;
    -- Identify both locks without taking an offer row lock out of order.
    select case when o.sender_id = me then o.recipient_id else o.sender_id end into partner_id
    from public.trade_offers o where o.id = requested_id and
      ((p_action = 'cancel' and o.sender_id = me) or (p_action <> 'cancel' and o.recipient_id = me));
    if not found then return invalid_offer; end if;
  end if;

  -- Match the per-account transaction locks used by pack and reward RPCs.
  if p_action <> 'lookup' then
    for lock_key in
      select distinct hashtextextended(u::text, 0) from unnest(array[me,partner_id]) u
      where u is not null order by 1
    loop
      perform pg_advisory_xact_lock(lock_key);
    end loop;
  end if;

  if p_action = 'unblock' then
    delete from public.trade_blocks where blocker = me and target = partner_id;
    return '{"ok":true}';
  end if;

  if p_action in ('block','report') then
    if public.trade_eligible_packs(partner_id) < 50 and not exists (
      select 1 from public.trade_offers where (sender_id=me and recipient_id=partner_id)
        or (sender_id=partner_id and recipient_id=me)
    ) then return invalid_offer; end if;
    select display_name into current_name from public.trade_profiles where user_id = partner_id;
    if p_action = 'report' then
      if exists (select 1 from public.trade_suspensions where user_id=me) then
        return '{"ok":false,"error":"Reporting is restricted. Contact support for help."}';
      end if;
      if current_name is null or current_name is distinct from (p_args->>'displayName') then
        return '{"ok":false,"error":"This name has changed. Refresh and try again."}';
      end if;
      if exists (select 1 from public.trade_name_reports r where r.reporter=me and r.target=partner_id and r.reported_name=current_name) then
        if p_args->'block' is distinct from 'true'::jsonb then
          return '{"ok":false,"error":"You already reported this name."}';
        end if;
      elsif (select count(*) from public.trade_name_reports where reporter = me and created_at > now() - interval '1 day') >= 3 then
        return '{"ok":false,"error":"Daily report limit reached. You can still block this collector."}';
      end if;
      insert into public.trade_name_reports (reporter,target,reported_name)
        values (me,partner_id,current_name) on conflict do nothing;
      if p_args->'block' is distinct from 'true'::jsonb then return '{"ok":true}'; end if;
    end if;
    insert into public.trade_blocks(blocker,target) values (me,partner_id) on conflict do nothing;
    update public.trade_offers o set decision = 'cancelled', decided_at = clock_timestamp()
      where o.decision is null and o.expires_at > clock_timestamp()
      and ((o.sender_id=me and o.recipient_id=partner_id) or (o.sender_id=partner_id and o.recipient_id=me))
      and exists (select 1 from public.trade_offer_state st where st.id=o.id and st.status='pending');
    return '{"ok":true}';
  end if;

  if p_action in ('lookup','send','accept') and (
    exists (select 1 from public.trade_blocks where (blocker=me and target=partner_id) or (blocker=partner_id and target=me))
    or exists (select 1 from public.trade_suspensions where user_id in (me,partner_id))
  ) then
    return '{"ok":false,"error":"This collector is unavailable for trading."}';
  end if;

  -- The original read may have preceded an exchange waiting on the same lock.
  if p_action = 'home' then
    select * into profile from public.trade_profiles where user_id = me;
  end if;
  if p_action = 'name' then
    if jsonb_typeof(p_args->'displayName') is distinct from 'string' then return invalid_name; end if;
    begin
      update public.trade_profiles
        set display_name = btrim(p_args->>'displayName',U&' \00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\202F\205F\3000')
        where user_id = me;
    exception when check_violation then
      return invalid_name;
    end;
    return '{"ok":true}';
  end if;
  if p_action in ('send','accept') and
      (not public.trade_is_permanent(partner_id) or public.trade_eligible_packs(partner_id) < 50) then
    return '{"ok":false,"error":"This collector has not unlocked trading yet."}';
  end if;

  if p_action in ('home','lookup') then
    if p_action = 'lookup' then
      select * into profile from public.trade_profiles where user_id = partner_id;
    end if;
    select jsonb_build_object('code',profile.code,'displayName',profile.display_name,'listings',
      coalesce(jsonb_agg(jsonb_build_object('setId',set_id,'cardId',card_id)
        order by set_id, card_id), '[]'::jsonb)) into result
    from public.trade_available_listings where user_id = profile.user_id;
    if p_action = 'lookup' then return result; end if;

    -- Keep all active offers and a bounded history. "Give" always means the viewer's side.
    return result || jsonb_build_object('blocked', (
      select coalesce(jsonb_agg(p.code order by b.created_at desc),'[]'::jsonb)
      from public.trade_blocks b join public.trade_profiles p on p.user_id=b.target where b.blocker=me
    ), 'eligiblePacks',eligible_packs,'lastSwapId',profile.last_swap_id,'offers', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'direction', case when t.outgoing then 'outgoing' else 'incoming' end,
        'partner', p.code, 'partnerName', case when exists (
          select 1 from public.trade_blocks b where (b.blocker=me and b.target=p.user_id) or (b.blocker=p.user_id and b.target=me)
        ) or exists (select 1 from public.trade_suspensions x where x.user_id=p.user_id)
          then null else p.display_name end,
        'give', case when t.outgoing then t.sent else t.requested end,
        'get', case when t.outgoing then t.requested else t.sent end,
        'status', t.status, 'expiresAt', t.expires_at, 'createdAt', t.created_at
      ) order by coalesce(t.decided_at,t.created_at) desc, t.id), '[]'::jsonb)
      from (
        select o.*, o.sender_id = me as outgoing,
          jsonb_build_object('setId',o.give_set,'cardId',o.give_card) as sent,
          jsonb_build_object('setId',o.get_set,'cardId',o.get_card) as requested,
          row_number() over (partition by (o.status = 'pending') order by coalesce(o.decided_at,o.created_at) desc, o.id) as pos
        from public.trade_offer_state o where me in (o.sender_id,o.recipient_id)
      ) t join public.trade_profiles p on p.user_id = case when t.outgoing then t.recipient_id else t.sender_id end
      where t.status = 'pending' or t.pos <= 50
    ));
  end if;

  if p_action = 'unlist' then
    delete from public.trade_listings
      where user_id = me and set_id = p_args->>'setId' and card_id = p_args->>'cardId';
    return '{"ok":true}';
  elsif p_action = 'list' then
    if not exists (
      select from public.user_collection where user_id = me
        and set_id = p_args->>'setId' and card_id = p_args->>'cardId' and quantity > 0
        and length(trim(set_id)) between 1 and 120 and length(trim(card_id)) between 1 and 200
      for update
    ) then
      return '{"ok":false,"error":"Only cards in your synced collection can be listed."}';
    end if;
    insert into public.trade_listings(user_id,set_id,card_id)
      values (me,p_args->>'setId',p_args->>'cardId') on conflict do nothing;
    return '{"ok":true}';
  end if;

  if p_action = 'send' then
    offer.sender_id := me;
    offer.recipient_id := partner_id;
    offer.give_set := p_args#>>'{give,setId}';
    offer.give_card := p_args#>>'{give,cardId}';
    offer.get_set := p_args#>>'{get,setId}';
    offer.get_card := p_args#>>'{get,cardId}';
    if (offer.give_set,offer.give_card) = (offer.get_set,offer.get_card) then
      return '{"ok":false,"error":"Choose two different cards."}';
    end if;
    select listing_id,quantity into offer.give_listing,give_quantity from public.trade_available_listings
      where (user_id,set_id,card_id) = (me,offer.give_set,offer.give_card);
    select listing_id into offer.get_listing from public.trade_available_listings
      where (user_id,set_id,card_id) = (partner_id,offer.get_set,offer.get_card);
    if offer.give_listing is null or offer.get_listing is null then return invalid_card; end if;
    if give_quantity = 1 and p_args->'confirmLast' is distinct from 'true'::jsonb then
      return confirm_last;
    end if;
    if exists (select from public.trade_offer_state o where o.status = 'pending' and
      ((o.sender_id,o.recipient_id,o.give_listing,o.get_listing) = (me,partner_id,offer.give_listing,offer.get_listing)
      or (o.sender_id,o.recipient_id,o.give_listing,o.get_listing) = (partner_id,me,offer.get_listing,offer.give_listing))
    ) then
      return '{"ok":false,"error":"This offer is already pending."}';
    end if;
    if (select count(*) from public.trade_offer_state where sender_id = me and status = 'pending') >= 3 then
      return '{"ok":false,"error":"You can have up to 10 outgoing offers pending."}';
    end if;
    sent_at := clock_timestamp();
    insert into public.trade_offers(sender_id,recipient_id,give_set,give_card,get_set,get_card,
                                    give_listing,get_listing,sender_confirmed_last,created_at,expires_at)
      values (me,partner_id,offer.give_set,offer.give_card,offer.get_set,offer.get_card,
              offer.give_listing,offer.get_listing,give_quantity = 1,sent_at,sent_at + interval '48 hours')
      returning id into requested_id;
    return jsonb_build_object('ok',true,'id',requested_id);
  end if;

  select * into offer from public.trade_offers where id = requested_id and decision is null for update;
  if not found then return invalid_offer; end if;
  if p_action = 'accept' then
    perform 1 from public.user_collection
      where user_id in (me,partner_id) and
        (set_id,card_id) in ((offer.give_set,offer.give_card),(offer.get_set,offer.get_card))
      order by user_id,set_id,card_id for update;
  end if;

  select status into current_status from public.trade_offer_state where id = requested_id;
  if current_status = 'expired' then return '{"ok":false,"error":"This offer has expired."}'; end if;
  if current_status is distinct from 'pending' then return invalid_offer; end if;

  if p_action = 'accept' then
    if p_args->'confirmLast' is distinct from 'true'::jsonb and exists (
      select from public.user_collection
      where (user_id,set_id,card_id) = (me,offer.get_set,offer.get_card) and quantity = 1
    ) then return confirm_last; end if;

    -- Legacy accounts also enforce uniqueness by card_id across all sets.
    -- Reject an inconsistent catalog reference before either debit.
    if exists (
      select from public.user_collection
      where (user_id = me and card_id = offer.give_card and set_id <> offer.give_set)
         or (user_id = partner_id and card_id = offer.get_card and set_id <> offer.get_set)
    ) then return invalid_card; end if;

    -- Delete exhausted rows outright. The FK and quantity trigger retire
    -- affected listings and all offers tied to their old listing IDs.
    with exhausted as (
      delete from public.user_collection
      where quantity = 1 and (user_id,set_id,card_id) in
        ((partner_id,offer.give_set,offer.give_card),(me,offer.get_set,offer.get_card))
      returning 1
    ), reduced as (
      update public.user_collection set quantity = quantity - 1, updated_at = now()
      where quantity > 1 and (user_id,set_id,card_id) in
        ((partner_id,offer.give_set,offer.give_card),(me,offer.get_set,offer.get_card))
      returning 1
    )
    select (select count(*) from exhausted) + (select count(*) from reduced) into changed;
    -- An exception rolls the whole function back, including any partial debit.
    if changed <> 2 then raise exception 'Trade inventory changed' using errcode = 'P0001'; end if;

    insert into public.user_collection as c(user_id,set_id,card_id,quantity)
      values (me,offer.give_set,offer.give_card,1), (partner_id,offer.get_set,offer.get_card,1)
      on conflict (user_id,set_id,card_id) do update set quantity = c.quantity + 1, updated_at = now();

    delete from public.user_wishlist where (user_id,set_id,card_id) in
      ((me,offer.give_set,offer.give_card),(partner_id,offer.get_set,offer.get_card));

    update public.trade_profiles set last_swap_id = requested_id
      where user_id in (me,partner_id);

    -- Reconcile the two current unique counts without touching pack or pull history.
    insert into public.user_profile_stats(user_id,unique_cards)
      select user_id,count(*)::integer from public.user_collection
      where user_id in (me,partner_id) and quantity > 0 group by user_id
      on conflict (user_id) do update set unique_cards = excluded.unique_cards, updated_at = now();
  end if;

  update public.trade_offers set decided_at = clock_timestamp(), decision = case p_action
    when 'accept' then 'accepted' when 'decline' then 'declined' when 'cancel' then 'cancelled' end
    where id = requested_id;
  return '{"ok":true}';
exception
  when raise_exception or integrity_constraint_violation or data_exception then
    return '{"ok":false,"error":"Could not save this trade. Refresh and try again."}';
end;
$$;

revoke all on function public.trade_api(text,jsonb) from public, anon, authenticated;
grant execute on function public.trade_api(text,jsonb) to authenticated;
