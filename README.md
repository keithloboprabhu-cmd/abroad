# Abroad!

Your whole semester abroad, on one living map.

A study-abroad planner built around an interactive globe: schedule, free
weekends, trips, budget and friends in one place.

## Status

Phase 1 of 4: globe and home base. Everything saves on your device; there is
no backend or sign-in yet. Fares and temperatures are sample data, and the app
says so wherever a price appears.

What works today:

- **Onboarding** (`/onboarding`): home base, a wishlist you rank by tapping cities on the globe, free weekends on a semester calendar, and a first draft plan. Or load the seeded "Spring in London" demo.
- **Map** (`/`): the globe with your trips, a timeline you drag to see where you are each weekend, and a split-flap departure board.
- **Class schedule** (`/schedule`): classes, exams, excursions and breaks. It suggests the long weekends your timetable allows and flags windows that clash with an exam.
- **Trips in four states**: grey dots (idea), blue line (planned), heavier red line (booked), city sticker (done).
- **Sticker book** (`/stickers`): one sticker per city. Eight have landmark art so far; the rest use a star.
- Day and night themes, reduced-motion mode, keyboard control, phone layout, installable as a home-screen app.

Not built yet: the semester optimizer, trip planner, fare cache, budget,
friends and nudges (Phases 2 and 3), and saving to Supabase.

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

## Layout

```
src/design/           Design tokens: the only source of colors, radii, type and motion
src/globe/            Globe: shaders, spin physics, arcs, pins, stickers, city labels
src/components/       Screens and UI: onboarding, map, schedule, board, calendar, timeline
src/lib/              Data model, date math, travel-window rules, draft plan, saved store
src/data/             City catalog, sample fares and weather, the demo semester
supabase/migrations/  Postgres schema with row level security (not connected yet)
scripts/              Token, texture and icon build steps
e2e/                  End-to-end tests
```

## How travel windows work

A window is 2 to 5 free days. You can mark weekends by hand, or add your
classes and let the app find them: for each weekend it starts from Saturday and
Sunday and grows outward through days with no class (Friday first, then
Monday), stopping at five days, an exam or an excursion. Days inside a break
are always free. Windows never overlap, and one that lands on an exam is
flagged rather than silently removed. The rules live in `src/lib/windows.ts`
with tests beside them.
