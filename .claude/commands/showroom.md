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
4. Update `README.md` → section **Showroom**: a mosaic, one `<table>` per phase, **3 scenes per row**.
   Add the scene at the end of its phase, in roadmap order, as one cell (start a new `<tr>` after 3 cells):
   ```html
       <td align="center" valign="top" width="33%">
         <img src="showroom/<id>.gif" alt="<Title>" width="100%" /><br />
         <b><Title></b><br />
         <sub><blurb></sub>
       </td>
   ```
   Add the same one-line `blurb` to the scene's entry in `scenes/index.js` (the gallery shows it).
   Update the phase's `next: …` line (or remove it when the phase is complete) and make sure no
   stale `next: …` line is left in another phase. Remove the scene from "Coming next".
5. In `CLAUDE.md`, tick the scene `[x]` in the roadmap. If it was the last scene of a phase,
   say so and announce the next phase.
6. Update the "Current state" table and date in `docs/OVERVIEW.md` **and** `docs/OVERVIEW.fr.md`.
7. Commit everything with: `scene: <id> — <one line description>`.
