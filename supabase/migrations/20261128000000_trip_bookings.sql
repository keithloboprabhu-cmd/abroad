-- Trip bookings and picks.
-- A trip now carries the flights and the stay you booked (typed in, or filled
-- by a booking source later) and the places you picked that are not on a day yet.

alter table trips add column flight jsonb;
alter table trips add column stay jsonb;
alter table trips add column picks text[] not null default '{}';

-- Search results from booking sources, shared like the fare cache: no personal
-- data, written only by the server job that calls the source, read by the app.
create table stay_offers (
  source text not null,
  city_id text not null,
  check_in date not null,
  check_out date not null,
  offer_id text not null,
  kind text not null check (kind in ('hostel', 'hotel', 'rental', 'other')),
  name text not null,
  area text,
  price numeric(8, 2) not null check (price >= 0),
  currency char(3) not null,
  link text,
  fetched_at timestamptz not null default now(),
  primary key (source, city_id, check_in, check_out, offer_id)
);
alter table stay_offers enable row level security;
create policy "stay offers are readable by everyone" on stay_offers
  for select to anon, authenticated using (true);
