# ASCII Motion — Vue d'ensemble du projet

> 🇬🇧 English version: [OVERVIEW.md](OVERVIEW.md) — les deux fichiers doivent rester synchronisés.

## De quoi il s'agit

**ASCII Motion** affiche des **scènes animées en art ASCII**, caractère par caractère, dans un
`<canvas>` : chaque glyphe a sa propre couleur, les scènes ont des sources de lumière colorées,
et une passe de *bloom* fait rayonner les cellules lumineuses. Le projet grandit **de la 2D vers
la vraie 3D, une phase à la fois**, jusqu'à des scènes ambitieuses comme `treehouse`, `whales`
et `turntable`.

## Stack

- JavaScript pur (modules ES), sans framework, sans bundler, sans dépendance à l'exécution.
- Dépendances de développement uniquement : `playwright` (captures / perf) et `gifenc` (export GIF).
- Se lance en ouvrant `view.html?scene=<id>` via le serveur statique (`npm run dev`).

## Fonctionnement

```
scene.update(t, dt)  →  scene.render(grid)  →  grid.render()
  fait bouger            écrit les cellules      atlas de glyphes → pixels → bloom
```

- **La luminosité choisit le caractère** (une *ramp* comme ` .:-=+*#%@`), **la lumière choisit la couleur**.
- Chaque caractère est dessiné une seule fois dans un **atlas de glyphes** ; à chaque image, on
  copie seulement des masques dans un buffer de pixels, puis on ajoute un bloom peu coûteux.
- L'aléatoire et le bruit sont **seedés** (graine fixe) : captures et GIF sont reproductibles.

## Moteur (`engine/`)

| Fichier | Rôle |
|---|---|
| `grid.js` | `AsciiGrid` : tableaux typés (glyphe, R, G, B, profondeur), atlas de glyphes, bloom |
| `loop.js` | `createRunner()` : dimensionnement (en direct, la taille des cellules s’adapte à l’écran, redimensionnement temporisé), temps, update/render, mode capture, stats |
| `shading.js` | ramps (`RAMPS`, `compileRamp`, `rampGlyph`), `shade`, palettes, `hex()` |
| `noise.js` | `rng` seedé, `hash2`, `createNoise` → `n1/n2/n3/fbm2` |
| `math.js` | `clamp/mix/smoothstep`, `hang()` (courbe qui pend), `line()`, `slopeChar()` |
| `math3d.js` | vecteurs, `camera()` (`project`, `projectTo` sans allocation, `ray`), SDF, `raymarch()`, `sdfNormal()`, `softShadow()` (phase 3) |
| `raster.js` | `rasterTriangle()` : triangles dessinés en espace cellule avec poids barycentriques et élimination des faces arrière ; `meshNormals()` (phase 3) |
| `moon.js` | `createMoon()` précalcule une lune une seule fois (phase, terminateur adouci, mers, lumière cendrée, halo) ; `drawMoon()` la recopie dans la grille à chaque image. Partagé par toutes les scènes de nuit |
| `codepanel.js` | panneau façon éditeur affichant le code source de la scène (`code=1`) |

## Scènes (`scenes/`)

Un fichier par scène, `scenes/<id>.js`, qui exporte `id, title, phase, options, init, update, render`,
enregistré dans `scenes/index.js` dans l'ordre du roadmap avec un `blurb` d'une ligne (affiché dans
la galerie et le showroom du README). Règles : jamais de `Math.random()`
(utiliser `rand` / `noise` seedés), aucun dessin dans `update`, aucun accès au canvas, distances
horizontales multipliées par `grid.aspect`, aucune allocation dans les boucles critiques, un
commentaire d'une ligne expliquant l'idée au-dessus de chaque fonction.
Point de départ : `scenes/_template.js`.

## Outils

| Commande | Résultat |
|---|---|
| `npm run dev` | serveur statique sur http://localhost:5173 (galerie classée par phase + viewer) |
| `npm run shot -- <id> [--t 3]` | une image → `out/shots/<id>.png`, ms/image, erreurs console |
| `npm run gif -- <id> [--seconds 4 --fps 20 --scale 1]` | GIF déterministe → `showroom/<id>.gif` |
| `npm run perf [-- <id>]` | coût CPU par image à 200×120 cellules (budget : **≤ 8 ms**) |

Touches du viewer : `espace` pause · `g` glow · `c` panneau de code · `r` redémarrer · `s` PNG · `f` plein écran · `←` `→` scène précédente / suivante.
Le viewer fonctionne aussi sur téléphone : un bouton à l’écran pour chaque touche, glisser à gauche / droite pour
changer de scène, toucher pour afficher ou masquer les commandes (elles s’effacent après 3 s). Sur grand écran, le
panneau de code se place à côté de la scène.

Auto-hébergement : `docker compose up -d --build` sert le site avec nginx sur le **port TCP 3002**
(`HOST_PORT` pour le changer, `/healthz` pour le contrôle de santé). L'image ne contient que les
fichiers statiques (`index.html`, `view.html`, `styles.css`, `engine/`, `scenes/`, `showroom/`) ; voir
`Dockerfile`, `docker-compose.yml` et `docker/nginx.conf`.

## Travailler avec Claude Code

- `CLAUDE.md` fait foi : règles, budget de performance, direction artistique, roadmap.
- Commandes : `/new-scene [id]` (plan + construction + boucle de vérification visuelle),
  `/check <id>` (revue selon les règles), `/showroom <id>` (GIF, README, roadmap coché, commit).
- Après chaque changement visuel : `npm run shot`, regarder le PNG, itérer.
- Règle de passage : une phase ne commence que quand toutes les scènes de la précédente sont finies.

## État actuel

_Dernière mise à jour : 2026-12-08_

| Phase | Fait | À venir |
|---|---|---|
| 0 · Moteur | ✅ grille, atlas, bloom, runner, bruit, outils, galerie, panneau de code | — |
| 1 · 2D | ✅ `fireflies`, `matrix-rain`, `campfire`, `aurora`, `string-lights`, `fireworks`, `lightning-storm`, `lava-lamp`, `koi-pond` | — |
| 2 · 2.5D | ✅ `night-forest`, `underwater`, `treehouse` ★, `night-train`, `neon-city`, `lighthouse`, `lantern-festival`, `volcano`, `desert-caravan` | — |
| 3 · 3D | ✅ `shaded-sphere`, `mesh`, `whales` ★, `sdf-room`, `turntable` ★, `disco-ball` | `terrain-flyover`, `black-hole`, `cancer` |

Version du moteur : **0.4.0** (voir le changelog dans `CLAUDE.md`).
