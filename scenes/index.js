// scenes/index.js
// The scene registry. One entry per scene; the gallery and the tools read this list.
// Add new scenes here (keep the order = roadmap order).
// `blurb` is the one-line description shown in the gallery and the README showroom.

export const SCENES = [
  // Phase 1 — 2D
  { id: 'fireflies', title: 'Fireflies', phase: 1, file: './fireflies.js',
    blurb: 'Moonlit meadow — swaying grass lit by wandering fireflies.' },
  { id: 'matrix-rain', title: 'Matrix Rain', phase: 1, file: './matrix-rain.js',
    blurb: 'Glyph streams at three depths — bright heads, living green trails.' },
  { id: 'campfire', title: 'Campfire', phase: 1, file: './campfire.js',
    blurb: 'Heat-buffer flames, rising embers and a flickering pool of warm light.' },
  { id: 'aurora', title: 'Aurora', phase: 1, file: './aurora.js',
    blurb: 'Drifting curtains of light over mountains, mirrored in a still lake.' },
  { id: 'string-lights', title: 'String Lights', phase: 1, file: './string-lights.js',
    blurb: 'Flickering bulbs on swaying wires, warm pools of light on the lawn.' },
  { id: 'fireworks', title: 'Fireworks', phase: 1, file: './fireworks.js',
    blurb: 'Shells bursting over a sleeping city — falling trails, lit smoke, a river full of reflections.' },
  { id: 'lightning-storm', title: 'Lightning Storm', phase: 1, file: './lightning-storm.js',
    blurb: 'A storm over the plain: branching bolts lighting the clouds from inside, rain sheets sweeping past a lone farmhouse.' },
  { id: 'lava-lamp', title: 'Lava Lamp', phase: 1, file: './lava-lamp.js',
    blurb: 'A lava lamp on a desk at night: wax blobs melting together and tearing apart, the glow tinting the wall and the varnish.' },
  { id: 'koi-pond', title: 'Koi Pond', phase: 1, file: './koi-pond.js',
    blurb: 'A koi pond from above at night: fish trailing V-shaped wakes through a simulated ripple field, lanterns bobbing among lily pads.' },
  // Phase 2 — 2.5D
  { id: 'night-forest', title: 'Night Forest', phase: 2, file: './night-forest.js',
    blurb: 'Five parallax layers of pines, fog banks and fireflies sorted by a depth buffer.' },
  { id: 'underwater', title: 'Underwater Light', phase: 2, file: './underwater.js',
    blurb: 'Slanted god rays, a rippling surface, caustics, seaweed and a passing school of fish.' },
  { id: 'treehouse', title: 'Treehouse', phase: 2, file: './treehouse.js',
    blurb: 'A cherry tree in bloom with a lit cabin, a ladder, string lights and falling petals.' },
  { id: 'night-train', title: 'Night Train', phase: 2, file: './night-train.js',
    blurb: 'The window of a night train: hills, sleeping villages and telegraph poles sliding past at their own speeds.' },
  { id: 'neon-city', title: 'Neon City', phase: 2, file: './neon-city.js',
    blurb: 'A rainy street at night: buzzing neon, umbrellas under the street lamps, a car hissing past, all mirrored on the wet asphalt.' },
  { id: 'lighthouse', title: 'Lighthouse', phase: 2, file: './lighthouse.js',
    blurb: 'A lighthouse on a cliff: two beams sweeping through the fog, the moon glittering on the sea, waves bursting on the rocks.' },
  { id: 'lantern-festival', title: 'Lantern Festival', phase: 2, file: './lantern-festival.js',
    blurb: 'Hundreds of sky lanterns rising at every depth over a mountain lake and a pagoda, mirrored in long warm streaks.' },
  { id: 'volcano', title: 'Volcano', phase: 2, file: './volcano.js',
    blurb: 'A night eruption above a sleeping village: an ash column lit from below, lava bombs, rivers of lava pulsing down the cone.' },
  { id: 'desert-caravan', title: 'Desert Caravan', phase: 2, file: './desert-caravan.js',
    blurb: 'A caravan crossing the dunes under a huge rising moon, sand streaming off the crests, a camp fire burning below.' },
  // Phase 3 — 3D
  { id: 'shaded-sphere', title: 'Shaded Sphere', phase: 3, file: './shaded-sphere.js',
    blurb: 'A pinhole camera, per-cell normals, a warm orbiting lamp, specular and a soft shadow.' },
  { id: 'mesh', title: 'Mesh', phase: 3, file: './mesh.js',
    blurb: 'A torus knot rasterised triangle by triangle, breathing between flat and smooth shading.' },
  { id: 'whales', title: 'Whales', phase: 3, file: './whales.js',
    blurb: 'Procedural humpbacks in deep blue: a mother and her calf, long pale fins, glowing grooves and trails.' },
  { id: 'sdf-room', title: 'SDF Room', phase: 3, file: './sdf-room.js',
    blurb: 'A raymarched room: a swinging bulb, soft shadows, ambient occlusion and moonlight through the window.' },
  { id: 'turntable', title: 'Turntable', phase: 3, file: './turntable.js',
    blurb: 'A raymarched turntable whose record is engraved with its own source code, a disco ball spinning far away.' },
  { id: 'disco-ball', title: 'Disco Ball', phase: 3, file: './disco-ball.js',
    blurb: 'A mirror ball alone in the dark, every tile a tiny mirror flashing pink and white.' },
];

export function findScene(id) {
  return SCENES.find((s) => s.id === id);
}

export async function loadScene(id) {
  const entry = findScene(id);
  if (!entry) throw new Error(`Unknown scene "${id}". Registered: ${SCENES.map((s) => s.id).join(', ')}`);
  const mod = await import(entry.file);
  return { entry, scene: mod.default, url: new URL(entry.file, import.meta.url).href };
}
