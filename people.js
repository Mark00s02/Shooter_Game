// Soldiers: walk cycles from the model's own animations, then arms and legs are bent to hold the gun and to crouch.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { WEAPONS } from './weapons.js';
import { FIT } from './guns.js';
import { bakeSkinned } from './bake.js';
import { castWorld, clamp } from './sim.js';
import { SUN } from './world.js';

const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), dir = V(), perp = V(), elbow = V(), t1 = V(), t2 = V(), q = new THREE.Quaternion(), pq = new THREE.Quaternion();
const turn = (bone, from, to) => { q.setFromUnitVectors(from.normalize(), to.normalize()); bone.parent.getWorldQuaternion(pq); bone.quaternion.premultiply(pq).premultiply(q).premultiply(pq.invert()); bone.updateWorldMatrix(false, true); };
// Bends an upper and lower limb so that its end reaches the target, with the joint pointing toward `pole`.
function reach(up, low, end, target, pole) {
  up.getWorldPosition(a); low.getWorldPosition(b); end.getWorldPosition(c); const l1 = a.distanceTo(b), l2 = b.distanceTo(c), d = clamp(a.distanceTo(target), 0.05, l1 + l2 - 0.002); dir.subVectors(target, a).normalize(); perp.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  const k = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1); elbow.copy(a).addScaledVector(dir, k * l1).addScaledVector(perp, Math.sqrt(1 - k * k) * l1);
  turn(up, t1.subVectors(b, a), t2.subVectors(elbow, a)); low.getWorldPosition(b); end.getWorldPosition(c); turn(low, t1.subVectors(c, b), t2.copy(a).addScaledVector(dir, d).sub(b));
}
const TEAM = [{ Brown: '#4c6a86', Brown2: '#33485e', Green: '#22384d', LightGreen: '#2f4a63', Gold: '#7fc6d8' }, { Swat: '#a8482c', Swat_Black: '#33241d', Visor: '#f0a030' }];

export async function loadPeople(scene, guns, progress = () => {}) {
  const gl = new GLTFLoader(), src = await Promise.all(['adv', 'swat'].map(async (n, i) => { const g = await gl.loadAsync(`assets/people/${n}.glb`); bakeSkinned(g.scene, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05 }), (k, name) => TEAM[i][name] ? k.set(TEAM[i][name]) : k); progress(); return g; }));
  const shade = new THREE.CanvasTexture((() => { const k = document.createElement('canvas'); k.width = k.height = 64; const x = k.getContext('2d'), g = x.createRadialGradient(32, 32, 4, 32, 32, 31); g.addColorStop(0, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return k; })());
  const gunMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.3 }), up = V(), tmp = V(), tq = new THREE.Quaternion(), e1 = new THREE.Euler();

  return function person(ent) {
    const g = src[ent.team], root = clone(g.scene), bones = {}, mixer = new THREE.AnimationMixer(root), acts = {}; root.traverse(o => { bones[o.name] = o; if (o.isMesh) { o.material = o.material.clone(); o.frustumCulled = false; root.body = o; } });
    for (const n of g.animations) { const k = n.name.split('|').pop(); acts[k] = mixer.clipAction(n); } acts.Death.setLoop(THREE.LoopOnce); acts.Death.clampWhenFinished = true;
    // The mixer skips values that did not change, so the bones bent by hand go back to its last pose before each update.
    const bent = ['Body', ...['L', 'R'].flatMap(s => ['UpperLeg', 'LowerLeg', 'UpperArm', 'LowerArm'].map(n => n + s))].map(n => ({ o: bones[n], p: bones[n].position.clone(), q: bones[n].quaternion.clone() })), animate = dt => { for (const b of bent) { b.o.position.copy(b.p); b.o.quaternion.copy(b.q); } mixer.update(dt); for (const b of bent) { b.p.copy(b.o.position); b.q.copy(b.o.quaternion); } };
    const gun = new THREE.Mesh(guns.m4.still, gunMat), blob = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false })); gun.frustumCulled = false; scene.add(root, gun, blob);
    let now = null, was = true, held = null, kick = 0, lit = 1; const play = (k, fade = 0.16) => { if (now === k) return; acts[k].reset().setEffectiveWeight(1).fadeIn(now ? fade : 0).play(); if (now) acts[now].fadeOut(fade); now = k; };
    const p = {
      ent, muzzle: V(), head: V(), shot() { kick = 1; },
      show(on) { root.visible = gun.visible = blob.visible = on; },
      update(dt, seen = true) {  // out of view: keep the walk cycle going, skip the posing and drawing
        const e = ent, sp = Math.hypot(e.vx, e.vz); root.position.set(e.x, e.y, e.z); if (e.alive) root.rotation.y = e.yaw + Math.PI; blob.position.set(e.x, e.y + 0.03, e.z); p.head.set(e.x, e.y + 1.95 - 0.6 * e.crouch, e.z);
        if (e.alive && !was) { mixer.stopAllAction(); now = null; } was = e.alive;
        const inSun = castWorld(e.x, e.y + 1.4, e.z, SUN.x, SUN.y, SUN.z, 60).n ? 0.5 : 1; lit += (inSun - lit) * Math.min(1, dt * 8); root.body.material.color.setScalar(lit * 1.25);
        if (!e.alive) { play('Death', 0.1); animate(dt); gun.visible = false; root.body.visible = seen; return; }
        const s = Math.sin(e.yaw), k = Math.cos(e.yaw), f = -s * e.vx - k * e.vz, r = k * e.vx - s * e.vz;
        play(sp < 0.4 ? 'Idle_Gun' : Math.abs(f) >= Math.abs(r) * 0.9 ? f < 0 ? 'Run_Back' : sp < 2.7 ? 'Walk' : 'Run' : r > 0 ? 'Run_Right' : 'Run_Left'); if (sp >= 0.4) acts[now].timeScale = clamp(sp / (now === 'Walk' ? 1.7 : 5), 0.5, 1.6); animate(dt);
        root.body.visible = seen; if (!seen) { gun.visible = false; p.muzzle.set(e.x - s * 0.7, e.y + 1.4, e.z - k * 0.7); return; }
        // Crouch: drop the hips and let the legs fold to keep the feet where the walk put them.
        root.updateMatrixWorld(true); up.set(0, 1, 0);
        if (e.crouch > 0.02) { const feet = ['L', 'R'].map(x => bones['LowerLeg' + x + '_end'].getWorldPosition(V())); const h = bones.Body, w = h.getWorldPosition(tmp); w.y -= 0.42 * e.crouch; h.parent.worldToLocal(w); h.position.copy(w); h.updateWorldMatrix(false, true); const knee = V().set(-s, 0.1, -k); ['L', 'R'].forEach((x, i) => reach(bones['UpperLeg' + x], bones['LowerLeg' + x], bones['LowerLeg' + x + '_end'], feet[i], knee)); }
        // Gun in front of the chest along the aim, both hands brought to it.
        const key = e.load[e.slot], fit = FIT[key]; if (held !== key) { held = key; gun.geometry = guns[key].still; } gun.visible = root.visible; kick = Math.max(0, kick - dt * 9);
        const low = e.sprinting ? 1 : 0, busy = e.reloading ? 0.5 : 0, chest = bones.Chest.getWorldPosition(V()); tq.setFromEuler(e1.set((e.sprinting ? -0.5 : e.pitch) - busy * 0.5, e.yaw + low * 0.7, 0, 'YXZ'));
        const at = tmp.set(fit ? 0.07 : 0.24, (fit?.short ? 0.12 : 0.05) - low * 0.12 - busy * 0.08, fit?.short ? -0.5 : fit ? -0.34 + kick * 0.05 : -0.42).applyQuaternion(tq).add(chest); gun.position.copy(at); gun.quaternion.copy(tq); if (!fit) gun.rotateX(-0.9 - (e.wait > 0.2 ? 0.9 : 0)); gun.updateMatrixWorld();
        const right = V().set(k, 0, -s), hand = V().fromArray(fit ? fit.hand : [0, -0.06, 0]).applyMatrix4(gun.matrixWorld), fore = V().fromArray(fit?.fore || (fit ? fit.hand : [-0.35, -0.2, 0.2])).applyMatrix4(gun.matrixWorld);
        const pole = V().set(right.x * 0.6, -1, right.z * 0.6); reach(bones.UpperArmR, bones.LowerArmR, bones.WristR, hand, pole); pole.set(-right.x * 0.4, -1, -right.z * 0.4); reach(bones.UpperArmL, bones.LowerArmL, bones.WristL, fore, pole);
        p.muzzle.fromArray(fit?.muzzle || [0, 0, 0]).applyMatrix4(gun.matrixWorld);
      },
      remove() { scene.remove(root, gun, blob); },
    }; return p;
  };
}
