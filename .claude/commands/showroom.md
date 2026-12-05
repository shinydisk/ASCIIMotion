---
description: Record a scene's GIF, add it to the README showroom, tick the roadmap and commit
argument-hint: <scene-id> [gif options, e.g. --seconds 6 --scale 1.5]
---

Finalise the scene: $ARGUMENTS

1. `npm run perf -- <id>` must be OK and `npm run shot -- <id>` must show no console errors.
2. `npm run gif -- <id> [options]`. If the file is over ~8 MB, retry with `--scale 1.5`,
   fewer `--seconds` or a lower `--fps` (min 15).
3. Extract and look at one frame of the GIF to make sure it recorded correctly
   (or re-run `npm run shot -- <id> --t <start+2>` and compare).
4. Update `README.md` → section **Showroom**: add the scene in the table of its phase,
   keeping the existing layout (GIF cell + title + one-line description). Remove the scene
   from the "Coming next" list if it is there. Then check **every** phase table: remove any
   `next: …` placeholder cell that is now stale (e.g. left in a finished phase). When a
   finished phase has an odd number of scenes, centre the last one with `colspan="2"`.
5. In `CLAUDE.md`, tick the scene `[x]` in the roadmap. If it was the last scene of a phase,
   say so and announce the next phase.
6. Update the "Current state" table and date in `docs/OVERVIEW.md` **and** `docs/OVERVIEW.fr.md`.
7. Commit everything with: `scene: <id> — <one line description>`.
