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

`db push` creates the tables from `supabase/migrations/`.

If `supabase/.env.secrets` already exists with your token and a generated
`CRON_SECRET`, copy the cron secret into your password manager (GitHub needs
it in step 4) and skip to `supabase secrets set` below. Otherwise, make a
cron secret and save it in your password manager:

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

- **Which trips.** When someone plans, the app asks its own `/api/fares` for
  home to every wishlist and trip city, on each free weekend's exact dates.
  The server checks the cities against the app's list, reads `fare_cache`, and
  notes each trip in `fare_watch`.
- **What the job asks for.** The Travelpayouts cache only holds prices people
  have searched lately. In a test on Dec 11, 2026 (London to Rome), its
  calendar endpoint gave one cheapest trip per day of any length, 1 to 15
  nights, and ignored `trip_duration`. Asking for a weekend's exact dates
  gave 30 fares for a weekend five weeks out, and none for weekends three or
  four months out. So the job looks up each weekend by its exact dates, only
  in the next 10 weeks: nightly for the next three, every three days after
  that. It also asks the calendar once per route and month, for the "leaving
  a day earlier is cheaper" comparison. A fare not seen again for a week is
  dropped.
- **What the app shows.** Until `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`
  are set, `/api/fares` says so and the app keeps its sample fares, labelled
  "Sample data". Once they are set, every fare is real, and a fare counts for
  a weekend only when its trip is within a day of the weekend's length. A
  weekend with nothing cached shows "no fare seen yet", never a sample price.
  Far-off weekends fill in as they get closer. The demo always uses sample
  fares.
- **Sized to the limits.** The free plan stops an Edge Function after 150
  seconds; Travelpayouts allows 300 requests a minute (its `X-Rate-Limit`
  header says so). Each call stops taking weekends after 110 seconds, makes
  about three requests a second, and reports how many are left. The workflow
  calls it up to 8 times a night; a failed call is logged and the next one
  carries on.
- **Anyone can add to the queue.** `/api/fares` is public, so anyone could ask
  for trips nobody plans. It only accepts the app's own cities, costs nothing,
  and trips drop out after 30 days, so the worst case is real trips waiting a
  night longer. Worth revisiting once sign-in exists.

**Tested so far.** The job was run against the real Travelpayouts API with a
stand-in for Supabase: for the demo's 21 weekend trips in the next 10 weeks it
made 35 requests in 8 seconds and found an exact fare for 5 of them. The app
then showed those fares with a stand-in Supabase. Not yet tested: the real
Supabase project, the Edge Function's 2-second CPU limit per request, and how
far the 8 calls a night stretch (roughly 2,500 requests, an estimate).

To check it after step 4, open a semester of your own (not the demo) on the
live site. The departures board note should read "Cheapest round trip seen on
Aviasales" with no "Sample data", or "Fares for your cities arrive after
tonight's update" before the first run. Expect some weekends to show no fare:
that is the cache being honest about what people have searched.
