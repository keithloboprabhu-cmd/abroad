# Decisions log

Short notes on choices that differ from the build prompts, or that someone
picking this up would otherwise have to rediscover. Newest first.

## Ease of use

**2026-11-28 · A trip is planned in three steps and carried on a trip pass.**
The trip page follows how a student actually plans: Flights and stay, then Pick
places, then Build the days. The step is in the URL (`/trip?w=w4&step=pick`),
so back and reload behave. It opens on the first step that still needs work.
- Booking is infrastructure, not booking. `src/lib/booking.ts` defines
  `FlightSource` and `StaySource`, each with an async `search()`. Today's
  sources read only what the app has: the shared fare cache, friends who can
  host, and typical prices by neighborhood. A live flights or stays API will run
  server-side (a Supabase function on a schedule) and write to `fare_cache` and
  the new `stay_offers` table, because the client never calls an outside API.
  Abroad! never books anything. Options carry links out and a prefill for the
  "what I booked" form.
- Saved flight and stay live on the trip (`flight`, `stay`; migration
  `20261128000000_trip_bookings.sql`). A saved flight's landing and departure
  times become the first and last day's limits. A stay's neighborhood becomes
  the base each day starts from.
- Picks and days are separate. `trip.picks` holds places you want to do that
  are not on a day yet. Changing city turns the old days back into picks.
- The trip no longer plans itself the first time it opens. "Suggest a plan"
  (nothing picked), "Plan it for me" (picks left) and "Re-plan for me" (all
  placed) do it when asked. "Plan it for me" leaves cards you already put on a
  day where they are.
- "Plan it for me" is the built-in route planner, not an LLM. An AI planner
  needs a provider and an API key, which is a cost decision for the owner.
- Moving is a drag board with no new dependency: pointer events, a grip for
  touch, auto-scroll, Esc to cancel, and a spoken announcement. Every card also
  has a Move menu for keyboards, screen readers, or anyone who prefers it.
- The trip pass (`/trip/pass?w=`) shows flights, confirmation codes, the stay
  address with Copy and Directions, the airport transfer, the emergency number,
  and each day hour by hour, opening on today. It reads, never edits, and the
  service worker caches it with the city's places so it opens with no signal.
- Directions open a Google Maps search URL in the phone's maps app. That is a
  link, not an API call.

**2026-11-28 · Screens are a board of answers; the detail opens in a drawer.**
One pattern across the app, so a student learns it once:
- Tags. Each topic is a luggage-tag button with its answer in big type
  ("10 sights", "€12 a meal", "Apr–May") and one line of context. Tapping it
  opens the topic in a drawer: from the right on wide screens, from the
  bottom on phones.
- City guide: nine sections became eight tags beside the map, plus About
  this guide. The drawer's title is a dropdown to switch topics without
  closing. The topic is in the URL (`?topic=see`), so Back closes it and a
  link opens it.
- Schedule: the calendar fills the page. Classes, exams and breaks, long
  weekends and cities waiting are tags beside it; their lists and forms
  open in drawers.
- Budget: the tiles and chart stay. Log expense opens the form in a drawer,
  Change budget (on the Yours to spend tile) opens the total and fixed
  costs, and the expense list filters by category with totals on each chip.
- Trip, Plan the days: one row of actions (Add places, Fill free time,
  More). More holds re-plan, drop a pin, calendar, print and start over. A
  day strip picks Whole trip or one day for both the map and the itinerary,
  with a red dot on days that need a fix. Places open in a side drawer that
  leaves the map usable, and map and itinerary sit side by side on wide
  screens. One day's view shows only that day's fixes; trip-wide settings
  stay on Whole trip.
- Home and Friends were already short and keep their layout.

**2026-11-28 · Long pages show a summary first; the detail is one labelled tap away.**
Nothing was cut. Each fold says what is inside or how many there are, so
students know what they are opening:
- Trip: two tabs, Plan the days and Flights, bed and cost. Whole trip shows
  each day as an outline (times and stops) with See the hours; printing
  always prints every hour.
- City guide: sights show 4, neighborhoods, nightlife areas and day trips
  show 3, each with Show all. Laws and scams fold under Need to know, with
  the drinking age in the summary line; the everyday facts and the emergency
  number stay out.
- Cities: the wishlist folds to one line ("7 cities: 3 Must, 3 Want, 1
  Maybe"), each region shows 6 cities, and blurbs are clamped to two lines.
- Friends: Who's where comes first; remove buttons hide behind each
  friend's Edit; past weekends fold.

**2026-11-28 · Onboarding asks for three things: home city, dates, cities.**
University, housing address and home airports left the setup screen; nothing
used them yet. They stay in the model, and setup keeps any values already
saved, so a later screen can ask for them when they matter.

**2026-11-28 · Every weekend starts out free.**
New students used to land on the weekends step with none marked, and Next was
disabled with no reason given. Now every weekend is marked free when they
reach it, and they tap the busy ones off. A greyed-out Next always says why
("Add a city to go on.").

**2026-11-28 · "Weekend" replaces "window" in everything students read.**
`TravelWindow` keeps its name in code. Long weekends are still weekends.
Changing the weekend length (Fri–Sun, Fri–Mon…) now reshapes the weekends
that still match the old shape instead of leaving them as they were.

**2026-11-28 · The wishlist lives on Cities, not Schedule.**
Cities is where students read about places, so that is where they add them:
a + on every city card, and the ranked list at the top of the page.
Searching adds a city as Want; the Must/Want/Maybe choice is one tap on the
row afterwards. Schedule keeps a short list of cities still waiting for a
weekend, with a link back to Cities. On Cities the wishlist has no search of
its own, so the page has one "Find a city" box. Long-weekend suggestions only appear
once classes are added, because without classes every weekday counts as
free.

**2026-11-28 · A trip's first visit drafts the days.**
Opening a trip with no stops plans the top sights automatically (the same
call as Plan my days), once per trip. Start over clears it to an empty plan,
which is saved as `[]` so it is not drafted again. Itinerary settings fold
into one sentence with a Change button. Cities whose places are not geocoded yet
skip the draft and hide Plan my days; the note asks for a dropped pin instead.

**2026-11-28 · Budget starts with one question.**
With no budget set, the page asks only for the semester total. Fixed costs,
and the date and trip on an expense, fold away with a summary of what is
inside (today, not a trip), since most entries keep the defaults.

## City maps and hour-by-hour itineraries

**2026-11-28 · Filling the itinerary: what is suggested, and when.**
Free time of an hour or more lists up to three of the guide's places that fit
it: within 35 minutes, open then (by OpenStreetMap hours), there and back
before the next fixed point, with parks and views only before dark. Top
attractions and hidden gems rank ahead of closer but lesser places. "Fill free
time" adds the best fit to each gap of 75 minutes or more, one at a time,
re-planning after each. Nothing is added without that click.

**2026-11-28 · Sunsets are computed on the device.**
The sunrise equation, from the city's coordinates and time zone, good to a few
minutes. A viewpoint within half an hour is timed for sunset: before dinner
when the sun sets by 21:15 (dinner moves later if needed), after dinner when
later. No sunset data is fetched.

**2026-11-28 · Rain and day trips use what the guide already has.**
Rain: the month's average rainy days from the climate data, and for each park
or viewpoint the nearest open museum not on the plan, offered as a swap.
Day trips: the guide's own list with its one-way times; 20 minutes are added
each way for getting to the station, at least 4 hours are spent there, and
the day ends with dinner back in the city. Stops on that day move to the
day that passes closest.

**2026-11-28 · Calendar export writes UTC times.**
The .ics file gives every event in UTC, converted with the city's zone on the
device, so calendars place them right without a time-zone table, across
daylight-saving changes too.

**2026-11-28 · Trips with more than one city are not built yet.**
A trip is one city by design: fares, the cost estimate, the semester
optimizer and the wishlist all key on it. A second city per trip touches all
of them, so it is left for its own change. Day trips cover nearby towns.

**2026-11-27 · Map tiles load straight from OpenFreeMap, not through Supabase.**
The architecture rule says the client never calls outside APIs. Map tiles are
treated as a public static asset, like a font: no key, no user data in the
request, nothing to cache per user. The tiles and fonts come from
tiles.openfreemap.org (OpenStreetMap data, OpenMapTiles schema), drawn with our
own style in `src/components/map/style.ts`. MapLibre GL JS (BSD-3) was added
with the user's go-ahead. MapLibre 6 builds its worker URL at runtime, which
bundlers cannot follow, so `scripts/copy-vendor.mjs` copies the worker into
`public/vendor/` on `predev` and `prebuild`.

**2026-11-27 · Places get coordinates at build time, from OpenStreetMap and Wikidata.**
Guides name places but had no coordinates. `npm run kb:places` looks each one
up once, at one request a second, and writes `data/places/<city>.json` with
the point, OSM opening hours and a website where OSM has them. Nominatim cannot
search English names that OSM has only as `name:en` ("Uffizi Gallery"), so a
miss falls back to an English-label search on Wikidata. A hit only counts if
its name shares a distinctive word with the query and it sits within 30 km of
the center (neighborhoods: 5 km in walkable cities, 12 km otherwise). Lines
that read as advice ("Konbini meals after 7pm") are not looked up. Misses are
listed in each file; nothing is invented. Wikidata refused this machine's
anonymous requests even at one every three seconds, so a run that is refused
carries on with OpenStreetMap alone and lists those places in
`wikidata_skipped`. Set `KB_CONTACT` in `.env` and run `npm run kb:places --
--partial` to fill them in. The public Overpass server was ruled out: it asks
scripts to run their own instance. Time on site is a per-kind estimate
(museum 2 h, viewpoint 40 min).

**2026-11-27 · Routes are planned without a routing service.**
Days are planned locally: a nearest-neighbor tour plus 2-opt from where you
sleep, split into balanced runs per day by dynamic programming, then places
closed all day are moved to a day they are open. Legs are straight lines with
the existing 30% detour and walk-or-transit rule, labeled as estimates.
Street-following routes need a routing API (OpenRouteService has a free tier
with a key); that waits for Supabase so the key stays server-side.

**2026-11-27 · The itinerary assumes times until you give them.**
With no flight times set, day 1 starts with an 11:00 arrival and the last day
ends with a 17:00 departure, both marked "Assumed". You must be at the airport
90 minutes before a flight. Lunch goes at the first gap after 12:30 (or before
a long visit that would run past 13:45), near wherever you are, and a market or
food stop at midday counts as lunch. Dinner is at 19:30.

**2026-11-27 · The guide leads with summaries; full detail is one tap away.**
The 11 tabs are gone. A guide is now one page: key facts, a map of its places,
and sections that open with a short lead and the main points. The original
sourced panels, with every verification mark, sit under "All details and
sources" in each section. "Laws & safety" stays on the page, never folded
away, as the content policy requires.

## Knowledge base (KB)

**2026-11-26 · A tourist tax may be set in USD or EUR.**
Buenos Aires charges foreign guests USD 1.50 a night, converted to pesos on
the day. The validator accepts a tax in the city's currency, USD or EUR, and
the index carries `tourist_tax_currency` when it differs, so the estimate
converts from the right currency.

**2026-11-26 · Tourist taxes carry announced changes and per-room grids.**
Spring 2027 semesters fall after several announced rises (Riga doubles on
1 January 2027, Vienna goes to 8% on 1 July 2027, Amsterdam to 16% in 2027).
A rule now has an optional `changes` list, parsed from "rises to X on <date>",
and the estimate uses the rate in force on the trip's first night. A new
`per_room_night` type covers charges per room (Manchester, Liverpool, Brussels,
Reykjavík) and per-room star grids (Greece). Plans that are not yet law stay in
the prose only.

**2026-11-26 · Research agents could not read some official sites.**
travel.state.gov, several railways (SNCB, NS) and some tourism boards refuse
automated fetches. Advisory levels were read from the State Department's
public data feed (cadataapi.state.gov) instead and dated. Fares the agents could
not open are `knowledge` and listed in each guide's `verify_before_launch`.

**2026-11-25 · The samples are the standard, so the validator was fitted to them.**
The seed files arrived and `packages/kb-schema/src/city.ts` mirrors them with
strict objects. Three checks from the prompt had to bend, because the gold
samples themselves do not meet them:

- *"Volatile fields must have a source unless they are an estimate."* Many
  sample facts are `knowledge` with no source, and four tickets (London, Paris)
  are `verified` with no source of their own. So `knowledge` needs no source,
  and a `verified` fact without one is a warning, not an error. New guides are
  held to zero warnings.
- *"Currencies match the country."* Prague quotes lodging and its daily budget
  in EUR while tickets are in CZK. `costs.currency` may be the city's currency
  or EUR; everything else must be the city's currency.
- *Every cited URL also appears in the record's `sources` list.* Six samples
  cite field sources that are missing from their list. Not enforced; the
  Sources tab shows both.

**2026-11-25 · One fix to a sample: Florence's time zone.**
The sample says `Europe/Florence`, which is not an IANA zone and breaks any
clock. `data/cities/florence.json` uses `Europe/Rome`. `data/seed/` is kept as
delivered, and a test pins this as the only difference.

**2026-11-25 · `rules_and_fines_2026` and `whats_new_2026` carry no per-item verification.**
The prompt lists them as volatile, but in the sample shape they are plain
strings. They are covered by the record's `sources` and `verify_before_launch`
rather than a mark on each line.

**2026-11-25 · Even the gold samples are "Auto-researched", not "Verified".**
Section 6.2 makes a city `verified` only when every volatile fact is verified
or an estimate. Each sample has at least one `knowledge` fact, so all ten show
the Auto-researched badge. That is the rule working as written.

**2026-11-25 · `costs.daily_budget` is read as a full day including a hostel bed.**
The samples do not say. Florence at EUR 60 with a EUR 30 bed and London at
GBP 70 with a GBP 25 bed only make sense with the bed included. The trip
estimate therefore uses `daily_budget − hostel_bed[0]` for food, transport and
sights (never less than 40% of the day), and does not add local transit on top.
If the samples meant the day without lodging, estimates run low; say so and it
is a one-line change in `guideExtras`.

**2026-11-25 · Airport transfers use the first priced option listed, not the cheapest.**
London's cheapest way in is a GBP 1.75 night bus. Guides list the usual way
first, so the estimate takes that, both ways, at the destination and at home.

**2026-11-25 · The tourist tax is parsed from the guide's sentence.**
The sample shape has only `tourist_tax.summary`. `src/kb/touristTaxParse.ts`
reads it into the rule shape from the prompt, and the validator fails any
sentence it cannot read. `docs/KB.md` lists the patterns to write in.

**2026-11-25 · Guides are served as static files from `public/kb/`.**
`npm run kb:index` (run before dev and build) writes one JSON per guide. The
page fetches it from the app's own origin and the service worker keeps a copy.
Swapping to Supabase later changes `src/kb/useGuide.ts` only.

**2026-11-25 · Completeness thresholds are set at the samples' level.**
A group is complete when it has what the thinnest sample has (for example
events in at least four months). Two samples are still partial on a real gap:
Rome and Amsterdam have no priced transit ticket.

**2026-11-25 · REST Countries is out; country basics come from Wikidata.**
The prompt names REST Countries for a new country's currency and languages.
Its free v3.1 API was retired and the replacement needs an API key, so the
pipeline reads the same facts from the country's Wikidata item (CC0, no key).

**2026-11-25 · Wikimedia's `maxlag` is honored, then dropped on the last try.**
Requests send `maxlag=5`. Wikidata often reports more lag than that for hours
at a time, which would fail every lookup. The fetcher waits and retries, and
on its final attempt asks without the limit: one cached read per city.

**2026-11-25 · The pipeline needs a contact in its User-Agent before it runs for real.**
Wikimedia and Nominatim ask automated clients to identify themselves with a
way to reach the operator. The command-line tool sends a generic name for now
and was rate-limited (HTTP 429) in testing. Set a project URL or address in
the User-Agent before the engine goes live.

**2026-11-25 · On-demand research: stages 1 to 6 are built; the rest wait for keys.**
`src/kb/pipeline/` identifies a place on Wikidata, dedupes it against the KB,
finds airports, pulls Wikipedia and Wikivoyage text, computes climate and
borrows cost bands, with every stage logged and a failed stage skipped. The
grounding checks are built and tested. Not built: OpenTripMap and Overpass
places (OpenTripMap needs a key), official-source lookups (needs a search
API), synthesis (needs a Gemini or Groq key), and everything that stores or
shares results (stubs, job queue, notifications), which needs Supabase.

**2026-11-25 · `seed.ts` has only been run with `--dry-run`.**
There is no Supabase project to write to yet.

**2026-11-25 · The app reads the KB from bundled JSON until Supabase is connected.**
There is still no Supabase project or sign-in. The `kb_*` migration is written
and the SQL search function exists, but the running app reads a generated index
(`src/kb/index.generated.json`) built by `npm run kb:index`. `src/kb/search.ts`
ranks the same way as the SQL `kb_search` function so results will agree.
Parts 2 and 3 of the KB prompt (research jobs, shared guides, reports, admin
queue) need the live project and keys.

**2026-11-25 · `packages/kb-schema` is a folder with a path alias, not a workspace.**
The repo is a single package. `@kb/schema` resolves through `tsconfig.json`
paths and the Vitest alias. No workspace tooling, no extra install.

**2026-11-25 · Zod added.**
The KB prompt asks for a Zod schema. Zod 4 is the only new dependency.

**2026-11-25 · Open-Meteo's archive is rate limited by request weight.**
Five years of daily data for one city costs about 52 "calls" against the free
tier's 5,000 an hour, so 150 cities take two runs an hour apart.
`scripts/kb/fetch-climate.mjs` caches each city and resumes. Sunshine hours from
this dataset run high against station records, so the comfort score uses
temperature and rainy days only.

**2026-11-25 · Every seed city is a stub until its guide is written.**
The index carries real coordinates, airports and climate for all 150, but the
optimizer hints (minimum stay, budget tier, best months) are derived: two days,
a tier from a rough cost level, and months from the comfort score. The index
marks these `hints: "derived"`. Research replaces them.

**2026-11-25 · The wishlist is not virtualized.**
The prompt asks for a virtualized list. Rows are light and the catalog holds
150 cities, so the list renders directly; drag-to-rank uses Motion's `Reorder`,
which needs every row mounted. Revisit if student-added cities push lists into
the hundreds.

**2026-11-25 · Rank now multiplies the score instead of adding to it.**
Before: rank was 15% of an additive score. Now: price and weather (65%), fit
(23%) and budget (12%) blend into a feature score, multiplied by
`1 / (1 + 0.15·(rank − 1))` and the tier multiplier (Must 1.0, Want 0.6,
Maybe 0.3). Saves from before tiers count as Must.

**2026-11-25 · Fare codes for towns without an airport are placeholders.**
Oxford, Siena, Interlaken and similar have made-up three-letter codes so the
sample fare cache has a key. Before real fares, map each to its nearest
airport city.

**2026-11-28 · KB upkeep runs locally until Supabase is connected.**
Student reports are kept on the device (`abroad-kb-reports-v1`) and go to
`kb_reports` once accounts exist. The review queue at `/admin/kb` exists only
in development and is read-only, because there is no admin sign-in yet;
promote, edit and roll back are database functions in the `kb_upkeep`
migration. No Postgres or Supabase CLI is installed here, so that migration was
reviewed by hand and has not been run.

**2026-11-28 · The change log comes from git history.**
The prompt has `kb_city_versions` hold change notes. Until the live KB exists,
`kb:index` diffs each guide against its earlier committed versions (up to five)
and writes plain notes to `public/kb/changes/`. The live view
`kb_city_changes` replaces it later with the same note text.

**2026-11-28 · Refreshes can target single facts.**
The prompt refreshes whole guides at twelve months. Facts go stale sooner
(six months), so `kb:freshness --live --queue` also queues field-level jobs
(`kb_research_jobs.fields`) for guides with only a few old facts.

**2026-11-28 · Year-stamped keys use one constant plus a rollover script.**
`rules_and_fines_2026` and `whats_new_2026` stay as the prompt names them.
The schema builds them from `KB_YEAR`, and `kb:rollover` rewrites every guide
and bumps the constant each January, keeping past years under `history`.

