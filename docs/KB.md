# The city knowledge base (KB)

Student-focused guides for every city in the catalog. They power search, the
wishlist, the guide pages, the optimizer's hints and the trip cost estimate.

## Where things live

| Path | What it is |
| --- | --- |
| `data/catalog.json` | The 150 seed cities: id, name, country, coordinates, time zone, airports, aliases |
| `data/cities/<id>.json` | One researched guide per city |
| `data/countries.json`, `data/countries/<CODE>.json` | Country rules. New countries go in their own file |
| `data/destination-stubs.json` | Trip-worthy places that are not full cities (Cinque Terre, Isle of Skye) |
| `data/climate.json` | Monthly climate per city, from Open-Meteo |
| `data/seed/` | The gold-standard samples as delivered. Do not edit |
| `packages/kb-schema/src/city.ts` | The schema. Every object is strict |
| `src/kb/` | Search, record scoring, validation, tourist-tax parsing |
| `scripts/kb/` | `validate`, `coverage`, `seed`, `build-index`, `fetch-climate` |

Commands: `npm run kb:validate -- <id> <id>`, `npm run kb:coverage -- --region "Italy"`,
`npm run kb:index` (rebuilds what the app reads), `npm run kb:seed -- --dry-run`.

## Writing a city guide

Copy the shape of `data/cities/florence.json` exactly. Same fields, same
depth, same tone. The schema rejects unknown or misspelled fields.

### The rules

1. **Never invent a number.** A price, tax, fine, date or law is either
   - `"verification": "verified"` with a `source` (or `sources`) URL you
     actually opened and that states the fact, or
   - `"verification": "knowledge"` when you are confident from background
     knowledge but did not confirm it; add it to `meta.verify_before_launch`, or
   - `"verification": "estimate"` for a rough figure (typical prices, lodging
     bands, daily budget).
   If you cannot find a price, set `"price": null` and say what you know in
   `notes`. A null is better than a guess.
2. **Prefer official sources**: tourism boards, transit operators' fare pages,
   airport sites, city tax pages, national government sites. Reputable press
   for 2026 changes. Blogs are leads to confirm, not sources, unless nothing
   better exists.
3. **Every URL you cite goes in the record's `sources` list too**, with a
   short label and `"accessed": "<today>"`.
4. **When sources disagree**, record the most authoritative value and say so in
   `notes` (the Barcelona sample does this for the Aerobús).
5. **Stable facts must be right**: neighborhoods, classic sights, dishes, day
   trips. Cross-check when unsure.
6. **Venues**: only long-established bars, clubs and cafes that you have
   confirmed are open. Two to four per city. Prefer area-level guidance.
   `venues_note` must say to verify before display.
7. **Write for students**: plain words, practical tips that save money, time
   or trouble. No filler, no sales language.
8. **Use the catalog's `lat`, `lng`, `timezone` and `country_code`** for the
   city. Time zones are IANA zones ("Europe/Rome", never "Europe/Florence").
9. **`weekend_trips_from_here`** holds ids only, each from `data/catalog.json`
   or `data/destination-stubs.json`. If a great weekend trip is in neither,
   add a stub for it to `data/destination-stubs.json`.
10. **`region`** is the broad area the samples use: "Western Europe",
    "Southern Europe", "Central Europe", "Northern Europe", "Eastern Europe",
    and so on.

### Content policy

- **Cannabis and drugs**: legal status, visitor rules, public-use rules,
  fines and scams, and how legal retail works where it exists (Dutch
  coffeeshops). Never name or link illegal sellers, gray-area clubs or ways
  around the law. If the city follows the country rule with nothing local to
  add, the summary is `"See country rules."`.
- **Safety**: factual and practical. Only specific, sourced night-time
  cautions. Do not stigmatize whole neighborhoods.
- **Nightlife**: the guide page adds drink-spiking advice and the emergency
  number itself; keep `safety.emergency` correct.
- **Travel advisories**: outside the EU and UK, the country (or city) record
  needs `travel_advisory {level, checked_on, url}` from travel.state.gov, and
  `health_notes`. Never state a level without the date you checked it.

### Tourist tax sentences

`costs.tourist_tax.summary` is parsed into a rule, so write it in one of these
patterns. Use the three-letter currency code before the amount.

| Situation | Write it like this |
| --- | --- |
| No tax | `No overnight tourist tax in force in <city> as of this research.` |
| Flat per person | `EUR 4 per person per night (guests over 13).` |
| By kind of stay | `Per person per night: hostels EUR 4, 1-star EUR 3.50, 3-star EUR 6; short-term rentals EUR 6. Charged for up to 7 consecutive nights.` |
| Per room or unit | `GBP 2 per night per occupied room or apartment.` |
| Per room, by kind of stay | `Per room per night (not per person): 1-star and 2-star EUR 2, 3-star EUR 5; short-term rentals EUR 8.` |
| Percentage | `7.5% of the net room price for all paid overnight stays.` |
| Percentage, night cap | `5% of the accommodation cost, capped at 5 consecutive nights.` |
| Percentage, money cap | `5% of the room price, capped at EUR 10 per night.` |

A start date ("from 25 January 2027", "since 1 July 2026") means stays before
it pay nothing. An announced rise is applied from its day when written as
"rises to EUR 2 on 1 January 2027" or "rising to 16% in 2027". Write changes to a
legal maximum or plans that are not yet law so they do not match (say "may",
"is proposed", or "the legal maximum").

Labels the parser knows: hostels, 1-star to 5-star, luxury hotels, hotels,
short-term rentals, tourist apartments, campsites. `npm run kb:validate` fails
if the sentence cannot be parsed.

### Seasonality

`best_months` and `shoulder` are three-letter month names. In
`avoid_or_caution`, `month` is a month ("Aug"), a span ("Jul-Aug", "Nov-Feb")
or a single date ("27 April").

### Before you call a city done

```bash
npm run kb:validate -- <id>
```

It must report 0 errors and 0 warnings for the city. Then check its row in
`npm run kb:coverage`: every group should show ● (complete).

## Country records

One entry per country, in the shape of `data/seed/countries.json`. Research
the country before its cities, so a city can say "See country rules." New
countries go in `data/countries/<CODE>.json` (a single record, not wrapped in
a list).

Entry rules and cannabis law must be `verified` with sources, or `knowledge`
and listed for checking. Never present an unverified entry rule as fact.

## Status and scores

- **Volatile facts** are the ones carrying a `verification`: airport
  transfers, tickets, sourced attraction prices, typical prices, cannabis and
  alcohol rules, lodging costs, tourist tax, entry rules.
- **Status**: a city is `verified` only when every volatile fact is
  `verified` or `estimate`. Otherwise it is `auto_researched`, and the guide
  says which facts are not checked.
- **Completeness**: share of field groups filled. Getting in, getting around,
  sights, costs, safety and practical count double.
- **Quality score**: 40% completeness, 30% share of volatile facts verified,
  15% source diversity (full marks at six publishers), 15% freshness (falls
  after six months). Under 50 shows a "Limited info" note.

## Upkeep

Guides go stale. These keep them current.

- **Freshness.** `npm run kb:freshness` lists guides with facts older than six
  months (a fact's age is its source's `accessed` date) and guides not
  researched in twelve. Facts that defer to country rules are skipped. Add
  `--today 2027-07-01` to look ahead, `--json` for a machine list. With
  Supabase keys in `.env`, `--live` reads the live KB and student demand, and
  `--live --queue` adds a refresh job for each, most-wanted first. The
  `kb_upkeep` migration also schedules a nightly job (03:00 UTC) that queues
  guides past twelve months.
- **Student reports.** Every guide topic ends with "Something wrong or out of
  date?": what's wrong (out of date, wrong, closed for good, something missing,
  unsafe advice), which part, and an optional note of up to 500 characters. Ten
  a day per student. Until accounts are switched on, reports stay on the
  device. Live, three open reports on one field put the guide under review
  (the guide says "Being checked"). A note is never shown to other students and
  never given to the research model as an instruction.
- **Review queue.** `/admin/kb` (development only for now; it is a 404 in
  production) lists every guide in the order to look at it: unsafe reports,
  then popular auto-researched guides (10+ requests), then guides under review,
  then other reports, then lowest quality. Each row says what blocks
  verification, what to check before launch and which facts are getting old.
  It is read-only until Supabase; fix a guide by editing its file.
- **Promotion.** A guide becomes `verified` only when every volatile fact is
  verified or an explicit estimate and no unsafe report is open (`kb_promote`).
  `kb_rollback` restores an earlier version as a new version.
- **Change log.** The About topic shows "What changed": the last five versions
  of the guide with plain notes (prices, new sights, laws, entry rules, facts
  newly verified). `npm run kb:index` builds it from git history into
  `public/kb/changes/`.
- **Export.** `npm run kb:export` writes guides students added in the live KB
  back to `data/cities/` so they are reviewed in git (`--all` includes seeds,
  `--dry-run` shows what would change). Needs Supabase keys.

### Each January

Rules and news are stamped with the year (`rules_and_fines_2026`,
`whats_new_2026`). In the first week of January run:

```bash
npm run kb:rollover -- 2027 --dry-run
npm run kb:rollover -- 2027
```

This moves each guide's lists under `history.2026`, carries the rules forward
to `rules_and_fines_2027`, starts `whats_new_2027` empty, adds "Rules and fines
for 2027" to every guide's check list and bumps `KB_YEAR` in
`packages/kb-schema/src/city.ts`. Then run `npm run kb:validate` and re-check
the rules city by city. `kb:freshness` reminds you once the year has turned.

## Licences

- Weather: Open-Meteo, CC BY 4.0. Credited on every guide.
- Wikivoyage and Wikipedia text is CC BY-SA 4.0. Write original text; never
  copy sentences. A guide that cites them shows the attribution line.
- OpenStreetMap data is ODbL; show "© OpenStreetMap contributors" wherever it
  is used.
