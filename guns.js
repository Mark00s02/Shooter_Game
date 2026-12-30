// Loads every weapon once and brings them all to one convention: metres, muzzle toward -z, blades toward +y.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WEAPONS } from './weapons.js';
import { bakeStatic, pictureUv, rounded } from './bake.js';

// hand = where the right palm sits, fore = left palm, muzzle, sight = height of the sight line, rail = where an optic goes.
export const FIT = {
  m4:      { hand: [0, -0.07, 0.1],    fore: [0, -0.012, -0.17], muzzle: [0, 0.016, -0.34], sight: 0.069 },
  ak:      { hand: [0, -0.052, 0.115], fore: [0, -0.014, -0.15], muzzle: [0, 0.006, -0.35], sight: 0.066, back: 0.1 },
  battle:  { hand: [0, -0.06, 0.14],   fore: [0, -0.012, -0.15], muzzle: [0, 0.018, -0.36], sight: 0.066, back: 0.13 },
  scar:    { hand: [0, -0.085, 0.112], fore: [0, -0.012, -0.17], muzzle: [0, 0.012, -0.46], sight: 0.079, rail: [0, 0.052, 0.02] },
  smg:     { hand: [0, -0.06, 0.08],   fore: [0, -0.015, -0.11], muzzle: [0, 0.017, -0.22], sight: 0.062 },
  smge:    { hand: [0, -0.055, 0.1],   fore: [0, -0.008, -0.12], muzzle: [0, 0.014, -0.23], sight: 0.068, back: 0.08 },
  smgk:    { hand: [0, -0.05, 0.012],  fore: [0, -0.03, -0.09],  muzzle: [0, 0.013, -0.18], sight: 0.047 },
  pump:    { hand: [0, -0.045, 0.2],   fore: [0, -0.02, -0.1],   muzzle: [0, 0.02, -0.3],   sight: 0.05, back: 0.16 },
  auto:    { hand: [0, -0.078, 0.155], fore: [0, -0.02, -0.16],  muzzle: [0, 0.012, -0.38], sight: 0.105, back: 0.1 },
  dmr:     { hand: [0, -0.08, 0.156],  fore: [0, -0.01, -0.2],   muzzle: [0, 0.015, -0.55], sight: 0.095, rail: [0, 0.044, 0.03] },
  svd:     { hand: [0, -0.057, 0.153], fore: [0, -0.012, -0.19], muzzle: [0, 0.017, -0.43], sight: 0.096, rail: [0, 0.045, 0.06] },
  sniper:  { hand: [0, -0.08, 0.25],   fore: [0, -0.02, -0.1],   muzzle: [0, 0.018, -0.65], sight: 0.1, rail: [0, 0.05, 0.111] },
  pistol:  { hand: [0, -0.045, 0.03],  muzzle: [0, 0.026, -0.14], sight: 0.045, short: true },
  usp:     { hand: [0, -0.042, 0.027], muzzle: [0, 0.025, -0.26], sight: 0.04, short: true, can: [0, 0.025, -0.112] },
  makarov: { hand: [0, -0.042, 0.022], muzzle: [0, 0.023, -0.12], sight: 0.034, short: true },
  deagle:  { hand: [0, -0.045, 0.03],  muzzle: [0, 0.035, -0.19], sight: 0.057, short: true },
  mini:    { hand: [0, -0.06, 0.005],  muzzle: [0, 0.022, -0.2],  sight: 0.057, short: true },
};
// For blades: height of the right palm on the handle, of the left one if held in both hands, and which way the edge faces.
export const GRIP = { kabar: { y: -0.07 }, hatchet: { y: -0.05 }, machete: { y: -0.19 }, crowbar: { y: -0.3 }, pan: { y: -0.08, turn: Math.PI / 2 }, bat: { y: -0.2, left: -0.31 }, katana: { y: -0.02, left: -0.12, turn: 0 }, axe: { y: -0.22, left: -0.42 }, sledge: { y: -0.24, left: -0.45 } };

export async function loadGuns(progress = () => {}) {
  const gl = new GLTFLoader(), load = k => gl.loadAsync(`assets/guns/${k}.glb`).then(g => (progress(), g.scene)), out = {}, extra = Object.fromEntries(await Promise.all(['reddot', 'scope', 'suppressor'].map(async k => [k, await load(k)])));
  await Promise.all([...Object.keys(WEAPONS), 'frag'].map(async k => {
    const g = await load(k), root = new THREE.Group(), fit = FIT[k]; root.add(g);
    if (k === 'deagle') { g.scale.setScalar(0.085); g.position.set(0, -0.09, 0.03); } if (k === 'katana') { g.scale.setScalar(0.58); g.rotation.x = Math.PI / 2; }
    for (const [m, at] of [[WEAPONS[k]?.optic, fit?.rail], ['suppressor', fit?.can]]) if (m && at) { const x = extra[m].clone(); x.position.fromArray(at); root.add(x); }
    if (WEAPONS[k]?.optic) root.traverse(o => { if (/^(Rear|Front)_Sights$/.test(o.name)) o.scale.setScalar(0.001); if (o.isMesh && WEAPONS[k].optic === 'reddot' && /Glass|Lens|White|Light/i.test(o.material.name)) o.visible = false; }); // irons folded away under an optic
    root.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(root, true), c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()), L = Math.max(size.y, size.z), at = v => [(c.z - v.z) / L + 0.5, (v.y - c.y) / L + 0.5], w = new THREE.Vector3();
    root.traverse(o => { if (!o.isMesh) return; o.frustumCulled = false; if (o.material.name !== 'done') { o.material = o.material.clone(); o.material.metalness = 0.35; o.material.roughness = 0.5; if (!o.material.map) o.material.color.lerp(new THREE.Color('#9aa0a6'), 0.07); if (WEAPONS[k]?.optic === 'reddot' && /Blue/.test(o.material.name)) { o.material.color.set('#ff2a18'); o.material.emissive.set('#ff2010'); } }
      let i = 0; o.geometry.computeBoundingSphere(); o.geometry = rounded(o.geometry, 46, 0.00025 / o.getWorldScale(w).x); o.userData.uv = o.geometry.attributes.uv; o.userData.pic = pictureUv(o.geometry, () => at(o.getVertexPosition(i++, w).applyMatrix4(o.matrixWorld))); o.userData.look = { map: o.material.map, color: o.material.color.clone() }; });
    const still = rounded(bakeStatic(root), 46); still.setAttribute('uv', pictureUv(still, at)); out[k] = { root, still };
  })); return out;
}
// Wraps a weapon in a picture, or puts its own colours back when there is none.
export function wrapGun(root, tex) { root.traverse(o => { if (!o.isMesh) return; const { uv, pic, look } = o.userData, m = o.material; if (tex) o.geometry.setAttribute('uv', pic); else if (uv) o.geometry.setAttribute('uv', uv); else o.geometry.deleteAttribute('uv'); if (!!m.map !== !!(tex || look.map)) m.needsUpdate = true; m.map = tex || look.map; if (tex) m.color.setScalar(0.62 + 0.38 * Math.min(1, (look.color.r + look.color.g + look.color.b) * 1.2)); else m.color.copy(look.color); }); }
