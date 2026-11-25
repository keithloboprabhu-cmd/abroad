-- Phase 2: fare cache, trip planning, budget.
-- Row level security stays on for every table.

-- City codes used for fares ("LON", "ROM"), stored beside the catalog id so
-- the nightly fare job can read routes without the app's city catalog.
alter table semesters add column city_code text;
alter table wishlist add column city_code text;

-- Optimizer state.
alter table semesters add column price_weight smallint not null default 60 check (price_weight between 0 and 100);
alter table semesters add column weather_weight smallint not null default 40 check (weather_weight between 0 and 100);
alter table travel_windows add column keep_open boolean not null default false;
alter table trips add column locked boolean not null default false;
alter table trips add column lodging_id text;

-- ---- Fare cache ----
-- The cheapest round trip seen for a route and departure day. Shared by
-- everyone: it holds no personal data. Only the nightly job (service role)
-- writes to it; the app only ever reads from here, never from a fares API.
create table fare_cache (
  origin text not null,
  destination text not null,
  depart_date date not null,
  return_date date not null,
  price numeric(8, 2) not null check (price >= 0),
  currency char(3) not null default 'EUR',
  fetched_at timestamptz not null default now(),
  primary key (origin, destination, depart_date, return_date)
);
create index fare_cache_route_idx on fare_cache (origin, destination, depart_date);
create index fare_cache_age_idx on fare_cache (fetched_at);

alter table fare_cache enable row level security;
create policy "fares are readable by everyone" on fare_cache
  for select to anon, authenticated using (true);
-- No insert, update or delete policy: with RLS on, only the service role can write.

-- Exchange rates per 1 EUR (ECB, via Frankfurter), cached the same way.
create table exchange_rates (
  currency char(3) not null,
  rate numeric(14, 6) not null check (rate > 0),
  rate_date date not null,
  fetched_at timestamptz not null default now(),
  primary key (currency, rate_date)
);
alter table exchange_rates enable row level security;
create policy "rates are readable by everyone" on exchange_rates
  for select to anon, authenticated using (true);

-- Every route some semester needs, for the nightly job.
create view fare_routes with (security_invoker = true) as
  select distinct s.city_code as origin, w.city_code as destination,
         min(s.start_date) as from_date, max(s.end_date) as to_date
  from semesters s
  join wishlist w on w.semester_id = s.id
  where s.city_code is not null and w.city_code is not null and s.end_date >= current_date
  group by s.city_code, w.city_code;

-- ---- Trip planning ----

create type place_category as enum ('sight', 'museum', 'food', 'park', 'view', 'market');

-- Places are shared reference data, like fares.
create table places (
  id text primary key,
  city_id text not null,
  name text not null,
  category place_category not null,
  location geography (point, 4326) not null,
  typical_minutes smallint not null default 60,
  source text not null,
  link text
);
create index places_city_idx on places (city_id);
alter table places enable row level security;
create policy "places are readable by everyone" on places
  for select to anon, authenticated using (true);

create table trip_stops (
  trip_id uuid not null references trips (id) on delete cascade,
  day smallint not null check (day between 1 and 5),
  position smallint not null,
  place_id text not null references places (id),
  planned_arrival time,
  primary key (trip_id, day, position)
);
alter table trip_stops enable row level security;
create policy "own trip stops" on trip_stops
  for all to authenticated
  using (exists (select 1 from trips t where t.id = trip_id and owns_semester(t.semester_id)))
  with check (exists (select 1 from trips t where t.id = trip_id and owns_semester(t.semester_id)));

-- ---- Budget ----

create type expense_category as enum ('flights', 'stay', 'food', 'fun', 'transport', 'other');

create table fixed_costs (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references semesters (id) on delete cascade,
  name text not null,
  amount numeric(10, 2) not null check (amount >= 0),
  currency char(3) not null default 'USD'
);
create index fixed_costs_semester_idx on fixed_costs (semester_id);
alter table fixed_costs enable row level security;
create policy "own fixed costs" on fixed_costs
  for all to authenticated
  using (owns_semester(semester_id)) with check (owns_semester(semester_id));

create table expenses (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references semesters (id) on delete cascade,
  trip_id uuid references trips (id) on delete set null,
  amount numeric(10, 2) not null check (amount > 0),
  currency char(3) not null,
  category expense_category not null default 'other',
  spent_on date not null,
  note text not null default ''
);
create index expenses_semester_idx on expenses (semester_id, spent_on);
alter table expenses enable row level security;
create policy "own expenses" on expenses
  for all to authenticated
  using (owns_semester(semester_id)) with check (owns_semester(semester_id));
