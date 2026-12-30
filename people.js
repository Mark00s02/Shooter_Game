// Soldiers: walk cycles from the model's own animations, then arms and legs are bent to hold the gun and to crouch.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { WEAPONS } from './weapons.js';
import { FIT, GRIP } from './guns.js';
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

// A thin mask that follows the front of the head, so any picture of a face can be laid over it. In the head bone's own space.
function faceMask(root, i) {
  root.updateMatrixWorld(true); const body = root.getObjectByName('Baked'), head = root.getObjectByName('Head'), ray = new THREE.Raycaster(), N = 14, c = head.getWorldPosition(V()), y0 = i ? c.y + 0.015 : c.y - 0.02, H = i ? 0.2 : 0.245, X = i ? 0.098 : 0.09, pos = [], uv = [], idx = [], depth = [];
  // Only the head's own triangles, frozen in place: testing the whole body for every ray takes seconds.
  const near = [], ix = body.geometry.index, w = [V(), V(), V()]; for (let t = 0; t < ix.count; t += 3) { w.forEach((p, k) => body.getVertexPosition(ix.getX(t + k), p).applyMatrix4(body.matrixWorld)); if (w.some(p => p.y > y0 - 0.05)) w.forEach(p => near.push(p.x, p.y, p.z)); } const face = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(near, 3)));
  for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) { const u = x / N, v = y / N; ray.set(a.set((u - 0.5) * 2 * X, y0 + v * H, 1), b.set(0, 0, -1)); const hit = ray.intersectObject(face)[0]; depth.push(hit ? hit.point.z : -9); }
  const deep = depth.map((z, k) => { const near = [k, k - 1, k + 1, k - N - 1, k + N + 1].map(j => depth[j]).filter(z => z > -5); return near.length ? near.reduce((s, z) => s + z) / near.length * 0.5 + Math.max(...near) * 0.5 : c.z; });
  for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) { const k = y * (N + 1) + x; pos.push((x / N - 0.5) * 2 * X, y0 + y / N * H, deep[k] + 0.006); uv.push(x / N, y / N); if (x < N && y < N) idx.push(k, k + 1, k + N + 2, k, k + N + 2, k + N + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.applyMatrix4(head.matrixWorld.clone().invert()); g.computeVertexNormals(); return g;
}

export async function loadPeople(scene, guns, skins, progress = () => {}) {
  const gl = new GLTFLoader(), src = await Promise.all(['adv', 'swat'].map(async (n, i) => { const g = await gl.loadAsync(`assets/people/${n}.glb`); bakeSkinned(g.scene, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05 }), (k, name) => TEAM[i][name] ? k.set(TEAM[i][name]) : k, name => !/Skin|Eye|Hair|Visor/.test(name)); g.face = faceMask(g.scene, i); progress(); return g; }));
  const shade = new THREE.CanvasTexture((() => { const k = document.createElement('canvas'); k.width = k.height = 64; const x = k.getContext('2d'), g = x.createRadialGradient(32, 32, 4, 32, 32, 31); g.addColorStop(0, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return k; })());
  const gunMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.3 }), up = V(), tmp = V(), tq = new THREE.Quaternion(), e1 = new THREE.Euler();

  // Everyone on the other side wears the enemy look, whichever team they are.
  return function person(ent, foe) {
    const who = foe ? 'foe' : 'pal', g = src[foe ? 1 : 0], root = clone(g.scene), bones = {}, mixer = new THREE.AnimationMixer(root), acts = {}; root.traverse(o => { bones[o.name] = o; if (o.isMesh) { o.material = o.material.clone(); o.frustumCulled = false; root.body = o; } });
    for (const n of g.animations) { const k = n.name.split('|').pop(); acts[k] = mixer.clipAction(n); } acts.Death.setLoop(THREE.LoopOnce); acts.Death.clampWhenFinished = true;
    // The mixer skips values that did not change, so the bones bent by hand go back to its last pose before each update.
    const bent = ['Body', ...['L', 'R'].flatMap(s => ['UpperLeg', 'LowerLeg', 'UpperArm', 'LowerArm'].map(n => n + s))].map(n => ({ o: bones[n], p: bones[n].position.clone(), q: bones[n].quaternion.clone() })), animate = dt => { for (const b of bent) { b.o.position.copy(b.p); b.o.quaternion.copy(b.q); } mixer.update(dt); for (const b of bent) { b.p.copy(b.o.position); b.q.copy(b.o.quaternion); } };
    const gun = new THREE.Mesh(guns.m4.still, gunMat), blob = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false })); gun.frustumCulled = false; scene.add(root, gun, blob); const plain = root.body.geometry, dressed = g.scene.getObjectByName('Baked').userData.dressed, mask = new THREE.Mesh(g.face, new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1 })), gunSkin = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.2 }); mask.frustumCulled = false; bones.Head.add(mask); let swing = 9, throwing = 9, side = 1;
    let now = null, was = true, held = null, kick = 0, lit = 1, since = 9; const play = (k, fade = 0.16) => { if (now === k) return; acts[k].reset().setEffectiveWeight(1).fadeIn(now ? fade : 0).play(); if (now) acts[now].fadeOut(fade); now = k; };
    const p = {
      ent, foe, muzzle: V(), head: V(), shot() { kick = 1; since = 0; }, swing() { swing = 0; side = -side; }, toss() { throwing = 0; },
      dress() { const f = skins.tex(who + 'Face'), t = skins.tex(who + 'Body'), w = skins.tex(who + 'Gun'), m = root.body.material; mask.visible = !!f; mask.material.map = f; mask.material.needsUpdate = true; root.body.geometry = t ? dressed : plain; m.map = t; m.needsUpdate = true; gunSkin.map = w; gunSkin.needsUpdate = true; gun.material = w ? gunSkin : gunMat; },
      show(on) { root.visible = gun.visible = blob.visible = on; },
      update(dt, seen = true) {  // out of view: keep the walk cycle going, skip the posing and drawing
        const e = ent, sp = Math.hypot(e.vx, e.vz); root.position.set(e.x, e.y, e.z); if (e.alive) root.rotation.y = e.yaw + Math.PI; blob.position.set(e.x, e.y + 0.03, e.z); p.head.set(e.x, e.y + 1.95 - 0.6 * e.crouch, e.z);
        if (e.alive && !was) { mixer.stopAllAction(); now = null; } was = e.alive;
        const inSun = castWorld(e.x, e.y + 1.4, e.z, SUN.x, SUN.y, SUN.z, 60).n ? 0.5 : 1; lit += (inSun - lit) * Math.min(1, dt * 8); root.body.material.color.setScalar(lit * 1.25); mask.material.color.setScalar(lit * 1.1); swing += dt; throwing += dt; since += dt;
        if (!e.alive) { play('Death', 0.1); animate(dt); gun.visible = false; root.body.visible = seen; mask.visible = seen && !!mask.material.map; return; }
        const s = Math.sin(e.yaw), k = Math.cos(e.yaw), f = -s * e.vx - k * e.vz, r = k * e.vx - s * e.vz;
        play(sp < 0.4 ? 'Idle_Gun' : Math.abs(f) >= Math.abs(r) * 0.9 ? f < 0 ? 'Run_Back' : sp < 2.7 ? 'Walk' : 'Run' : r > 0 ? 'Run_Right' : 'Run_Left'); if (sp >= 0.4) acts[now].timeScale = clamp(sp / (now === 'Walk' ? 1.7 : 5), 0.5, 1.6); animate(dt);
        root.body.visible = seen; mask.visible = seen && !!mask.material.map; if (!seen) { gun.visible = false; p.muzzle.set(e.x - s * 0.7, e.y + 1.4, e.z - k * 0.7); return; }
        // Crouch: drop the hips and let the legs fold to keep the feet where the walk put them.
        root.updateMatrixWorld(true); up.set(0, 1, 0);
        if (e.crouch > 0.02) { const feet = ['L', 'R'].map(x => bones['LowerLeg' + x + '_end'].getWorldPosition(V())); const h = bones.Body, w = h.getWorldPosition(tmp); w.y -= 0.42 * e.crouch; h.parent.worldToLocal(w); h.position.copy(w); h.updateWorldMatrix(false, true); const knee = V().set(-s, 0.1, -k); ['L', 'R'].forEach((x, i) => reach(bones['UpperLeg' + x], bones['LowerLeg' + x], bones['LowerLeg' + x + '_end'], feet[i], knee)); }
        // Gun in front of the chest along the aim, both hands brought to it.
        const key = e.load[e.slot], fit = FIT[key]; if (held !== key) { held = key; gun.geometry = guns[key].still; } gun.visible = root.visible; kick = Math.max(0, kick - dt * 9);
        const W = WEAPONS[key], low = e.sprinting ? 1 : 0, R = e.reloading ? clamp(1 - e.reloading / (e.reloadLen || 1), 0, 1) : -1, busy = R >= 0 ? Math.sin(R * Math.PI) ** 0.5 : 0, chest = bones.Chest.getWorldPosition(V()), right = V().set(k, 0, -s), ahead = V().set(-s, 0, -k); tq.setFromEuler(e1.set((e.sprinting ? -0.5 : e.pitch) - busy * 0.35, e.yaw + low * 0.7, busy * 0.35, 'YXZ'));
        const at = tmp.set(fit ? 0.07 : 0.2, (fit?.short ? 0.12 : 0.05) - low * 0.12 - busy * 0.04, fit?.short ? -0.5 : fit ? -0.34 + kick * 0.05 : -0.38).applyQuaternion(tq).add(chest); gun.position.copy(at); gun.quaternion.copy(tq); const hand = V(), fore = V();
        if (fit) { gun.updateMatrixWorld(); hand.fromArray(fit.hand).applyMatrix4(gun.matrixWorld); fore.fromArray(fit.fore || fit.hand);
          // The left hand drops to the belt for a magazine, feeds shells, or works the pump; the right hand works a bolt.
          if (R >= 0) { const go = W.shells ? 0.5 + 0.5 * Math.sin(R * 6.28) : clamp(Math.min(R / 0.25, (0.8 - R) / 0.2), 0, 1); fore.applyMatrix4(gun.matrixWorld).lerp(V().copy(chest).addScaledVector(right, -0.16).addScaledVector(ahead, 0.18).setY(chest.y - (W.shells ? 0.2 : 0.42)), go); } else { if (W.anim === 'pump' && since < 0.65) fore.z += Math.sin(clamp((since - 0.2) / 0.4, 0, 1) * Math.PI) * 0.12; fore.applyMatrix4(gun.matrixWorld); if (W.anim === 'bolt' && since < 1.1) hand.addScaledVector(V().set(0, 0.09, 0.06 * Math.sin(since * 9)).applyQuaternion(tq), Math.sin(clamp((since - 0.3) / 0.7, 0, 1) * Math.PI)); }
        } else { // blades: chopped down, swept across or thrust, about the grip
          const D = Math.min(0.55, 60 / W.rpm), t = clamp(swing / D, 0, 1), go = t < 1 ? Math.sin(t * Math.PI) : 0, wind = t < 0.35 ? Math.sin(t / 0.35 * Math.PI) : 0, G = GRIP[key]; hand.copy(at);
          if (W.anim === 'heavy' || W.anim === 'chop') { gun.rotateX(-0.35 + wind * 1 - go * 1.4); hand.y += wind * 0.35; } else if (W.anim === 'stab') { gun.rotateX(-0.5 - go * 1); hand.addScaledVector(ahead, go * 0.22); } else { gun.rotateX(-0.5 - go * 0.6); gun.rotateZ(go * 1.4 * side); hand.addScaledVector(right, -go * 0.35 * side); }
          gun.rotateY(G.turn ?? Math.PI); gun.position.copy(V().set(0, -G.y, 0).applyQuaternion(gun.quaternion)).add(hand); gun.updateMatrixWorld(); if (W.two) fore.set(0, G.left, 0).applyMatrix4(gun.matrixWorld); else fore.copy(chest).addScaledVector(right, -0.3).addScaledVector(ahead, 0.22).setY(chest.y - 0.18); }
        if (throwing < 0.6) { const t = throwing / 0.6; fore.copy(chest).addScaledVector(right, -0.22).addScaledVector(ahead, -0.25 + t * 0.95).setY(chest.y + 0.15 + Math.sin(t * Math.PI) * 0.45); }
        if (e.busy) { gun.visible = false; const wiggle = Math.sin(performance.now() / 90) * 0.04; hand.copy(root.position).addScaledVector(ahead, 0.5).addScaledVector(right, 0.12 + wiggle).setY(e.y + 0.25); fore.copy(root.position).addScaledVector(ahead, 0.5).addScaledVector(right, -0.12 + wiggle).setY(e.y + 0.25); } // kneeling over the bomb
        const pole = V().set(right.x * 0.6, -1, right.z * 0.6); reach(bones.UpperArmR, bones.LowerArmR, bones.WristR, hand, pole); pole.set(-right.x * 0.4, -1, -right.z * 0.4); reach(bones.UpperArmL, bones.LowerArmL, bones.WristL, fore, pole);
        p.muzzle.fromArray(fit?.muzzle || [0, 0, 0]).applyMatrix4(gun.matrixWorld);
      },
      remove() { scene.remove(root, gun, blob); root.body.material.dispose(); mask.material.dispose(); gunSkin.dispose(); root.body.skeleton.dispose(); },
    }; p.dress(); return p;
  };
}
