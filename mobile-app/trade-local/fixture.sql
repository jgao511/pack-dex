-- Tests only. Isolated, in-memory PostgreSQL stand-in for the existing PackDex schema.
create role anon;
create role authenticated;
create schema auth;
create table auth.users (
  id uuid primary key,
  is_anonymous boolean default false,
  deleted_at timestamptz
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.user_pack_open_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  client_event_id text not null,
  primary key (user_id, client_event_id)
);
alter table public.user_pack_open_events enable row level security;
create table public.user_collection (
  user_id uuid not null references auth.users(id) on delete cascade,
  set_id text not null,
  card_id text not null,
  quantity integer not null default 1 check (quantity >= 0),
  updated_at timestamptz not null default now(),
  unique (user_id, card_id),
  unique (user_id, set_id, card_id)
);
create table public.user_wishlist (
  user_id uuid not null references auth.users(id) on delete cascade,
  set_id text not null,
  card_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, set_id, card_id)
);
create table public.user_profile_stats (
  user_id uuid primary key references auth.users(id) on delete cascade,
  unique_cards integer not null default 0,
  total_cards_pulled integer not null default 0,
  packs_opened integer not null default 0,
  updated_at timestamptz not null default now()
);
grant usage on schema public, auth to authenticated;
grant select on public.user_collection, public.user_profile_stats, public.user_pack_open_events to authenticated;
grant select, insert, delete on public.user_wishlist to authenticated;
alter table public.user_collection enable row level security;
alter table public.user_wishlist enable row level security;
alter table public.user_profile_stats enable row level security;
create policy own_collection on public.user_collection for select to authenticated using (user_id = auth.uid());
create policy own_pack_events on public.user_pack_open_events for select to authenticated using (user_id = auth.uid());
create policy own_profile on public.user_profile_stats for select to authenticated using (user_id = auth.uid());
create policy own_wishlist on public.user_wishlist for all to authenticated using (user_id = auth.uid());
