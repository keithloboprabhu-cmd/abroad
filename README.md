# Abroad!

Your whole semester abroad, on one living map.

![The globe sweeps in to Europe, trip arcs draw from London, and dragging the timeline moves through the semester](docs/hero.gif)

A study-abroad planner built around an interactive globe: schedule, free
weekends, trips, budget and friends in one place. Installable on a phone, and
it works with no signal.

**Live demo:** [dukeabroad.vercel.app](https://dukeabroad.vercel.app/onboarding).
Press "Try the demo" for a seeded Spring in London semester, no sign-up
needed. Every push to `main` redeploys it on Vercel.

## Status

All four build phases are in: the globe and home base, trips and budget,
friends and nudges, then polish. Everything saves on your device; there is no
backend or sign-in yet. Fares, lodging prices and exchange rates are sample
data, and the app says so wherever a number appears.

What works today:

- **Onboarding** (`/onboarding`): home base, a wishlist of as many cities as you like, free weekends on a semester calendar, and a first plan. Or load the seeded "Spring in London" demo.
- **City guides** (`/city`): every city in the catalog, with a researched guide for the ones done so far. Eleven tabs from getting in to sources; every price, tax and rule says whether it was verified, with its source and date. Tourist tax and airport transfers feed the trip estimate.
- **Ranked wishlist**: search 150 cities by name or local name ("Praha", "Firenze"), add each as a Must, Want or Maybe, and drag to rank within a tier. Cities the plan cannot place go to a bench with the reason. Edit it any time on the schedule screen.
- **Map** (`/`): the globe with your trips, a timeline you drag to see where you are each weekend, and the departure board.
- **Semester optimizer**: the board's Re-plan button assigns wishlist cities to free windows, scored on fare, weather, fit, budget and wishlist rank. Lock a pick, move it to another window (it swaps if that one is taken), remove it, or shift the price and weather priorities; everything unlocked is re-planned around what is fixed.
- **Trip planner** (`/trip`): pick a destination (cheaper cities glow brighter on the globe), see the weekend's fare from the flight API (flagged when it is a good deal against the usual price for that day of the week) and book it on Aviasales, compare other days, choose a neighborhood, build a day-by-day itinerary, check the cost against your safe spend, and book through deep links.
- **Budget** (`/budget`): total, fixed costs and expenses in several currencies, and the safe spend per weekend they leave.
- **Friends** (`/friends`): add friends at other programs with the city they study in and any trips they are taking, and see who is where each weekend. Their names sit under the city they are in on the globe, for whichever day the timeline is on.
- **Nudges**: the card on the map offers suggestions you can act on, skip or dismiss. Three kinds: a cheaper weekend for a city, a friend who is somewhere when you are free, and a trip that runs over your safe spend.
- **Class schedule** (`/schedule`): classes, exams and breaks. It suggests the long weekends your timetable allows and flags windows that clash with an exam.
- **Trips in four states**: grey dots (idea), blue line (planned), heavier red line (booked), a city stamp (done).
- **Stamp book** (`/stamps`): your profile. Every city has its own landmark stamp; you earn one by finishing the trip.
- **Abroad Wrapped** (`/wrapped`): your semester added up, for finished trips or as a preview of the whole plan, with a line to share.
- **Home summary**: the next trip, money left, free windows left and countries visited, along the top of the map.
- **Works offline**: a service worker caches the app, and your data is already on the device.
- Day and night themes, reduced-motion mode, keyboard control, phone layout, installable as a home-screen app.

Not built yet:

- **Most city guides.** The guide screen, schema, validator and scoring are built, and the ten sample cities have full guides. The other 140 are being researched region by region; until then they show "Researching…". The on-demand research engine, student reports and the admin review queue are not built: they need a live Supabase project. See `docs/KB.md` and `docs/DECISIONS.md`.
- **Saving to Supabase and sign-in.** The schema, row level security and the nightly fare job are written, but no project is connected, so the fare job has never run against the live Travelpayouts API. The app already asks its own `/api/fares` and switches from sample to cached fares once the server has Supabase keys; `docs/GO-LIVE-FARES.md` lists the steps.
- **Street-level city maps.** The trip planner draws each day to scale without streets. MapLibre takes over once a tile source is chosen.
- **Real friend accounts.** Friends are "ghosts" you type in yourself.
- **Nudge copy from a language model.** It comes from templates today.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000. Add `?perf=1` to see frame times while the globe moves.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript check |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | Build, then run end-to-end tests (Playwright, uses your installed Chrome) |
| `npm run tokens` | Regenerate `src/design/tokens.css` from `tokens.ts` |
| `npm run heightmap` | Re-bake the globe's land and border texture from Natural Earth data |
| `npm run icons` | Regenerate the app icons |
| `npm run kb:climate` | Fetch five-year monthly climate for every catalog city from Open-Meteo (resumable) |
| `npm run kb:index` | Rebuild the bundled city index and the guide files the app serves (runs before dev and build) |
| `npm run kb:validate` | Check every guide against the schema and the custom rules |
| `npm run kb:coverage` | Table of field groups, verification counts and quality score per city |
| `npm run kb:seed -- --dry-run` | Show what would be written to Supabase |
| `node scripts/record-hero.mjs` | Re-record the hero GIF (needs a production server on port 3100 and ffmpeg) |

## Layout

```
src/design/           Design tokens: the only source of colors, radii, type and motion
src/globe/            Globe: shaders, spin physics, arcs, pins, stickers, city labels
src/components/       Screens and UI: onboarding, map, schedule, board, calendar, timeline
src/lib/              Data model, travel windows, optimizer, fares, budget, itineraries, saved store
src/data/             City catalog, places, sample fares and rates, the demo semester
supabase/migrations/  Postgres schema with row level security (not connected yet)
supabase/functions/   Nightly fare refresh (Deno Edge Function)
scripts/              Token, texture and icon build steps
e2e/                  End-to-end tests
docs/                 The hero GIF
```

## Architecture

```mermaid
flowchart LR
  subgraph Device["Phone or laptop (PWA)"]
    UI["Next.js screens<br/>map, trip, budget, friends"]
    Globe["Globe<br/>react-three-fiber + custom shaders"]
    Logic["Pure logic<br/>windows, optimizer, nudges, budget"]
    Store["Saved semester<br/>(on the device today)"]
    SW["Service worker<br/>offline cache"]
    UI --> Globe
    UI --> Logic
    Logic --> Store
  end

  subgraph Supabase["Supabase (schema written, not connected yet)"]
    DB[("Postgres + PostGIS<br/>row level security on every table")]
    Cache[("fare_cache, exchange_rates, places<br/>shared, read-only to the app")]
    Fn["Edge Function<br/>refresh-fares"]
  end

  Cron["Nightly schedule<br/>GitHub Actions"] --> Fn
  Fn --> TP["Travelpayouts<br/>cached fares"]
  Fn --> Cache
  Store -. "sync, later" .-> DB
  Logic -. "reads, later" .-> Cache
```

Solid lines work today; dotted lines are the planned connection. The rule the
whole design follows: the app on your device never calls an outside API. Fares,
rates and places are fetched by a server-side job, stored in Postgres, and the
app only ever reads those tables.

The logic in `src/lib/` is plain TypeScript with no React or network code in
it, which is why it can be unit-tested directly and could run on the server
unchanged.

## How travel windows work

A window is 2 to 5 free days. You can mark weekends by hand, or add your
classes and let the app find them: for each weekend it starts from Saturday and
Sunday and grows outward through days with no class (Friday first, then
Monday), stopping at five days or an exam. Days inside a break
are always free. Windows never overlap, and one that lands on an exam is
flagged rather than silently removed. The rules live in `src/lib/windows.ts`
with tests beside them.

## How the optimizer works

Each city takes a set number of days: 3 for London and Paris, 2 for other big
cities (Dublin, Amsterdam, Berlin, Vienna), and 1 for everywhere else (Bath,
Riga, Split, Verona). A long-haul trip adds two travel days.

First, cities within 300 km of each other are grouped so one weekend can take
several of them, such as Bruges and Ghent or Florence and Siena. Groups are
sized to your usual free weekend, and a longer weekend takes more nearby
cities.

Then it is an assignment problem: each free window gets at most one group and
each group at most one window. Every possible pairing gets a feature score from
0 to 1, built from four parts:

| Part | What scores well |
| --- | --- |
| Price | A cheap date for that city, and cheap in absolute terms |
| Weather | A comfortable high and few rainy days, in a month the city is at its best |
| Fit | A window with room for every city in the group, and no more than a day to spare |
| Budget | A trip cost at or under your safe spend per weekend |

Price and weather share 65% of the feature score in the proportion you set
with the sliders; fit takes 23% and budget 12%.

The feature score is then multiplied by the rank value of every city in the
group added together, so a weekend that fits two cities you want beats one
that fits a single city. A city's rank value is
`1 / (1 + 0.15 × (rank − 1))`, times 1.0 for a Must, 0.6 for a Want and 0.3 for
a Maybe. Your top city counts in full, the eighth counts half, and a Maybe has
to be a far better deal than a Must to take a window from it.

Pairings that cannot work (a far city in a 3-day window) are ruled out, and the
Hungarian algorithm then finds the set of pairings with the highest total.
That is the best plan overall, which a first-come greedy pass can miss.
Anything locked, pinned, planned or booked is taken out of the problem first
and left where it is. Cities left without a window go to the bench, each with
its reason: no window left, none long enough, or outranked.

The code is in `src/lib/optimizer/`, with tests that check it against brute
force on small cases.

## Decisions

- **Cached fares, not live ones.** A nightly job stores the cheapest fare seen per route and day in Postgres, and the app only ever reads that table. It is free, fast, and works on a train with no signal. The cost is that a price can be a day or two old, so every fare is shown with the day it was seen, a "good deal" flag only when it is at least 15% under the route's usual fare for that day of the week, and booking always happens on Aviasales or another search site, where the live price is.
- **The client never calls outside APIs.** Fares, places, routing, weather and exchange rates all go through Supabase and are cached there. API keys stay on the server, one student's lookup warms the cache for everyone, and a third-party outage cannot break the app.
- **Cities, never coordinates.** Friends are stored with a city and dates and nothing finer. There is no column for a live location anywhere in the schema, so the app cannot leak one.
- **Nudges are computed, not generated.** Each nudge is a pure function of your plan, so it appears exactly when it is true and disappears when it stops being true. A language model may polish the wording later; it will never decide what is suggested.
- **Safe spend, not a spreadsheet.** The budget boils down to one number: what you can spend on each free weekend left. Logged expenses replace a trip's estimate as they come in, so nothing is counted twice.
