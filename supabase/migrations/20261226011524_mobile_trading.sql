-- One copy for one copy. Existing collection, wishlist and profile tables are authoritative.
begin;
set local lock_timeout = '3s';

create table if not exists public.trade_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique check (code ~ '^[0-9A-F]{8}$'),
  -- Names can repeat. Reject control, invisible and direction override characters.
  display_name text check (
    length(display_name) between 2 and 20 and
    display_name !~ '[[:cntrl:]\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u2028-\u202E\u2060-\u206F\u2800\u3164\uFEFF\uFFA0\uFFF9-\uFFFB]'
  )
);

-- This marker is independent of the limited offer history and changes for both
-- collectors on each committed swap. Revealed on the caller's home screen only.
alter table public.trade_profiles add column if not exists last_swap_id uuid;

-- A Supabase anonymous session also has an auth.uid(). Never allow a guest
-- or a soft-deleted user to use an existing profile, even with an old token.
create or replace function public.trade_is_permanent(p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from auth.users
    where id = p_user and is_anonymous is not true and deleted_at is null)
$$;

-- Retry code collisions under the unique index. Repeated assignments to the
-- same user leave the original ID and display name untouched.
create or replace function public.trade_assign_id(p_user uuid) returns void
language plpgsql set search_path = '' as $$
begin
  for attempt in 1..12 loop
    insert into public.trade_profiles(user_id,code)
      values (p_user,upper(left(gen_random_uuid()::text,8)))
      on conflict do nothing;
    if found or exists (select from public.trade_profiles where user_id = p_user) then
      return;
    end if;
  end loop;
  raise exception 'Trade ID allocation exhausted';
end;
$$;
create or replace function public.trade_new_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.trade_assign_id(new.id);
  return new;
exception when others then
  -- A transient failure in optional trading must not take sign-up down.
  -- The authenticated home request retries provisioning after sign-up.
  raise warning 'Trade ID allocation deferred (%)', sqlstate;
  return new;
end;
$$;
revoke all on function public.trade_is_permanent(uuid), public.trade_assign_id(uuid),
  public.trade_new_account() from public, anon, authenticated;

-- Install the trigger before backfilling so a concurrent sign-up cannot fall
-- between the two operations. Account upgrades may update the same auth row.
create or replace trigger trade_new_account
  after insert or update of is_anonymous, deleted_at on auth.users
  for each row when (new.is_anonymous is not true and new.deleted_at is null)
  execute function public.trade_new_account();
do $$
begin
  perform public.trade_assign_id(u.id)
    from auth.users u
    where u.is_anonymous is not true and u.deleted_at is null
      and not exists (select from public.trade_profiles p where p.user_id = u.id);
end;
$$;

-- The same receipts as the welcome reward, bounded at the unlock threshold.
create or replace function public.trade_eligible_packs(p_user uuid) returns integer
language sql stable set search_path = '' as $$
  select count(*)::integer from (
    select 1 from public.user_pack_open_events
    where user_id = p_user and client_event_id not like 'welcome-god-pack:%'
    limit 50
  ) as eligible
$$;
revoke all on function public.trade_eligible_packs(uuid) from public, anon, authenticated;

create table if not exists public.trade_listings (
  user_id uuid not null references public.trade_profiles(user_id) on delete cascade,
  set_id text not null check (length(trim(set_id)) between 1 and 120),
  card_id text not null check (length(trim(card_id)) between 1 and 200),
  listing_id uuid not null default gen_random_uuid(),
  primary key (user_id, set_id, card_id),
  foreign key (user_id, set_id, card_id) references public.user_collection(user_id, set_id, card_id) on delete cascade
);

-- Going down to one copy always retires the listing, even if it started
-- as a single and the owner later pulled another copy. Deletes cascade.
create or replace function public.trade_retire_listing() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.trade_listings
    where (user_id,set_id,card_id) = (old.user_id,old.set_id,old.card_id);
  return new;
end;
$$;
revoke all on function public.trade_retire_listing() from public, anon, authenticated;
create or replace trigger trade_retire_listing after update of quantity on public.user_collection
  for each row when (new.quantity < old.quantity and new.quantity <= 1)
  execute function public.trade_retire_listing();

create table if not exists public.trade_offers (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.trade_profiles(user_id) on delete cascade,
  recipient_id uuid not null references public.trade_profiles(user_id) on delete cascade,
  give_set text not null,
  give_card text not null,
  get_set text not null,
  get_card text not null,
  -- Snapshot both listings. Relisting the same card cannot revive a stale offer.
  give_listing uuid not null,
  get_listing uuid not null,
  sender_confirmed_last boolean not null,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  decision text check (decision in ('accepted', 'declined', 'cancelled')),
  check (sender_id <> recipient_id),
  check ((give_set, give_card) <> (get_set, get_card))
);
alter table public.trade_offers add column if not exists decided_at timestamptz;
create index if not exists trade_offers_sent on public.trade_offers (sender_id, created_at desc);
create index if not exists trade_offers_received on public.trade_offers (recipient_id, created_at desc);

alter table public.trade_profiles enable row level security;
alter table public.trade_listings enable row level security;
alter table public.trade_offers enable row level security;

create or replace view public.trade_available_listings with (security_invoker = true) as
  select l.*, c.quantity from public.trade_listings l
  join public.user_collection c using (user_id, set_id, card_id)
  where c.quantity > 0;

-- Expiration and conflicting offers take effect immediately, without a cleanup job.
create or replace view public.trade_offer_state with (security_invoker = true) as
  select o.*,
    case
      when o.decision is not null then o.decision
      when o.expires_at <= clock_timestamp() then 'expired'
      when g.listing_id is null or r.listing_id is null then 'unavailable'
      when g.quantity = 1 and not o.sender_confirmed_last then 'unavailable'
      else 'pending'
    end as status
  from public.trade_offers o
  left join public.trade_available_listings g
    on (g.user_id, g.set_id, g.card_id, g.listing_id) = (o.sender_id, o.give_set, o.give_card, o.give_listing)
  left join public.trade_available_listings r
    on (r.user_id, r.set_id, r.card_id, r.listing_id) = (o.recipient_id, o.get_set, o.get_card, o.get_listing);

revoke all on public.trade_profiles, public.trade_listings, public.trade_offers,
  public.trade_available_listings, public.trade_offer_state from public, anon, authenticated;

create or replace function public.trade_api(p_action text, p_args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  partner_id uuid;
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
  if p_action is null or p_action not in ('home','name','lookup','list','unlist','send','accept','decline','cancel')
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

  if p_action in ('lookup','send') then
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
    return result || jsonb_build_object('eligiblePacks',eligible_packs,'lastSwapId',profile.last_swap_id,'offers', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'direction', case when t.outgoing then 'outgoing' else 'incoming' end,
        'partner', p.code, 'partnerName', p.display_name,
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
    if (select count(*) from public.trade_offer_state where sender_id = me and status = 'pending') >= 10 then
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

-- Preserve the v4 pack contract on retries after last-copy transfers.

create or replace function public.increment_collection_cards(batches jsonb)
returns table(
  client_event_id text,
  set_id text,
  card_id text,
  quantity integer,
  accepted boolean,
  rejection_reason text,
  recorded boolean,
  already_processed boolean,
  rejection_code text,
  retryable boolean,
  packs_opened integer,
  total_cards_pulled integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_batch jsonb;
  v_event_id text := '';
  v_cards jsonb;
  v_set_id text := '';
  v_collection_exists boolean := false;
  v_pack_event_exists boolean := false;
  v_packs_opened integer := 0;
  v_total_cards_pulled integer := 0;
  v_rejection_code text;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select coalesce(stats_row.packs_opened, 0),
         coalesce(stats_row.total_cards_pulled, 0)
    into v_packs_opened, v_total_cards_pulled
  from public.user_profile_stats as stats_row
  where stats_row.user_id = v_user_id;

  if coalesce(jsonb_typeof(batches), 'null') <> 'array'
     or jsonb_array_length(batches) <> 1 then
    v_rejection_code := 'invalid_completed_pack_count';
  else
    v_batch := batches -> 0;
    v_event_id := trim(coalesce(v_batch ->> 'client_event_id', ''));
    v_cards := v_batch -> 'cards';

    if coalesce(jsonb_typeof(v_batch), 'null') <> 'object'
       or length(v_event_id) not between 1 and 160
       or coalesce(jsonb_typeof(v_cards), 'null') <> 'array'
       or jsonb_array_length(v_cards) not between 1 and 100 then
      v_rejection_code := 'invalid_completed_pack_payload';
    elsif exists (
      select 1
      from jsonb_array_elements(v_cards) as payload_card(value)
      where jsonb_typeof(payload_card.value) <> 'object'
         or length(trim(coalesce(payload_card.value ->> 'set_id', ''))) not between 1 and 120
         or length(trim(coalesce(payload_card.value ->> 'card_id', ''))) not between 1 and 200
         or case
              when jsonb_typeof(payload_card.value -> 'quantity') = 'number' then
                (payload_card.value ->> 'quantity')::numeric not between 1 and 100
                or trunc((payload_card.value ->> 'quantity')::numeric) <> (payload_card.value ->> 'quantity')::numeric
              else true
            end
    ) then
      v_rejection_code := 'invalid_collection_card_payload';
    else
      select trim(payload_card.value ->> 'set_id')
        into v_set_id
      from jsonb_array_elements(v_cards) as payload_card(value)
      limit 1;

      if exists (
        select 1
        from jsonb_array_elements(v_cards) as payload_card(value)
        where trim(payload_card.value ->> 'set_id') <> v_set_id
      ) then
        v_rejection_code := 'completed_pack_crosses_sets';
      end if;
    end if;
  end if;

  if v_rejection_code is not null then
    return query select
      nullif(v_event_id, ''), nullif(v_set_id, ''), null::text, null::integer,
      false, v_rejection_code, false, false, v_rejection_code, false,
      coalesce(v_packs_opened, 0), coalesce(v_total_cards_pulled, 0);
    return;
  end if;

  -- Share the internal transaction lock so the acknowledgement describes the
  -- exact state the internal atomic mutation observed.
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  select exists (
    select 1 from public.user_collection_increment_events as receipt
    where receipt.user_id = v_user_id
      and receipt.client_event_id = v_event_id
  ) into v_collection_exists;

  select exists (
    select 1 from public.user_pack_open_events as pack_event
    where pack_event.user_id = v_user_id
      and pack_event.client_event_id = v_event_id
  ) into v_pack_event_exists;

  return query
    select
      internal.client_event_id,
      internal.set_id,
      internal.card_id,
      internal.quantity,
      internal.accepted,
      internal.rejection_reason,
      case
        when internal.accepted then not (v_collection_exists and v_pack_event_exists)
        else false
      end as recorded,
      case
        when internal.accepted then v_collection_exists and v_pack_event_exists
        else false
      end as already_processed,
      internal.rejection_reason as rejection_code,
      case
        when not internal.accepted
          and internal.rejection_reason in ('pack_rate_limit_one_second', 'pack_rate_limit_sixty_seconds')
          then true
        else false
      end as retryable,
      internal.packs_opened,
      internal.total_cards_pulled
    from public.increment_collection_cards_v2_internal(batches) as internal;

  -- The inventory join has no rows when every copy from an already saved
  -- pack has been traded away. Return a receipt only, never recreate cards.
  -- Check both original receipts for this collector and event, match the set
  -- and read stats after waiting on the same lock as the trade.
  if not found and v_collection_exists and v_pack_event_exists then
    return query
      select v_event_id, v_set_id, null::text, null::integer, true,
        null::text, false, true, null::text, false,
        coalesce(s.packs_opened, 0), coalesce(s.total_cards_pulled, 0)
      from public.user_pack_open_events as p
      join public.user_collection_increment_events as c
        on c.user_id = p.user_id and c.client_event_id = p.client_event_id
      left join public.user_profile_stats as s on s.user_id = p.user_id
      where p.user_id = v_user_id and p.client_event_id = v_event_id
        and p.set_id = v_set_id;
  end if;
end;
$$;

revoke all on function public.increment_collection_cards(jsonb)
  from public, anon, service_role;
grant execute on function public.increment_collection_cards(jsonb)
  to authenticated;

-- Reject a partial roll-out, including a missing ID or an unsafe grant.
do $$
begin
  if exists (
    select 1 from auth.users u left join public.trade_profiles p on p.user_id = u.id
    where u.is_anonymous is not true and u.deleted_at is null and p.user_id is null
  ) then raise exception 'Trade ID backfill incomplete'; end if;
  if has_function_privilege('anon','public.trade_api(text,jsonb)','execute')
    or not has_function_privilege('authenticated','public.trade_api(text,jsonb)','execute')
    or has_table_privilege('authenticated','public.trade_profiles','select,insert,update,delete')
    or has_table_privilege('authenticated','public.trade_listings','select,insert,update,delete')
    or has_table_privilege('authenticated','public.trade_offers','select,insert,update,delete')
    or has_function_privilege('authenticated','public.trade_assign_id(uuid)','execute')
    or has_function_privilege('anon','public.increment_collection_cards(jsonb)','execute')
    or not has_function_privilege('authenticated','public.increment_collection_cards(jsonb)','execute')
    then raise exception 'Unexpected PackDex trade permissions'; end if;
end;
$$;

commit;
