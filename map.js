// Each map is a height field on 1 m cells, so walking, bullets and bot paths all read the same numbers.
// Every rect is also drawn as one box. Only half of each map is written down: the rest is that half turned
// round through the centre, which keeps the two sides fair.
// [x0, z0, x1, z1, height, look]
const DUST = [
  [0, 0, 72, 2, 9, 'edge'], [0, 2, 2, 54, 9, 'edge'],
  // Row of houses between the north lane and mid, with alleys at x 26-30 and 42-46.
  [12, 14, 26, 21, 7, 'house'], [46, 14, 60, 21, 6.2, 'house'],
  // Passage house in the middle of the row: walls with doorways, roofed below.
  [30, 14, 34, 15, 5.4, 'stone'], [38, 14, 42, 15, 5.4, 'stone'], [30, 20, 34, 21, 5.4, 'stone'], [38, 20, 42, 21, 5.4, 'stone'], [30, 15, 31, 20, 5.4, 'stone'], [41, 15, 42, 20, 5.4, 'stone'],
  // Spawn wall with three exits.
  [10, 19, 12, 25, 3.4, 'stone'], [10, 14, 12, 17, 3.4, 'stone'],
  // North lane balcony: steps, deck, parapet.
  ...[0, 1, 2, 3].map(i => [15 + i, 2, 16 + i, 6, 0.5 * (i + 1), 'tile']), [19, 2, 33, 6, 2.5, 'tile'], [22, 6, 26, 7, 3.5, 'stone'], [28, 6, 33, 7, 3.5, 'stone'],
  [33, 2, 34, 7, 3.5, 'stone'],
  // Half of the raised centre with steps on its west side.
  [30, 25, 31, 31, 0.5, 'tile'], [31, 25, 32, 31, 1, 'tile'], [32, 24, 36, 32, 1.5, 'tile'], [32, 24, 34, 25, 2.5, 'stone'], [35, 27, 36, 29, 4.6, 'stone'],
  // Cover.
  [16, 23, 18, 25, 1.2, 'crate'], [18, 23, 19, 24, 1.2, 'crate'], [16, 23, 17, 24, 2.4, 'crate'], [22, 30, 24, 32, 1.2, 'crate'], [25, 22, 27, 23, 1, 'bags'], [21, 27, 22, 28, 1, 'barrel'], [22, 27, 23, 28, 1, 'barrel'],
  [38, 9, 40, 11, 1.2, 'crate'], [40, 10, 41, 11, 1.2, 'crate'], [38, 9, 39, 10, 2.4, 'crate'], [47, 4, 53, 6.99, 2.6, 'container'], [56, 9, 58, 11, 1.2, 'crate'], [26, 10, 28, 11, 1, 'bags'], [44, 8, 45, 9, 1, 'barrel'],
  [18, 10, 19, 12, 1, 'bags'], [4, 12, 6, 14, 1.2, 'crate'], [4, 44, 5, 45, 1, 'barrel'], [5, 40, 7, 42, 1.2, 'crate'], [5, 40, 6, 41, 2.4, 'crate'],
  [27, 17, 28, 18, 1, 'barrel'], [33, 17, 34, 18, 1.2, 'crate'],
  [14, 26, 15, 27, 0.9, 'planter'], [21, 12, 22, 13, 0.9, 'planter'], [36, 7, 37, 8, 0.9, 'planter'],
];
// Solid things you can pass under: [x0, y0, z0, x1, y1, z1, look]
const DUST_ROOFS = [
  [31, 3.2, 14.98, 41, 3.6, 20.02, 'roof'], [34, 2.6, 14, 38, 5.4, 15, 'stone'], [34, 2.6, 20, 38, 5.4, 21, 'stone'],
  [26, 3.6, 15.5, 30, 5.6, 18.5, 'stone'], [10.2, 2.7, 17, 11.8, 3.4, 19, 'stone'], [10.2, 2.7, 25, 11.8, 3.4, 31, 'stone'],
];

const step = (x, z0, z1, n, d = 1, look = 'tile') => Array.from({ length: n }, (_, i) => [x + i * d, z0, x + i * d + 1, z1, 0.5 * (i + 1), look]);
// Container yard round a warehouse: short sight lines, everything close.
const DOCK = [
  [0, 0, 60, 2, 9, 'edge'], [0, 2, 2, 42, 9, 'edge'],
  [22, 14, 23, 19, 5, 'steel'], [22, 25, 23, 30, 5, 'steel'], [23, 14, 27, 15, 5, 'steel'], [31, 14, 37, 15, 5, 'steel'],
  [28, 20, 30, 22, 1.2, 'crate'], [30, 20, 31, 21, 2.4, 'crate'], [25, 17, 26, 18, 1.2, 'crate'], [33, 16, 34, 17, 1, 'barrel'], [24, 26, 26, 27, 1, 'bags'],
  [9, 8, 12, 15, 2.6, 'container'], [9, 27, 12, 33, 2.6, 'container'], [15, 18, 17, 20, 1.2, 'crate'], [15, 18, 16, 19, 2.4, 'crate'], [16, 25, 18, 26, 1, 'bags'],
  [16, 4, 22, 7, 5.2, 'container'], [15, 5, 16, 6, 1.2, 'crate'], [26, 7, 32, 10, 2.6, 'container'], [32, 8, 33, 9, 1.2, 'crate'], [37, 3, 40, 9, 2.6, 'container'], [43, 9, 45, 11, 1.2, 'crate'], [20, 10, 21, 11, 1, 'barrel'], [21, 10, 22, 11, 1, 'barrel'],
  [46, 5, 48, 6, 1, 'bags'], [5, 9, 6, 10, 1, 'barrel'], [15, 33, 21, 36, 2.6, 'container'], [14, 34, 15, 35, 1.2, 'crate'], [6, 34, 8, 36, 1.2, 'crate'],
];
const DOCK_ROOFS = [[22, 5, 14, 38, 5.3, 18, 'steel'], [22, 5, 20.5, 38, 5.3, 23.5, 'steel'], [27, 3.2, 14, 31, 5, 15, 'steel'], [22, 3.2, 19, 23, 5, 25, 'steel']];
// Brick fortress round a raised keep, with wall walks to snipe from.
const FORT = [
  [0, 0, 76, 2, 9, 'fort'], [0, 2, 2, 58, 9, 'fort'],
  [30, 22, 38, 38, 1.5, 'tile'], ...step(28, 27, 33, 2), [36, 28, 38, 32, 7, 'brick'], [30, 22, 31, 26, 3, 'brick'], [31, 22, 35, 23, 3, 'brick'], [30, 34, 31, 38, 3, 'brick'], [31, 37, 34, 38, 3, 'brick'], [33, 26, 34, 27, 2.7, 'crate'],
  ...step(8, 2, 5, 5), [13, 2, 30, 5, 3, 'tile'], [13, 5, 17, 6, 4, 'brick'], [19, 5, 23, 6, 4, 'brick'], [25, 5, 30, 6, 4, 'brick'], [30, 2, 31, 6, 4, 'brick'],
  [12, 12, 22, 19, 6.4, 'house'], [12, 41, 22, 48, 6, 'house'], [10, 21, 11, 27, 3.4, 'brick'], [10, 33, 11, 39, 3.4, 'brick'],
  [26, 12, 27, 18, 3.4, 'brick'], [27, 12, 33, 13, 3.4, 'brick'], [43, 14, 49, 15, 3.4, 'brick'], [44, 9, 45, 14, 3.4, 'brick'],
  [18, 24, 20, 26, 1.2, 'crate'], [18, 24, 19, 25, 2.4, 'crate'], [22, 31, 24, 32, 1, 'bags'], [16, 34, 17, 35, 1, 'barrel'], [25, 28, 26, 29, 0.9, 'planter'], [36, 8, 38, 10, 1.2, 'crate'], [37, 8, 38, 9, 2.4, 'crate'],
  [31, 17, 33, 18, 1, 'bags'], [38, 18, 39, 19, 0.9, 'planter'], [52, 7, 54, 9, 1.2, 'crate'], [58, 12, 60, 13, 1, 'bags'], [5, 12, 7, 14, 1.2, 'crate'], [4, 44, 5, 45, 1, 'barrel'], [5, 48, 7, 50, 1.2, 'crate'], [28, 46, 29, 47, 1, 'barrel'], [24, 50, 26, 51, 1, 'bags'], [16, 52, 18, 54, 1.2, 'crate'],
];
const FORT_ROOFS = [[10, 2.7, 27, 11, 3.6, 33, 'brick'], [23, 3.6, 14.5, 26, 5, 16.5, 'brick']];
// Snowed-in village: log cabins to run through, pines for cover.
const SNOW = [
  [0, 0, 64, 2, 9, 'edge'], [0, 2, 2, 50, 9, 'edge'],
  [15, 8, 16, 11, 3.4, 'log'], [15, 13, 16, 16, 3.4, 'log'], [25, 8, 26, 11, 3.4, 'log'], [25, 13, 26, 16, 3.4, 'log'], [16, 8, 25, 9, 3.4, 'log'], [16, 15, 19, 16, 3.4, 'log'], [21, 15, 25, 16, 3.4, 'log'], [22, 12, 23, 13, 1.2, 'crate'],
  [13, 33, 21, 40, 5, 'cabin'], [34, 6, 41, 12, 5, 'cabin'], [10, 19, 11, 24, 2.6, 'log'], [10, 28, 11, 33, 2.6, 'log'],
  [27, 22, 29, 24, 1.2, 'crate'], [27, 22, 28, 23, 2.4, 'crate'], [31, 23, 32, 27, 1.1, 'log'], [22, 26, 24, 27, 1, 'bags'], [18, 22, 19, 23, 5, 'pine'], [26, 30, 27, 31, 5, 'pine'], [36, 18, 37, 19, 5, 'pine'], [30, 14, 31, 15, 5, 'pine'],
  [30, 5, 31, 6, 1, 'barrel'], [29, 10, 31, 11, 1, 'bags'], [45, 10, 47, 11, 1, 'bags'], [50, 5, 52, 7, 1.2, 'crate'], [44, 15, 45, 16, 5, 'pine'], [8, 9, 9, 10, 5, 'pine'], [6, 40, 8, 42, 1.2, 'crate'], [24, 38, 26, 40, 1.2, 'crate'], [28, 44, 29, 45, 5, 'pine'], [12, 45, 14, 46, 1, 'bags'], [20, 44, 21, 45, 1, 'barrel'],
];
const SNOW_ROOFS = [[14.4, 3.2, 7.4, 26.6, 3.7, 16.6, 'snowroof']];

// sites: where the bomb can go when team 1 defends (the mirrored spots when team 0 does). Each is [x, z], 3 m across.
const HOUSES = ['#f2dcb8', '#e9c49a', '#f4e8d2', '#dcab86', '#e6d0b0', '#cfd4c4'];
export const MAPS = {
  dust: { name: 'Old Town', note: 'Three lanes, rooftops and alleys', W: 72, D: 56, half: DUST, roofs: DUST_ROOFS, spawn: [4, 20], sites: [[61, 6.5], [61, 49]],
    theme: { sky: 'day', sun: [-0.5, 0.78, 0.38], light: ['#ffe9c4', 3.6], ambient: ['#cfe0ff', '#c09a68', 0.9], env: 0.55, back: 0.75, fog: ['#d9cdb4', 45, 190], ground: ['sand', '#fff0d8'], path: ['paving', '#f3e3c8'], houses: HOUSES, walls: ['plaster', 'rough', 'rough', 'rough'], tree: 'palm', town: true } },
  dock: { name: 'Dockyard', note: 'Small and brutal, all corners', W: 60, D: 44, half: DOCK, roofs: DOCK_ROOFS, spawn: [4, 13.5], sites: [[53.5, 7], [53.5, 37.5]],
    theme: { sky: 'dusk', sun: [0.62, 0.42, 0.5], light: ['#ffb487', 2.3], ambient: ['#a9b8ea', '#6b6470', 1.7], env: 0.8, back: 0.55, fog: ['#8d8799', 40, 170], ground: ['asphalt', '#c9ccd6'], path: ['concrete', '#8f8d90'], houses: ['#9aa3ad', '#b3a79a', '#8792a0', '#a89c94'], walls: ['steel', 'concrete', 'concrete'], tree: 'none', lamps: true } },
  fort: { name: 'Citadel', note: 'Long sight lines from the walls', W: 76, D: 60, half: FORT, roofs: FORT_ROOFS, spawn: [4, 22], sites: [[65, 8.5], [65, 51.5]],
    theme: { sky: 'sunset', sun: [-0.7, 0.46, -0.42], light: ['#ffc288', 3.7], ambient: ['#c9c6ee', '#a87a5c', 1.15], env: 0.7, back: 0.9, fog: ['#dcb594', 50, 200], ground: ['sand', '#f3d3b0'], path: ['paving', '#e8cdb2'], houses: ['#d9a77c', '#c98f6a', '#e3bd94', '#b98468'], walls: ['rough'], tree: 'palm' } },
  snow: { name: 'Frostline', note: 'Cabins, pines and white-out', W: 64, D: 52, half: SNOW, roofs: SNOW_ROOFS, spawn: [4, 17.5], sites: [[55.5, 9], [55, 44]],
    theme: { sky: 'snow', sun: [0.4, 0.6, -0.62], light: ['#fff1de', 2.6], ambient: ['#dbe8ff', '#a9b4c6', 1.25], env: 0.6, back: 0.85, fog: ['#dfe7f0', 30, 130], ground: ['snow', '#f4f8ff'], path: ['snow', '#dfe7f2'], houses: ['#8d5f45', '#6f7f8c', '#a34f3f', '#c9b896'], walls: ['planks', 'rough', 'planks'], tree: 'pine', white: true } },
};

// The map in play. Importers see these change when useMap runs.
export let MAP, W, D, RECTS, ROOFS, heights, SPAWNS, SITES;
export function useMap(id) {
  const M = MAPS[id]; MAP = id; W = M.W; D = M.D;
  const flip = ([a, b, c, d, ...r]) => [W - c, D - d, W - a, D - b, ...r], twice = (list, turn) => { const seen = new Set(); return list.flatMap(r => [r, turn(r)]).filter(r => !seen.has(r.join()) && seen.add(r.join())); };
  RECTS = twice(M.half, flip); ROOFS = twice(M.roofs, ([a, y0, b, c, y1, d, k]) => [W - c, y0, D - d, W - a, y1, D - b, k]);
  heights = new Float32Array(W * D); for (const [x0, z0, x1, z1, h] of RECTS) for (let z = Math.floor(z0); z < z1; z++) for (let x = Math.floor(x0); x < x1; x++) heights[z * W + x] = Math.max(heights[z * W + x], h);
  SPAWNS = [0, 1].map(t => Array.from({ length: 10 }, (_, i) => { const x = M.spawn[0] + (i % 2) * 3, z = M.spawn[1] + i * 1.7; return t ? { x: W - x, z: D - z, yaw: Math.PI / 2 } : { x, z, yaw: -Math.PI / 2 }; }));
  SITES = [M.sites.map(([x, z]) => [W - x, D - z]), M.sites];
}
export const heightAt = (x, z) => (x < 0 || z < 0 || x >= W || z >= D ? 99 : heights[Math.floor(z) * W + Math.floor(x)]);
useMap('dust');
