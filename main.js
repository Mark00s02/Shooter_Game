import * as THREE from 'three';
import { buildWorld, SUN } from './world.js';
import { loadGuns } from './guns.js';
import { loadPeople } from './people.js';
import { loadView } from './view.js';
import { makeFx } from './fx.js';
import { loadAudio, startAudio, setVolume, play, whoosh, beep } from './audio.js';
import { WEAPONS, SLOTS } from './weapons.js';
import { newMatch, step, idle, eyeY, gunOf, castWorld, clamp } from './sim.js';
import * as hud from './hud.js';

const $ = id => document.getElementById(id), FOV = 74, saved = (() => { try { return JSON.parse(localStorage.dustline) || {}; } catch { return {}; } })();
const opt = { load: ['m4', 'pistol', 'kabar'], level: 'normal', sens: 1, vol: 0.7, ...saved }; if (!Array.isArray(opt.load) || !opt.load.every((k, i) => SLOTS[i]?.includes(k)) || opt.load.length !== 3) opt.load = ['m4', 'pistol', 'kabar']; if (!['easy', 'normal', 'hard'].includes(opt.level)) opt.level = 'normal';
const save = () => { try { localStorage.dustline = JSON.stringify(opt); } catch { /* private window: settings just last this visit */ } };

// Integrated graphics get more pixels instead of smoothed edges: smoothing costs them a third of the frame.
const weak = (() => { const gl = document.createElement('canvas').getContext('webgl2'), x = gl?.getExtension('WEBGL_debug_renderer_info'), n = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : ''; gl?.getExtension('WEBGL_lose_context')?.loseContext(); return /Intel|Radeon\(TM\) Graphics|Vega/i.test(n) && !/Arc/i.test(n); })();
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: !weak, powerPreference: 'high-performance' }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.88; renderer.autoClear = false;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(FOV, 1, 0.06, 400); cam.rotation.order = 'YXZ'; let ratio = Math.min(devicePixelRatio, 1.25);
const size = () => { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; }; addEventListener('resize', size); size();

let done = 0; const tick = () => { $('bar').style.width = ++done / 46 * 100 + '%'; };
const [guns] = await Promise.all([loadGuns(tick), buildWorld(scene, renderer, tick), loadAudio()]), person = await loadPeople(scene, guns, tick), view = await loadView(guns, scene.environment, tick), fx = makeFx(scene);
const frags = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(guns.frag.still, new THREE.MeshStandardMaterial({ vertexColors: true })); m.scale.setScalar(1.4); m.visible = false; scene.add(m); return m; });

let state = 'menu', m = null, people = [], look = { yaw: 0, pitch: 0 }, shake = 0, quick = null, prev = 1, streak = 0, streakAt = -9, killer = null, slow = 0, pick = 0, tags = []; const keys = new Set(), taps = new Set(), mouse = { fire: false, aim: false }, cmd = idle(), V = () => new THREE.Vector3(), side = V(), at = V();

function begin() {
  people.forEach(p => p.remove()); fx.clear(); hud.reset(); m = newMatch({ level: opt.level, load: opt.load }); look.yaw = m.player.yaw; look.pitch = 0; people = m.ents.map(e => (e === m.player ? null : person(e))).filter(Boolean); for (const e of m.ents) e.body = people.find(p => p.ent === e);
  $('tags').replaceChildren(...(tags = people.filter(p => p.ent.team === 0).map(p => { const d = document.createElement('div'); d.textContent = p.ent.name; d.p = p; return d; }))); view.showcase(null); killer = null; quick = null; streak = 0; resume();
}
function screen(s) { state = s; document.body.dataset.state = s; keys.clear(); taps.clear(); mouse.fire = mouse.aim = false; }
function resume() { startAudio(opt.vol); screen('play'); $('c').requestPointerLock?.()?.catch?.(() => {}); }
function openMenu(inMatch) { screen(inMatch ? 'pause' : 'menu'); document.exitPointerLock?.(); }
function finish() { const [a, b] = m.score, w = a > b; $('verdict').textContent = a === b ? 'STALEMATE' : w ? 'VICTORY' : 'DEFEAT'; $('verdict').className = w ? 'ally' : a === b ? '' : 'foe'; hud.board(m, $('final')); screen('over'); document.exitPointerLock?.(); beep(w ? 660 : 220, 0.6, 0.25); }

// ---------- menu ----------
const bars = g => g.melee ? [['DAMAGE', g.dmg / 100], ['SPEED', g.rpm / 130], ['REACH', g.reach / 3]] : [['DAMAGE', Math.min(1, g.dmg * (g.pellets || 1) / 110)], ['FIRE RATE', g.rpm / 1050], ['RANGE', Math.min(1, g.range / 60)], ['CONTROL', clamp(1.1 - g.kick[0] / 3, 0.08, 1)], ['MOBILITY', (g.move - 0.75) / 0.3]];
function menu() {
  $('slots').replaceChildren(...SLOTS.map((list, s) => { const f = document.createElement('fieldset'), l = document.createElement('legend'); l.textContent = ['PRIMARY', 'SIDEARM', 'BLADE'][s]; f.append(l, ...list.map(k => { const b = document.createElement('button'); b.textContent = WEAPONS[k].name; b.type = 'button'; b.setAttribute('aria-pressed', opt.load[s] === k); b.onclick = () => { opt.load[s] = k; pick = s; if (m && !m.over) m.player.next = [...opt.load]; save(); menu(); }; b.onpointerenter = () => show(k); return b; })); return f; }));
  $('levels').replaceChildren(...['easy', 'normal', 'hard'].map(k => { const b = document.createElement('button'); b.textContent = k.toUpperCase(); b.type = 'button'; b.setAttribute('aria-pressed', opt.level === k); b.onclick = () => { opt.level = k; save(); menu(); }; return b; })); show(opt.load[pick]);
}
function show(k) { const g = WEAPONS[k]; if (state !== 'play') view.showcase(k); $('gname').textContent = g.name; $('stats').replaceChildren(...bars(g).map(([n, v]) => { const d = document.createElement('div'), i = document.createElement('i'); d.textContent = n; i.style.setProperty('--v', clamp(v, 0.04, 1)); d.append(i); return d; })); }
$('slots').onpointerleave = () => show(opt.load[pick]); $('go').onclick = begin; $('again').onclick = begin; $('back').onclick = () => { screen('menu'); menu(); }; $('resume').onclick = () => { view.showcase(null); resume(); }; $('quit').onclick = () => { people.forEach(p => p.remove()); people = []; tags = []; m = null; screen('menu'); menu(); };
for (const [id, k] of [['sens', 'sens'], ['vol', 'vol']]) { $(id).value = opt[k]; $(id).oninput = e => { opt[k] = +e.target.value; setVolume(opt.vol); save(); }; }

// ---------- input ----------
const GAME = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'Tab', 'ShiftLeft', 'KeyC', 'KeyR', 'KeyG', 'KeyV', 'KeyQ', 'KeyB', 'Digit1', 'Digit2', 'Digit3', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
addEventListener('keydown', e => { if (state !== 'play') return; if (GAME.has(e.code)) e.preventDefault(); if (e.repeat) return; keys.add(e.code); taps.add(e.code); const p = m.player; if (/^Digit[123]$/.test(e.code)) swap(e.code.at(-1) - 1); if (e.code === 'KeyQ') swap(prev); if (e.code === 'KeyV' && !quick && p.alive) quick = { back: p.slot, t: 0 }; if (e.code === 'KeyB' || e.code === 'KeyP') { openMenu(true); menu(); } });
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); mouse.fire = mouse.aim = false; if (state === 'play') openMenu(true), menu(); });
const swap = s => { if (m.player.slot !== s) { prev = m.player.slot; cmd.slot = s; } };
addEventListener('mousedown', e => { if (state !== 'play') return; if (!document.pointerLockElement) $('c').requestPointerLock?.()?.catch?.(() => {}); if (e.button === 0) { mouse.fire = true; taps.add('fire'); } if (e.button === 2) mouse.aim = true; }); addEventListener('mouseup', e => { if (e.button === 0) mouse.fire = false; if (e.button === 2) mouse.aim = false; }); addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => { if (state === 'play' && m.player.alive) swap((m.player.slot + (e.deltaY > 0 ? 1 : 2)) % 3); }, { passive: true });
addEventListener('mousemove', e => { if (state !== 'play' || !document.pointerLockElement) return; const p = m.player, k = 0.0021 * opt.sens / (1 + (gunOf(p).zoom - 1 || 0) * p.ads), dx = clamp(e.movementX, -300, 300) * k, dy = clamp(e.movementY, -300, 300) * k; look.yaw -= dx; look.pitch = clamp(look.pitch - dy, -1.5, 1.5); view.look(-dx * 0.35, -dy * 0.35); });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && state === 'play' && !m.over) { openMenu(true); menu(); } });

function command(dt) {
  const k = c => (keys.has(c) ? 1 : 0); cmd.fwd = k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown'); cmd.side = k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft'); const hit = c => keys.has(c) || taps.has(c); cmd.fire = mouse.fire || taps.has('fire'); cmd.aim = mouse.aim; cmd.sprint = keys.has('ShiftLeft'); cmd.crouch = keys.has('KeyC'); cmd.jump = hit('Space'); cmd.reload = hit('KeyR'); cmd.nade = hit('KeyG'); taps.clear(); // a tap shorter than one frame still counts
  cmd.yaw = look.yaw; cmd.pitch = look.pitch;
  if (quick) { quick.t += dt; if (!m.player.alive) quick = null; else if (quick.t < 0.8) { if (m.player.slot !== 2) cmd.slot = 2; m.player.draw = Math.min(m.player.draw, 0.06); cmd.fire = quick.t < 0.4; } else { cmd.slot = quick.back; quick = null; } }
}

// ---------- what happened this frame ----------
function events() {
  const me = m.player, ear = { x: cam.position.x, z: cam.position.z, yaw: look.yaw };
  for (const v of m.events) {
    const e = v.e, mine = e === me;
    if (v.type === 'shot') {
      e.firedAt = m.clock; const g = v.g; play(g.sound, mine ? { gain: 0.75, rate: g.rate } : { gain: 0.85, rate: g.rate, at: e, ear, reach: 85 }); side.set(Math.cos(e.yaw), 0, -Math.sin(e.yaw));
      if (mine) { view.shot(); shake = Math.min(0.02, shake + g.kick[0] * 0.0022); at.set(0.09 * (1 - e.ads), -0.07, -0.75).applyQuaternion(cam.quaternion).add(cam.position); if (!g.shells && !g.scope) { const s = V().set(0.13, -0.09, -0.5).applyQuaternion(cam.quaternion).add(cam.position); fx.shell(s, side); } } else { e.body.shot(); at.copy(e.body.muzzle); fx.muzzle(at, g.pellets ? 0.75 : 0.5); }
      v.traces.forEach((t, i) => { if (i < 5) fx.tracer(at, t.at, mine ? 7 : 1); if (t.n && t.n.length) fx.impact(t.at, t.n); else if (!t.n && i < 3) { const d = at.distanceTo(side.fromArray(t.at)); if (d < 150) fx.blood(t.at); } });
      if (g.shells && mine) setTimeout(() => play('cock', { gain: 0.5 }), 260);
    } else if (v.type === 'hurt') { if (mine && v.by && v.by !== me) { hud.damageFrom(me, v.by); shake = Math.min(0.05, shake + v.dmg * 0.0006); } if (v.by === me && !mine) { hud.mark(false, v.head); beep(v.head ? 1500 : 980, 0.05, 0.16); } }
    else if (v.type === 'kill') {
      hud.feed(v, me); if (mine) { killer = v.by && v.by !== me ? v.by : null; $('by').textContent = killer ? killer.name : v.by ? 'your own grenade' : 'the fall'; $('with').textContent = killer ? WEAPONS[v.gun]?.name || 'FRAG' : ''; streak = 0; }
      if (v.by === me && !mine) { hud.mark(true); beep(520, 0.16, 0.25); beep(1040, 0.1, 0.12); streak = m.clock - streakAt < 4 ? streak + 1 : 1; streakAt = m.clock; hud.medal(streak > 1 ? ['', '', 'DOUBLE KILL', 'TRIPLE KILL', 'QUAD KILL'][Math.min(4, streak)] : v.head ? 'HEADSHOT' : v.back ? 'BACKSTAB' : '+100', e.name); }
    } else if (v.type === 'swing') { if (mine) { view.swing(); whoosh(); } } else if (v.type === 'reload') { const o = mine ? { gain: 0.6 } : { gain: 0.35, at: e, ear, reach: 16 }; play(v.g.shells ? 'shell' : v.g.slot ? 'reload2' : 'reload', o); }
    else if (v.type === 'empty') { if (mine) play('click', { gain: 0.6 }); } else if (v.type === 'draw') { if (mine) play('cock', { gain: 0.25, rate: 1.3 }); } else if (v.type === 'step' || v.type === 'jump') play('step' + (1 + Math.floor(Math.random() * 4)), mine ? { gain: 0.22 } : { gain: e.team === me.team ? 0.4 : 0.8, at: e, ear, reach: 24 });
    else if (v.type === 'land') { if (mine) view.land(v.v); play('step2', mine ? { gain: 0.4, rate: 0.8 } : { gain: 0.5, at: e, ear, reach: 20 }); } else if (v.type === 'toss') { if (mine) { view.toss(); play('click', { gain: 0.4 }); } } else if (v.type === 'bounce') play('click', { gain: 0.6, rate: 0.7, at: v.n, ear, reach: 25 });
    else if (v.type === 'boom') { fx.boom(v.x, v.y, v.z); play('boom', { gain: 1.3, at: v, ear, reach: 120 }); shake = Math.min(0.09, shake + 0.4 / Math.max(3, Math.hypot(v.x - me.x, v.z - me.z))); } else if (v.type === 'spawn' && mine) { look.yaw = me.yaw; look.pitch = 0; killer = null; } else if (v.type === 'over') finish();
  } m.events.length = 0;
}

function camera(dt) {
  const e = m.player; shake *= Math.exp(-dt * 9); const r = () => (Math.random() - 0.5) * shake;
  if (e.alive) { const g = gunOf(e); cam.position.set(e.x, eyeY(e), e.z); cam.rotation.set(clamp(look.pitch + e.kickP, -1.55, 1.55) + r(), look.yaw + e.kickY + r(), r() * 0.6); cam.fov = 2 * Math.atan(Math.tan(FOV * Math.PI / 360) / (1 + ((g.zoom || 1) - 1) * e.ads * e.ads)) * 180 / Math.PI + (e.sprinting ? 3 : 0); }
  else { const t = Math.min(1, (m.clock - e.deadAt) * 1.6); cam.position.set(e.x, e.y + 1.62 - 1.1 * t * t, e.z); if (killer) { const a = Math.atan2(-(killer.x - e.x), -(killer.z - e.z)); look.yaw += Math.atan2(Math.sin(a - look.yaw), Math.cos(a - look.yaw)) * Math.min(1, dt * 5); look.pitch *= 0.95; } cam.rotation.set(look.pitch + 0.1 * t, look.yaw, t * 0.35); cam.fov = FOV; }
}

const proj = V(), view3 = new THREE.Frustum(), pv = new THREE.Matrix4(), ball = new THREE.Sphere(V(), 1.7);
function names() { for (const d of tags) { const e = d.p.ent; proj.copy(d.p.head).project(cam); const on = e.alive && proj.z < 1 && Math.abs(proj.x) < 1; d.style.display = on && m.player.ads < 0.5 ? '' : 'none'; if (on) d.style.transform = `translate(-50%,-100%) translate(${(proj.x + 1) / 2 * innerWidth}px,${(1 - proj.y) / 2 * innerHeight}px)`; } }

function frame(dt) {
  if (state === 'play') {
    const n = Math.ceil(dt * 60 - 0.01) || 1; command(dt); for (let i = 0; i < n && !m.over; i++) { step(m, cmd, dt / n); cmd.slot = -1; }
    camera(dt); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); view3.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); for (const p of people) { ball.center.set(p.ent.x, p.ent.y + 0.9, p.ent.z); p.update(dt, view3.intersectsSphere(ball)); } events(); if (!m) return; fx.update(dt); m.nades.forEach((g, i) => { const f = frags[i]; if (f) { f.position.set(g.x, g.y, g.z); f.rotation.x += dt * Math.hypot(g.vx, g.vz) * 2; } }); frags.forEach((f, i) => { f.visible = i < m.nades.length; });
    hud.draw(m, dt, look); names(); if (keys.has('Tab')) hud.board(m, $('board')); $('board').hidden = !keys.has('Tab');
  } else if (state === 'menu' || !m) { const t = performance.now() / 1000 * 0.035; cam.position.set(36 + Math.cos(t) * 27, 9.5, 28 + Math.sin(t) * 19); cam.rotation.set(0, 0, 0); cam.lookAt(36, 1, 28); cam.fov = 60; }
  cam.updateProjectionMatrix(); renderer.clear(); renderer.render(scene, cam);
  const e = m?.player; if (state === 'over') return; if (state !== 'play') { view.update(dt, { load: opt.load, slot: 0 }, true, cam.aspect); renderer.clearDepth(); renderer.render(view.scene, view.cam); } else if (e.alive) { view.update(dt, e, !castWorld(e.x, eyeY(e), e.z, SUN.x, SUN.y, SUN.z, 60).n, cam.aspect); renderer.clearDepth(); renderer.render(view.scene, view.cam); }
}

// Slow machines get a softer picture rather than a slower game: resolution only ever steps down, down to half.
let last = performance.now(), avg = 14; function loop(now) { const real = now - last; last = now; frame(clamp(real / 1000, 0.001, 0.05)); if (state === 'play' && real < 200) { avg += (real - avg) * 0.03; slow = avg > 21 ? slow + real : 0; if (slow > 900 && ratio > 0.55) { ratio = Math.max(0.55, ratio * 0.88); size(); slow = 0; avg = 15; } } requestAnimationFrame(loop); }
menu(); { // Draw one of everything now so nothing stutters at first sight.
  const warm = [0, 1].map(t => person({ ...newMatch({ perTeam: 1 }).ents[0], team: t })); warm.forEach(p => p.update(0.01)); renderer.compile(scene, cam); renderer.compile(view.scene, view.cam); frame(0.016); const px = new Uint8Array(4), gl = renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t = performance.now(); for (let i = 0; i < 6; i++) { frame(0.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } const ms = (performance.now() - t) / 6; if (ms > 15) { ratio = Math.max(0.65, ratio * Math.sqrt(15 / ms)); size(); } warm.forEach(p => p.remove()); }
document.body.dataset.state = 'menu'; window.game = { get m() { return m; }, get state() { return state; }, get ratio() { return ratio; }, look, keys, mouse, begin, frame, renderer }; requestAnimationFrame(t => { last = t; loop(t); });
