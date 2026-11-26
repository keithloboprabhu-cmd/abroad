# Research brief: Abroad! city guides

You are researching student-focused city guides for Abroad!, a study-abroad
trip planner used by US college students (ages about 19 to 22) spending a
semester abroad. Use today's date wherever the brief says <today>. Work from the project root.

## Read these first (in the project)
1. docs/KB.md — the rules, content policy and tourist-tax sentence patterns.
2. data/cities/florence.json and data/cities/barcelona.json — the quality bar. Match their shape, depth and tone exactly.
3. packages/kb-schema/src/city.ts — the schema (strict; unknown fields fail).
4. data/countries.json — country records already done (GB, FR, IT, ES, NL, DE, CZ, PT) and the shape for new ones.
5. data/catalog.json — use each city's lat, lng, timezone and country_code from here. Valid ids for weekend_trips_from_here are the ids in this file plus those in data/destination-stubs.json.

## Your job
For each COUNTRY assigned (if any), write data/countries/<CODE>.json first: a single
country record in the shape of the entries in data/countries.json (not wrapped in a
list). Then for each CITY assigned, write data/cities/<id>.json.

Use web search and page fetches for real research. For every city, cover:
- Getting in: every useful airport (including far-out budget airports), the cheapest and the fastest transfer with price, time and last service where known, arrival scams.
- Getting around: single tickets, caps and passes with current 2026 prices, contactless, local apps, rideshare apps that actually work there, bikes/scooters, night transport.
- Where to stay: 4 to 6 student-friendly neighborhoods.
- See and do: the top 8 to 10 sights with booking rules, price notes (including higher non-EU pricing where it exists), free days, student or under-26 discounts.
- Free and cheap things, hidden gems, viewpoints, markets.
- Food and drink: must-try dishes, cheap eats, coffee, markets, typical prices, dining hours.
- Nightlife: areas, 2 to 4 long-established venues you confirmed are open, hours, door and dress norms, student nights.
- Cannabis and alcohol: legal status and rules only (see the content policy in docs/KB.md).
- Day trips (minutes and mode) and the best weekend trips from here (ids only).
- Events by month, seasonality (best, shoulder, avoid).
- Costs: hostel, budget hotel and mid hotel ranges, a student's all-in daily budget (hostel bed included), and the tourist tax written in a parseable pattern.
- Safety: pickpocket hotspots, scams, areas needing care at night, emergency number.
- Practical: tipping, cash vs card, tap water, plug, closures, LGBTQ+ friendliness, accessibility, etiquette.
- rules_and_fines_2026 and whats_new_2026: real, current items you found, not filler.
- optimizer: min and ideal stay, trip_tags (lower-case slugs like the samples), budget_tier 1 (cheapest) to 5 calibrated against the samples (Prague 1, Berlin and Lisbon 2, Rome/Florence/Barcelona/Edinburgh 3, Paris 4, London and Amsterdam 5), daytrip_hub, crowd_peaks, notes.

## Hard rules
- NEVER invent a number. A price, tax, fine, date or law is "verified" only if you opened a page that states it, and you put that URL in the field's "source" (or "sources") AND in the record's "sources" list with "accessed": "<today>". If you could not confirm it, mark it "knowledge" and list it in meta.verify_before_launch, or set the price to null. Lodging bands, daily budget and typical food prices are "estimate".
- Aim to verify, with sources, at least: the main airport transfer price, the single transit ticket price, the tourist tax, and any 2026 rule change you cite. Prefer official sources (transit operator, airport, city or tourism board, government).
- When sources conflict, use the most authoritative and note the conflict in "notes".
- Venues: only long-established places you confirmed are still open. If unsure, leave it out.
- Cannabis/drugs: legal status, rules, fines, scams only. Never name illegal sellers, gray-area clubs or workarounds.
- Outside the EU and UK, the country record needs "health_notes" and "travel_advisory": {"level", "checked_on": "<today>", "url"} taken from travel.state.gov on a page you opened. EU countries need neither.
- For Schengen countries, entry_us_citizens.summary is "Schengen rules apply." plus anything country-specific.
- "meta.last_researched" is <today>.
- Write original text. Do not copy sentences from sources.

## Tools
Use web search and page fetches only. Do NOT use the Browser pane, Chrome or
computer-use tools: the Browser pane is the user's own view of the app. If an
official page blocks automated fetches, look for the same fact on another
reputable page, or mark the fact "knowledge" and list it for checking.

A tourist tax that starts on a future date: write the date into the sentence
as "from 25 January 2027". The parser reads it and the estimate charges nothing
before then.

## Files you may touch
Only the data/cities/<id>.json and data/countries/<CODE>.json files assigned to you
(and any extra file named in your assignment). Do NOT edit any other file, do NOT
run git, and do NOT run `npm run kb:index`, `npm run dev`, builds or tests.
If a great weekend trip is not in the catalog or the stubs file, do not add it to
weekend_trips_from_here; list it in your final report as a suggested stub instead.

## Check your work
Run `npm run kb:validate -- <id> <id> ...` from the project root for your cities.
Fix every error and every warning for your cities. Then run `npm run kb:coverage`
and confirm each of your cities shows ● in every group.

## Final report (under 350 words)
For each city: valid or not, counts of verified / knowledge / estimate facts, any
source conflicts you resolved, and what is left in verify_before_launch. Then any
suggested destination stubs (id, name, nearest catalog city, one-line reason), and
anything you could not find. State plainly what you did not verify.
