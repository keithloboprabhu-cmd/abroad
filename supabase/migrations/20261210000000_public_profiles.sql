-- Public accounts friends can find and link to.
--
-- Opting in is the student's choice and off by default. A public account
-- shares a handle, a display name, the program city, whether they can host,
-- and the city-level stretches they are away. Never a live location, and
-- nothing else from their semester (classes, budget, trips they are planning).

alter table profiles
  add column handle text unique check (handle ~ '^[a-z0-9._]{3,30}$'),
  add column is_public boolean not null default false,
  add column program_city_id text,
  add column can_host boolean not null default false;

-- What a public account shows to other signed-in students.
create view public_profiles
with (security_invoker = false) as
  select id, handle, name, program_city_id, can_host
  from profiles
  where is_public and handle is not null;

-- A student's own calendar of time away from their program city, kept by them.
create table profile_away (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  city_id text not null,
  start_date date not null,
  end_date date not null,
  can_host boolean not null default false,
  check (end_date >= start_date)
);
create index profile_away_user_idx on profile_away (user_id, start_date);

alter table profile_away enable row level security;

-- You edit your own calendar.
create policy "own away calendar" on profile_away
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Anyone signed in can read the calendar of a public account, and only that.
create policy "public away calendars" on profile_away
  for select to authenticated
  using (exists (select 1 from profiles p where p.id = user_id and p.is_public));

grant select on public_profiles to authenticated;

-- A linked friend's trips come from their calendar, so the copy in
-- friend_presence is marked and the app never lets the owner edit it.
alter table friend_presence
  add column source text check (source in ('calendar'));
