// The map is a height field on 1 m cells, so walking, bullets and bot paths all read the same numbers.
// Every rect is also drawn as one box. Each entry is mirrored through the centre, which keeps the two sides fair.
export const W = 72, D = 56;
// [x0, z0, x1, z1, height, look]
const HALF = [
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
const HALF_ROOFS = [
  [31, 3.2, 14.98, 41, 3.6, 20.02, 'roof'], [34, 2.6, 14, 38, 5.4, 15, 'stone'], [34, 2.6, 20, 38, 5.4, 21, 'stone'],
  [26, 3.6, 15.5, 30, 5.6, 18.5, 'stone'], [10.2, 2.7, 17, 11.8, 3.4, 19, 'stone'], [10.2, 2.7, 25, 11.8, 3.4, 31, 'stone'],
];
const flip = ([a, b, c, d, ...r]) => [W - c, D - d, W - a, D - b, ...r];
export const RECTS = HALF.flatMap(r => [r, flip(r)]);
export const ROOFS = HALF_ROOFS.flatMap(([a, y0, b, c, y1, d, k]) => [[a, y0, b, c, y1, d, k], [W - c, y0, D - d, W - a, y1, D - b, k]]);
export const heights = new Float32Array(W * D);
for (const [x0, z0, x1, z1, h] of RECTS) for (let z = Math.floor(z0); z < z1; z++) for (let x = Math.floor(x0); x < x1; x++) heights[z * W + x] = Math.max(heights[z * W + x], h);
export const heightAt = (x, z) => (x < 0 || z < 0 || x >= W || z >= D ? 99 : heights[Math.floor(z) * W + Math.floor(x)]);
export const SPAWNS = [0, 1].map(t => Array.from({ length: 10 }, (_, i) => { const x = 4 + (i % 2) * 3, z = 20 + i * 1.7; return t ? { x: W - x, z: D - z, yaw: Math.PI / 2 } : { x, z, yaw: -Math.PI / 2 }; }));
