// Draws the town: every box comes straight from map.js, dressed with textures, windows, doors and props.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MAP, MAPS, W, D, RECTS, ROOFS, SITES, heightAt } from './map.js';
import { painted, merge, rounded } from './bake.js';

export const SUN = new THREE.Vector3(0, 1, 0);
const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const col = h => new THREE.Color(h), M4 = () => new THREE.Matrix4();
// look -> texture id, metres per tile, brightness
const SKIN = { sand: ['Ground088', 4], paving: ['PavingStones150', 3], snow: ['Snow006', 5], asphalt: ['Asphalt025C', 4, [1.5, 1.5, 1.6]], concrete: ['Concrete034', 4, [0.8, 0.8, 0.8]], plaster: ['PaintedPlaster016', 3.4], rough: ['PaintedPlaster015', 4], stone: ['Bricks106A', 2.6, [1.05, 1.12, 1.25]], brick: ['Bricks097', 2.4, [1.25, 1.2, 1.15]], tile: ['Tiles139', 2], planks: ['Planks023A', 1.6, [2.6, 2.4, 2.2]], steel: ['CorrugatedSteel007B', 2.4] };
const TRIM = ['#2f7f86', '#8a4b2c', '#3a6a9c', '#6b7a45', '#a8542f'], BOXES = ['#3f7f8a', '#b5553a', '#4f7a4a', '#c08a35', '#5a6a8a'], FLAT = new Set(['sand', 'paving', 'snow', 'asphalt', 'concrete']);

// Loads what every map shares; build() then draws whichever map useMap picked, replacing the last one.
export async function createWorld(scene, renderer, progress = () => {}) {
  const tl = new THREE.TextureLoader(), gl = new GLTFLoader(), aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy()), skins = {}, skies = {};
  const tex = (id, k, srgb) => tl.loadAsync(`assets/tex/${id}_${k}.jpg`).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; });
  const skinMat = k => skins[k] ||= Promise.all(SKIN[k] ? [tex(SKIN[k][0], 'Color', true), tex(SKIN[k][0], 'NormalGL')] : [null, null]).then(([map, normalMap]) => new THREE.MeshStandardMaterial({ vertexColors: true, color: new THREE.Color(...(SKIN[k]?.[2] || [1, 1, 1])), roughness: k === 'steel' ? 0.55 : 0.92, metalness: k === 'steel' ? 0.3 : 0, map, normalMap }));
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.6, 2.4, 2) }), pm = new THREE.PMREMGenerator(renderer);
  const skyOf = n => skies[n] ||= new HDRLoader().loadAsync(`assets/sky/${n}.hdr`).then(t => { // remember which way its sun is, so shadows can agree with the picture
    const { data, width, height } = t.image; let top = -1, at = 0; for (let i = 0; i < width * height; i++) { const v = data[i * 4] + data[i * 4 + 1]; if (v > top) { top = v; at = i % width; } } t.mapping = THREE.EquirectangularReflectionMapping; return { t, env: pm.fromEquirectangular(t).texture, turn: (at / width - 0.5) * 2 * Math.PI }; });
  const model = u => gl.loadAsync('assets/props/' + u).then(g => (progress(), g.scene)), P = n => model(`${n}/${n}.gltf`);
  const [palm, sack, barrel, box, pot, ammo, crateProp] = await Promise.all([model('palm.glb'), model('sack.glb'), P('barrel_03'), P('utility_box_01'), P('planter_pot_clay'), P('ammo_box'), P('wooden_crate_02')]);
  palm.traverse(o => { if (o.isMesh) o.geometry = rounded(o.geometry, 60); });
  sack.traverse(o => o.isMesh && Object.assign(o.material, { metalness: 0, roughness: 1 }).color.set('#b39a6c'));
  const sun = new THREE.DirectionalLight(), sky = new THREE.HemisphereLight(); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; scene.add(sun, sun.target, sky); renderer.shadowMap.autoUpdate = false;
  const letters = ['A', 'B'].map(l => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.strokeStyle = x.fillStyle = '#fff'; x.lineWidth = 7; x.setLineDash([26, 14]); x.beginPath(); x.arc(128, 128, 120, 0, 7); x.stroke(); x.font = '700 150px Rajdhani,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(l, 128, 138); return new THREE.Mesh(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.85, color: '#ffb02e', depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); }); for (const l of letters) { l.visible = false; scene.add(l); }
  let group = null, ticket = 0;

  async function build() {
    const mine = ++ticket, T = MAPS[MAP].theme, HOUSE = T.houses, next = new THREE.Group(), { t: skyTex, env, turn } = await skyOf(T.sky); if (mine !== ticket) return;
  // Split into 18 m tiles, so whatever is behind the camera is never drawn.
  const tile = (x, z) => Math.floor(x / 18) + ',' + Math.floor(z / 18), parts = {}, add = (skin, g) => { g.computeBoundingBox(); const b = g.boundingBox; (parts[skin + '|' + tile((b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2)] ||= []).push(g); };
  // A box whose texture is laid out in metres, so bricks are the same size on every wall.
  const block = (skin, x0, y0, z0, x1, y1, z1, tint = '#ffffff') => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, s = 1 / SKIN[skin][1];
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)); uv.setXY(i, (ax > 0.5 ? z * Math.sign(n.getX(i)) * -1 : x) * s, (ay > 0.5 ? z : y) * s); }
    add(skin, painted(g, col(tint), ['position', 'normal', 'uv']));
  };
  const plain = (g, c) => add('plain', painted(g, col(c))), slab = (x0, y0, z0, x1, y1, z1, c) => plain(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), c);
  const put = []; const place = (src, x, y, z, sx, sy = sx, sz = sx, ry = 0) => put.push([src, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sz))]);

  // Ground, with a paved strip through the middle.
  { const z0 = D / 2 - 7, z1 = D / 2 + 7, E = 60; for (const [a, b, c, d, k] of [[-E, -E, W + E, z0, T.ground], [-E, z1, W + E, D + E, T.ground], [-E, z0, 12, z1, T.ground], [W - 12, z0, W + E, z1, T.ground], [12, z0, W - 12, z1, T.path]]) block(k[0], a, -1, b, c, 0, d, k[1]); }

  // Something that sticks out of a wall face: (u along the wall, y up, out from it).
  const onWall = (x, z, nx, nz) => (skin, u0, y0, u1, y1, out0, out1, c) => { const p = nx ? [x + nx * out0, y0, z + u0, x + nx * out1, y1, z + u1] : [x + u0, y0, z + nz * out0, x + u1, y1, z + nz * out1], [a, b, d, e, f, g] = p, q = [Math.min(a, e), b, Math.min(d, g), Math.max(a, e), f, Math.max(d, g)]; skin === 'plain' ? slab(...q, c) : block(skin, ...q, c); };
  const wall = (x0, z0, x1, z1, nx, nz, top, seed, trim) => {  // one face, from corner to corner, dressed with openings
    const len = nx ? z1 - z0 : x1 - x0, n = Math.floor(len / 3.4); for (let i = 0; i < n; i++) {
      const u = (i + 0.5) * len / n, x = nx ? x0 : x0 + u, z = nx ? z0 + u : z0, w = onWall(x, z, nx, nz), out = heightAt(x + nx * 0.5, z + nz * 0.5), r = hash(seed + i, 7), c = trim;
      if (out === 0 && r < 0.4 && top > 3) {  // door
        w('stone', -0.85, 0, 0.85, 2.75, 0, 0.1, '#e8d8bc'); w('planks', -0.6, 0, 0.6, 2.4, 0, 0.14, c); w('plain', 0.4, 1.05, 0.48, 1.2, 0.14, 0.2, '#2a2420');
        if (r < 0.24) { const g = new THREE.BoxGeometry(2.6, 0.05, 1.5).rotateX(0.35).translate(0, 3.1, 0.68).rotateY(Math.atan2(nx, nz)).translate(x, 0, z); plain(g, r < 0.12 ? '#b8452e' : '#2f7f86'); }
      } else for (const y of [1.15, 4.3]) if (y + 1.7 < top && out < y && hash(seed + i, y) < 0.85) {
        w('plain', -0.62, y - 0.02, 0.62, y + 1.5, 0, 0.05, '#e9dcc2'); w('plain', -0.5, y + 0.08, 0.5, y + 1.38, 0, 0.065, '#1c2226'); w('plain', -0.72, y - 0.12, 0.72, y, 0, 0.16, '#d9c7a4');
        if (hash(seed, i + y) < 0.65) { w('planks', -1.12, y + 0.02, -0.58, y + 1.45, 0.02, 0.09, c); w('planks', 0.58, y + 0.02, 1.12, y + 1.45, 0.02, 0.09, c); } else for (let k = -2; k < 3; k++) w('plain', k * 0.2 - 0.015, y + 0.08, k * 0.2 + 0.015, y + 1.38, 0.09, 0.12, '#30302e');
      }
    }
  };
  const seen = new Set();
  RECTS.forEach(([x0, z0, x1, z1, h, look], id) => {
    const t = HOUSE[Math.floor(hash(id, 3) * HOUSE.length)], trim = TRIM[Math.floor(hash(id, 5) * TRIM.length)];
    if (look === 'fort') { block('brick', x0, 0, z0, x1, h - 2, z1, '#e2b48c'); const along = x1 - x0 > z1 - z0, L = along ? x1 - x0 : z1 - z0; for (let a = 0.5; a < L - 1; a += 2) if (along) block('brick', x0 + a, h - 2, z0, x0 + a + 1.1, h - 1.1, z1, '#d9a87f'); else block('brick', x0, h - 2, z0 + a, x1, h - 1.1, z0 + a + 1.1, '#d9a87f'); for (let a = 9; a < L - 4; a += 13) { const q = along ? [x0 + a, z0 - 0.4, x0 + a + 3, z1 + 0.35] : [x0 - 0.4, z0 + a, x1 + 0.35, z0 + a + 3]; block('brick', q[0], 0, q[1], q[2], h + 0.6, q[3], '#d6a37a'); } }
    else if (look === 'edge') {  // the outer wall reads as a street of separate buildings
      const along = x1 - x0 > z1 - z0, L = along ? x1 - x0 : z1 - z0; for (let a = 0, i = 0; a < L - 0.1; i++) { const b = Math.min(L, a + 7 + Math.floor(hash(id, i) * 4)), e = L - b < 5 ? L : b, top = 5.6 + hash(i, id) * 4.6, c = HOUSE[Math.floor(hash(id + 1, i) * HOUSE.length)], q = along ? [x0 + a, z0, x0 + e, z1] : [x0, z0 + a, x1, z0 + e], s = T.walls[Math.floor(hash(i, id + 9) * T.walls.length)];
        block(s, q[0], 0, q[1], q[2], top, q[3], c); slab(q[0] - 0.12, top - 0.25, q[1] - 0.12, q[2] + 0.12, top + (T.white ? 0.22 : 0.12), q[3] + 0.12, T.white ? '#f4f8ff' : T.lamps ? '#6d747d' : '#cdb590'); block('stone', q[0] - 0.05, 0, q[1] - 0.05, q[2] + 0.05, 0.55, q[3] + 0.05, '#d9c09a');
        const C = TRIM[Math.floor(hash(id + 4, i) * TRIM.length)]; if (along) wall(q[0], z0 === 0 ? z1 : z0, q[2], 0, 0, z0 === 0 ? 1 : -1, top, id * 9 + i, C); else wall(x0 === 0 ? x1 : x0, q[1], 0, q[3], x0 === 0 ? 1 : -1, 0, top, id * 9 + i, C); a = e; }
    } else if (look === 'house') {
      block(T.town && hash(id) < 0.3 ? 'plaster' : 'rough', x0, 0, z0, x1, h, z1, t); slab(x0 - 0.14, h - 0.28, z0 - 0.14, x1 + 0.14, h + 0.16, z1 + 0.14, '#cdb590'); block('stone', x0 - 0.05, 0, z0 - 0.05, x1 + 0.05, 0.6, z1 + 0.05, '#d9c09a'); slab(x0 - 0.05, 3.5, z0 - 0.05, x1 + 0.05, 3.64, z1 + 0.05, '#cdb590');
      wall(x0, z0, x1, 0, 0, -1, h, id * 5, trim); wall(x0, z1, x1, 0, 0, 1, h, id * 5 + 20, trim); wall(x0, z0, 0, z1, -1, 0, h, id * 5 + 40, trim); wall(x1, z0, 0, z1, 1, 0, h, id * 5 + 60, trim);
      place(box, (x0 + x1) / 2, h + 0.1, (z0 + z1) / 2, 1.2);
    } else if (look === 'crate') {
      for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) for (let y = 0; y < h - 0.1; y += 1.2) { const k = [x, y, z].join(); if (seen.has(k)) continue; seen.add(k); const c = ['#c79a63', '#b58a58', '#d2ab78'][Math.floor(hash(x + y, z) * 3)], d = '#8f673d';
        block('planks', x + 0.05, y + 0.02, z + 0.05, x + 0.95, y + 1.17, z + 0.95, c); const F = 0.1; for (const a of [0.01, 0.99 - F]) for (const b of [0.01, 0.99 - F]) { block('planks', x + a, y, z + b, x + a + F, y + 1.2, z + b + F, d); const g = y + (b < 0.5 ? 0 : 1.2 - F); block('planks', x + 0.01, g, z + a, x + 0.99, g + F, z + a + F, d); block('planks', x + a, g, z + 0.01, x + a + F, g + F, z + 0.99, d); } }
    } else if (look === 'container') { for (let y = 0, i = 0; y < h - 0.1; y += 2.6, i++) { const c = BOXES[(id + i * 2) % BOXES.length], t = y + 2.6; block('steel', x0 + 0.03, y + 0.12, z0 + 0.03, x1 - 0.03, t - 0.02, z1 - 0.03, c); for (const x of [x0, x1 - 0.16]) for (const z of [z0, z1 - 0.16]) slab(x, y, z, x + 0.16, t, z + 0.16, '#4a4038'); for (const v of [y, t - 0.14]) for (const z of [z0, z1 - 0.12]) slab(x0, v, z, x1, v + 0.14, z + 0.12, '#5b4c40'); } }
    else if (look === 'log') { for (let y = 0, i = 0; y < h - 0.05; y += 0.42, i++) { const o = i % 2 ? 0.04 : 0; block('planks', x0 + o, y, z0 + o, x1 - o, Math.min(h, y + 0.4), z1 - o, i % 2 ? '#a87850' : '#94673f'); } if (T.white) block('snow', x0 - 0.05, h - 0.02, z0 - 0.05, x1 + 0.05, h + 0.14, z1 + 0.05, '#ffffff'); }
    else if (look === 'cabin') { const c = HOUSE[id % HOUSE.length]; block('planks', x0, 0, z0, x1, h - 1.6, z1, c); block('stone', x0 - 0.06, 0, z0 - 0.06, x1 + 0.06, 0.5, z1 + 0.06, '#b9b4ad'); wall(x0, z0, x1, 0, 0, -1, 3.4, id * 5, trim); wall(x0, z1, x1, 0, 0, 1, 3.4, id * 5 + 20, trim); wall(x0, z0, 0, z1, -1, 0, 3.4, id * 5 + 40, trim); wall(x1, z0, 0, z1, 1, 0, 3.4, id * 5 + 60, trim);
      const w = z1 - z0 + 1, l = x1 - x0 + 1, roof = (k, y, d, c2) => { const G = new THREE.BufferGeometry(), X = l / 2, Z = w / 2 + d, H = 2.3 + d, v = [[-X, 0, -Z], [X, 0, -Z], [X, H, 0], [-X, H, 0], [-X, 0, Z], [X, 0, Z]], f = [0, 3, 2, 0, 2, 1, 4, 5, 2, 4, 2, 3, 0, 4, 3, 1, 2, 5, 0, 1, 5, 0, 5, 4]; G.setAttribute('position', new THREE.Float32BufferAttribute(f.flatMap(i => v[i]), 3)); G.computeVertexNormals(); G.setAttribute('uv', new THREE.Float32BufferAttribute(f.flatMap(i => [v[i][0] / 4, v[i][2] / 4]), 2)); add(k, painted(G.translate((x0 + x1) / 2, y, (z0 + z1) / 2), col(c2), ['position', 'normal', 'uv'])); }; roof('planks', h - 1.7, 0, '#6a4a34'); roof(T.white ? 'snow' : 'planks', h - 1.55, 0.05, '#ffffff'); slab(x0 + 1, h - 1.5, z0 + 1.4, x0 + 1.8, h + 1.2, z0 + 2.2, '#6e625c'); }
    else if (look === 'pine') { plain(new THREE.CylinderGeometry(0.16, 0.3, 2.4, 14).translate(x0 + 0.5, 1.2, z0 + 0.5), '#5a4030'); slab(x0 + 0.08, 0, z0 + 0.08, x1 - 0.08, 1.1, z1 - 0.08, '#6d5a4c'); for (let i = 0; i < 4; i++) { const r = 1.9 - i * 0.42, y = 2 + i * 1.25, a = hash(id, i) * 6; plain(new THREE.ConeGeometry(r, 1.9, 18).rotateY(a).translate(x0 + 0.5, y + 0.95, z0 + 0.5), i % 2 ? '#2f5a45' : '#28503e'); if (T.white) plain(new THREE.ConeGeometry(r * 0.72, 1.32, 18).rotateY(a + 0.3).translate(x0 + 0.5, y + 1.31, z0 + 0.5), '#eef4fb'); } }
    else if (look === 'barrel') place(barrel, x0 + 0.5, 0, z0 + 0.5, 1.45, 1.08, 1.45, id);
    else if (look === 'bags') { const long = z1 - z0 > x1 - x0; place(sack, (x0 + x1) / 2, 0, (z0 + z1) / 2, 0.66, 0.86, 1.05, long ? Math.PI / 2 : 0); }
    else if (look === 'planter') { block('stone', x0, 0, z0, x1, h - 0.12, z1, '#e6cfa6'); slab(x0 - 0.06, h - 0.14, z0 - 0.06, x1 + 0.06, h, z1 + 0.06, '#d8c095'); slab(x0 + 0.12, h - 0.02, z0 + 0.12, x1 - 0.12, h + 0.01, z1 - 0.12, '#5a4128'); place(palm, x0 + 0.5, h - 0.05, z0 + 0.5, 1.9, 2, 1.9, id * 2.1); }
    else { block(look, x0, 0, z0, x1, h, z1, { stone: '#ecd5ac', brick: '#ecc7a2', steel: '#8d98a5' }[look] || '#efdcbb'); if ((look === 'stone' || look === 'brick') && h > 2.9) slab(x0 - 0.06, h - 0.14, z0 - 0.06, x1 + 0.06, h + 0.05, z1 + 0.06, '#cdb590'); }
  });
  for (const [x0, y0, z0, x1, y1, z1, look] of ROOFS) { if (look === 'snowroof') { block('planks', x0, y0, z0, x1, y1 - 0.1, z1, '#8a6344'); block('snow', x0 - 0.1, y1 - 0.12, z0 - 0.1, x1 + 0.1, y1 + 0.22, z1 + 0.1, '#ffffff'); } else if (look === 'steel' || look === 'brick') block(look, x0, y0, z0, x1, y1, z1, look === 'steel' ? '#8d98a5' : '#ecc7a2'); else if (look === 'roof') { block('planks', x0, y0, z0, x1, y1, z1, '#a97c50'); for (let x = x0 + 1; x < x1; x += 2) slab(x, y0 - 0.16, z0, x + 0.18, y0, z1, '#5e4227'); } else block('stone', x0, y0, z0, x1, y1, z1, '#e8d0a6'); }
  if (T.town) {
  // Clutter that never blocks anyone, tucked against walls.
  for (const [x, z, r] of [[24.4, 3, 0], [12.7, 22.3, 0.6]]) for (const [a, b, q] of [[x, z, r], [W - x, D - z, r + Math.PI]]) place(crateProp, a, heightAt(a, b), b, 0.9, 0.9, 0.9, q);
  for (const [x, z, r] of [[23.3, 5.4, 0.4]]) for (const [a, b, q] of [[x, z, r], [W - x, D - z, r + Math.PI]]) place(ammo, a, heightAt(a, b), b, 1.6, 1.6, 1.6, q);
  for (const [x, z] of [[25.6, 21.4], [2.5, 33]]) for (const [a, b] of [[x, z], [W - x, D - z]]) place(pot, a, heightAt(a, b), b, 2.6);
  }
  // Skyline and trees beyond the walls.
  for (let i = 0; i < 34; i++) { const a = i / 34 * 6.283, r = 1.12 + hash(i, 2) * 0.5, x = W / 2 + Math.cos(a) * (W / 2 + 8) * r, z = D / 2 + Math.sin(a) * (D / 2 + 8) * r, w = 6 + hash(i, 4) * 7, h = 8 + hash(i, 6) * 9; if (i % 3 === 1) { if (T.tree === 'palm') place(palm, x, 0, z, 4.6, 4.8, 4.6, i); if (T.tree === 'pine') for (let k = 0; k < 4; k++) { plain(new THREE.ConeGeometry(4 - k * 0.8, 4.4, 8).rotateY(i + k).translate(x, 4 + k * 2.7, z), k % 2 ? '#3d6652' : '#335948'); plain(new THREE.ConeGeometry(2.9 - k * 0.58, 3.1, 8).rotateY(i).translate(x, 4.75 + k * 2.7, z), '#eef4fb'); } continue; } if (T.white) { plain(new THREE.ConeGeometry(16 + h, 12 + h * 1.4, 6).rotateY(i).translate(W / 2 + Math.cos(a) * 95, 3, D / 2 + Math.sin(a) * 90), i % 2 ? '#c3d0de' : '#d9e3ee'); continue; } block('rough', x - w / 2, 0, z - w / 2, x + w / 2, h, z + w / 2, HOUSE[i % HOUSE.length]); slab(x - w / 2 - 0.2, h - 0.3, z - w / 2 - 0.2, x + w / 2 + 0.2, h + 0.3, z + w / 2 + 0.2, '#cdb590'); for (let k = 0; k < 4; k++) for (const s of [-1, 1]) { slab(x - w / 2 + (k + 0.4) * w / 4, h - 3, z + s * w / 2 - 0.05, x - w / 2 + (k + 0.4) * w / 4 + 0.7, h - 1.6, z + s * w / 2 + 0.05, '#2b2f33'); slab(x + s * w / 2 - 0.05, h - 3, z - w / 2 + (k + 0.4) * w / 4, x + s * w / 2 + 0.05, h - 1.6, z - w / 2 + (k + 0.4) * w / 4 + 0.7, '#2b2f33'); } }
  if (T.town) {
  { const x = 52, z = -10; plain(new THREE.CylinderGeometry(2, 2.5, 22, 12).translate(x, 11, z), '#f0e2c6'); plain(new THREE.CylinderGeometry(2.8, 2.8, 0.6, 12).translate(x, 17, z), '#cdb590'); plain(new THREE.SphereGeometry(2.2, 16, 10).scale(1, 1.3, 1).translate(x, 22.4, z), '#2f7f86'); plain(new THREE.SphereGeometry(6, 20, 10, 0, 7, 0, 1.6).translate(14, 9, D + 12), '#3b8f96'); block('plaster', 7, 0, D + 5, 21, 9.2, D + 19, '#f4e8d2'); }
  // Cables and washing between the houses.
  const line = (a, b, sag, c = '#2a2622') => { const p = Array.from({ length: 9 }, (_, i) => new THREE.Vector3().lerpVectors(a, b, i / 8).add(new THREE.Vector3(0, -sag * Math.sin(i / 8 * Math.PI), 0))); plain(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 8, 0.018, 4), c); return p; }, V = (x, y, z) => new THREE.Vector3(x, y, z);
  for (const [x, y] of [[16, 5.6], [24, 6.4], [50, 5.2]]) for (const [a, b] of [[V(x, y, 21), V(x + 3, y - 0.4, 35)], [V(W - x, y, 21), V(W - x - 2, y, 35)], [V(x + 2, y, 14), V(x, y, 2)], [V(W - x - 2, y, 42), V(W - x, y, 54)]]) { const p = line(a, b, 0.7); if (y > 5.5) for (let i = 2; i < 7; i++) { const c = ['#c4532f', '#f1e6cf', '#2f7f86', '#d9a441', '#7a8b52'][(i + x) % 5]; slab(p[i].x - 0.28, p[i].y - 0.62, p[i].z - 0.012, p[i].x + 0.28, p[i].y, p[i].z + 0.012, c); } }

  }
  if (T.lamps) { // floodlights on masts, and cranes over the water
    for (const [x, z] of [[13.5, 12], [13.5, 30], [30, 3], [W - 13.5, D - 12], [W - 13.5, D - 30], [30, D - 3]]) { slab(x - 0.09, 0, z - 0.09, x + 0.09, 6.4, z + 0.09, '#3b4048'); slab(x - 0.6, 6.3, z - 0.12, x + 0.6, 6.7, z + 0.12, '#2c3036'); add('glow', painted(new THREE.BoxGeometry(1, 0.26, 0.3).translate(x, 6.5, z), col('#ffd9a0'))); }
    for (const [x, z, s] of [[8, -16, 1], [48, -18, -1], [30, D + 18, 1]]) { for (const dx of [-3, 3]) for (const dz of [-3, 3]) slab(x + dx - 0.35, 0, z + dz - 0.35, x + dx + 0.35, 24, z + dz + 0.35, '#b5553a'); slab(x - 4, 23, z - 4, x + 4, 25.5, z + 4, '#c4603f'); slab(x - 5 - (s < 0 ? 22 : 0), 25, z - 0.8, x + 5 + (s > 0 ? 22 : 0), 26.4, z + 0.8, '#c4603f'); slab(x - 0.6, 25, z - 0.6, x + 0.6, 34, z + 0.6, '#b5553a'); add('glow', painted(new THREE.BoxGeometry(0.5, 0.5, 0.5).translate(x, 34.2, z), col('#ff5a40'))); }
  }
  // Merge per texture and tile.
  const mats = {}; for (const k of new Set(Object.keys(parts).map(k => k.split('|')[0]))) mats[k] = k === 'glow' ? glow : await skinMat(k); if (mine !== ticket) return;
  for (const [key, list] of Object.entries(parts)) { const k = key.split('|')[0], mesh = new THREE.Mesh(merge(list), mats[k]); mesh.castShadow = !FLAT.has(k) && k !== 'glow'; mesh.receiveShadow = true; next.add(mesh); }
  const groups = new Map(); for (const [s, m] of put) { const k = s.uuid + tile(m.elements[12], m.elements[14]); if (!groups.has(k)) groups.set(k, { src: s, ms: [] }); groups.get(k).ms.push(m); }
  for (const { src, ms } of groups.values()) { src.updateMatrixWorld(true); src.traverse(o => { if (!o.isMesh) return; const m = new THREE.InstancedMesh(o.geometry, o.material, ms.length); ms.forEach((x, i) => m.setMatrixAt(i, M4().multiplyMatrices(x, o.matrixWorld))); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); next.add(m); }); }

  // Swap maps, then set the light. Shadows are drawn once: nothing that casts them moves.
  if (group) { scene.remove(group); group.traverse(o => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); }); } group = next; scene.add(group);
  SUN.set(...T.sun).normalize(); const spin = turn - Math.atan2(SUN.z, SUN.x); scene.background = skyTex; scene.environment = env; scene.backgroundRotation.y = scene.environmentRotation.y = spin; scene.backgroundIntensity = T.back; scene.environmentIntensity = T.env; scene.fog = new THREE.Fog(...T.fog);
  sun.color.set(T.light[0]); sun.intensity = T.light[1]; sun.position.set(W / 2, 0, D / 2).addScaledVector(SUN, 90); sun.target.position.set(W / 2, 0, D / 2); sun.target.updateMatrixWorld(); const R = Math.hypot(W, D) / 2 + 3; Object.assign(sun.shadow.camera, { left: -R, right: R, top: R * 0.9, bottom: -R * 0.9, near: 10, far: 170 }); sun.shadow.camera.updateProjectionMatrix(); sky.color.set(T.ambient[0]); sky.groundColor.set(T.ambient[1]); sky.intensity = T.ambient[2]; renderer.shadowMap.needsUpdate = true;
  }
  // Paints the letters on the ground where the attackers can plant.
  const showSites = def => letters.forEach((l, i) => { l.visible = def !== null; if (l.visible) l.position.set(SITES[def][i][0], 0.02, SITES[def][i][1]); });
  return { build, showSites };
}
