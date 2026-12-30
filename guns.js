// Loads every weapon once and brings them all to one convention: metres, muzzle toward -z, blades toward +y.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WEAPONS } from './weapons.js';
import { bakeStatic } from './bake.js';

// hand = where the right palm sits, fore = left palm, muzzle, sight = height of the sight line.
export const FIT = {
  m4:     { hand: [0, -0.07, 0.1],   fore: [0, -0.012, -0.17], muzzle: [0, 0.016, -0.34], sight: 0.069 },
  battle: { hand: [0, -0.06, 0.14],  fore: [0, -0.012, -0.15], muzzle: [0, 0.018, -0.36], sight: 0.066, back: 0.13 },
  smg:    { hand: [0, -0.06, 0.08],  fore: [0, -0.015, -0.11], muzzle: [0, 0.017, -0.22], sight: 0.062 },
  smgk:   { hand: [0, -0.05, 0.012], fore: [0, -0.03, -0.09],  muzzle: [0, 0.013, -0.18], sight: 0.047 },
  pump:   { hand: [0, -0.045, 0.2],  fore: [0, -0.02, -0.1],   muzzle: [0, 0.02, -0.3],   sight: 0.05, back: 0.16 },
  sniper: { hand: [0, -0.08, 0.25],  fore: [0, -0.02, -0.1],   muzzle: [0, 0.018, -0.65], sight: 0.085 },
  pistol: { hand: [0, -0.045, 0.03], muzzle: [0, 0.026, -0.14], sight: 0.045, short: true },
  deagle: { hand: [0, -0.045, 0.03], muzzle: [0, 0.035, -0.19], sight: 0.057, short: true },
};
export async function loadGuns(progress = () => {}) {
  const gl = new GLTFLoader(), out = {}; await Promise.all([...Object.keys(WEAPONS), 'frag'].map(async k => {
    const g = (await gl.loadAsync(`assets/guns/${k}.glb`)).scene, root = new THREE.Group(); root.add(g);
    if (k === 'deagle') { g.scale.setScalar(0.085); g.position.set(0, -0.09, 0.03); } if (k === 'katana') { g.scale.setScalar(0.58); g.rotation.x = Math.PI / 2; }
    if (k === 'sniper') { const m = new THREE.MeshStandardMaterial({ color: '#17181a' }), tube = (r, r2, l, z, c = m) => { const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r2, l, 14).rotateX(Math.PI / 2), c); t.position.set(0, 0.092, z); root.add(t); }; tube(0.013, 0.013, 0.2, 0.1); tube(0.022, 0.014, 0.07, -0.03); tube(0.014, 0.019, 0.06, 0.21); tube(0.018, 0.018, 0.002, 0.241, new THREE.MeshStandardMaterial({ color: '#2b5a78' })); for (const z of [0.06, 0.15]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.04, 0.018), m); b.position.set(0, 0.068, z); root.add(b); } }
    root.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.material.metalness = 0.35; o.material.roughness = 0.5; if (!o.material.map) o.material.color.lerp(new THREE.Color('#9aa0a6'), 0.07); } });
    out[k] = { root, still: bakeStatic(root) }; progress();
  })); return out;
}
