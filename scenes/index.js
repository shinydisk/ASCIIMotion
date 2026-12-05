// scenes/index.js
// The scene registry. One entry per scene; the gallery and the tools read this list.
// Add new scenes here (keep the order = roadmap order).

export const SCENES = [
  { id: 'fireflies', title: 'Fireflies', phase: 1, file: './fireflies.js' },
  // Phase 1 — 2D
  // { id: 'matrix-rain', title: 'Matrix Rain', phase: 1, file: './matrix-rain.js' },
  // { id: 'campfire', title: 'Campfire', phase: 1, file: './campfire.js' },
  // { id: 'aurora', title: 'Aurora', phase: 1, file: './aurora.js' },
  // { id: 'string-lights', title: 'String Lights', phase: 1, file: './string-lights.js' },
  // Phase 2 — 2.5D
  // { id: 'night-forest', title: 'Night Forest', phase: 2, file: './night-forest.js' },
  // { id: 'underwater', title: 'Underwater Light', phase: 2, file: './underwater.js' },
  // { id: 'treehouse', title: 'Treehouse', phase: 2, file: './treehouse.js' },
  // Phase 3 — 3D
  // { id: 'shaded-sphere', title: 'Shaded Sphere', phase: 3, file: './shaded-sphere.js' },
  // { id: 'whales', title: 'Whales', phase: 3, file: './whales.js' },
  // { id: 'gramophone', title: 'Gramophone', phase: 3, file: './gramophone.js' },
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
