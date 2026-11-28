-- Phase 5, KB upkeep: student reports put a field under review, admins work a
-- review queue (promote, roll back), each guide keeps a change log, and a
-- nightly job asks for refreshes of stale guides.
--
-- Field-level staleness (facts older than six months) needs the record walked
-- the way src/kb/upkeep.ts does it, so that part is queued by
-- `npm run kb:freshness -- --live --queue` (or a scheduled Edge Function that
-- runs the same code). This file handles whole guides past twelve months.

-- Which facts a refresh job should re-check; empty means the whole guide.
alter table kb_research_jobs add column if not exists fields text[] not null default '{}';

-- Fields with three or more open reports. The guide shows "Being checked" on them.
alter table kb_cities add column if not exists checking text[] not null default '{}';

-- Reporters hear back when their report is resolved.
alter type nudge_type add value if not exists 'report';

-- ---------------------------------------------------------------------------
-- Reports: three open reports on one field put it under review.

create or replace function kb_reports_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from kb_reports
      where city_id = new.city_id and field_path = new.field_path and status = 'open') >= 3 then
    update kb_cities
       set checking = case when new.field_path = any (checking) then checking else array_append(checking, new.field_path) end,
           status = case when status = 'stub' then status else 'needs_review'::kb_status end
     where id = new.city_id;
  end if;
  return null;
end;
$$;

create trigger kb_reports_review
  after insert on kb_reports
  for each row execute function kb_reports_after_insert();

-- Resolving a report dates it, lifts "Being checked" once a field drops below
-- three open reports, and tells the reporter. The note is never copied
-- anywhere: it stays with the report, readable by its author and admins only.
create or replace function kb_reports_after_resolve() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  open_left integer;
  city_name text;
begin
  if old.status <> 'open' or new.status = 'open' then
    return null;
  end if;
  update kb_reports set resolved_at = now() where id = new.id and resolved_at is null;
  select count(*) into open_left from kb_reports
   where city_id = new.city_id and field_path = new.field_path and status = 'open';
  if open_left < 3 then
    update kb_cities
       set checking = array_remove(checking, new.field_path),
           status = case when status = 'needs_review' and cardinality(array_remove(checking, new.field_path)) = 0
                         then 'auto_researched'::kb_status else status end
     where id = new.city_id;
  end if;
  select name into city_name from kb_cities where id = new.city_id;
  insert into nudges (user_id, type, key, payload)
  values (new.reported_by, 'report', 'report:' || new.id,
          jsonb_build_object('city_id', new.city_id, 'city', city_name, 'field', new.field_path, 'outcome', new.status))
  on conflict (user_id, key) do nothing;
  return null;
end;
$$;

create trigger kb_reports_resolved
  after update of status on kb_reports
  for each row execute function kb_reports_after_resolve();

-- ---------------------------------------------------------------------------
-- Change log: what changed in each version, for "What changed" on a guide.
-- Versions are already public; this view leaves the full records out.

create or replace view kb_city_changes with (security_invoker = true) as
  select city_id, version, change_note, changed_by like 'admin:%' as by_admin, created_at
    from kb_city_versions;

-- ---------------------------------------------------------------------------
-- Admin review queue (src/kb/upkeep.ts `queueOrder` sorts it the same way).

create or replace view kb_review_queue with (security_invoker = true) as
  select c.id, c.name, c.country_code, c.status, c.origin, c.quality_score, c.completeness,
         c.request_count, c.checking, c.last_researched, c.last_verified, c.version,
         count(r.id) filter (where r.status = 'open') as open_reports,
         count(r.id) filter (where r.status = 'open' and r.kind = 'unsafe') as unsafe_reports
    from kb_cities c
    left join kb_reports r on r.city_id = c.id
   where c.status <> 'stub'
   group by c.id
   order by (count(r.id) filter (where r.status = 'open' and r.kind = 'unsafe') > 0) desc,
            (c.status = 'auto_researched' and c.request_count >= 10) desc,
            (c.status = 'needs_review') desc,
            count(r.id) filter (where r.status = 'open') desc,
            c.quality_score asc;

-- Promote a guide to verified. Refuses while any volatile fact rests on
-- general knowledge or an unchecked pipeline result, or an "unsafe" report is open.
create or replace function kb_promote(city text) returns void
language plpgsql security definer set search_path = public as $$
declare
  rec jsonb;
begin
  if not is_admin() then
    raise exception 'Only admins can verify a guide';
  end if;
  select record into rec from kb_cities where id = city for update;
  if rec is null then
    raise exception 'No guide for %', city;
  end if;
  if exists (select 1 from kb_reports where city_id = city and status = 'open' and kind = 'unsafe') then
    raise exception 'Resolve the open "unsafe" reports first';
  end if;
  if jsonb_path_exists(rec, '$.** ? (@.verification == "auto" || @.verification == "knowledge")') then
    raise exception 'Every volatile fact must be verified or an explicit estimate first';
  end if;
  update kb_cities set status = 'verified', last_verified = now(), checking = '{}' where id = city;
end;
$$;

-- Put a guide back to an earlier version. The rollback is itself a new
-- version, so it can be undone the same way.
create or replace function kb_rollback(city text, to_version integer) returns integer
language plpgsql security definer set search_path = public as $$
declare
  old_record jsonb;
  old_sources jsonb;
  next_version integer;
begin
  if not is_admin() then
    raise exception 'Only admins can roll back a guide';
  end if;
  select record, field_sources into old_record, old_sources
    from kb_city_versions where city_id = city and version = to_version;
  if old_record is null then
    raise exception 'Version % of % does not exist', to_version, city;
  end if;
  update kb_cities
     set record = old_record, field_sources = old_sources, version = version + 1, status = 'auto_researched'
   where id = city
   returning version into next_version;
  insert into kb_city_versions (city_id, version, record, field_sources, changed_by, change_note)
  values (city, next_version, old_record, old_sources, 'admin:' || (select auth.uid()), 'Rolled back to version ' || to_version);
  return next_version;
end;
$$;

revoke execute on function kb_promote(text) from public, anon;
revoke execute on function kb_rollback(text, integer) from public, anon;
grant execute on function kb_promote(text) to authenticated;
grant execute on function kb_rollback(text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Nightly: guides past twelve months get a full refresh, most wanted first.
-- A guide already waiting for a job is skipped.

create or replace function kb_queue_stale_refreshes() returns integer
language plpgsql security definer set search_path = public as $$
declare
  added integer;
begin
  with wanted as (
    select c.id,
           c.request_count + (select count(*) from wishlist w where w.city_id = c.id) as demand
      from kb_cities c
     where c.status <> 'stub'
       and c.last_researched < now() - interval '12 months'
       and not exists (select 1 from kb_research_jobs j where j.city_id = c.id and j.status in ('queued', 'running'))
  )
  insert into kb_research_jobs (city_id, kind, log)
  select id, 'refresh', jsonb_build_object('reason', 'Guide is over 12 months old', 'demand', demand)
    from wanted
   order by demand desc;
  get diagnostics added = row_count;
  return added;
end;
$$;

revoke execute on function kb_queue_stale_refreshes() from public, anon, authenticated;

-- pg_cron is free on Supabase. Where it is not installed (a plain local
-- Postgres), the schedule is skipped and the function can be run by hand.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('kb-refresh-stale', '0 3 * * *', 'select kb_queue_stale_refreshes()');
  end if;
end;
$$;
