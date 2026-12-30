import * as THREE from 'three';
import { createWorld, SUN } from './world.js';
import { loadGuns } from './guns.js';
import { loadPeople } from './people.js';
import { loadView } from './view.js';
import { makeFx } from './fx.js';
import { loadAudio, startAudio, setVolume, play, whoosh, beep } from './audio.js';
import { WEAPONS, SLOTS, validLoad } from './weapons.js';
import { MAPS, MAP, useMap, W, D, SITES } from './map.js';
import { newMatch, step, idle, eyeY, gunOf, castWorld, clamp, aimDir, KILLS_TO_WIN, ROUNDS_TO_WIN, FUSE } from './sim.js';
import * as hud from './hud.js';
import * as skins from './skins.js';
import { net, host, join, leave, newGame, broadcast, receive, report, apply, cleanName } from './net.js';

const $ = id => document.getElementById(id), FOV = 74, saved = (() => { try { return JSON.parse(localStorage.dustline) || {}; } catch { return {}; } })(), MINUTES = [3, 5, 7, 10, 15], LEVELS = ['easy', 'normal', 'hard'], MODES = { tdm: 'Team deathmatch', bomb: 'Plant the bomb' };
const opt = { load: ['m4', 'pistol', 'kabar'], level: 'normal', map: 'dust', mode: 'tdm', minutes: 7, name: '', side: 'with', sens: 1, vol: 0.7, ...saved }; if (!validLoad(opt.load)) opt.load = ['m4', 'pistol', 'kabar']; if (!LEVELS.includes(opt.level)) opt.level = 'normal'; if (!(opt.map in MAPS)) opt.map = 'dust'; if (!(opt.mode in MODES)) opt.mode = 'tdm'; if (!MINUTES.includes(opt.minutes)) opt.minutes = 7;
const save = () => { try { localStorage.dustline = JSON.stringify(opt); } catch { /* private window: settings just last this visit */ } };

// Integrated graphics get more pixels instead of smoothed edges: smoothing costs them a third of the frame.
const weak = (() => { const gl = document.createElement('canvas').getContext('webgl2'), x = gl?.getExtension('WEBGL_debug_renderer_info'), n = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : ''; gl?.getExtension('WEBGL_lose_context')?.loseContext(); return /Intel|Radeon\(TM\) Graphics|Vega/i.test(n) && !/Arc/i.test(n); })();
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: !weak, powerPreference: 'high-performance' }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.88; renderer.autoClear = false;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(FOV, 1, 0.06, 400); cam.rotation.order = 'YXZ'; let ratio = Math.min(devicePixelRatio, 1.25);
const size = () => { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; }; addEventListener('resize', size); size();

let done = 0; const tick = () => { $('bar').style.width = Math.min(100, ++done / 40 * 100) + '%'; };
useMap(opt.map); const [guns, world] = await Promise.all([loadGuns(tick), createWorld(scene, renderer, tick).then(async w => { await w.build(); return w; }), loadAudio(), skins.restore()]), person = await loadPeople(scene, guns, skins, tick), view = await loadView(guns, scene.environment, tick), fx = makeFx(scene); hud.loadMap();
const frags = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(guns.frag.still, new THREE.MeshStandardMaterial({ vertexColors: true })); m.scale.setScalar(1.4); m.visible = false; scene.add(m); return m; });
const bomb = new THREE.Group(), led = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), new THREE.MeshBasicMaterial()); { const box = (w, h, d, c, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 })); b.position.set(x, y, z); bomb.add(b); }; for (const x of [-0.13, 0, 0.13]) box(0.11, 0.13, 0.3, '#b5813c', x, 0.07, 0); box(0.42, 0.03, 0.06, '#26282b', 0, 0.12, 0.08); box(0.42, 0.03, 0.06, '#26282b', 0, 0.12, -0.08); box(0.17, 0.05, 0.13, '#1b1e20', 0, 0.16, 0); led.position.set(0.05, 0.2, 0); bomb.add(led); bomb.visible = false; scene.add(bomb); }

let state = 'menu', m = null, people = [], look = { yaw: 0, pitch: 0 }, shake = 0, quick = null, prev = 1, streak = 0, streakAt = -9, killer = null, slow = 0, pick = 0, tab = 'play', built = opt.map, models = [], beepAt = 0, lastSec = 0, watch = 0; const keys = new Set(), taps = new Set(), mouse = { fire: false, aim: false }, cmd = idle(), V = () => new THREE.Vector3(), side = V(), at = V();

// ---------- match flow ----------
async function showMap(id) { if (built === id) return; built = id; useMap(id); hud.loadMap(); await world.build(); if (built === id) { view.scene.environment = scene.environment; pose(); } }
function embody() { people.forEach(p => p.remove()); people = m.ents.filter(e => e !== m.player).map(e => person(e, e.team !== m.player.team)); for (const e of m.ents) e.body = people.find(p => p.ent === e); $('tags').replaceChildren(...people.filter(p => !p.foe).map(p => { const d = document.createElement('div'); d.p = p; return d; }), ...['A', 'B', '✱'].map((t, i) => { const d = document.createElement('div'); d.className = 'mark'; d.textContent = t; d.i = i; return d; })); }
function ready() { fx.clear(); hud.reset(); embody(); models.forEach(p => p.remove()); models = []; look.yaw = m.player.yaw; look.pitch = 0; view.showcase(null); killer = quick = null; streak = watch = 0; lastSec = 999; bomb.visible = false; if (m.mode !== 'bomb') world.showSites(null); resume(); }
async function begin() {
  if (net.role === 'guest') return; $('go').disabled = $('again').disabled = true; try { await showMap(opt.map); } finally { $('go').disabled = $('again').disabled = false; }
  m = newMatch({ level: opt.level, load: opt.load, mode: opt.mode, minutes: opt.minutes }); m.player.name = opt.name || 'You'; newGame(m); ready();
}
// The host has started a match, or let us into one.
async function started(d) {
  if (!(d.map in MAPS)) throw new Error('The host is on a different version of the game.'); await showMap(d.map); if (net.role !== 'guest') return;
  m = newMatch({ load: opt.load, mode: d.mode, perTeam: 5 }); m.client = true; m.out = []; m.events.length = 0; d.ents.forEach(([team, name], i) => Object.assign(m.ents[i], { team, name, bot: false, life: -1 })); m.player = m.ents[d.you]; m.player.next = [...opt.load]; apply(m, d.snap, true); ready(); if (m.bomb) world.showSites(1 - m.atk);
}
const hooks = { match: () => m, say: hud.say, changed: () => { if (state !== 'play') menu(); }, placed: e => { look.yaw = e.yaw; look.pitch = 0; killer = null; }, started: d => started(d).catch(e => { leave(); toMenu(); note(e.message); }), lost: () => { toMenu(); note('The host closed the game.'); } };
function screen(s) { state = s; document.body.dataset.state = s; document.body.dataset.net = net.role || ''; keys.clear(); taps.clear(); mouse.fire = mouse.aim = false; }
function resume() { startAudio(opt.vol); screen('play'); $('c').requestPointerLock?.()?.catch?.(() => {}); }
function pause() { screen('pause'); document.exitPointerLock?.(); setTab('guns'); }
function toMenu() { people.forEach(p => p.remove()); people = []; m = null; fx.clear(); bomb.visible = false; frags.forEach(f => { f.visible = false; }); world.showSites(null); screen('menu'); document.exitPointerLock?.(); setTab(tab); showMap(opt.map); }
function finish() {
  const us = m.player.team, [a, b] = [m.score[us], m.score[1 - us]], w = a > b, goal = m.mode === 'bomb' ? ROUNDS_TO_WIN : KILLS_TO_WIN; $('verdict').textContent = a === b ? 'DRAW' : w ? 'VICTORY' : 'DEFEAT'; $('verdict').className = w ? 'ally' : a === b ? '' : 'foe';
  $('why').textContent = a === b ? `Time is up, level at ${a} all` : `${hud.TEAMS[w ? us : 1 - us]} win ${Math.max(a, b)} to ${Math.min(a, b)}${Math.max(a, b) >= goal ? '' : ', time ran out'}`; hud.board(m, $('final')); screen('over'); document.exitPointerLock?.(); beep(w ? 660 : 220, 0.6, 0.25);
}

// ---------- menu ----------
const bars = g => g.melee ? [['DAMAGE', g.dmg / 150], ['SPEED', g.rpm / 130], ['REACH', g.reach / 3]] : [['DAMAGE', Math.min(1, g.dmg * (g.pellets || 1) / 110)], ['FIRE RATE', g.rpm / 1050], ['RANGE', Math.min(1, g.range / 60)], ['CONTROL', clamp(1.1 - g.kick[0] / 3, 0.08, 1)], ['MOBILITY', (g.move - 0.75) / 0.3]];
const button = (text, on, click) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.setAttribute('aria-pressed', on); b.onclick = click; return b; }, note = t => { $('note').textContent = t; if (t) setTab('online'); };
const choose = (id, list, key) => $(id).replaceChildren(...list.map(([v, text]) => button(text, opt[key] === v, () => { opt[key] = v; save(); menu(); if (key === 'map') showMap(v); })));
function menu() {
  choose('maps', Object.entries(MAPS).map(([k, v]) => [k, v.name]), 'map'); $('mapnote').textContent = MAPS[opt.map].note; choose('modes', Object.entries(MODES), 'mode'); choose('times', MINUTES.map(n => [n, n + ' min']), 'minutes'); choose('levels', LEVELS.map(l => [l, l[0].toUpperCase() + l.slice(1)]), 'level'); choose('sides', [['with', "Host's team"], ['against', 'Against the host'], ['auto', 'Whichever is short']], 'side');
  $('rules').textContent = opt.mode === 'bomb' ? `Attackers plant at A or B, defenders stop them. Sides swap every two rounds. First to ${ROUNDS_TO_WIN} rounds, or most when the ${opt.minutes} minutes are up.` : `First team to ${KILLS_TO_WIN} kills, or most when the ${opt.minutes} minutes are up.`;
  $('slots').replaceChildren(...SLOTS.map((list, s) => { const f = document.createElement('fieldset'), l = document.createElement('legend'); l.textContent = ['PRIMARY', 'SIDEARM', 'MELEE'][s]; f.append(l, ...list.map(k => { const b = button(WEAPONS[k].name, opt.load[s] === k, () => { opt.load[s] = k; pick = s; if (m && !m.over) m.player.next = [...opt.load]; save(); menu(); }); b.onpointerenter = () => show(k); return b; })); return f; }));
  $('skinlist').replaceChildren(...Object.entries(skins.SKIN_SLOTS).map(([slot, name]) => {
    const r = document.createElement('div'), pic = document.createElement('span'), t = document.createElement('b'), up = document.createElement('label'), file = document.createElement('input'); r.className = 'skin'; if (skins.thumb(slot)) pic.style.backgroundImage = `url(${skins.thumb(slot)})`; t.textContent = name; up.textContent = 'Upload'; up.className = 'chip'; file.type = 'file'; file.accept = 'image/*'; file.setAttribute('aria-label', 'Picture for ' + name.toLowerCase()); file.onchange = () => { if (file.files[0]) cropper(slot, name, file.files[0]); file.value = ''; }; up.append(file); r.append(pic, t, up);
    if (!skins.isFace(slot)) { const s = document.createElement('select'); s.setAttribute('aria-label', 'Pattern for ' + name.toLowerCase()); s.append(new Option('Pattern', ''), ...Object.keys(skins.PRESETS).map(k => new Option(k, k))); s.onchange = () => { if (s.value) keep(slot, skins.preset(s.value)); }; r.append(s); } if (skins.thumb(slot)) { const x = button('Remove', false, () => keep(slot, null)); r.append(x); } return r; }));
  $('code').textContent = net.code; $('here').textContent = net.people ? `${net.people} ${net.people > 1 ? 'friends are' : 'friend is'} here.` : 'Nobody has joined yet.'; $('hosting').hidden = net.role !== 'host'; $('guesting').hidden = net.role !== 'guest'; $('offline').hidden = !!net.role; if (tab === 'guns') show(opt.load[pick]);
}
function setTab(t) { tab = t; document.body.dataset.tab = t; for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.t === t); if (state !== 'play') view.showcase(t === 'guns' ? opt.load[pick] : null); menu(); pose(); }
for (const b of $('tabs').children) b.onclick = () => setTab(b.dataset.t);
function show(k) { const g = WEAPONS[k]; if (state !== 'play') view.showcase(k); $('gname').textContent = g.name; $('stats').replaceChildren(...bars(g).map(([n, v]) => { const d = document.createElement('div'), i = document.createElement('i'); d.textContent = n; i.style.setProperty('--v', clamp(v, 0.04, 1)); d.append(i); return d; })); }
$('slots').onpointerleave = () => show(opt.load[pick]); $('go').onclick = begin; $('again').onclick = begin; $('back').onclick = () => { if (net.role === 'guest') leave(); toMenu(); }; $('resume').onclick = () => { view.showcase(null); resume(); }; $('quit').onclick = () => { leave(); toMenu(); };
for (const k of ['sens', 'vol']) { $(k).value = opt[k]; $(k).oninput = e => { opt[k] = +e.target.value; setVolume(opt.vol); save(); }; } $('name').value = opt.name; $('name').oninput = e => { opt.name = e.target.value.trim() ? cleanName(e.target.value) : ''; save(); };

// Skins tab: a teammate and an enemy stand in front of the camera.
const studio = { x: 2.9, z: 0 }; function pose() { models.forEach(p => p.remove()); models = []; if (state !== 'menu' || tab !== 'skins') return; studio.z = D / 2; models = [0, 1].map(i => person({ ...newMatch({ perTeam: 1 }).ents[0], x: studio.x + 3.1, z: studio.z + 0.35 + i * 1.05, y: 0, vx: 0, vz: 0, yaw: Math.PI / 2 - 0.25 + i * 0.1, load: i ? ['ak'] : ['m4'] }, i === 1)); }
const dressAll = () => { people.forEach(p => p.dress()); models.forEach(p => p.dress()); view.skin(skins.tex('myGun')); }; skins.onChange(dressAll); view.skin(skins.tex('myGun'));
const keep = (slot, c) => { $('skinnote').textContent = skins.set(slot, c) ? '' : 'This works for now, but the browser has no room left to remember it.'; menu(); };
let cut = null; async function cropper(slot, name, file) {
  try { const img = await skins.open(file); cut = { slot, img, x: 0, y: 0, zoom: 1 }; } catch (e) { $('skinnote').textContent = e.message; return; } $('skinnote').textContent = ''; $('croptitle').textContent = name; $('crophelp').textContent = skins.isFace(slot) ? 'Drag and zoom until the face fills the oval, eyes just above the middle.' : 'Drag and zoom to choose the part you want.'; $('zoom').value = 1; $('crop').classList.toggle('face', skins.isFace(slot)); $('crop').showModal(); drawCut();
}
function drawCut() { const c = skins.crop(cut.slot, cut.img, cut), v = $('cropview'); v.width = c.width; v.height = c.height; v.getContext('2d').drawImage(c, 0, 0); }
$('zoom').oninput = e => { cut.zoom = +e.target.value; drawCut(); }; $('cropview').onpointermove = e => { if (!e.buttons || !cut) return; const r = $('cropview').getBoundingClientRect(); cut.x = clamp(cut.x + e.movementX / r.width, -1.5, 1.5); cut.y = clamp(cut.y + e.movementY / r.height, -1.5, 1.5); drawCut(); }; $('cropview').onpointerdown = e => e.target.setPointerCapture(e.pointerId);
$('cropview').onkeydown = e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); cut.x += d[0] * 0.02; cut.y += d[1] * 0.02; drawCut(); } }; $('cropok').onclick = () => { keep(cut.slot, skins.crop(cut.slot, cut.img, cut)); $('crop').close(); }; $('cropno').onclick = () => $('crop').close();

// ---------- online ----------
async function online(work, text) { $('note').textContent = text; $('host').disabled = $('join').disabled = true; try { await work(); $('note').textContent = ''; document.body.dataset.net = net.role || ''; } catch (e) { leave(); $('note').textContent = e.message; } finally { $('host').disabled = $('join').disabled = false; menu(); } }
$('host').onclick = () => online(async () => { await host(hooks); }, 'Opening a room…');
$('join').onclick = () => { startAudio(opt.vol); online(() => join($('room').value, { name: opt.name || 'Player', side: opt.side, load: opt.load }, hooks), 'Connecting…'); }; $('room').onkeydown = e => { if (e.key === 'Enter') $('join').click(); }; $('leave').onclick = $('leave2').onclick = () => { leave(); screen(state); menu(); };
$('copy').onclick = () => navigator.clipboard?.writeText(net.code).then(() => { $('copy').textContent = 'Copied'; setTimeout(() => { $('copy').textContent = 'Copy code'; }, 1500); }, () => {});

// ---------- input ----------
const GAME = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'Tab', 'ShiftLeft', 'KeyC', 'KeyR', 'KeyG', 'KeyV', 'KeyQ', 'KeyB', 'KeyE', 'KeyF', 'Digit1', 'Digit2', 'Digit3', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
addEventListener('keydown', e => { if (state !== 'play') return; if (GAME.has(e.code)) e.preventDefault(); if (e.repeat) return; keys.add(e.code); taps.add(e.code); const p = m.player; if (/^Digit[123]$/.test(e.code)) swap(e.code.at(-1) - 1); if (e.code === 'KeyQ') swap(prev); if (e.code === 'KeyF' && p.alive) view.inspect(); if (e.code === 'KeyV' && !quick && p.alive) quick = { back: p.slot, t: 0 }; if (e.code === 'KeyB' || e.code === 'KeyP') pause(); });
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); mouse.fire = mouse.aim = false; if (state === 'play') pause(); });
const swap = s => { if (m.player.slot !== s) { prev = m.player.slot; cmd.slot = s; } };
addEventListener('mousedown', e => { if (state !== 'play') return; if (!document.pointerLockElement) $('c').requestPointerLock?.()?.catch?.(() => {}); if (e.button === 0) { mouse.fire = true; taps.add('fire'); if (!m.player.alive) watch++; } if (e.button === 2) mouse.aim = true; }); addEventListener('mouseup', e => { if (e.button === 0) mouse.fire = false; if (e.button === 2) mouse.aim = false; }); addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => { if (state === 'play' && m.player.alive) swap((m.player.slot + (e.deltaY > 0 ? 1 : 2)) % 3); }, { passive: true });
addEventListener('mousemove', e => { if (state !== 'play' || !document.pointerLockElement) return; const p = m.player, k = 0.0021 * opt.sens / (1 + (gunOf(p).zoom - 1 || 0) * p.ads), dx = clamp(e.movementX, -300, 300) * k, dy = clamp(e.movementY, -300, 300) * k; look.yaw -= dx; look.pitch = clamp(look.pitch - dy, -1.5, 1.5); view.look(-dx * 0.35, -dy * 0.35); });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && state === 'play' && !m.over) pause(); });

function command(dt) {
  const k = c => (keys.has(c) ? 1 : 0), hit = c => keys.has(c) || taps.has(c); cmd.fwd = k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown'); cmd.side = k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft'); cmd.fire = mouse.fire || taps.has('fire'); cmd.aim = mouse.aim; cmd.sprint = keys.has('ShiftLeft'); cmd.crouch = keys.has('KeyC'); cmd.use = keys.has('KeyE'); cmd.jump = hit('Space'); cmd.reload = hit('KeyR'); cmd.nade = hit('KeyG'); taps.clear(); // a tap shorter than one frame still counts
  cmd.yaw = look.yaw; cmd.pitch = look.pitch;
  if (quick) { quick.t += dt; if (!m.player.alive) quick = null; else if (quick.t < 0.8) { if (m.player.slot !== 2) cmd.slot = 2; m.player.draw = Math.min(m.player.draw, 0.06); cmd.fire = quick.t < 0.4; } else { cmd.slot = quick.back; quick = null; } }
}

// ---------- what happened this frame ----------
function events() {
  const me = m.player, ear = { x: cam.position.x, z: cam.position.z, yaw: look.yaw };
  for (const v of m.events) {
    const e = v.e, mine = e === me; if (e && !mine && !e.body) continue;
    if (v.type === 'shot') {
      const g = v.g, hush = g.quiet ? 0.32 : 1; if (!g.quiet) e.firedAt = m.clock; play(g.sound, mine ? { gain: 0.75 * hush, rate: g.rate } : { gain: 0.85 * hush, rate: g.rate, at: e, ear, reach: g.quiet ? 30 : 85 }); side.set(Math.cos(e.yaw), 0, -Math.sin(e.yaw));
      if (mine) { view.shot(); shake = Math.min(0.02, shake + g.kick[0] * 0.0022); at.set(0.09 * (1 - e.ads), -0.07, -0.75).applyQuaternion(cam.quaternion).add(cam.position); if (!g.shells && !g.scope) { const s = V().set(0.13, -0.09, -0.5).applyQuaternion(cam.quaternion).add(cam.position); fx.shell(s, side); } } else { e.body.shot(); at.copy(e.body.muzzle); if (!g.quiet) fx.muzzle(at, g.pellets ? 0.75 : 0.5); }
      v.traces.forEach((t, i) => { if (i < 5) fx.tracer(at, t.at, mine ? 7 : 1); if (t.n && t.n.length) fx.impact(t.at, t.n); else if (!t.n && i < 3) { const d = at.distanceTo(side.fromArray(t.at)); if (d < 150) fx.blood(t.at); } });
      if (g.shells && mine) setTimeout(() => play('cock', { gain: 0.5 }), 260);
    } else if (v.type === 'hurt') { if (mine && v.by && v.by !== me) { hud.damageFrom(me, v.by); shake = Math.min(0.05, shake + v.dmg * 0.0006); } if (v.by === me && !mine) { hud.mark(false, v.head); beep(v.head ? 1500 : 980, 0.05, 0.16); } }
    else if (v.type === 'kill') {
      hud.feed(v, me); if (mine) { killer = v.by && v.by !== me ? v.by : null; watch = 0; $('by').textContent = killer ? killer.name : v.by ? 'your own grenade' : v.gun === 'bomb' ? 'the bomb' : 'the fall'; $('with').textContent = killer ? WEAPONS[v.gun]?.name || 'FRAG' : ''; streak = 0; }
      if (v.by === me && !mine) { hud.mark(true); beep(520, 0.16, 0.25); beep(1040, 0.1, 0.12); streak = m.clock - streakAt < 4 ? streak + 1 : 1; streakAt = m.clock; hud.medal(streak > 1 ? ['', '', 'DOUBLE KILL', 'TRIPLE KILL', 'QUAD KILL', 'WIPEOUT'][Math.min(5, streak)] : v.head ? 'HEADSHOT' : v.back ? 'BACKSTAB' : '+100', e.name); }
    } else if (v.type === 'swing') { if (mine) { view.swing(); whoosh(); } else e.body.swing(); } else if (v.type === 'reload') { const o = mine ? { gain: 0.6 } : { gain: 0.35, at: e, ear, reach: 16 }; play(v.g.shells ? 'shell' : v.g.slot ? 'reload2' : 'reload', o); if (mine && !v.g.shells && e.dry) setTimeout(() => m && e.reloading && play('cock', { gain: 0.5 }), v.g.reload * 780); }
    else if (v.type === 'empty') { if (mine) play('click', { gain: 0.6 }); } else if (v.type === 'draw') { if (mine) play('cock', { gain: 0.25, rate: 1.3 }); } else if (v.type === 'step' || v.type === 'jump') play('step' + (1 + Math.floor(Math.random() * 4)), mine ? { gain: 0.22 } : { gain: e.team === me.team ? 0.4 : 0.8, at: e, ear, reach: 24 });
    else if (v.type === 'land') { if (mine) view.land(v.v); play('step2', mine ? { gain: 0.4, rate: 0.8 } : { gain: 0.5, at: e, ear, reach: 20 }); } else if (v.type === 'toss') { if (mine) { view.toss(); play('click', { gain: 0.4 }); } else e.body.toss(); } else if (v.type === 'bounce') play('click', { gain: 0.6, rate: 0.7, at: v.n, ear, reach: 25 });
    else if (v.type === 'boom') { const n = v.big ? 3 : 1; for (let i = 0; i < n; i++) fx.boom(v.x + (i - 1) * 2 * (n > 1), v.y, v.z + (i % 2) * 2); play('boom', { gain: v.big ? 2.2 : 1.3, rate: v.big ? 0.7 : 1, at: v, ear, reach: v.big ? 300 : 120 }); shake = Math.min(0.12, shake + (v.big ? 1.6 : 0.4) / Math.max(3, Math.hypot(v.x - me.x, v.z - me.z))); } else if (v.type === 'spawn' && mine) { look.yaw = me.yaw; look.pitch = 0; killer = null; }
    else if (v.type === 'round') { world.showSites(1 - m.atk); if (m.atk === me.team) hud.banner(`ROUND ${v.n}`, 'You attack: plant the bomb at A or B'); else hud.banner(`ROUND ${v.n}`, 'You defend: keep them off A and B'); beep(440, 0.15); }
    else if (v.type === 'planted') { hud.banner('BOMB PLANTED', me.team === m.atk ? 'Guard it until it goes off' : `Defuse it within ${FUSE} seconds`, me.team === m.atk ? 'ally' : 'foe', 3); beep(880, 0.4, 0.25); beepAt = 0; } else if (v.type === 'pickup') { if (mine) { hud.medal('YOU HAVE THE BOMB', ''); beep(700, 0.1); } } else if (v.type === 'dropped') { if (me.team === m.atk) hud.say('The bomb was dropped'); }
    else if (v.type === 'roundover') { const w = v.team === me.team; hud.banner(w ? 'ROUND WON' : 'ROUND LOST', v.why, w ? 'ally' : 'foe', 5); beep(w ? 660 : 240, 0.5, 0.25); } else if (v.type === 'over') { m.events.length = 0; finish(); return; }
  } m.events.length = 0;
}

// Dead in a bomb round: look over a teammate's shoulder until the next one.
const watched = () => { if (m.mode !== 'bomb' || m.player.alive || m.clock - m.player.deadAt < 2.2) return null; const up = m.ents.filter(e => e.alive && e.team === m.player.team); return up[watch % up.length] || null; };
function camera(dt) {
  const e = m.player, o = watched(); shake *= Math.exp(-dt * 9); const r = () => (Math.random() - 0.5) * shake;
  if (e.alive) { const g = gunOf(e); cam.position.set(e.x, eyeY(e), e.z); cam.rotation.set(clamp(look.pitch + e.kickP, -1.55, 1.55) + r(), look.yaw + e.kickY + r(), r() * 0.6); cam.fov = 2 * Math.atan(Math.tan(FOV * Math.PI / 360) / (1 + ((g.zoom || 1) - 1) * e.ads * e.ads)) * 180 / Math.PI + (e.sprinting ? 3 : 0); }
  else if (o) { look.yaw += Math.atan2(Math.sin(o.yaw - look.yaw), Math.cos(o.yaw - look.yaw)) * Math.min(1, dt * 7); look.pitch += (o.pitch * 0.6 - 0.12 - look.pitch) * Math.min(1, dt * 7); const [x, y, z] = aimDir(look.yaw, look.pitch), h = eyeY(o) + 0.3, d = Math.max(0.3, castWorld(o.x, h, o.z, -x, -y, -z, 2.9).t - 0.25); cam.position.set(o.x - x * d + Math.cos(look.yaw) * 0.35 * Math.min(1, d - 0.3), h - y * d, o.z - z * d - Math.sin(look.yaw) * 0.35 * Math.min(1, d - 0.3)); cam.rotation.set(look.pitch, look.yaw, 0); cam.fov = FOV; }
  else { const t = Math.min(1, (m.clock - e.deadAt) * 1.6); cam.position.set(e.x, e.y + 1.62 - 1.1 * t * t, e.z); if (killer) { const a = Math.atan2(-(killer.x - e.x), -(killer.z - e.z)); look.yaw += Math.atan2(Math.sin(a - look.yaw), Math.cos(a - look.yaw)) * Math.min(1, dt * 5); look.pitch *= 0.95; } cam.rotation.set(look.pitch + 0.1 * t, look.yaw, t * 0.35); cam.fov = FOV; } return o;
}

const proj = V(), view3 = new THREE.Frustum(), pv = new THREE.Matrix4(), ball = new THREE.Sphere(V(), 1.7);
function names() {
  const b = m.bomb, us = m.player.team; for (const d of $('tags').children) {
    let on; if (d.p) { proj.copy(d.p.head); on = d.p.ent.alive; if (d._n !== d.p.ent.name) d.textContent = d._n = d.p.ent.name; } else if (!b || b.state === 'gone' || b.state === 'defused') on = false; else if (d.i < 2) { const [x, z] = SITES[1 - m.atk][d.i]; proj.set(x, 2.6, z); on = b.state !== 'planted'; } else { proj.set(b.x, b.y + 0.7, b.z); on = b.state === 'planted' || (b.state === 'dropped' && us === m.atk); }
    if (on) { proj.project(cam); on = proj.z < 1 && Math.abs(proj.x) < 1 && m.player.ads < 0.5; } d.style.display = on ? '' : 'none'; if (on) d.style.transform = `translate(-50%,-100%) translate(${((proj.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - proj.y) / 2 * innerHeight).toFixed(1)}px)`; }
}
function countdown(dt) { // the last minute and the last ten seconds are called out, and a planted bomb beeps faster and faster
  const b = m.bomb, s = Math.ceil(b && b.state !== 'planted' && m.round.phase === 'live' ? m.round.time : m.time), planted = b?.state === 'planted'; if (!planted && s !== lastSec) { if (s === 60 && lastSec === 61 && !b) { hud.banner('ONE MINUTE LEFT', '', '', 2.5); beep(600, 0.3); } if (s <= 10 && s > 0 && lastSec === s + 1) beep(s <= 3 ? 1100 : 800, 0.08, 0.14); lastSec = s; }
  bomb.visible = !!b && (planted || b.state === 'dropped' || b.state === 'defused'); if (bomb.visible) { bomb.position.set(b.x, b.y, b.z); led.material.color.set(b.state === 'defused' ? '#30ff60' : '#400'); }
  if (planted) { if ((beepAt -= dt) <= 0) { beepAt = clamp(b.fuse / FUSE, 0.08, 1); const d = Math.hypot(b.x - cam.position.x, b.z - cam.position.z); beep(1250, 0.07, 0.3 * Math.max(0.06, 1 - d / 45), 'square'); } if (beepAt > clamp(b.fuse / FUSE, 0.08, 1) - 0.07) led.material.color.setRGB(6, 0.4, 0.2); }
}

const nobody = idle(); function frame(dt, draw = true) {
  const online = !!net.role; if (m && !m.over && (state === 'play' || (state === 'pause' && online))) {
    if (state === 'play') command(dt); else Object.assign(cmd, nobody, { yaw: look.yaw, pitch: look.pitch });
    const n = Math.ceil(dt * 60 - 0.01) || 1; for (let i = 0; i < n && !m.over; i++) { step(m, cmd, dt / n); cmd.slot = -1; }
    if (net.role === 'guest') { report(m, performance.now()); receive(m, dt); } else if (net.role === 'host') broadcast(m, performance.now());
    const o = camera(dt); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); view3.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); for (const p of people) { ball.center.set(p.ent.x, p.ent.y + 0.9, p.ent.z); p.update(dt, draw && view3.intersectsSphere(ball)); } events(); if (!m || m.over) return; if (!draw) return; fx.update(dt); countdown(dt); m.nades.forEach((g, i) => { const f = frags[i]; if (f) { f.position.set(g.x, g.y, g.z); f.rotation.x += dt * Math.hypot(g.vx, g.vz) * 2; } }); frags.forEach((f, i) => { f.visible = i < m.nades.length; });
    hud.draw(m, dt, look, o); names(); if (keys.has('Tab')) hud.board(m, $('board')); $('board').hidden = !keys.has('Tab');
  } else if (state === 'menu') {
    if (tab === 'skins') { cam.position.set(studio.x, 1.55, studio.z); cam.rotation.set(-0.1, -Math.PI / 2, 0); cam.fov = 44; for (const p of models) p.update(dt); } else { const t = performance.now() / 1000 * 0.035; cam.position.set(W / 2 + Math.cos(t) * W * 0.37, 9.5, D / 2 + Math.sin(t) * D * 0.34); cam.rotation.set(0, 0, 0); cam.lookAt(W / 2, 1, D / 2); cam.fov = 60; } }
  if (!draw) return; cam.updateProjectionMatrix(); renderer.clear(); renderer.render(scene, cam);
  const e = m?.player; if (state === 'over') return; if (state !== 'play') { if (tab === 'guns') { view.update(dt, { load: opt.load, slot: 0 }, true, cam.aspect); renderer.clearDepth(); renderer.render(view.scene, view.cam); } } else if (e.alive) { view.update(dt, e, !castWorld(e.x, eyeY(e), e.z, SUN.x, SUN.y, SUN.z, 60).n, cam.aspect); renderer.clearDepth(); renderer.render(view.scene, view.cam); }
}

// Slow machines get a softer picture rather than a slower game: resolution only ever steps down, to about half.
let last = performance.now(), avg = 14; function loop(now) { const real = now - last; last = now; frame(clamp(real / 1000, 0.001, 0.05)); if (state === 'play' && real < 200) { avg += (real - avg) * 0.03; slow = avg > 21 ? slow + real : 0; if (slow > 900 && ratio > 0.55) { ratio = Math.max(0.55, ratio * 0.88); size(); slow = 0; avg = 15; } } requestAnimationFrame(loop); }
// Browsers stop drawing a hidden tab, but a host's match must go on for the others: a worker keeps time instead.
const ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 33)'], { type: 'text/javascript' }))); ticker.onmessage = () => { if (document.hidden && net.role && m) { const now = performance.now(), dt = clamp((now - last) / 1000, 0.001, 0.05); last = now; frame(dt, false); } };
addEventListener('pagehide', leave);
document.body.dataset.state = 'menu'; setTab('play'); { // Draw one of everything now so nothing stutters at first sight.
  const warm = [false, true].map(foe => person({ ...newMatch({ perTeam: 1 }).ents[0] }, foe)); warm.forEach(p => p.update(0.01)); renderer.compile(scene, cam); renderer.compile(view.scene, view.cam); frame(0.016); const px = new Uint8Array(4), gl = renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t = performance.now(); for (let i = 0; i < 6; i++) { frame(0.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } const ms = (performance.now() - t) / 6; if (ms > 15) { ratio = Math.max(0.65, ratio * Math.sqrt(15 / ms)); size(); } warm.forEach(p => p.remove()); }
window.game = { get m() { return m; }, get state() { return state; }, get ratio() { return ratio; }, get net() { return net; }, get map() { return MAP; }, look, keys, mouse, begin, frame, renderer, skins }; requestAnimationFrame(t => { last = t; loop(t); });
