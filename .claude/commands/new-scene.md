---
description: Start the next scene of the roadmap (or the one named in the arguments)
argument-hint: [scene-id] [extra art direction]
---

Create a new scene for ascii-motion.

Requested: $ARGUMENTS

1. Read `CLAUDE.md` (roadmap, rules) and the section of `docs/TECHNIQUES.md` for the scene's phase.
2. If no scene id was given, take the first `[ ]` scene of the roadmap. If the requested scene
   belongs to a later phase than the current one, apply the gate rule: tell me which scenes come
   first and wait for my answer.
3. Write a short plan (3–6 bullets: layers, motion, palette, techniques, engine changes if any).
4. Copy `scenes/_template.js` to `scenes/<id>.js`, register it in `scenes/index.js`,
   mark it `[~]` in the roadmap. If you change the engine or tools, update
   `docs/OVERVIEW.md` and `docs/OVERVIEW.fr.md` accordingly.
5. Build it, then run the mandatory visual check loop (`npm run shot -- <id>`, read the PNG,
   iterate) and `npm run perf -- <id>`.
6. When it looks right, show me the screenshot path and summarise what you did. Do not record
   the GIF or commit until I say it is good — then use `/showroom <id>`.
