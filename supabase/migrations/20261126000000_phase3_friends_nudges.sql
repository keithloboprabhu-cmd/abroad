-- Phase 3: friends, where they are, and nudges.
-- Presence is city-level only. There is no column anywhere for a live location.

create type nudge_type as enum ('price', 'friend', 'budget');

create table friends (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles (id) on delete cascade,
  -- Null for a "ghost" friend you typed in. Set once that friend has an account.
  linked_user_id uuid references profiles (id) on delete set null,
  display_name text not null,
  program_city_id text not null,
  can_host boolean not null default false,
  created_at timestamptz not null default now()
);
create index friends_owner_idx on friends (owner_id);

-- A stretch when a friend is somewhere other than their program city.
create table friend_presence (
  id uuid primary key default gen_random_uuid(),
  friend_id uuid not null references friends (id) on delete cascade,
  city_id text not null,
  start_date date not null,
  end_date date not null,
  can_host boolean not null default false,
  check (end_date >= start_date)
);
create index friend_presence_friend_idx on friend_presence (friend_id, start_date);

-- Nudges the app has shown. `key` identifies what the nudge says, so the same
-- suggestion is not raised again after you dismiss it.
create table nudges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  type nudge_type not null,
  key text not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  dismissed_at timestamptz,
  unique (user_id, key)
);
create index nudges_user_idx on nudges (user_id) where dismissed_at is null;

alter table friends enable row level security;
alter table friend_presence enable row level security;
alter table nudges enable row level security;

-- Your friend list is yours alone. Being listed as someone's friend does not
-- let you read their list.
create policy "own friends" on friends
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "own friends' presence" on friend_presence
  for all to authenticated
  using (exists (select 1 from friends f where f.id = friend_id and f.owner_id = (select auth.uid())))
  with check (exists (select 1 from friends f where f.id = friend_id and f.owner_id = (select auth.uid())));

create policy "own nudges" on nudges
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
