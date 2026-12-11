-- Routes the nightly fare job keeps fresh.
--
-- Before sign-in exists there are no semesters in the database, so the
-- `fare_routes` view is empty. Instead, the app's own server notes each route a
-- planner looks at (home city to wishlist city, over the semester's dates) and
-- the job refreshes those, stalest first. Routes nobody has looked at for 30
-- days drop out of the job.

create table fare_watch (
  origin text not null check (origin ~ '^[A-Z]{3}$'),
  destination text not null check (destination ~ '^[A-Z]{3}$'),
  from_date date not null,
  to_date date not null,
  -- Last time a planner asked for this route.
  last_wanted timestamptz not null default now(),
  -- Last time the job fetched it; null until the first run.
  refreshed_at timestamptz,
  primary key (origin, destination),
  check (origin <> destination),
  check (to_date >= from_date)
);
create index fare_watch_queue_idx on fare_watch (refreshed_at nulls first, last_wanted desc);

alter table fare_watch enable row level security;
-- No policies: only the service role (the Next server and the job) touches it.

-- Notes routes as wanted. Two semesters on one route widen its dates rather than
-- replace them, so neither loses its fares. Called by the Next server, which has
-- already checked the codes against the app's city list.
create or replace function watch_fares(p_origin text, p_destinations text[], p_from date, p_to date)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  if p_origin !~ '^[A-Z]{3}$' then
    raise exception 'origin must be a three-letter code';
  end if;
  if coalesce(array_length(p_destinations, 1), 0) > 60 then
    raise exception 'at most 60 destinations at once';
  end if;
  if p_to < p_from or p_to - p_from > 400 or p_to > current_date + 500 then
    raise exception 'dates must span at most 400 days, ending within the next 500';
  end if;

  insert into fare_watch (origin, destination, from_date, to_date)
  select distinct p_origin, d, p_from, p_to
  from unnest(p_destinations) as d
  where d ~ '^[A-Z]{3}$' and d <> p_origin
  on conflict (origin, destination) do update set
    from_date = least(fare_watch.from_date, excluded.from_date),
    to_date = greatest(fare_watch.to_date, excluded.to_date),
    last_wanted = now();
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function watch_fares(text, text[], date, date) from public, anon, authenticated;
grant execute on function watch_fares(text, text[], date, date) to service_role;

-- What the job should fetch next: wanted lately, not over, not fetched today.
create view fare_queue with (security_invoker = true) as
  select origin, destination, greatest(from_date, current_date) as from_date, to_date, refreshed_at, last_wanted
  from fare_watch
  where last_wanted > now() - interval '30 days'
    and to_date >= current_date
    and (refreshed_at is null or refreshed_at < now() - interval '20 hours');
