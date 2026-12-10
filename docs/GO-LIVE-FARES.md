# Turning on live flight fares

Until these steps are done, every fare in the app is sample data. Afterwards, a
nightly job asks the Travelpayouts (Aviasales) API for the cheapest round trips
on each route and stores them in Supabase. The app reads only that table.

Everything here is free: Travelpayouts is free to join, and Supabase and
GitHub Actions have free tiers that cover this.

Keys never go in the repo or in a chat. The Travelpayouts token and the cron
secret live in Supabase's secret store; the GitHub copy of the cron secret
lives in the repo's Actions secrets; the public Supabase URL and anon key go in
`.env.local` (ignored by git) and in Vercel.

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
2. From **Project Settings → API**, note the **Project URL**, the **anon public
   key** and the **project ref** (the id in the URL).
3. Copy `.env.example` to `.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL`
   and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Add the same two in Vercel under
   **Settings → Environment Variables**.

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

## 5. App side (Claude)

Two things to build before the app shows live fares. Neither needs the keys
to write; both need them to test:

- **Which routes to fetch.** The job fetches the routes in the `fare_routes`
  view, which comes from saved semesters. Semesters are only saved on the
  device until sign-in exists, so the view is empty. Until then, a small
  `fare_watch` table lists the home cities to cover, against every city in
  the catalog, spread over a few nights to stay inside the API's limits.
- **Reading the cache.** The app reads `sampleFareIndex` today. It will read
  `fare_cache` through the Next.js server, fall back to sample data when a
  route has nothing cached, and drop the "Sample data" label where a fare is
  real.

The job also needs sizing to Supabase's Edge Function time limit on the free
plan: today it makes up to 400 requests a run with a 250 ms pause.
