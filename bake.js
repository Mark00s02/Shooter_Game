// Turns models made of many flat-coloured parts into one mesh with the colours stored on the vertices: one draw call each.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// Adds a flat colour to every vertex and keeps only the listed attributes, so any two results can be merged.
export function painted(geo, color, keep = ['position', 'normal']) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(), n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) color.toArray(c, i * 3);
  for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k); g.morphAttributes = {}; g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
// Lays one picture across the whole object: `at` turns a point into picture coordinates.
export function pictureUv(geo, at) { const p = geo.attributes.position, uv = new Float32Array(p.count * 2), v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) at(v.fromBufferAttribute(p, i)).forEach((k, c) => { uv[i * 2 + c] = k; }); return new THREE.BufferAttribute(uv, 2); }
export const merge = list => mergeGeometries(list, false);

// Rounds off a low-poly model. Faces that meet at less than `angle` degrees are shaded as one surface, and edges that should
// bulge by more than `bend` (in the model's own units) get an extra point there. Both faces of an edge agree on that point, so nothing tears.
// Corners for which `firm` is true are only shaded, never moved.
export function rounded(geo, angle, bend = Infinity, firm = () => false) {
  const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, N = g.attributes.normal, n = P.count, lim = Math.cos(angle * Math.PI / 180), id = new Uint32Array(n), seen = new Map(), at = [], V = i => new THREE.Vector3().fromBufferAttribute(P, i), pts = Array.from({ length: n }, (_, i) => V(i));
  g.computeBoundingSphere(); const grid = 2e5 / g.boundingSphere.radius; for (let i = 0; i < n; i++) { const p = pts[i], k = `${Math.round(p.x * grid)},${Math.round(p.y * grid)},${Math.round(p.z * grid)}`; let j = seen.get(k); if (j === undefined) { seen.set(k, j = at.length); at.push([]); } id[i] = j; at[j].push(i); }
  const face = [], wide = new Float32Array(n); for (let i = 0; i < n; i += 3) { const [a, b, c] = pts.slice(i, i + 3), f = b.clone().sub(a).cross(c.clone().sub(a)).normalize(); if (N && f.dot(V(0).fromBufferAttribute(N, i)) < 0) f.negate(); face.push(f); for (let k = 0; k < 3; k++) { const o = pts[i + k]; wide[i + k] = pts[i + (k + 1) % 3].clone().sub(o).angleTo(pts[i + (k + 2) % 3].clone().sub(o)) || 0; } }
  const nor = pts.map((_, i) => { const f = face[i / 3 | 0], s = new THREE.Vector3(); for (const j of at[id[i]]) { const h = face[j / 3 | 0]; if (h.dot(f) > lim) s.addScaledVector(h, wide[j]); } return s.lengthSq() > 1e-12 ? s.normalize() : s.copy(f); });
  const edges = new Map(), edgeOf = (i, j) => { const a = id[i], b = id[j]; return edges.get(a < b ? a * n + b : b * n + a); };
  if (bend < Infinity) { for (let i = 0; i < n; i++) { const j = i % 3 === 2 ? i - 2 : i + 1, flip = id[i] > id[j], a = flip ? j : i, b = flip ? i : j, k = id[a] * n + id[b], e = edges.get(k); if (firm(i) || firm(j)) { edges.set(k, { count: 9 }); continue; } if (e) { if (e.count === 9) continue; e.count++; e.soft = face[i / 3 | 0].dot(e.face) > lim; e.na.add(nor[a]); e.nb.add(nor[b]); } else edges.set(k, { count: 1, face: face[i / 3 | 0], a, b, na: nor[a].clone(), nb: nor[b].clone() }); }
    for (const e of edges.values()) { if (e.count !== 2 || !e.soft) continue; const d = pts[e.b].clone().sub(pts[e.a]), na = e.na.normalize(), nb = e.nb.normalize(), push = na.clone().multiplyScalar(-d.dot(na) / 8).addScaledVector(nb, d.dot(nb) / 8); if (push.length() > bend) e.mid = pts[e.a].clone().add(pts[e.b]).multiplyScalar(0.5).add(push); } }
  // Every output corner is an old corner [i, i] or the middle of an edge [i, j].
  const out = []; for (let i = 0; i < n; i += 3) { const c = [i, i + 1, i + 2], cut = c.map((a, k) => bend < Infinity && !!edgeOf(a, c[(k + 1) % 3])?.mid), num = cut.filter(Boolean).length, r = num === 1 ? cut.indexOf(true) : num === 2 ? (cut.indexOf(false) + 1) % 3 : 0, [a, b, d] = [c[r], c[(r + 1) % 3], c[(r + 2) % 3]], A = [a, a], B = [b, b], D = [d, d], ab = [a, b], bd = [b, d], da = [d, a];
    if (!num) out.push(A, B, D); else if (num === 1) out.push(A, ab, D, ab, B, D); else if (num === 2) out.push(ab, B, bd, A, ab, bd, A, bd, D); else out.push(A, ab, da, ab, B, bd, da, bd, D, ab, bd, da); }
  const res = new THREE.BufferGeometry(), S = g.attributes.skinIndex, W = g.attributes.skinWeight, fill = (size, get, T = Float32Array) => { const x = new T(out.length * size); out.forEach(([i, j], k) => get(i, j, x, k * size)); return new THREE.BufferAttribute(x, size); };
  res.setAttribute('position', fill(3, (i, j, x, k) => (i === j ? pts[i] : edgeOf(i, j).mid).toArray(x, k))); res.setAttribute('normal', fill(3, (i, j, x, k) => V(i).addVectors(nor[i], nor[j]).normalize().toArray(x, k)));
  for (const [name, A] of Object.entries(g.attributes)) if (!/^(position|normal|skin.*|tangent)$/.test(name)) res.setAttribute(name, fill(A.itemSize, (i, j, x, k) => { for (let c = 0; c < A.itemSize; c++) x[k + c] = (A.getComponent(i, c) + A.getComponent(j, c)) / 2; }));
  if (S) { const mix = out.map(([i, j]) => { const m = new Map(); for (const v of [i, j]) for (let c = 0; c < 4; c++) { const w = W.getComponent(v, c); if (w > 0) m.set(S.getComponent(v, c), (m.get(S.getComponent(v, c)) || 0) + w); } const top = [...m].sort((p, q) => q[1] - p[1]).slice(0, 4), sum = top.reduce((s, t) => s + t[1], 0) || 1; return top.map(([b, w]) => [b, w / sum]); }), put = q => (i, j, x, k) => mix[k / 4].forEach((t, c) => { x[k + c] = t[q]; }); res.setAttribute('skinIndex', fill(4, put(0), Uint16Array)); res.setAttribute('skinWeight', fill(4, put(1))); }
  return res;
}

// Static parts in the root's space. A skinned mesh is frozen in its current pose.
export function bakeStatic(root, tint = c => c, skip = () => false) {
  root.updateMatrixWorld(true); const out = [], v = new THREE.Vector3();
  root.traverse(o => {
    if (!o.isMesh || skip(o)) return; const g = painted(o.geometry, tint(o.material.color.clone(), o.material.name), o.isSkinnedMesh ? ['position', 'normal', 'skinIndex', 'skinWeight'] : undefined);
    if (o.isSkinnedMesh) { const p = g.attributes.position, m = new THREE.SkinnedMesh(g, o.material); m.bindMatrix.copy(o.bindMatrix); m.bindMatrixInverse.copy(o.bindMatrixInverse); m.skeleton = o.skeleton; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); m.applyBoneTransform(i, v); p.setXYZ(i, v.x, v.y, v.z); } g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); }
    g.applyMatrix4(o.matrixWorld); if (o.isSkinnedMesh) g.computeVertexNormals(); out.push(g);
  });
  return merge(out);
}
// One skinned mesh in place of many that share a skeleton.
// Its cloth can also take a picture: `dressed` is the same body with the cloth left white for one.
export function bakeSkinned(root, material, tint = c => c, cloth = () => false) {
  root.updateMatrixWorld(true); const parts = []; root.traverse(o => o.isSkinnedMesh && parts.push(o)); const first = parts[0], keep = ['position', 'normal', 'skinIndex', 'skinWeight'];
  // Parts can carry their own rest pose (a backpack modelled at another scale): move those into the first part's.
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), base = first.skeleton, fixed = parts.map(o => {
    const g = painted(o.geometry, tint(o.material.color.clone(), o.material.name), keep), k = o.skeleton; if (k === base) return g; const { position: p, normal: n, skinIndex: s, skinWeight: w } = g.attributes, to = k.bones.map(b => base.bones.indexOf(b)), mats = k.bones.map((_, i) => base.boneInverses[to[i]].clone().invert().multiply(k.boneInverses[i]));
    for (let i = 0; i < p.count; i++) { let top = 0; for (let c = 1; c < 4; c++) if (w.getComponent(i, c) > w.getComponent(i, top)) top = c; const m = mats[s.getComponent(i, top)]; v.fromBufferAttribute(p, i).applyMatrix4(m); p.setXYZ(i, v.x, v.y, v.z); v.fromBufferAttribute(n, i).applyMatrix3(nm.getNormalMatrix(m)).normalize(); n.setXYZ(i, v.x, v.y, v.z); for (let c = 0; c < 4; c++) s.setComponent(i, c, to[s.getComponent(i, c)]); } return g; });
  const mesh = new THREE.SkinnedMesh(merge(fixed), material);
  mesh.name = 'Baked'; first.parent.add(mesh); mesh.position.copy(first.position); mesh.quaternion.copy(first.quaternion); mesh.scale.copy(first.scale); mesh.bind(first.skeleton, first.bindMatrix);
  const g = mesh.geometry, soft = [], skin = []; for (const o of parts) { const n = (o.geometry.index || o.geometry.attributes.position).count; for (let i = 0; i < n; i++) { soft.push(cloth(o.material.name)); skin.push(/Skin|Eye/.test(o.material.name)); } } mesh.updateMatrixWorld(true); const world = new THREE.Vector3(), white = new Float32Array(g.attributes.color.array); let i = 0;
  g.setAttribute('uv', pictureUv(g, () => { const k = i++; if (!soft[k]) return [0.5, 0.995]; white.fill(1, k * 3, k * 3 + 3); mesh.getVertexPosition(k, world).applyMatrix4(mesh.matrixWorld); return [world.x / 1.9 + 0.5, Math.min(0.96, world.y / 1.9)]; }));
  // Welded again afterwards: the graphics card then bends each point once instead of once per triangle.
  g.computeBoundingSphere(); const round = rounded(g.setAttribute('white', new THREE.BufferAttribute(white, 3)), 75, g.boundingSphere.radius * 0.0006, i => skin[i] && first.skeleton.bones[g.attributes.skinIndex.getX(i)].name === 'Head'), // eyes lie right on the face
     dress = round.clone().setAttribute('color', round.attributes.white); dress.deleteAttribute('white'); round.deleteAttribute('white');
  mesh.geometry = mergeVertices(round); mesh.userData.dressed = mergeVertices(dress); parts.forEach(o => o.removeFromParent()); return mesh;
}
