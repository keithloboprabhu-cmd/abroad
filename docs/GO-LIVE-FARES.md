# Turning on live flight fares

Until these steps are done, every fare in the app is sample data. Afterwards, a
nightly job asks the Travelpayouts (Aviasales) API for the cheapest round trips
on each route and stores them in Supabase. The app reads only that table, and
only through its own server: the browser asks `/api/fares`, never Supabase.

Everything here is free: Travelpayouts is free to join, and Supabase and
GitHub Actions have free tiers that cover this.

Keys never go in the repo or in a chat. The Travelpayouts token and the cron
secret live in Supabase's secret store; the GitHub copy of the cron secret
lives in the repo's Actions secrets; the Supabase URL and secret key go in
Vercel's environment variables (and `.env.local`, ignored by git, if you want
live fares on your own machine).

## 1. Travelpayouts token (about 5 minutes, you)

1. Sign up at https://www.travelpayouts.com. Joining means accepting their
   affiliate terms, so read them first.
2. When it asks for your site, give `https://dukeabroad.vercel.app`.
3. Join the **Aviasales** program inside Travelpayouts.
4. Open your profile and find **API token** (the docs point to
   https://www.travelpayouts.com/developers/api). Copy it into your password
   manager. You will paste it in step 3.

Joining makes the Aviasales links affiliate links if you add your partner
marker to them, which pays you a commission on bookings. The app does not add
one today. Adding it is your call, and it should be disclosed on the site.

## 2. Supabase project (about 5 minutes, you)

1. Create a free project at https://supabase.com/dashboard. Pick a region near
   your users (for example London or Frankfurt). Save the database password in
   your password manager.
2. Note the **Project URL** and the **project ref** (the id in the URL). Under
   **Project Settings → API Keys**, create a **secret key** (it starts
   `sb_secret_`). The older `service_role` key works too. Either one can read
   and write every table, so it only ever goes on the server.
3. In Vercel, **Settings → Environment Variables**, add `SUPABASE_URL` (the
   Project URL) and `SUPABASE_SERVICE_ROLE_KEY` (the secret key, marked
   **Sensitive**). Neither starts with `NEXT_PUBLIC_`, so neither reaches the
   browser. Redeploy for them to take effect.

Free projects pause after a week with no activity. The nightly job counts as
activity.

## 3. Database, secrets and the job (about 10 minutes, in your terminal)

```bash
brew install supabase/tap/supabase
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
```

`db push` creates the tables from `supabase/migrations/`. Next, make a cron
secret and save it in your password manager; GitHub needs the same value in
step 4:

```bash
openssl rand -hex 32
```

Put both secrets in a file that git ignores (anything named `.env*` is), so
they stay out of your shell history:

```bash
printf 'TRAVELPAYOUTS_TOKEN=paste-your-token\nCRON_SECRET=paste-the-cron-secret\n' > supabase/.env.secrets
```

Open `supabase/.env.secrets`, replace the two placeholders, save, then:

```bash
supabase secrets set --env-file supabase/.env.secrets
```

```bash
rm supabase/.env.secrets
```

Then deploy the job:

```bash
supabase functions deploy refresh-fares
```

## 4. The nightly schedule (about 2 minutes, you)

In GitHub, **Settings → Secrets and variables → Actions → New repository
secret**, add:

- `SUPABASE_FUNCTIONS_URL` = `https://YOUR_PROJECT_REF.supabase.co/functions/v1`
- `CRON_SECRET` = the same value as in step 3

Then **Actions → Nightly fare refresh → Run workflow** to fill the cache now.
It runs on its own at 03:17 UTC every night after that.

## 5. How it fits together (built)

- **Which routes.** When someone plans, the app asks its own `/api/fares` for
  home to every wishlist and trip city over the semester. The server checks
  the cities against the app's list, reads `fare_cache`, and notes the routes
  in `fare_watch`. The nightly job fetches what is in `fare_queue`: routes
  wanted in the last 30 days, stalest first. A new wishlist city gets its fares
  the night after it is added.
- **What the app shows.** Until `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`
  are set, `/api/fares` says so and the app keeps its sample fares, labelled
  "Sample data". Once they are set, every fare comes from the cache. A route
  the job has not fetched yet shows no fare rather than a sample one, so real
  and made-up prices never mix. The demo always uses sample fares.
- **Only fares for trips your length.** The API keeps the cheapest round trip
  per departure day, which can be a two-week trip. A fare counts for a weekend
  only when its trip is within a day of the weekend's length, and "usual" is
  worked out the same way, so a cheap fortnight never shows up as a weekend
  price or a good deal.
- **Sized to the limits.** The free plan stops an Edge Function after 150
  seconds. Each call stops taking routes after 110 seconds, makes about three
  requests a second (Travelpayouts allows 300 a minute on this endpoint), and
  reports how many routes are left. The workflow calls it up to 8 times a
  night; a failed call is logged and the next one carries on.
- **Anyone can add to the queue.** `/api/fares` is public, so anyone could ask
  for routes nobody plans. It only accepts the app's own cities, costs nothing,
  and routes drop out after 30 days, so the worst case is real routes waiting
  a night longer. Worth revisiting once sign-in exists.

**Not yet checked against the real API.** Everything above was tested against
a stand-in for Supabase, never Travelpayouts itself. On the first real run,
look at the workflow log for:

1. **Trip lengths.** How many weekends get a fare. If the calendar endpoint
   mostly returns long trips, most weekends will show no fare, and the job
   should ask for the trip length instead. A `trip_duration` parameter and the
   `v3/prices_for_dates` endpoint (exact dates) are the likely options; neither
   is confirmed yet.
2. **The CPU limit.** Besides the 150 seconds, Supabase allows 2 seconds of CPU
   time per request. A call that fails with a limit error means the job should
   take fewer routes per call.
3. **Capacity.** About 330 requests a call and 8 calls a night suggests
   roughly 500 routes, or 50 students with ten cities each. That is an
   estimate from the limits, not a measurement.

To check it after step 4, open a semester of your own (not the demo) on the
live site. The departures board note should read "Cheapest round trip seen on
Aviasales" with no "Sample data", or "Fares for your cities arrive after
tonight's update" before the first run.
