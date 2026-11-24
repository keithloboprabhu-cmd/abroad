# Abroad!

Your whole semester abroad, on one living map.

A study-abroad planner built around an interactive clay globe: schedule, free
weekends, trips, budget and friends in one place.

## Status

Look-lock prototype. One screen with the clay globe and the split-flap
departure board, running on a seeded "Spring in London" semester. Fares and
temperatures are sample data. No backend yet.

What works today:

- Globe with crisp, layered land and country borders, momentum spin, pinch and wheel zoom, day and night
- Trips in four states: grey dots (idea), blue line (planned), airmail ribbon (booked), city sticker (done)
- A landmark sticker per city; see them all at `/stickers`
- Departure board with split-flap flips; tap a row to fly the globe there
- Step a trip from idea to done and watch the arc change and the sticker land
- Reduced-motion mode, keyboard control, and a phone layout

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
| `npm run tokens` | Regenerate `src/design/tokens.css` from `tokens.ts` |
| `npm run heightmap` | Re-bake the globe's land texture from Natural Earth data |

## Layout

```
src/design/      Design tokens (the only source of colors, radii, type, motion)
src/globe/       Globe: shaders, spin physics, arcs, pins, stickers
src/components/  Departure board, split-flap cells, logo, prototype screen
src/data/        Seeded demo semester
scripts/         Token and land-texture build steps
```
