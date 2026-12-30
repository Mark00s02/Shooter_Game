// First-person hands and weapon, drawn in their own small scene on top of the world so they never poke into walls.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WEAPONS } from './weapons.js';
import { FIT } from './guns.js';
import { bakeStatic, painted, merge } from './bake.js';
import { flashTex } from './fx.js';
import { clamp } from './sim.js';

const S = 0.046, PALM = [1.75, 0.15, 3.7], ease = t => t * t * (3 - 2 * t), bump = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin((t - a) / (b - a) * Math.PI)), hold = (t, a, b, c, d) => ease(clamp((t - a) / (b - a), 0, 1)) * (1 - ease(clamp((t - c) / (d - c), 0, 1)));

// The arms come posed around a pistol: freeze that pose and cut it into a left and a right arm.
async function loadArms() {
  const g = await new GLTFLoader().loadAsync('assets/people/rig.glb'), mix = new THREE.AnimationMixer(g.scene); mix.clipAction(g.animations.find(a => /Grip/.test(a.name))).play(); mix.update(0.01); g.scene.updateMatrixWorld(true);
  const side = [[], []], tint = { Shirt: '#4a5138', Skin: '#b98a68', Glove: '#22241f' };
  g.scene.traverse(o => { if (!o.isSkinnedMesh || !tint[o.material.name]) return; const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, names = o.skeleton.bones.map(b => /R0*1?$|R\d/.test(b.name.replace(/_end$/, '')) ? 1 : 0), si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, lists = [[], []];
    for (let i = 0; i < si.count; i += 3) { let r = 0; for (let k = 0; k < 4; k++) r += (names[si.getComponent(i, k)] ? 1 : -1) * sw.getComponent(i, k); lists[r > 0 ? 1 : 0].push(i, i + 1, i + 2); }
    lists.forEach((l, s) => { if (!l.length) return; const h = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'skinIndex', 'skinWeight']) { const A = geo.attributes[k], out = new A.array.constructor(l.length * A.itemSize); l.forEach((v, i) => { for (let c = 0; c < A.itemSize; c++) out[i * A.itemSize + c] = A.array[v * A.itemSize + c]; }); h.setAttribute(k, new THREE.BufferAttribute(out, A.itemSize, A.normalized)); }
      const m = new THREE.SkinnedMesh(h, new THREE.MeshStandardMaterial({ color: tint[o.material.name] })); m.bind(o.skeleton, o.bindMatrix); m.bindMatrixInverse.copy(o.bindMatrixInverse); m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); const w = new THREE.Group(); w.add(m); w.updateMatrixWorld = () => { m.matrixWorld.copy(o.matrixWorld); }; side[s].push(bakeStatic(w)); }); });
  const fit = new THREE.Matrix4().makeRotationY(Math.PI / 2).multiply(new THREE.Matrix4().makeScale(S, S, S)).multiply(new THREE.Matrix4().makeTranslation(-PALM[0], -PALM[1], -PALM[2])), mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  return side.map(l => { const m = new THREE.Mesh(merge(l).applyMatrix4(fit), mat); m.frustumCulled = false; return m; });
}

export async function loadView(guns, env, progress = () => {}) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(58, 1, 0.012, 20), sun = new THREE.DirectionalLight('#ffe9c4', 2.6), sky = new THREE.HemisphereLight('#dfe9ff', '#b08a5a', 1.3), lamp = new THREE.PointLight('#ffb050', 0, 3); sun.position.set(-1.2, 2, 1); scene.add(sun, sky, lamp); scene.environment = env; scene.environmentIntensity = 0.6;
  const [left, right] = await loadArms(); progress(); const body = new THREE.Group(), rig = new THREE.Group(); scene.add(body); body.add(rig); rig.add(left, right);
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), new THREE.MeshBasicMaterial({ map: flashTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(2.4, 2, 1.5) })); flash.visible = false; rig.add(flash);
  // Moving parts, each with the way "along the gun" and "down" look from inside its parent.
  const kit = {}; for (const k of Object.keys(WEAPONS)) { const root = guns[k].root, parts = {}; root.updateMatrixWorld(true); root.traverse(o => { const n = o.name.replace(/_\d+$/, ''); if (/^(Magazine|Slide|Bolt|Pump|Charging_Handle)$/.test(n) && !parts[n]) { const inv = o.parent.matrixWorld.clone().invert(); parts[n] = { o, rest: o.position.clone(), move(x, y, z) { o.position.copy(this.rest).add(new THREE.Vector3(x, y, z).transformDirection(inv).multiplyScalar(Math.hypot(x, y, z) / (o.parent.getWorldScale(new THREE.Vector3()).x / rig.getWorldScale(new THREE.Vector3()).x))); } }; } }); root.visible = false; rig.add(root); kit[k] = { root, parts }; }
  let key = null, kick = 0, cycle = 9, swing = 9, side = 1, flashT = 0, bob = 0, dip = 0, sx = 0, sy = 0, run = 0, lit = 1, toss = 9, show = null; const e1 = new THREE.Euler();
  return {
    scene, cam, shell: new THREE.Vector3(0.05, 0.02, -0.05),
    shot() { kick = Math.min(1.6, kick + 1); cycle = 0; flashT = 0.045; flash.rotation.z = Math.random() * 6; }, swing() { swing = 0; side = -side; }, land(v) { dip = Math.min(0.06, v * 0.006); }, toss() { toss = 0; },
    look(dx, dy) { sx = clamp(sx + dx, -0.09, 0.09); sy = clamp(sy + dy, -0.07, 0.07); },
    showcase(k) { show = k; },
    update(dt, e, inSun, aspect) {
      cam.aspect = aspect; const k = show || e.load[e.slot], g = WEAPONS[k], fit = FIT[k], { root, parts } = kit[k]; if (k !== key) { if (key) kit[key].root.visible = false; root.visible = true; key = k; kick = 0; cycle = 9; swing = 9; for (const p of Object.values(parts)) p.move(0, 0, 0); }
      lit += ((inSun ? 1 : 0.32) - lit) * Math.min(1, dt * 7); sun.intensity = 2.6 * (show ? 1 : lit); sky.intensity = 1.3 * (0.5 + 0.5 * lit); left.visible = right.visible = !show; flash.visible = false;
      if (show) { cam.fov = 40; cam.updateProjectionMatrix(); const size = guns[k].still.boundingSphere || (guns[k].still.computeBoundingSphere(), guns[k].still.boundingSphere), t = performance.now() / 1000, s = 0.2 / size.radius; root.position.copy(size.center).negate(); body.position.set(aspect * 0.17, -0.02, -0.85); body.rotation.set(0.12, 1.2 + Math.sin(t * 0.5) * 0.6, g.melee ? -0.9 : 0, 'XYZ'); rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); rig.scale.setScalar(s); return; }
      rig.scale.setScalar(1); root.position.set(0, 0, 0); kick *= Math.exp(-dt * 13); cycle += dt; swing += dt; toss += dt; flashT -= dt; dip *= Math.exp(-dt * 7); sx *= Math.exp(-dt * 9); sy *= Math.exp(-dt * 9);
      const sp = Math.hypot(e.vx, e.vz), a = ease(e.ads), h = 1 - a; run += ((e.sprinting ? 1 : 0) - run) * Math.min(1, dt * 9); if (e.ground) bob += dt * (3.5 + sp * 1.25); const amp = Math.min(1, sp / 6) * (0.15 + 0.85 * h) * (1 + run), bx = Math.cos(bob) * 0.008 * amp, by = -Math.abs(Math.sin(bob)) * 0.011 * amp, draw = ease(clamp(e.draw / 0.42, 0, 1)), breathe = Math.sin(performance.now() / 900) * 0.0016 * h;
      cam.fov = 58 - 12 * a; cam.updateProjectionMatrix();
      let px, py, pz, rx = 0, ry = 0, rz = 0; if (g.melee) {
        // Held upright in the fist, tipped forward; a cut sweeps it across the view.
        const D = 60 / g.rpm, t = clamp(swing / Math.min(0.5, D), 0, 1), w = t < 1 ? Math.sin(t * Math.PI) : 0, cut = t < 1 ? ease(clamp(t * 1.5, 0, 1)) * (1 - ease(clamp(t * 2.6 - 1.6, 0, 1))) : 0; px = 0.17 - cut * 0.22 * (side > 0 ? 1 : 0.5) + run * 0.02; py = -0.17 + w * 0.07 - run * 0.03; pz = -0.36 - w * 0.12; rx = -0.55 + run * 0.3; ry = 0.15 + cut * 0.25 * side; rz = 0.25 + cut * 0.25 * side;
        root.position.set(0, k === 'katana' ? 0.02 : k === 'machete' ? 0.19 : 0.07, 0); right.position.set(0, 0, 0); right.rotation.set(0.35, 0, 0); left.visible = false; root.rotation.set(-cut * 0.55, k === 'katana' ? 0 : Math.PI, cut * 1.25 * side, 'ZXY'); root.position.applyEuler(root.rotation); // the blade sweeps, the arm stays low
      } else {
        const R = e.reloading ? 1 - e.reloading / g.reload : -1, long = !fit.short; px = 0.095 * h; py = (long ? -0.105 : -0.1) * h - fit.sight * a; pz = (long ? -0.27 : -0.4) * h + ((long ? -0.2 : -0.36) - (fit.back || 0)) * a; ry = 0.02 * h;
        // Reload: tip the gun, left hand pulls the magazine down and brings a new one, then the slide or bolt runs.
        const lp = new THREE.Vector3().fromArray(fit.fore || fit.hand), mag = parts.Magazine; let lr = 0, tip = 0;
        if (R >= 0 && g.shells) { tip = 0.6; lp.lerp(new THREE.Vector3(0, -0.07, 0.03 + 0.05 * Math.sin(R * 6.28)), 0.9); lp.y -= bump(R, 0, 0.6) * 0.09; }
        else if (R >= 0) { tip = hold(R, 0, 0.16, 0.84, 1); const out = hold(R, 0.2, 0.38, 0.46, 0.64), near = hold(R, 0.08, 0.22, 0.66, 0.78); lp.lerp(new THREE.Vector3(0, -0.11, long ? 0.0 : 0.02), near); lp.y -= out * 0.24; lp.z += out * 0.06; mag?.move(0, -out * 0.26, out * 0.05); const rack = bump(R, 0.76, 0.92); (parts.Slide || parts.Charging_Handle || parts.Bolt)?.move(0, 0, rack * 0.045); if (long) { lp.y += rack * 0.05; lp.z += rack * 0.12; lp.x -= rack * 0.03; } lr = near; }
        else { mag?.move(0, 0, 0); const back = cycle < 0.09 && !g.shells && k !== 'sniper' ? 1 - cycle / 0.09 : 0; (parts.Slide || parts.Bolt)?.move(0, 0, back * (parts.Slide ? 0.035 : 0.05)); parts.Charging_Handle?.move(0, 0, 0); if (parts.Pump) { const p = bump(cycle, 0.22, 0.6); parts.Pump.move(0, 0, p * 0.07); lp.z += p * 0.07; tip = p * 0.12; } if (k === 'sniper') { const p = bump(cycle, 0.35, 0.95); parts.Bolt?.move(0, 0, p * 0.08); tip = p * 0.3; } }
        rx = tip * 0.16; rz = -tip * 0.42; ry += tip * 0.22; px += tip * 0.01 * h; py -= tip * 0.01;
        // Both hands wrap a pistol; on a long gun the left hand turns palm-up under the handguard.
        right.position.fromArray(fit.hand); right.rotation.set(0, 0, 0); left.position.copy(lp); if (long) left.rotation.set(0.5, 0.3, -0.75); else left.rotation.set(0, 0, 0); left.position.x += long ? 0.006 : 0; root.rotation.set(0, 0, 0);
        const kb = kick * (g.kick[0] > 2 ? 1.7 : 1); pz += kb * (0.016 + 0.016 * h); rx += kb * (0.012 + 0.045 * h); py += kb * 0.003 * h;
        flash.visible = flashT > 0; flash.position.fromArray(fit.muzzle); flash.position.z -= 0.03; flash.scale.setScalar(g.kick[0] > 2 ? 1.6 : 1); lamp.intensity = flashT > 0 ? 1.4 : 0; lamp.position.set(px, py + 0.05, pz - 0.5);
        rx += run * 0.12; ry += run * 0.62; rz += run * 0.12; px += run * 0.0; py -= run * 0.045; pz += run * 0.03;
      }
      const thr = bump(toss, 0, 0.5); py -= draw * 0.2 + thr * 0.12 + dip; rx -= draw * 0.6 + thr * 0.3;
      body.position.set(px + bx - sx * 0.35 * (0.3 + 0.7 * h), py + by + breathe + sy * 0.3 * (0.3 + 0.7 * h) - (1 - lit) * 0, pz); body.rotation.set(rx + sy * 0.6 * h, ry + sx * 0.7 * h, rz + sx * 0.6 * h, 'YXZ'); rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
      body.visible = !(g.scope && e.ads > 0.92);
    },
  };
}
