// Turns models made of many flat-coloured parts into one mesh with the colours stored on the vertices: one draw call each.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Adds a flat colour to every vertex and keeps only the listed attributes, so any two results can be merged.
export function painted(geo, color, keep = ['position', 'normal']) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone(), n = g.attributes.position.count, c = new Float32Array(n * 3); for (let i = 0; i < n; i++) color.toArray(c, i * 3);
  for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k); g.morphAttributes = {}; g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
// Lays one picture across the whole object: `at` turns a point into picture coordinates.
export function pictureUv(geo, at) { const p = geo.attributes.position, uv = new Float32Array(p.count * 2), v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) at(v.fromBufferAttribute(p, i)).forEach((k, c) => { uv[i * 2 + c] = k; }); return new THREE.BufferAttribute(uv, 2); }
export const merge = list => mergeGeometries(list, false);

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
  const g = mesh.geometry, soft = []; for (const o of parts) { const n = (o.geometry.index || o.geometry.attributes.position).count; for (let i = 0; i < n; i++) soft.push(cloth(o.material.name)); } mesh.updateMatrixWorld(true); const world = new THREE.Vector3(), white = new Float32Array(g.attributes.color.array); let i = 0;
  g.setAttribute('uv', pictureUv(g, () => { const k = i++; if (!soft[k]) return [0.5, 0.995]; white.fill(1, k * 3, k * 3 + 3); mesh.getVertexPosition(k, world).applyMatrix4(mesh.matrixWorld); return [world.x / 1.9 + 0.5, Math.min(0.96, world.y / 1.9)]; }));
  mesh.userData.dressed = g.clone(); mesh.userData.dressed.setAttribute('color', new THREE.BufferAttribute(white, 3)); parts.forEach(o => o.removeFromParent()); return mesh;
}
