-- Weekends the nightly fare job keeps fresh.
--
-- Before sign-in exists there are no semesters in the database, so the
-- `fare_routes` view is empty. Instead, the app's own server notes each trip a
-- planner looks at: home to a wishlist city, leaving and coming back on a free
-- weekend's exact dates. The Travelpayouts cache only holds prices people have
-- searched lately, which runs out a couple of months ahead, so the job only
-- asks about weekends in the next 10 weeks: nightly for the next three,
-- every few days after that. Trips nobody has looked at for 30 days drop out.

create table fare_watch (
  origin text not null check (origin ~ '^[A-Z]{3}$'),
  destination text not null check (destination ~ '^[A-Z]{3}$'),
  depart_date date not null,
  return_date date not null,
  -- Last time a planner asked for this trip.
  last_wanted timestamptz not null default now(),
  -- Last time the job fetched it; null until the first run.
  refreshed_at timestamptz,
  primary key (origin, destination, depart_date, return_date),
  check (origin <> destination),
  check (return_date >= depart_date and return_date - depart_date <= 21)
);
create index fare_watch_queue_idx on fare_watch (depart_date, refreshed_at nulls first);

alter table fare_watch enable row level security;
-- No policies: only the service role (the Next server and the job) touches it.

-- Notes every destination on every weekend as wanted. Called by the Next
-- server, which has already checked the codes against the app's city list.
create or replace function watch_fares(p_origin text, p_destinations text[], p_departs date[], p_returns date[])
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
  if coalesce(array_length(p_departs, 1), 0) > 40 or coalesce(array_length(p_departs, 1), 0) <> coalesce(array_length(p_returns, 1), 0) then
    raise exception 'at most 40 weekends, each with a departure and a return';
  end if;

  insert into fare_watch (origin, destination, depart_date, return_date)
  select distinct p_origin, d, t.depart_date, t.return_date
  from unnest(p_destinations) as d
  cross join unnest(p_departs, p_returns) as t (depart_date, return_date)
  where d ~ '^[A-Z]{3}$' and d <> p_origin
    and t.depart_date >= current_date and t.depart_date <= current_date + 500
    and t.return_date >= t.depart_date and t.return_date - t.depart_date <= 21
  on conflict (origin, destination, depart_date, return_date) do update set last_wanted = now();
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function watch_fares(text, text[], date[], date[]) from public, anon, authenticated;
grant execute on function watch_fares(text, text[], date[], date[]) to service_role;

-- What the job should fetch next: wanted lately, leaving in the next 10 weeks,
-- and not fetched since last night (or the last few days, if over 3 weeks away).
create view fare_queue with (security_invoker = true) as
  select origin, destination, depart_date, return_date, refreshed_at, last_wanted
  from fare_watch
  where last_wanted > now() - interval '30 days'
    and depart_date >= current_date
    and depart_date <= current_date + 70
    and (
      refreshed_at is null
      or refreshed_at < now() - case when depart_date <= current_date + 21 then interval '20 hours' else interval '68 hours' end
    );
