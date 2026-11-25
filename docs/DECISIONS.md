# Decisions log

Short notes on choices that differ from the build prompts, or that someone
picking this up would otherwise have to rediscover. Newest first.

## Knowledge base (KB)

**2026-11-25 · The two seed files have not arrived.**
`data/seed/cities-sample.json` and `data/seed/countries.json` were not attached
to the KB prompt. The full city schema has to mirror the sample exactly, so
`packages/kb-schema` holds only the shared pieces for now (verification states,
sources, tourist-tax rule, index entry). The city record schema, the tax
*parser* (sample text to rule), the guide page and the seed research wait for
them. The tax *calculator* (rule to amount) is built and tested.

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
