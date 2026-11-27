# Decisions log

Short notes on choices that differ from the build prompts, or that someone
picking this up would otherwise have to rediscover. Newest first.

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
