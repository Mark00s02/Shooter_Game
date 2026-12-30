// First-person hands and weapon, drawn in their own small scene on top of the world so they never poke into walls.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WEAPONS } from './weapons.js';
import { FIT, GRIP, wrapGun } from './guns.js';
import { bakeStatic, painted, merge, rounded } from './bake.js';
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
  return side.map(l => { const m = new THREE.Mesh(rounded(merge(l).applyMatrix4(fit), 70, 0.0002), mat); m.frustumCulled = false; return m; });
}

export async function loadView(guns, env, progress = () => {}) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(58, 1, 0.012, 20), sun = new THREE.DirectionalLight('#ffe9c4', 2.6), sky = new THREE.HemisphereLight('#dfe9ff', '#b08a5a', 1.3), lamp = new THREE.PointLight('#ffb050', 0, 3); sun.position.set(-1.2, 2, 1); scene.add(sun, sky, lamp); scene.environment = env; scene.environmentIntensity = 0.6;
  const [left, right] = await loadArms(); progress(); const body = new THREE.Group(), rig = new THREE.Group(); scene.add(body); body.add(rig); rig.add(left, right);
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), new THREE.MeshBasicMaterial({ map: flashTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(2.4, 2, 1.5) })); flash.visible = false; rig.add(flash);
  // Moving parts, each with the way "along the gun" and "down" look from inside its parent.
  const kit = {}; for (const k of Object.keys(WEAPONS)) { const root = guns[k].root, parts = {}; root.updateMatrixWorld(true); root.traverse(o => { const n = o.name.replace(/_\d+$/, ''); if (/^(Magazine|Slide|Bolt|Pump|Charging_Handle)$/.test(n) && !parts[n]) { const inv = o.parent.matrixWorld.clone().invert(); parts[n] = { o, rest: o.position.clone(), move(x, y, z) { o.position.copy(this.rest).add(new THREE.Vector3(x, y, z).transformDirection(inv).multiplyScalar(Math.hypot(x, y, z) / (o.parent.getWorldScale(new THREE.Vector3()).x / rig.getWorldScale(new THREE.Vector3()).x))); } }; } }); root.visible = false; rig.add(root); kit[k] = { root, parts }; }
  let key = null, kick = 0, cycle = 9, swing = 9, side = 1, flashT = 0, bob = 0, dip = 0, sx = 0, sy = 0, run = 0, lit = 1, toss = 9, look = 9, show = null; const e1 = new THREE.Euler();
  return {
    scene, cam, shell: new THREE.Vector3(0.05, 0.02, -0.05),
    shot() { kick = Math.min(1.6, kick + 1); cycle = 0; flashT = 0.045; flash.rotation.z = Math.random() * 6; }, swing() { swing = 0; side = -side; look = 9; }, inspect() { look = 0; }, skin(tex) { for (const k of Object.keys(WEAPONS)) wrapGun(guns[k].root, tex); }, land(v) { dip = Math.min(0.06, v * 0.006); }, toss() { toss = 0; },
    look(dx, dy) { sx = clamp(sx + dx, -0.09, 0.09); sy = clamp(sy + dy, -0.07, 0.07); },
    showcase(k) { show = k; },
    update(dt, e, inSun, aspect) {
      cam.aspect = aspect; const k = show || e.load[e.slot], g = WEAPONS[k], fit = FIT[k], { root, parts } = kit[k]; if (k !== key) { if (key) kit[key].root.visible = false; root.visible = true; key = k; kick = 0; cycle = 9; swing = look = 9; for (const p of Object.values(parts)) p.move(0, 0, 0); }
      lit += ((inSun ? 1 : 0.32) - lit) * Math.min(1, dt * 7); sun.intensity = 2.6 * (show ? 1 : lit); sky.intensity = 1.3 * (0.5 + 0.5 * lit); left.visible = right.visible = !show; flash.visible = false;
      if (show) { cam.fov = 40; cam.updateProjectionMatrix(); const size = guns[k].still.boundingSphere || (guns[k].still.computeBoundingSphere(), guns[k].still.boundingSphere), t = performance.now() / 1000, s = 0.2 / size.radius; root.position.copy(size.center).negate(); body.position.set(aspect * 0.17, -0.02, -0.85); body.rotation.set(0.12, 1.2 + Math.sin(t * 0.5) * 0.6, g.melee ? -0.9 : 0, 'XYZ'); rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); rig.scale.setScalar(s); return; }
      rig.scale.setScalar(1); root.position.set(0, 0, 0); kick *= Math.exp(-dt * 13); cycle += dt; swing += dt; toss += dt; flashT -= dt; look += dt; if (e.ads > 0.1 || e.reloading || cycle < 0.1) look = 9; dip *= Math.exp(-dt * 7); sx *= Math.exp(-dt * 9); sy *= Math.exp(-dt * 9);
      const sp = Math.hypot(e.vx, e.vz), a = ease(e.ads), h = 1 - a; run += ((e.sprinting ? 1 : 0) - run) * Math.min(1, dt * 9); if (e.ground) bob += dt * (3.5 + sp * 1.25); const amp = Math.min(1, sp / 6) * (0.15 + 0.85 * h) * (1 + run), bx = Math.cos(bob) * 0.008 * amp, by = -Math.abs(Math.sin(bob)) * 0.011 * amp, draw = ease(clamp(e.draw / 0.42, 0, 1)), breathe = Math.sin(performance.now() / 900) * 0.0016 * h;
      cam.fov = 58 - 12 * a; cam.updateProjectionMatrix();
      let px, py, pz, rx = 0, ry = 0, rz = 0; const peek = hold(look, 0, 0.35, 2.2, 2.6), d = draw; if (g.melee) {
        // The arm stays low while the blade turns about the grip. Each kind of blade has its own stroke.
        const G = GRIP[k], t = clamp(swing / Math.min(0.55, 60 / g.rpm), 0, 1), on = t < 1, w = on ? Math.sin(t * Math.PI) : 0, go = on ? ease(clamp(t * 2.6, 0, 1)) * (1 - ease(clamp(t * 2.4 - 1.4, 0, 1))) : 0; let tip = 0, roll = 0, spin = 0;
        px = 0.17 + run * 0.02; py = -0.17 - run * 0.03; pz = -0.36; rx = -0.55 + run * 0.3; ry = 0.15; rz = 0.25;
        if (g.anim === 'stab' && side > 0) { pz -= go * 0.2; px -= go * 0.11; py += go * 0.05; tip = -go * 0.95; roll = -go * 0.25; }
        else if (g.anim === 'chop') { const up = on ? bump(t, 0, 0.35) : 0; tip = up * 0.7 - go * 1.05; py += up * 0.09 - go * 0.03; pz -= go * 0.12; px -= go * 0.08; }
        else if (g.anim === 'heavy') { const up = on ? bump(t, 0, 0.42) : 0, hit = on ? hold(t, 0.22, 0.42, 0.55, 1) : 0; tip = up * 0.95 - hit * 1.15; py += up * 0.13 - hit * 0.05; pz -= hit * 0.14; px -= 0.05 + hit * 0.08; roll = 0.12; }
        else if (g.anim === 'swing') { const s = side, back = on ? bump(t, 0, 0.3) : 0; roll = -back * 0.5 * s + go * 1.5 * s; tip = -go * 0.75; px += back * 0.06 * s - go * 0.16 * s - 0.05; pz -= w * 0.12; ry += go * 0.3 * s; }
        else { roll = go * 1.25 * side; tip = -go * 0.55; px -= go * 0.2 * (side > 0 ? 1 : 0.4); pz -= w * 0.12; py += w * 0.06; }
        if (g.anim === 'stab') spin = d * 6.28; // a knife is flipped into the hand
        tip += peek * 0.35; roll += peek * 0.5; const show2 = peek * Math.sin(look * 2.4) * 1.2; px -= peek * 0.06; py += peek * 0.05;
        root.rotation.set(tip + spin, (G.turn ?? Math.PI) + show2, roll, 'ZXY'); root.position.set(0, -G.y, 0).applyEuler(root.rotation);
        right.position.set(0, 0, 0); right.rotation.set(0.35, 0, 0); left.visible = g.two === true && toss > 0.5; if (left.visible) { left.position.set(0, G.left - G.y, 0).applyEuler(root.rotation); left.rotation.set(0.45, 0.35, 0); }
      } else {
        const R = e.reloading ? 1 - e.reloading / e.reloadLen : -1, long = !fit.short, kind = g.anim, dry = e.dry; px = 0.095 * h; py = (long ? -0.105 : -0.1) * h - fit.sight * a; pz = (long ? -0.27 : -0.4) * h + ((long ? -0.2 : -0.36) - (fit.back || 0)) * a; ry = 0.02 * h;
        const lp = new THREE.Vector3().fromArray(fit.fore || fit.hand), rp = new THREE.Vector3().fromArray(fit.hand), mag = parts.Magazine, handle = parts.Slide || parts.Charging_Handle || parts.Bolt, well = new THREE.Vector3(0, -0.11, long ? 0 : 0.02); let tip = 0; mag?.move(0, 0, 0); handle?.move(0, 0, 0);
        if (R >= 0 && g.shells) { // one shell at a time into the tube
          tip = 0.6; rx = 0.1; lp.lerp(new THREE.Vector3(0, -0.07, 0.03 + 0.05 * Math.sin(R * 6.28)), 0.9); lp.y -= bump(R, 0, 0.6) * 0.09; rz = bump(R, 0.55, 0.8) * 0.06; }
        else if (R >= 0) {
          const near = hold(R, 0.06, 0.2, 0.66, 0.78), out = hold(R, 0.2, 0.36, 0.46, 0.64), seat = bump(R, 0.6, 0.72), rack = dry ? bump(R, 0.76, 0.93) : 0; tip = hold(R, 0, 0.14, 0.84, 1); lp.lerp(well, near);
          if (kind === 'ak') { // the magazine rocks forward out of its catch; the bolt is on the far side, so the hand goes over the top
            lp.y -= out * 0.22; lp.z -= out * 0.09; mag?.move(0, -out * 0.24, -out * 0.1); tip *= 1.25; rx = -tip * 0.1; ry -= rack * 0.35; rz += rack * 0.75; handle?.move(0, 0, rack * 0.055); lp.x += rack * 0.035; lp.y += rack * 0.085; lp.z += rack * 0.14; }
          else if (kind === 'smg') { // muzzle up, and the bolt is slapped shut from above
            const slap = bump(R, 0.78, 0.9); rx = tip * 0.34; lp.y -= out * 0.24; mag?.move(0, -out * 0.26, 0); lp.y += slap * 0.13; lp.x -= slap * 0.03; handle?.move(0, 0, dry ? hold(R, 0.05, 0.12, 0.84, 0.88) * 0.05 : 0); rz += bump(R, 0.85, 0.95) * 0.1; tip *= 0.8; }
          else if (kind === 'drum') { // heavy: the gun rolls right over and the drum comes off to the side
            tip *= 1.5; py -= tip * 0.02; lp.x -= out * 0.13; lp.y -= out * 0.2; mag?.move(-out * 0.14, -out * 0.24, 0); lp.y += seat * 0.05; handle?.move(0, 0, rack * 0.06); lp.lerp(new THREE.Vector3(-0.02, 0.05, -0.03), rack); }
          else if (kind === 'bolt') { // new magazine, then the right hand works the bolt
            const pull = bump(R, 0.72, 0.98); lp.y -= out * 0.24; mag?.move(0, -out * 0.26, out * 0.03); parts.Bolt?.move(0, 0, pull * 0.08); rp.lerp(new THREE.Vector3(0.05, 0.02, 0.09 + pull * 0.07), hold(R, 0.66, 0.74, 0.94, 1)); }
          else if (kind === 'pistol' || kind === 'uzi') { // the empty magazine falls free while the hand fetches the next
            const fall = clamp((R - 0.12) / 0.2, 0, 1), up = ease(clamp((R - 0.42) / 0.2, 0, 1)); mag?.move(0, R < 0.42 ? -fall * fall * 0.5 : -(1 - up) * 0.24, 0); lp.y -= hold(R, 0.1, 0.3, 0.42, 0.62) * 0.22; lp.x -= hold(R, 0.1, 0.3, 0.42, 0.62) * 0.05; rx = tip * 0.2; ry += tip * 0.2; const open = dry ? hold(R, 0, 0.02, 0.8, 0.84) : 0; handle?.move(0, 0, open * (parts.Slide ? 0.035 : 0.04)); rx += bump(R, 0.8, 0.92) * (dry ? 0.09 : 0); tip *= 0.7; lp.y += seat * 0.02; }
          else { lp.y -= out * 0.24; lp.z += out * 0.06; mag?.move(0, -out * 0.26, out * 0.05); handle?.move(0, 0, rack * 0.045); lp.y += rack * 0.05; lp.z += rack * 0.12; lp.x -= rack * 0.03; }
          py += seat * 0.012; rx += seat * 0.03; // the click as it seats
        } else {
          const back = cycle < 0.09 && !g.shells && kind !== 'bolt' ? 1 - cycle / 0.09 : 0, empty = parts.Slide && !e.ammo[e.slot] ? 1 : 0; handle?.move(0, 0, Math.max(back, empty) * (parts.Slide ? 0.035 : 0.05));
          if (parts.Pump) { const p = bump(cycle, 0.22, 0.6); parts.Pump.move(0, 0, p * 0.07); lp.z += p * 0.07; tip = p * 0.12; rx += p * 0.05; }
          if (kind === 'bolt') { const p = bump(cycle, 0.4, 0.9), near = hold(cycle, 0.28, 0.42, 0.9, 1.05); parts.Bolt?.move(0, 0, p * 0.08); rp.lerp(new THREE.Vector3(0.05, 0.02, 0.09 + p * 0.07), near); tip = near * 0.3; }
        }
        rx += tip * 0.16; rz -= tip * 0.42; ry += tip * 0.22; px += tip * 0.01 * h; py -= tip * 0.01;
        // Looking the weapon over: one side, then the other.
        const turn = peek * Math.cos(clamp((look - 0.9) / 0.8, 0, 1) * Math.PI); ry += turn * 0.75; rz += peek * (0.35 - turn * 0.45); rx += peek * 0.12; px -= peek * 0.05; py += peek * 0.03; pz -= peek * 0.06;
        // Both hands wrap a pistol; on a long gun the left hand turns palm-up under the handguard.
        right.position.copy(rp); right.rotation.set(0, 0, 0); left.position.copy(lp); if (long) left.rotation.set(0.5, 0.3, -0.75); else left.rotation.set(0, 0, 0); left.position.x += long ? 0.006 : 0; root.rotation.set(0, 0, 0);
        const heavy = g.kick[0] > 2, kb = kick * (heavy ? 1.7 : 1), snap = !long; pz += kb * (0.016 + 0.016 * h) * (snap ? 0.7 : 1); rx += kb * (0.012 + 0.045 * h) * (snap ? 1.6 : 1); py += kb * 0.003 * h; rz += kb * (kind === 'uzi' ? 0.03 : 0.008) * Math.sin(cycle * 90 + e.heat);
        flash.visible = flashT > 0 && !g.quiet; flash.position.fromArray(fit.muzzle); flash.position.z -= 0.03; flash.scale.setScalar(heavy ? 1.6 : 1); lamp.intensity = flash.visible ? 1.4 : 0; lamp.position.set(px, py + 0.05, pz - 0.5);
        rx += run * 0.12; ry += run * 0.62; rz += run * 0.12; py -= run * 0.045; pz += run * 0.03;
        if (long) { rz += d * 0.5; ry += d * 0.4; } else rx -= d * 0.7; // rifles swing up from the side, pistols from the hip
      }
      const thr = bump(toss, 0, 0.5); py -= draw * 0.2 + thr * 0.12 + dip; rx -= draw * 0.6 + thr * 0.3;
      body.position.set(px + bx - sx * 0.35 * (0.3 + 0.7 * h), py + by + breathe + sy * 0.3 * (0.3 + 0.7 * h) - (1 - lit) * 0, pz); body.rotation.set(rx + sy * 0.6 * h, ry + sx * 0.7 * h, rz + sx * 0.6 * h, 'YXZ'); rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
      body.visible = !(g.scope && e.ads > 0.92) && !e.busy; // both hands are on the bomb
    },
  };
}
