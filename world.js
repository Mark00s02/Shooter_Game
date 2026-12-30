// Draws the town: every box comes straight from map.js, dressed with textures, windows, doors and props.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { W, D, RECTS, ROOFS, heightAt } from './map.js';
import { painted, merge } from './bake.js';

export const SUN = new THREE.Vector3(-0.5, 0.78, 0.38).normalize();
const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const col = h => new THREE.Color(h), M4 = () => new THREE.Matrix4();
// look -> texture id, metres per tile
const SKIN = { sand: ['Ground088', 4], paving: ['PavingStones150', 3], plaster: ['PaintedPlaster016', 3.4], rough: ['PaintedPlaster015', 4], stone: ['Bricks106A', 2.6], tile: ['Tiles139', 2], planks: ['Planks023A', 1.6], steel: ['CorrugatedSteel007B', 2.4] };
const HOUSE = ['#f2dcb8', '#e9c49a', '#f4e8d2', '#dcab86', '#e6d0b0', '#cfd4c4'], TRIM = ['#2f7f86', '#8a4b2c', '#3a6a9c', '#6b7a45', '#a8542f'];

export async function buildWorld(scene, renderer, progress = () => {}) {
  const tl = new THREE.TextureLoader(), gl = new GLTFLoader(), aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const tex = (id, k, srgb) => tl.loadAsync(`assets/tex/${id}_${k}.jpg`).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; progress(); return t; });
  const model = u => gl.loadAsync('assets/props/' + u).then(g => (progress(), g.scene)), P = n => model(`${n}/${n}.gltf`);
  const [hdr, palm, sack, barrel, box, pot, ammo, crateProp, ...maps] = await Promise.all([new HDRLoader().loadAsync('assets/sky/day.hdr').then(t => (progress(), t)), model('palm.glb'), model('sack.glb'), P('barrel_03'), P('utility_box_01'), P('planter_pot_clay'), P('ammo_box'), P('wooden_crate_02'),
    ...Object.values(SKIN).flatMap(([id]) => [tex(id, 'Color', true), tex(id, 'NormalGL')])]);

  // Sky and light. The sun lamp only draws its shadows once: nothing that casts them moves.
  hdr.mapping = THREE.EquirectangularReflectionMapping; scene.background = hdr; scene.backgroundIntensity = 0.75; const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(hdr).texture; scene.environmentIntensity = 0.55; pm.dispose();
  scene.fog = new THREE.Fog('#d9cdb4', 45, 190);
  const sun = new THREE.DirectionalLight('#ffe9c4', 3.6); sun.position.set(W / 2, 0, D / 2).addScaledVector(SUN, 80); sun.target.position.set(W / 2, 0, D / 2); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 40, bottom: -40, near: 10, far: 150 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight('#cfe0ff', '#c09a68', 0.9));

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

  // Ground: sand with a paved square through the middle.
  for (const [a, b, c, d, k] of [[-40, -40, 112, 21, 'sand'], [-40, 35, 112, 96, 'sand'], [-40, 21, 12, 35, 'sand'], [60, 21, 112, 35, 'sand'], [12, 21, 60, 35, 'paving']]) block(k, a, -1, b, c, 0, d, k === 'sand' ? '#fff0d8' : '#f3e3c8');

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
    if (look === 'edge') {  // the outer wall reads as a street of separate buildings
      const along = x1 - x0 > z1 - z0, L = along ? x1 - x0 : z1 - z0; for (let a = 0, i = 0; a < L - 0.1; i++) { const b = Math.min(L, a + 7 + Math.floor(hash(id, i) * 4)), e = L - b < 5 ? L : b, top = 5.6 + hash(i, id) * 4.6, c = HOUSE[Math.floor(hash(id + 1, i) * HOUSE.length)], q = along ? [x0 + a, z0, x0 + e, z1] : [x0, z0 + a, x1, z0 + e], s = hash(i, id + 9) < 0.25 ? 'plaster' : 'rough';
        block(s, q[0], 0, q[1], q[2], top, q[3], c); slab(q[0] - 0.12, top - 0.25, q[1] - 0.12, q[2] + 0.12, top + 0.12, q[3] + 0.12, '#cdb590'); block('stone', q[0] - 0.05, 0, q[1] - 0.05, q[2] + 0.05, 0.55, q[3] + 0.05, '#d9c09a');
        const T = TRIM[Math.floor(hash(id + 4, i) * TRIM.length)]; if (along) wall(q[0], z0 === 0 ? z1 : z0, q[2], 0, 0, z0 === 0 ? 1 : -1, top, id * 9 + i, T); else wall(x0 === 0 ? x1 : x0, q[1], 0, q[3], x0 === 0 ? 1 : -1, 0, top, id * 9 + i, T); a = e; }
    } else if (look === 'house') {
      block(hash(id) < 0.3 ? 'plaster' : 'rough', x0, 0, z0, x1, h, z1, t); slab(x0 - 0.14, h - 0.28, z0 - 0.14, x1 + 0.14, h + 0.16, z1 + 0.14, '#cdb590'); block('stone', x0 - 0.05, 0, z0 - 0.05, x1 + 0.05, 0.6, z1 + 0.05, '#d9c09a'); slab(x0 - 0.05, 3.5, z0 - 0.05, x1 + 0.05, 3.64, z1 + 0.05, '#cdb590');
      wall(x0, z0, x1, 0, 0, -1, h, id * 5, trim); wall(x0, z1, x1, 0, 0, 1, h, id * 5 + 20, trim); wall(x0, z0, 0, z1, -1, 0, h, id * 5 + 40, trim); wall(x1, z0, 0, z1, 1, 0, h, id * 5 + 60, trim);
      place(box, (x0 + x1) / 2, h + 0.1, (z0 + z1) / 2, 1.2);
    } else if (look === 'crate') {
      for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) for (let y = 0; y < h - 0.1; y += 1.2) { const k = [x, y, z].join(); if (seen.has(k)) continue; seen.add(k); const c = ['#c79a63', '#b58a58', '#d2ab78'][Math.floor(hash(x + y, z) * 3)], d = '#8f673d';
        block('planks', x + 0.05, y + 0.02, z + 0.05, x + 0.95, y + 1.17, z + 0.95, c); const F = 0.1; for (const a of [0.01, 0.99 - F]) for (const b of [0.01, 0.99 - F]) { block('planks', x + a, y, z + b, x + a + F, y + 1.2, z + b + F, d); const g = y + (b < 0.5 ? 0 : 1.2 - F); block('planks', x + 0.01, g, z + a, x + 0.99, g + F, z + a + F, d); block('planks', x + a, g, z + 0.01, x + a + F, g + F, z + 0.99, d); } }
    } else if (look === 'container') { const c = id % 2 ? '#3f7f8a' : '#b5553a'; block('steel', x0 + 0.03, 0.12, z0 + 0.03, x1 - 0.03, h - 0.08, z1 - 0.03, c); for (const x of [x0, x1 - 0.16]) for (const z of [z0, z1 - 0.16]) slab(x, 0, z, x + 0.16, h, z + 0.16, '#4a4038'); for (const y of [0, h - 0.14]) for (const z of [z0, z1 - 0.12]) slab(x0, y, z, x1, y + 0.14, z + 0.12, '#5b4c40'); }
    else if (look === 'barrel') place(barrel, x0 + 0.5, 0, z0 + 0.5, 1.45, 1.08, 1.45, id);
    else if (look === 'bags') { const long = z1 - z0 > x1 - x0; place(sack, (x0 + x1) / 2, 0, (z0 + z1) / 2, 0.66, 0.86, 1.05, long ? Math.PI / 2 : 0); }
    else if (look === 'planter') { block('stone', x0, 0, z0, x1, h - 0.12, z1, '#e6cfa6'); slab(x0 - 0.06, h - 0.14, z0 - 0.06, x1 + 0.06, h, z1 + 0.06, '#d8c095'); slab(x0 + 0.12, h - 0.02, z0 + 0.12, x1 - 0.12, h + 0.01, z1 - 0.12, '#5a4128'); place(palm, x0 + 0.5, h - 0.05, z0 + 0.5, 1.9, 2, 1.9, id * 2.1); }
    else { block(look, x0, 0, z0, x1, h, z1, look === 'stone' ? '#ecd5ac' : '#efdcbb'); if (look === 'stone' && h > 3) slab(x0 - 0.06, h - 0.14, z0 - 0.06, x1 + 0.06, h + 0.05, z1 + 0.06, '#cdb590'); }
  });
  for (const [x0, y0, z0, x1, y1, z1, look] of ROOFS) { if (look === 'roof') { block('planks', x0, y0, z0, x1, y1, z1, '#a97c50'); for (let x = x0 + 1; x < x1; x += 2) slab(x, y0 - 0.16, z0, x + 0.18, y0, z1, '#5e4227'); } else block('stone', x0, y0, z0, x1, y1, z1, '#e8d0a6'); }
  // Clutter that never blocks anyone, tucked against walls.
  for (const [x, z, r] of [[24.4, 3, 0], [12.7, 22.3, 0.6]]) for (const [a, b, q] of [[x, z, r], [W - x, D - z, r + Math.PI]]) place(crateProp, a, heightAt(a, b), b, 0.9, 0.9, 0.9, q);
  for (const [x, z, r] of [[23.3, 5.4, 0.4]]) for (const [a, b, q] of [[x, z, r], [W - x, D - z, r + Math.PI]]) place(ammo, a, heightAt(a, b), b, 1.6, 1.6, 1.6, q);
  for (const [x, z] of [[25.6, 21.4], [2.5, 33]]) for (const [a, b] of [[x, z], [W - x, D - z]]) place(pot, a, heightAt(a, b), b, 2.6);
  // Skyline and tall palms beyond the walls.
  for (let i = 0; i < 34; i++) { const a = i / 34 * 6.283, r = 1.12 + hash(i, 2) * 0.5, x = W / 2 + Math.cos(a) * (W / 2 + 8) * r, z = D / 2 + Math.sin(a) * (D / 2 + 8) * r, w = 6 + hash(i, 4) * 7, h = 8 + hash(i, 6) * 9; if (i % 3 === 1) { place(palm, x, 0, z, 4.6, 4.8, 4.6, i); continue; } block('rough', x - w / 2, 0, z - w / 2, x + w / 2, h, z + w / 2, HOUSE[i % HOUSE.length]); slab(x - w / 2 - 0.2, h - 0.3, z - w / 2 - 0.2, x + w / 2 + 0.2, h + 0.3, z + w / 2 + 0.2, '#cdb590'); for (let k = 0; k < 4; k++) for (const s of [-1, 1]) { slab(x - w / 2 + (k + 0.4) * w / 4, h - 3, z + s * w / 2 - 0.05, x - w / 2 + (k + 0.4) * w / 4 + 0.7, h - 1.6, z + s * w / 2 + 0.05, '#2b2f33'); slab(x + s * w / 2 - 0.05, h - 3, z - w / 2 + (k + 0.4) * w / 4, x + s * w / 2 + 0.05, h - 1.6, z - w / 2 + (k + 0.4) * w / 4 + 0.7, '#2b2f33'); } }
  { const x = 52, z = -10; plain(new THREE.CylinderGeometry(2, 2.5, 22, 12).translate(x, 11, z), '#f0e2c6'); plain(new THREE.CylinderGeometry(2.8, 2.8, 0.6, 12).translate(x, 17, z), '#cdb590'); plain(new THREE.SphereGeometry(2.2, 16, 10).scale(1, 1.3, 1).translate(x, 22.4, z), '#2f7f86'); plain(new THREE.SphereGeometry(6, 20, 10, 0, 7, 0, 1.6).translate(14, 9, D + 12), '#3b8f96'); block('plaster', 7, 0, D + 5, 21, 9.2, D + 19, '#f4e8d2'); }
  // Cables and washing between the houses.
  const line = (a, b, sag, c = '#2a2622') => { const p = Array.from({ length: 9 }, (_, i) => new THREE.Vector3().lerpVectors(a, b, i / 8).add(new THREE.Vector3(0, -sag * Math.sin(i / 8 * Math.PI), 0))); plain(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 8, 0.018, 4), c); return p; }, V = (x, y, z) => new THREE.Vector3(x, y, z);
  for (const [x, y] of [[16, 5.6], [24, 6.4], [50, 5.2]]) for (const [a, b] of [[V(x, y, 21), V(x + 3, y - 0.4, 35)], [V(W - x, y, 21), V(W - x - 2, y, 35)], [V(x + 2, y, 14), V(x, y, 2)], [V(W - x - 2, y, 42), V(W - x, y, 54)]]) { const p = line(a, b, 0.7); if (y > 5.5) for (let i = 2; i < 7; i++) { const c = ['#c4532f', '#f1e6cf', '#2f7f86', '#d9a441', '#7a8b52'][(i + x) % 5]; slab(p[i].x - 0.28, p[i].y - 0.62, p[i].z - 0.012, p[i].x + 0.28, p[i].y, p[i].z + 0.012, c); } }

  // Merge per texture.
  const names = Object.keys(SKIN), mats = {}; for (const [key, list] of Object.entries(parts)) {
    const k = key.split('|')[0], i = names.indexOf(k), m = mats[k] ||= new THREE.MeshStandardMaterial({ vertexColors: true, color: k === 'planks' ? new THREE.Color(2.6, 2.4, 2.2) : k === 'stone' ? new THREE.Color(1.05, 1.12, 1.25) : new THREE.Color(1, 1, 1), roughness: k === 'steel' ? 0.55 : 0.92, metalness: k === 'steel' ? 0.3 : 0, map: i < 0 ? null : maps[i * 2], normalMap: i < 0 ? null : maps[i * 2 + 1] });
    const mesh = new THREE.Mesh(merge(list), m); mesh.castShadow = k !== 'sand' && k !== 'paving'; mesh.receiveShadow = true; scene.add(mesh);
  }
  const groups = new Map(); for (const [s, m] of put) { const k = s.uuid + tile(m.elements[12], m.elements[14]); if (!groups.has(k)) groups.set(k, { src: s, ms: [] }); groups.get(k).ms.push(m); }
  for (const { src, ms } of groups.values()) { src.updateMatrixWorld(true); src.traverse(o => { if (!o.isMesh) return; const m = new THREE.InstancedMesh(o.geometry, o.material, ms.length); ms.forEach((x, i) => m.setMatrixAt(i, M4().multiplyMatrices(x, o.matrixWorld))); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); }); if (src === sack) src.traverse(o => o.isMesh && Object.assign(o.material, { metalness: 0, roughness: 1 }).color.set('#b39a6c')); }
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; return { sun };
}
