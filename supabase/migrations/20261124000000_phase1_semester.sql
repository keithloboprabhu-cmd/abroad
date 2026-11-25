-- Phase 1: home base, class schedule, travel windows, wishlist, trips.
-- Every table has row level security: you can only see and change your own semester.
-- The app's TypeScript model (src/lib/model.ts) mirrors these tables.

create extension if not exists postgis;
create extension if not exists btree_gist;

create type event_kind as enum ('exam', 'excursion', 'break');
create type window_type as enum ('weekend', 'long-weekend', 'break');
create type window_source as enum ('user', 'suggested');
create type trip_status as enum ('idea', 'planned', 'booked', 'done');

-- One row per person, created alongside their auth user.
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text,
  avatar_url text,
  home_city text,
  home_airport text,
  created_at timestamptz not null default now()
);

create table semesters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  city_id text not null,
  university text not null,
  home_base geography (point, 4326),
  housing_address text not null default '',
  housing geography (point, 4326),
  start_date date not null,
  end_date date not null,
  home_airports text[] not null default '{}',
  weekend_length smallint not null default 3 check (weekend_length between 2 and 5),
  total_budget numeric(10, 2),
  currency char(3) not null default 'USD',
  created_at timestamptz not null default now(),
  check (end_date > start_date)
);
create index semesters_user_idx on semesters (user_id);

-- Recurring classes. Weekdays use 0 = Monday through 6 = Sunday.
create table classes (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references semesters (id) on delete cascade,
  name text not null,
  weekdays smallint[] not null check (weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  start_time time not null,
  end_time time not null,
  check (end_time > start_time)
);
create index classes_semester_idx on classes (semester_id);

-- Exams, excursions and breaks.
create table dated_events (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references semesters (id) on delete cascade,
  kind event_kind not null,
  name text not null,
  start_date date not null,
  end_date date not null,
  check (end_date >= start_date)
);
create index dated_events_semester_idx on dated_events (semester_id);

-- Free stretches of 2 to 5 days. Two windows in one semester can never overlap.
create table travel_windows (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references semesters (id) on delete cascade,
  start_date date not null,
  end_date date not null,
  length_days smallint generated always as (end_date - start_date + 1) stored,
  type window_type not null default 'weekend',
  source window_source not null default 'user',
  check (end_date - start_date + 1 between 2 and 5),
  exclude using gist (semester_id with =, daterange(start_date, end_date, '[]') with &&)
);
create index travel_windows_semester_idx on travel_windows (semester_id, start_date);

create table wishlist (
  semester_id uuid not null references semesters (id) on delete cascade,
  city_id text not null,
  rank smallint not null check (rank > 0),
  pin_window_id uuid references travel_windows (id) on delete set null,
  pin_reason text,
  primary key (semester_id, city_id)
);

-- A window is "planned" when it has a trip, so that status is not stored twice.
create table trips (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references semesters (id) on delete cascade,
  window_id uuid not null unique references travel_windows (id) on delete cascade,
  city_id text not null,
  status trip_status not null default 'idea',
  estimated_cost numeric(10, 2),
  actual_cost numeric(10, 2)
);
create index trips_semester_idx on trips (semester_id);

-- ---- Row level security ----

alter table profiles enable row level security;
alter table semesters enable row level security;
alter table classes enable row level security;
alter table dated_events enable row level security;
alter table travel_windows enable row level security;
alter table wishlist enable row level security;
alter table trips enable row level security;

create policy "own profile" on profiles
  for all to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "own semesters" on semesters
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Child tables: allowed when the parent semester is yours.
create function owns_semester(sid uuid) returns boolean
  language sql stable security invoker
  set search_path = ''
  as $$
    select exists (
      select 1 from public.semesters s
      where s.id = sid and s.user_id = (select auth.uid())
    );
  $$;

create policy "own classes" on classes
  for all to authenticated
  using (owns_semester(semester_id)) with check (owns_semester(semester_id));

create policy "own dated events" on dated_events
  for all to authenticated
  using (owns_semester(semester_id)) with check (owns_semester(semester_id));

create policy "own travel windows" on travel_windows
  for all to authenticated
  using (owns_semester(semester_id)) with check (owns_semester(semester_id));

create policy "own wishlist" on wishlist
  for all to authenticated
  using (owns_semester(semester_id)) with check (owns_semester(semester_id));

create policy "own trips" on trips
  for all to authenticated
  using (owns_semester(semester_id)) with check (owns_semester(semester_id));
