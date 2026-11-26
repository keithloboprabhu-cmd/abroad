-- City knowledge base (KB): researched city guides, their sources and history,
-- the on-demand research queue, and student reports.
--
-- Reading: anyone signed in, and the signed-out demo. Writing: the service role
-- (seed script and research pipeline) and admins. Reports are the one thing a
-- student can write.

create extension if not exists pg_trgm;
create extension if not exists unaccent;

alter table profiles add column if not exists is_admin boolean not null default false;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_admin from profiles p where p.id = (select auth.uid())), false);
$$;

create type kb_status as enum ('stub', 'auto_researched', 'verified', 'needs_review');
create type kb_origin as enum ('seed', 'student_request');
create type kb_job_kind as enum ('initial', 'refresh', 'field_refresh', 'reresearch');
create type kb_job_status as enum ('queued', 'running', 'succeeded', 'failed', 'partial');
create type kb_report_kind as enum ('outdated', 'wrong', 'closed', 'missing', 'unsafe');
create type kb_report_status as enum ('open', 'accepted', 'rejected');

-- Country rules: entry for US citizens, cannabis and alcohol law, money, plugs.
create table kb_countries (
  code text primary key check (code ~ '^[A-Z]{2}$'),
  record jsonb not null,
  status kb_status not null default 'auto_researched',
  last_researched timestamptz
);

create table kb_cities (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- Null for a seed city until the pipeline fills it in.
  wikidata_qid text unique,
  name text not null,
  aliases text[] not null default '{}',
  country_code text not null references kb_countries (code),
  location geography (Point, 4326) not null,
  timezone text not null,
  -- The whole guide, in the shape of packages/kb-schema.
  record jsonb not null default '{}',
  -- Field path -> [{source_id, url, accessed, method}].
  field_sources jsonb not null default '{}',
  status kb_status not null default 'stub',
  quality_score smallint not null default 0 check (quality_score between 0 and 100),
  completeness smallint not null default 0 check (completeness between 0 and 100),
  origin kb_origin not null default 'seed',
  -- How many students have asked for this city.
  request_count integer not null default 0,
  -- Copied out of `record` so the optimizer and filters can query them.
  budget_tier smallint check (budget_tier between 1 and 5),
  trip_tags text[] not null default '{}',
  best_months smallint[] not null default '{}',
  min_stay_days smallint,
  -- Names and aliases, lower-cased and without accents, for fuzzy search.
  search_text text not null default '',
  created_at timestamptz not null default now(),
  last_researched timestamptz,
  last_verified timestamptz,
  version integer not null default 1
);
create index kb_cities_location_idx on kb_cities using gist (location);
create index kb_cities_search_idx on kb_cities using gin (search_text gin_trgm_ops);
create index kb_cities_country_idx on kb_cities (country_code);
create index kb_cities_status_idx on kb_cities (status, quality_score);
create index kb_cities_tags_idx on kb_cities using gin (trip_tags);
create index kb_cities_months_idx on kb_cities using gin (best_months);

create or replace function kb_fold(t text) returns text
language sql immutable parallel safe set search_path = public, extensions as $$
  select lower(unaccent(t));
$$;

create or replace function kb_cities_search_text() returns trigger
language plpgsql set search_path = public as $$
begin
  new.search_text := kb_fold(new.name || ' ' || array_to_string(new.aliases, ' '));
  return new;
end;
$$;
create trigger kb_cities_search_text before insert or update of name, aliases on kb_cities
  for each row execute function kb_cities_search_text();

-- Every write keeps the version it replaced, so any change can be rolled back.
create table kb_city_versions (
  city_id text not null references kb_cities (id) on delete cascade,
  version integer not null,
  record jsonb not null,
  field_sources jsonb not null default '{}',
  -- 'seed', 'pipeline', 'admin:<id>' or 'community:<id>'.
  changed_by text not null,
  change_note text not null default '',
  created_at timestamptz not null default now(),
  primary key (city_id, version)
);

-- What students searched for when the KB had no match. Keeps demand data and
-- stops two students from creating the same city twice.
create table kb_city_requests (
  id uuid primary key default gen_random_uuid(),
  query text not null,
  geocode jsonb,
  resolved_city_id text references kb_cities (id) on delete set null,
  requested_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index kb_city_requests_user_idx on kb_city_requests (requested_by, created_at);
create index kb_city_requests_city_idx on kb_city_requests (resolved_city_id);

create table kb_research_jobs (
  id uuid primary key default gen_random_uuid(),
  city_id text not null references kb_cities (id) on delete cascade,
  kind kb_job_kind not null,
  stage text,
  status kb_job_status not null default 'queued',
  attempts smallint not null default 0,
  -- Per stage: timing, sources hit, errors.
  log jsonb not null default '{}',
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index kb_research_jobs_queue_idx on kb_research_jobs (status, created_at);
create index kb_research_jobs_city_idx on kb_research_jobs (city_id);

create table kb_sources (
  id text primary key,
  url text not null,
  title text not null,
  publisher text not null,
  -- 'CC BY-SA 4.0', 'ODbL', 'CC0', 'CC BY 4.0', 'proprietary-terms', ...
  license text not null,
  fetched_at timestamptz,
  content_hash text,
  -- Short, for grounding checks. Never shown to students.
  raw_excerpt text
);

create table kb_reports (
  id uuid primary key default gen_random_uuid(),
  city_id text not null references kb_cities (id) on delete cascade,
  field_path text not null,
  kind kb_report_kind not null,
  note text not null default '' check (char_length(note) <= 500),
  reported_by uuid not null references profiles (id) on delete cascade,
  status kb_report_status not null default 'open',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index kb_reports_open_idx on kb_reports (city_id, field_path) where status = 'open';
create index kb_reports_user_idx on kb_reports (reported_by, created_at);

-- Pairs within 1,000 km, stored once with city_a < city_b.
create table kb_city_distances (
  city_a text not null references kb_cities (id) on delete cascade,
  city_b text not null references kb_cities (id) on delete cascade,
  km numeric(6, 1) not null,
  rail_hours_estimate numeric(4, 1),
  primary key (city_a, city_b),
  check (city_a < city_b)
);
create index kb_city_distances_b_idx on kb_city_distances (city_b);

-- The city's tourist tax as a rule the cost estimate can apply:
-- {type: per_person_night | per_room_night | percent_of_room | percent_capped, amount | percent,
--  cap?, max_nights?, by_accommodation_type?}
create table kb_tourist_tax_rules (
  city_id text primary key references kb_cities (id) on delete cascade,
  rule jsonb not null
);

create table kb_events (
  id uuid primary key default gen_random_uuid(),
  city_id text not null references kb_cities (id) on delete cascade,
  month smallint not null check (month between 1 and 12),
  name text not null,
  date_start date,
  date_end date,
  recurring boolean not null default true,
  source_id text references kb_sources (id) on delete set null
);
create index kb_events_city_idx on kb_events (city_id, month);

-- Places worth a trip that are not full cities: Cinque Terre, Isle of Skye.
create table kb_destination_stubs (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  location geography (Point, 4326) not null,
  tagline text not null default '',
  top_3 text[] not null default '{}',
  how_to_get_there text not null default '',
  nearest_city_id text references kb_cities (id) on delete set null
);

-- Search: an exact or prefix match first, then trigram similarity, then
-- distance from `near` when one is given. src/kb/search.ts ranks the bundled
-- index the same way, so results agree with or without the database.
create or replace function kb_search(q text, near geography default null, max_rows integer default 8)
returns table (id text, name text, country_code text, status kb_status, score real)
language sql stable set search_path = public, extensions as $$
  with folded as (select kb_fold(trim(q)) as fq)
  select c.id, c.name, c.country_code, c.status,
    (case
       when kb_fold(c.name) = f.fq or f.fq = any (select kb_fold(a) from unnest(c.aliases) a) then 3
       when kb_fold(c.name) like f.fq || '%' then 2
       when exists (select 1 from unnest(c.aliases) a where kb_fold(a) like f.fq || '%') then 1.8
       when c.search_text like '% ' || f.fq || '%' then 1.5
       else word_similarity(f.fq, c.search_text)
     end)::real as score
  from kb_cities c, folded f
  where f.fq <> ''
    and (c.search_text like '%' || f.fq || '%' or word_similarity(f.fq, c.search_text) > 0.45)
  order by score desc,
    case when near is null then 0 else st_distance(c.location, near) end,
    c.request_count desc, c.name
  limit max_rows;
$$;

alter table kb_countries enable row level security;
alter table kb_cities enable row level security;
alter table kb_city_versions enable row level security;
alter table kb_city_requests enable row level security;
alter table kb_research_jobs enable row level security;
alter table kb_sources enable row level security;
alter table kb_reports enable row level security;
alter table kb_city_distances enable row level security;
alter table kb_tourist_tax_rules enable row level security;
alter table kb_events enable row level security;
alter table kb_destination_stubs enable row level security;

-- Guides are public knowledge: the signed-out demo reads them too.
create policy "read countries" on kb_countries for select to anon, authenticated using (true);
create policy "read cities" on kb_cities for select to anon, authenticated using (true);
create policy "read distances" on kb_city_distances for select to anon, authenticated using (true);
create policy "read tax rules" on kb_tourist_tax_rules for select to anon, authenticated using (true);
create policy "read events" on kb_events for select to anon, authenticated using (true);
create policy "read destination stubs" on kb_destination_stubs for select to anon, authenticated using (true);
create policy "read versions" on kb_city_versions for select to anon, authenticated using (true);
-- Sources are readable so the Sources tab can list them. The raw excerpt is
-- kept out of reach with a column grant below.
create policy "read sources" on kb_sources for select to anon, authenticated using (true);
revoke select on kb_sources from anon, authenticated;
grant select (id, url, title, publisher, license, fetched_at) on kb_sources to anon, authenticated;

-- Admins edit through the review queue. The pipeline uses the service role,
-- which bypasses RLS.
create policy "admins write countries" on kb_countries for all to authenticated using (is_admin()) with check (is_admin());
create policy "admins write cities" on kb_cities for all to authenticated using (is_admin()) with check (is_admin());
create policy "admins write versions" on kb_city_versions for insert to authenticated with check (is_admin());
create policy "admins write sources" on kb_sources for all to authenticated using (is_admin()) with check (is_admin());
create policy "admins write tax rules" on kb_tourist_tax_rules for all to authenticated using (is_admin()) with check (is_admin());
create policy "admins write events" on kb_events for all to authenticated using (is_admin()) with check (is_admin());
create policy "admins write destination stubs" on kb_destination_stubs for all to authenticated using (is_admin()) with check (is_admin());
create policy "admins read jobs" on kb_research_jobs for select to authenticated using (is_admin());

-- A student sees their own requests and reports. Requests are created by the
-- server (which geocodes and dedupes first), never straight from the client.
create policy "own requests" on kb_city_requests for select to authenticated
  using (requested_by = (select auth.uid()) or is_admin());

create policy "own reports" on kb_reports for select to authenticated
  using (reported_by = (select auth.uid()) or is_admin());
-- Rate limit: ten reports per student per day.
create policy "file a report" on kb_reports for insert to authenticated
  with check (
    reported_by = (select auth.uid())
    and status = 'open'
    and (select count(*) from kb_reports r
         where r.reported_by = (select auth.uid()) and r.created_at > now() - interval '1 day') < 10
  );
create policy "admins resolve reports" on kb_reports for update to authenticated using (is_admin()) with check (is_admin());

-- Wishlist tiers: Must, Want, Maybe. Rank runs through Must, then Want, then Maybe.
create type wish_tier as enum ('must', 'want', 'maybe');
alter table wishlist add column if not exists tier wish_tier not null default 'want';
