---
description: Review a scene against the project rules (perf, contract, art direction)
argument-hint: <scene-id>
---

Review the scene `$ARGUMENTS` against `CLAUDE.md` without changing anything yet:

- `npm run perf -- $ARGUMENTS` and `npm run shot -- $ARGUMENTS --t 2`, then `--t 6`; read both PNGs.
- Contract: exports, no `Math.random()`, no drawing in `update`, no canvas access, aspect handled.
- Hot loops: allocations per cell/frame, uncached `grid.glyph()` calls, string building.
- Art direction: light sources, palette, contrast, depth cues, motion quality.
- One-line "idea" comments above each function.
- Docs: `docs/OVERVIEW.md` and `docs/OVERVIEW.fr.md` reflect the current state and match each other.

Give me a short list of issues ranked by impact, each with the fix you propose. Wait for my go.
