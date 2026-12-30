// The match itself, with no rendering: bots and the player drive the same body through the same commands.
import { MAP, W, D, heightAt, ROOFS, SPAWNS, SITES } from './map.js';
import { WEAPONS, SLOTS } from './weapons.js';

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };
const R = 0.34, STEP = 0.56, GRAV = 16, DEG = Math.PI / 180;
export const KILLS_TO_WIN = 40, RESPAWN = 3;
// Bomb mode: rounds to win, seconds per round, to plant, to defuse, and until it blows.
export const ROUNDS_TO_WIN = 5, ROUND_TIME = 105, PLANT = 3.2, DEFUSE = 5, FUSE = 40, SITE_R = 3;
export const goalOf = m => (m.mode === 'bomb' ? ROUNDS_TO_WIN : KILLS_TO_WIN);
export const LEVELS = {
  easy:   { react: 0.65, error: 5.2, turn: 5,  burst: 0.5, hurt: 0.55 },
  normal: { react: 0.38, error: 3,   turn: 8,  burst: 0.7, hurt: 0.8 },
  hard:   { react: 0.2,  error: 1.6, turn: 13, burst: 0.9, hurt: 1 },
};
export const tall = e => 1.8 - 0.65 * e.crouch;
export const eyeY = e => e.y + 1.62 - 0.6 * e.crouch;
export const gunOf = e => WEAPONS[e.load[e.slot]];
export const aimDir = (yaw, pitch) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];

// ---------- world queries ----------
// First solid thing along a ray: walks the grid cell by cell, then tests the few roofs.
export function castWorld(ox, oy, oz, dx, dy, dz, max) {
  let best = { t: max, n: null };
  let x = Math.floor(ox), z = Math.floor(oz); const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, ix = Math.abs(1 / dx), iz = Math.abs(1 / dz);
  let tx = dx ? (dx > 0 ? x + 1 - ox : ox - x) * ix : Infinity, tz = dz ? (dz > 0 ? z + 1 - oz : oz - z) * iz : Infinity, t = 0, side = null;
  while (t < max) {
    const h = heightAt(x + 0.5, z + 0.5), y = oy + dy * t, out = Math.min(tx, tz, max);
    if (y < h - 1e-4) { best = { t, n: side || [0, 1, 0] }; break; }
    if (oy + dy * out < h && dy < 0) { best = { t: (h - oy) / dy, n: [0, 1, 0] }; break; }
    if (tx < tz) { t = tx; tx += ix; x += sx; side = [-sx, 0, 0]; } else { t = tz; tz += iz; z += sz; side = [0, 0, -sz]; }
  }
  for (const [x0, y0, z0, x1, y1, z1] of ROOFS) {
    let a = 0, b = best.t, n = null;
    for (const [o, d, lo, hi, ax] of [[ox, dx, x0, x1, 0], [oy, dy, y0, y1, 1], [oz, dz, z0, z1, 2]]) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { b = -1; break; } continue; }
      let u = (lo - o) / d, v = (hi - o) / d; if (u > v) [u, v] = [v, u];
      if (u > a) { a = u; n = [0, 0, 0]; n[ax] = -Math.sign(d); } b = Math.min(b, v); if (a > b) break;
    }
    if (a <= b && n) best = { t: a, n };
  }
  return best;
}
export const clear = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], d = Math.hypot(dx, dy, dz) || 1e-6; return castWorld(...a, dx / d, dy / d, dz / d, d).t >= d - 0.02; };
// Ray against a body: a sphere for the head, an upright cylinder for the rest.
function castBody(e, o, d, max) {
  const hy = e.y + tall(e) - 0.17, mx = e.x - o[0], my = hy - o[1], mz = e.z - o[2], b = mx * d[0] + my * d[1] + mz * d[2], c = mx * mx + my * my + mz * mz - 0.17 ** 2, q = b * b - c;
  if (q > 0 && b > 0 && b - Math.sqrt(q) < max) return { t: b - Math.sqrt(q), head: true };
  const A = d[0] ** 2 + d[2] ** 2, B = mx * d[0] + mz * d[2], C = mx * mx + mz * mz - 0.33 ** 2, Q = B * B - A * C; if (Q < 0 || A < 1e-9) return null;
  const t = (B - Math.sqrt(Q)) / A, y = o[1] + d[1] * t; return t > 0 && t < max && y > e.y && y < e.y + tall(e) - 0.3 ? { t, head: false, legs: y < e.y + 0.8 * (1 - e.crouch * 0.4) } : null;
}
const footprint = (x, z) => [[x - R, z - R], [x + R, z - R], [x - R, z + R], [x + R, z + R]];
// Highest ground under a body that it can stand on from height y.
function groundAt(x, z, y) { let g = 0; for (const [a, b] of footprint(x, z)) { const h = heightAt(a, b); if (h <= y + STEP) g = Math.max(g, h); } return g; }
function blocked(x, z, y, h) {
  for (const [a, b] of footprint(x, z)) if (heightAt(a, b) > y + STEP) return true;
  for (const [x0, y0, z0, x1, y1, z1] of ROOFS) if (x + R > x0 && x - R < x1 && z + R > z0 && z - R < z1 && y + h > y0 && y + STEP < y1) return true;
  return false;
}

// ---------- bot paths ----------
const reachable = () => {  // every cell reachable from the first spawn
  const seen = new Uint8Array(W * D), s = SPAWNS[0][0], q = [Math.floor(s.z) * W + Math.floor(s.x)]; seen[q[0]] = 1;
  while (q.length) { const c = q.pop(), x = c % W, z = (c - x) / W; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = (z + b) * W + x + a; if (!seen[n] && heightAt(x + a, z + b) - heightAt(x, z) <= STEP) { seen[n] = 1; q.push(n); } } }
  return seen;
};
let cells = null, cellsOf = null;
export const openCells = () => { if (cellsOf !== MAP) { const w = reachable(); cells = [...w.keys()].filter(c => w[c] && heightAt(c % W, Math.floor(c / W)) < 3.4); cellsOf = MAP; } return cells; };
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.41], [1, -1, 1.41], [-1, 1, 1.41], [-1, -1, 1.41]];
const canStep = (x, z, a, b) => { const h = heightAt(x, z), g = heightAt(x + a, z + b); return g - h <= STEP && h - g < 3 && (!a || !b || (Math.abs(heightAt(x + a, z) - h) <= STEP && Math.abs(heightAt(x, z + b) - h) <= STEP)); };
// `taste` makes each bot like some streets better than others, so a team does not walk in single file.
export function findPath(x0, z0, x1, z1, taste = 0) {
  const start = Math.floor(z0) * W + Math.floor(x0), goal = Math.floor(z1) * W + Math.floor(x1), cost = new Float64Array(W * D).fill(1e9), from = new Int32Array(W * D).fill(-1), heap = [[0, start]], gx = goal % W, gz = Math.floor(goal / W); cost[start] = 0;
  while (heap.length) {
    const [, c] = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++; if (heap[k][0] >= last[0]) break; heap[i] = heap[k]; i = k; } heap[i] = last; }
    if (c === goal) { const out = []; for (let n = goal; n !== start; n = from[n]) out.push([n % W + 0.5, Math.floor(n / W) + 0.5]); return out.reverse(); }
    const x = c % W, z = (c - x) / W;
    for (const [a, b, l] of DIRS) {
      if (!canStep(x, z, a, b)) continue; const n = (z + b) * W + x + a; let near = 0; for (const [p, q] of DIRS) if (heightAt(x + a + p, z + b + q) - heightAt(x + a, z + b) > STEP) near = 0.8;
      const g = cost[c] + l + near + (taste && 0.9 * (1 + Math.sin((x >> 3) * 2.3 + (z >> 3) * 4.1 + taste))); if (g >= cost[n]) continue; cost[n] = g; from[n] = c; let i = heap.push([g + Math.hypot(x + a - gx, z + b - gz), n]) - 1; for (; i > 0;) { const k = (i - 1) >> 1; if (heap[k][0] <= heap[i][0]) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; }
    }
  }
  return [];
}

// ---------- match ----------
const NAMES = ['Reaper', 'Falcon', 'Ghost', 'Viper', 'Nomad', 'Cobra', 'Hawk', 'Onyx', 'Saber'], pick = a => a[Math.floor(Math.random() * a.length)];
export const idle = () => ({ fwd: 0, side: 0, yaw: 0, pitch: 0, fire: false, aim: false, sprint: false, crouch: false, jump: false, reload: false, slot: -1, nade: false, use: false });

export function newMatch({ level = 'normal', load = ['m4', 'pistol', 'kabar'], perTeam = 5, mode = 'tdm', minutes = 7 } = {}) {
  const m = { mode, time: minutes * 60, score: [0, 0], atk: 0, bomb: null, round: null, ents: [], nades: [], events: [], level: LEVELS[level], over: false, clock: 0 };
  for (let i = 0; i < perTeam * 2; i++) { const e = { id: i, team: i < perTeam ? 0 : 1, name: i ? NAMES[(i - 1) % NAMES.length] : 'You', bot: i > 0, kills: 0, deaths: 0, next: [...load], life: 0, brain: {} }; m.ents.push(e); if (mode !== 'bomb') spawn(m, e); }
  m.player = m.ents[0]; if (mode === 'bomb') { m.round = { n: 0 }; newRound(m); } return m;
}
export function spawn(m, e) {
  if (e.bot) e.next = [Math.random() < 0.6 ? pick(['m4', 'ak', 'battle', 'scar', 'smg', 'smge']) : pick(SLOTS[0]), pick(SLOTS[1]), pick(SLOTS[2])];
  // Own base unless enemies hold it, then the free spot furthest from them.
  const foes = m.ents.filter(o => o.alive && o.team !== e.team), far = s => Math.min(99, ...foes.map(o => Math.hypot(o.x - s.x, o.z - s.z))), free = s => m.ents.every(o => o === e || !o.alive || Math.hypot(o.x - s.x, o.z - s.z) > 1);
  let spots = SPAWNS[e.team].filter(free); if (m.mode !== 'bomb' && !spots.some(s => far(s) > 13)) spots = [...spots, ...SPAWNS[1 - e.team].filter(free)].sort((a, b) => far(b) - far(a)).slice(0, 2); const s = pick(spots);
  Object.assign(e, { life: e.life + 1, busy: 0, use: false, x: s.x, z: s.z, y: 0, vx: 0, vy: 0, vz: 0, yaw: s.yaw, pitch: 0, hp: 100, alive: true, crouch: 0, ground: true, ads: 0, sprinting: false, load: [...e.next], slot: 0, draw: 0.5, wait: 0, reloading: 0, reloadLen: 1, dry: false, held: false, heat: 0, kickP: 0, kickY: 0, hurtAt: -99, nades: 2, safe: m.mode === 'bomb' ? 0 : 2, walked: 0, deadAt: 0,
    ammo: e.next.map(k => WEAPONS[k].mag || 0), spare: e.next.map(k => WEAPONS[k].reserve || 0), brain: { path: [], think: Math.random() * 0.3 } });
}
export function hurt(m, e, dmg, by, info = {}) {
  if (!e.alive || e.safe > 0 || m.over) return;
  if (m.client) { m.out.push({ id: e.id, dmg, ...info }); return; } // the host decides what a hit does
  e.hp -= dmg; e.hurtAt = m.clock; m.events.push({ type: 'hurt', e, by, dmg, ...info });
  if (e.bot && by && !e.brain.foe) { e.brain.foe = by; e.brain.seen = m.clock; e.brain.last = [by.x, by.y, by.z]; e.brain.ready = m.clock + m.level.react; }
  if (e.hp > 0) return;
  e.alive = false; e.deaths++; e.deadAt = m.clock; const own = !by || by === e || by.team === e.team, tdm = m.mode === 'tdm'; if (!own) by.kills++; if (tdm) m.score[own ? 1 - e.team : by.team]++;
  m.events.push({ type: 'kill', e, by, ...info }); if (tdm && Math.max(...m.score) >= KILLS_TO_WIN) end(m);
}
function end(m) { m.over = true; m.events.push({ type: 'over' }); }

function shoot(m, e, g) {
  const o = [e.x, eyeY(e), e.z], speed = Math.hypot(e.vx, e.vz), loose = (g.spread[0] * (1 - e.ads) + g.spread[1] * e.ads) * (1 + speed * (0.22 - 0.14 * e.ads)) * (e.ground ? 1 : 2.2) * (1 - 0.3 * e.crouch) * (1 + e.heat * 0.09 * (1 - e.ads * 0.6)), hits = new Map(), traces = [];
  for (let i = 0; i < (g.pellets || 1); i++) {
    const r = loose * DEG * Math.sqrt(Math.random()), a = Math.random() * 6.283, d = aimDir(e.yaw + e.kickY + Math.cos(a) * r, clamp(e.pitch + e.kickP + Math.sin(a) * r, -1.55, 1.55)), wall = castWorld(...o, ...d, 160); let t = wall.t, who = null, part = null;
    for (const v of m.ents) if (v !== e && v.alive && v.team !== e.team) { const h = castBody(v, o, d, t); if (h) { t = h.t; who = v; part = h; } }
    traces.push({ at: [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t], n: who ? null : wall.n });
    if (who) { const fall = t > g.range ? Math.max(0.45, 1 - (t - g.range) / (g.range * 2.2)) : 1, dmg = g.dmg * fall * (part.head ? g.head : part.legs ? 0.8 : 1), h = hits.get(who) || { dmg: 0, head: false }; h.dmg += dmg; h.head ||= part.head; hits.set(who, h); }
  }
  m.events.push({ type: 'shot', e, g, traces });
  for (const [v, h] of hits) hurt(m, v, h.dmg * (e.bot ? m.level.hurt : 1), e, { head: h.head, gun: e.load[e.slot] });
  // The kick climbs at first, then wanders sideways: controllable, but it has to be controlled.
  const calm = (1 - 0.35 * e.ads) * (1 - 0.2 * e.crouch); e.kickP += g.kick[0] * DEG * calm * (e.heat < 9 ? 1 : 0.35); e.kickY += g.kick[1] * DEG * calm * (Math.sin(e.heat * 0.7) + (Math.random() - 0.5)); e.heat++;
}
function stab(m, e, g) {
  m.events.push({ type: 'swing', e, g }); let best = null;
  for (const v of m.ents) if (v !== e && v.alive && v.team !== e.team) { const dx = v.x - e.x, dz = v.z - e.z, d = Math.hypot(dx, dz); if (d < g.reach && Math.abs(v.y - e.y) < 1.5 && Math.abs(wrap(Math.atan2(-dx, -dz) - e.yaw)) < 0.75 && clear([e.x, eyeY(e), e.z], [v.x, v.y + 1.2, v.z]) && (!best || d < best.d)) best = { v, d }; }
  if (best) { const back = Math.abs(wrap(best.v.yaw - e.yaw)) < 0.9; hurt(m, best.v, back ? 150 : g.dmg, e, { gun: e.load[2], back }); }
}

function control(m, e, c, dt) {
  const g = gunOf(e); if (c.fire || c.nade) e.safe = 0; e.use = c.use; if (c.use && canUse(m, e)) c = { ...c, fwd: 0, side: 0, fire: false, aim: false, jump: false, nade: false, crouch: true };
  e.yaw = wrap(c.yaw); e.pitch = clamp(c.pitch, -1.5, 1.5);
  // Slots, reload, aim
  if (c.slot >= 0 && c.slot !== e.slot) { e.slot = c.slot; e.draw = 0.42; e.reloading = 0; e.ads = 0; e.heat = 0; m.events.push({ type: 'draw', e }); return control(m, e, { ...c, slot: -1 }, dt); }
  e.draw = Math.max(0, e.draw - dt); e.wait = Math.max(0, e.wait - dt);
  const full = !g.melee && e.ammo[e.slot] >= g.mag, dry = !g.melee && e.ammo[e.slot] <= 0;
  if (!g.melee && !e.reloading && !e.draw && !full && e.spare[e.slot] > 0 && (c.reload || (dry && !e.wait))) { e.dry = dry; e.reloading = e.reloadLen = g.shells || dry ? g.reload : g.reload * 0.82; m.events.push({ type: 'reload', e, g }); }
  if (e.reloading) {
    if (g.shells && c.fire && !e.held && !dry) e.reloading = 0;
    else if ((e.reloading -= dt) <= 0) { const n = g.shells ? 1 : Math.min(g.mag - e.ammo[e.slot], e.spare[e.slot]); e.ammo[e.slot] += n; e.spare[e.slot] -= n; e.reloading = 0; if (g.shells && e.ammo[e.slot] < g.mag && e.spare[e.slot] > 0) { e.reloading = g.reload; m.events.push({ type: 'reload', e, g }); } }
  }
  const aiming = c.aim && !g.melee && !e.reloading && !e.draw; e.sprinting = c.sprint && c.fwd > 0 && !aiming && !c.fire && !c.crouch && e.ground && !(e.reloading && !g.shells);
  e.ads = clamp(e.ads + (aiming ? dt / (g.ads || 0.2) : -dt / 0.15), 0, 1); e.crouch = clamp(e.crouch + (c.crouch ? dt : blocked(e.x, e.z, e.y, 1.8) ? 0 : -dt) / 0.14, 0, 1);
  // Fire
  if (c.fire && !e.wait && !e.draw && !e.reloading && (g.auto || g.melee || !e.held)) {
    if (g.melee) { e.wait = 60 / g.rpm; stab(m, e, g); } else if (!dry) { e.wait = 60 / g.rpm; e.ammo[e.slot]--; shoot(m, e, g); } else if (!e.held) m.events.push({ type: 'empty', e });
  }
  e.held = c.fire; if (!c.fire || g.melee) e.heat = Math.max(0, e.heat - dt * 14); const rest = Math.exp(-dt * (c.fire && g.auto ? 2.2 : 8)); e.kickP *= rest; e.kickY *= rest;
  if (c.nade && !e.tossed && e.nades > 0 && !e.draw) { e.nades--; e.draw = 0.55; e.reloading = 0; const d = aimDir(e.yaw, e.pitch + 0.12), n = { x: e.x + d[0] * 0.4, y: eyeY(e), z: e.z + d[2] * 0.4, vx: d[0] * 17 + e.vx * 0.5, vy: d[1] * 17 + 1.5, vz: d[2] * 17 + e.vz * 0.5, fuse: 2.3, by: e, id: m.clock + e.id }; if (m.client) m.thrown = n; else m.nades.push(n); m.events.push({ type: 'toss', e }); } e.tossed = c.nade;
  // Move
  const len = Math.max(1, Math.hypot(c.fwd, c.side)), pace = (e.sprinting ? 6.9 : 4.9) * g.move * (1 - 0.42 * e.ads) * (1 - 0.5 * e.crouch) * (c.fwd < 0 ? 0.85 : 1), s = Math.sin(e.yaw), k = Math.cos(e.yaw), wx = (-s * c.fwd + k * c.side) / len * pace, wz = (-k * c.fwd - s * c.side) / len * pace, grip = Math.min(1, dt * (e.ground ? 11 : 1.8));
  e.vx += (wx - e.vx) * grip; e.vz += (wz - e.vz) * grip; if (c.jump && e.ground && e.crouch < 0.5) { e.vy = 6.3; e.ground = false; m.events.push({ type: 'jump', e }); }
  const nx = e.x + e.vx * dt; if (blocked(nx, e.z, e.y, tall(e))) e.vx = 0; else e.x = nx; const nz = e.z + e.vz * dt; if (blocked(e.x, nz, e.y, tall(e))) e.vz = 0; else e.z = nz;
  const was = e.vy; e.vy -= GRAV * dt; let y = e.y + e.vy * dt; const g0 = groundAt(e.x, e.z, e.y);
  if (e.vy > 0 && blocked(e.x, e.z, y, tall(e)) && !blocked(e.x, e.z, e.y, tall(e))) { e.vy = 0; y = e.y; }
  if (y <= g0 || (e.ground && was <= 0 && e.y - g0 <= STEP)) { if (!e.ground) { m.events.push({ type: 'land', e, v: -was }); if (was < -11) hurt(m, e, (-was - 11) * 9, null, { fall: true }); } e.y = g0; e.vy = 0; e.ground = true; } else { e.y = y; e.ground = false; }
  if (e.ground) { const v = Math.hypot(e.vx, e.vz); e.walked += v * dt; if (e.walked > (e.sprinting ? 2.4 : 1.9)) { e.walked = 0; if (!e.crouch) m.events.push({ type: 'step', e }); } }
}

function stepNade(m, n, dt) {
  n.fuse -= dt; n.vy -= GRAV * dt; const sp = Math.hypot(n.vx, n.vy, n.vz);
  if (sp > 0.05) { const l = sp * dt, h = castWorld(n.x, n.y, n.z, n.vx / sp, n.vy / sp, n.vz / sp, l + 0.07); if (h.n) { const go = Math.max(0, h.t - 0.07) / sp; n.x += n.vx * go; n.y += n.vy * go; n.z += n.vz * go; const [i, j, k] = h.n, d = n.vx * i + n.vy * j + n.vz * k; if (d < 0) { n.vx = (n.vx - 1.45 * d * i) * 0.72; n.vy = (n.vy - 1.45 * d * j) * 0.72; n.vz = (n.vz - 1.45 * d * k) * 0.72; if (d < -2) m.events.push({ type: 'bounce', n }); } } else { n.x += n.vx * dt; n.y += n.vy * dt; n.z += n.vz * dt; } }
  if (n.fuse > 0) return true;
  m.events.push({ type: 'boom', x: n.x, y: n.y, z: n.z });
  for (const v of m.ents) if (v.alive && (v.team !== n.by.team || v === n.by)) { const d = Math.hypot(v.x - n.x, v.y + 0.9 - n.y, v.z - n.z); if (d < 7.5 && (d < 1 || clear([n.x, n.y + 0.15, n.z], [v.x, v.y + 1.1, v.z]))) hurt(m, v, 135 * (1 - d / 7.5) ** 1.1, n.by, { gun: 'frag' }); }
  return false;
}

// ---------- bomb mode ----------
export const siteAt = (m, e) => SITES[1 - m.atk].findIndex(([x, z]) => Math.hypot(e.x - x, e.z - z) < SITE_R);
export const canUse = (m, e) => { const b = m.bomb; if (!b || !e.alive || !e.ground || m.round.phase !== 'live') return false; return b.state === 'carried' ? b.by === e && siteAt(m, e) >= 0 : b.state === 'planted' && e.team !== m.atk && Math.hypot(b.x - e.x, b.z - e.z) < 1.8 && Math.abs(b.y - e.y) < 1.5; };
function newRound(m) {
  const n = m.round.n + 1; m.round = { n, phase: 'live', time: ROUND_TIME, pause: 0, won: -1, why: '' }; m.atk = Math.floor((n - 1) / 2) % 2; m.nades = []; for (const e of m.ents) e.alive = false; for (const e of m.ents) { spawn(m, e); m.events.push({ type: 'spawn', e }); }
  const squad = m.ents.filter(e => e.team === m.atk), people = squad.filter(e => !e.bot), by = people.length && Math.random() < 0.6 ? pick(people) : pick(squad); m.bomb = { state: 'carried', by, who: null, x: by.x, y: 0, z: by.z, prog: 0, fuse: FUSE }; m.aim = Math.random() < 0.5 ? 0 : 1; m.events.push({ type: 'round', n });
}
function roundOver(m, team, why) { m.score[team]++; Object.assign(m.round, { phase: 'over', pause: 5.5, won: team, why }); m.events.push({ type: 'roundover', team, why }); for (const e of m.ents) e.busy = 0; }
function stepBomb(m, dt) {
  const b = m.bomb, r = m.round, up = t => m.ents.some(e => e.alive && e.team === t), def = 1 - m.atk;
  if (r.phase === 'over') { if ((r.pause -= dt) <= 0) { if (Math.max(...m.score) >= ROUNDS_TO_WIN || m.time <= 0) end(m); else newRound(m); } if (b.state !== 'planted') return; } else if (b.state !== 'planted') r.time = Math.max(0, r.time - dt);
  for (const e of m.ents) e.busy = 0;
  if (b.state === 'carried') {
    const e = b.by; Object.assign(b, { x: e.x, y: e.y, z: e.z }); if (!e.alive) { b.state = 'dropped'; b.by = null; b.prog = 0; m.events.push({ type: 'dropped' }); }
    else if (e.use && canUse(m, e)) { b.prog += dt; e.busy = b.prog / PLANT; if (b.prog >= PLANT) { b.state = 'planted'; b.by = null; b.prog = e.busy = 0; b.fuse = FUSE; m.events.push({ type: 'planted', e }); } } else b.prog = 0;
  } else if (b.state === 'dropped') { const e = m.ents.find(e => e.alive && e.team === m.atk && Math.hypot(e.x - b.x, e.z - b.z) < 1.2 && Math.abs(e.y - b.y) < 1.5); if (e) { b.state = 'carried'; b.by = e; m.events.push({ type: 'pickup', e }); } }
  else if (b.state === 'planted') {
    b.fuse -= dt; if (r.phase === 'live') { if (!(b.who?.use && canUse(m, b.who))) { b.who = m.ents.find(e => e.use && canUse(m, e)) || null; b.prog = 0; } if (b.who) { b.prog += dt; b.who.busy = b.prog / DEFUSE; if (b.prog >= DEFUSE) { b.state = 'defused'; m.events.push({ type: 'defused', e: b.who }); return roundOver(m, def, 'Bomb defused'); } } }
    if (b.fuse <= 0) { b.state = 'gone'; m.events.push({ type: 'boom', big: true, x: b.x, y: b.y + 0.3, z: b.z }); for (const e of m.ents) { const d = Math.hypot(e.x - b.x, e.z - b.z); if (d < 15) hurt(m, e, 260 * (1 - d / 15), null, { gun: 'bomb' }); } if (r.phase === 'live') roundOver(m, m.atk, 'Target destroyed'); return; }
  }
  if (r.phase !== 'live') return;
  if (!up(m.atk) && b.state !== 'planted') roundOver(m, def, 'Attackers eliminated'); else if (!up(def)) roundOver(m, m.atk, 'Defenders eliminated'); else if (b.state !== 'planted' && r.time <= 0) roundOver(m, def, 'Time ran out');
}
// Where a bot should be in bomb mode, and whether to hold still or work on the bomb there.
function objective(m, e) {
  const b = m.bomb, def = 1 - m.atk, near = ([x, z], r) => { const a = e.id * 2.4 + m.round.n; for (let k = r; k > 0; k -= 0.7) { const p = [x + Math.cos(a) * k, z + Math.sin(a) * k]; if (heightAt(...p) <= 0.6) return p; } return [x, z]; };
  if (b.state === 'gone' || b.state === 'defused') return null;
  if (e.team === m.atk) {
    if (b.state === 'planted') return { at: near([b.x, b.z], 5), r: 1.2 };
    if (b.state === 'carried') return b.by === e ? { at: SITES[def][m.aim], r: 1, use: true } : { at: near(SITES[def][m.aim], 3.5), r: 1.5 };
    const closest = m.ents.filter(o => o.bot && o.alive && o.team === m.atk).sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0]; return closest === e ? { at: [b.x, b.z], r: 0.3 } : { at: near([b.x, b.z], 4), r: 1.5 };
  }
  if (b.state === 'planted') { const mates = m.ents.filter(o => o.bot && o.alive && o.team === def), d = o => Math.hypot(o.x - b.x, o.z - b.z), first = mates.sort((p, q) => d(p) - d(q))[0] === e; return first ? { at: [b.x, b.z], r: 1.1, use: true } : { at: near([b.x, b.z], 3), r: 1.5 }; }
  return { at: near(SITES[def][(e.id + m.round.n) % 2], 4.5), r: 1.2 };
}

// ---------- bots ----------
function think(m, e, dt) {
  const b = e.brain, lv = m.level, g = gunOf(e), c = idle(), eye = [e.x, eyeY(e), e.z]; c.yaw = e.yaw; c.pitch = e.pitch;
  if ((b.think -= dt) <= 0) {
    b.think = 0.14 + Math.random() * 0.08; let best = null, bd = 1e9;
    for (const o of m.ents) { if (!o.alive || o.team === e.team) continue; const dx = o.x - e.x, dz = o.z - e.z, d = Math.hypot(dx, dz), known = b.foe === o && m.clock - b.seen < 2; if (d > 75 || (!known && d > 3.5 && Math.abs(wrap(Math.atan2(-dx, -dz) - e.yaw)) > 1.15) || d > bd) continue; if (clear(eye, [o.x, o.y + tall(o) - 0.2, o.z]) || clear(eye, [o.x, o.y + 0.9, o.z])) { best = o; bd = d; } }
    if (best) { if (b.foe !== best || m.clock - b.seen > 1.5) { b.ready = m.clock + lv.react * (0.7 + Math.random() * 0.7) + bd * 0.004; b.err = [(Math.random() - 0.5) * 2, (Math.random() - 0.5)]; } b.foe = best; b.seen = m.clock; b.last = [best.x, best.y, best.z]; b.sees = true; } else b.sees = false;
    if (b.foe && (!b.foe.alive || m.clock - b.seen > 6)) { b.foe = null; b.path = []; }
    if (Math.random() < 0.3) b.strafe = pick([-1, 0, 1]); b.err = b.err && b.err.map(v => v * 0.86 + (Math.random() - 0.5) * 0.55);
  }
  let look = null; const job = m.bomb && m.round.phase === 'live' ? objective(m, e) : null, there = job && Math.hypot(job.at[0] - e.x, job.at[1] - e.z) < job.r;
  // With the fuse nearly out, defusing matters more than the gunfight.
  if (job?.use && there && (!b.sees || (m.bomb.state === 'planted' && m.bomb.fuse < 9)) && canUse(m, e)) { c.use = true; b.path = []; b.stuck = 0; return c; }
  if (b.foe && b.sees) {
    const o = b.foe, dx = o.x - e.x, dz = o.z - e.z, d = Math.hypot(dx, dz), er = lv.error * DEG * (1 + Math.hypot(o.vx, o.vz) * 0.1); look = [Math.atan2(-dx, -dz) + (b.err?.[0] || 0) * er, Math.atan2(o.y + tall(o) * 0.74 - eye[1], d) + (b.err?.[1] || 0) * er];
    const want = e.load[0] === 'pump' ? 5 : e.load[0] === 'sniper' ? 30 : 13; c.side = b.strafe || 0; c.fwd = d > want ? 1 : d < want * 0.4 ? -0.6 : 0; c.aim = d > 7; c.crouch = d > 16 && b.strafe === 0;
    if (e.ammo[0] <= 0 && e.spare[0] <= 0 || (e.slot === 0 && e.ammo[0] <= 0 && d < 9)) c.slot = 1; else if (e.slot && e.ammo[0] > 0) c.slot = 0;
    const off = Math.hypot(wrap(look[0] - e.yaw), look[1] - e.pitch); b.burst = (b.burst ?? 0) - dt; if (b.burst < -0.25 / lv.burst) b.burst = 0.25 + Math.random() * 0.6;
    c.fire = m.clock > b.ready && off < 0.09 + 0.6 / d && (d < 9 || b.burst > 0) && (g.auto || !e.held) && (!g.scope || e.ads > 0.95); look[1] -= e.kickP * 0.7; look[0] -= e.kickY * 0.6;
    if (d > 9 && d < 24 && e.nades && Math.random() < dt * 0.06) { c.nade = true; c.pitch += 0.15; }
  } else {
    if (!g.melee && e.ammo[e.slot] < g.mag * 0.5) c.reload = true; if (e.slot && e.ammo[0] + e.spare[0] > 0) c.slot = 0;
    if (job) { const k = job.at.map(Math.floor).join(); if (b.job !== k) { b.job = k; b.path = []; } }
    // Holding a spot: watch the ways in.
    if (there && !b.foe) { b.path = []; b.scan ??= Math.random() * 6; look = [Math.atan2(-(W / 2 - e.x), -(D / 2 - e.z)) + Math.sin(m.clock * 0.7 + b.scan) * 1.3, 0]; c.crouch = e.id % 3 === 0; }
    if (!b.path.length && !look && m.clock > (b.next || 0)) { b.next = m.clock + 0.3; let t = null; if (b.foe && !job?.use) { t = b.last; if (Math.hypot(t[0] - e.x, t[2] - e.z) < 2) { b.foe = null; t = null; } }
      if (!t && job) t = [job.at[0], 0, job.at[1]];
      if (!t) { const foes = m.ents.filter(o => o.alive && o.team !== e.team), o = foes.length && Math.random() < 0.6 ? pick(foes) : null, cell = o ? null : pick(openCells()); t = o ? [o.x, 0, o.z] : [cell % W, 0, Math.floor(cell / W)]; } b.path = findPath(e.x, e.z, t[0], t[2], e.id + 1 + (m.round?.n || 0)); if (!b.path.length) b.path = findPath(e.x, e.z, ...(cc => [cc % W, Math.floor(cc / W)])(pick(openCells()))); }
    // Move on once a point is close, or skip ahead when the next one is an easy straight step.
    while (b.path.length && Math.hypot(b.path[0][0] - e.x, b.path[0][1] - e.z) < 0.45) b.path.shift();
    if (b.path.length) { const [px, pz] = b.path[0], a = Math.atan2(-(px - e.x), -(pz - e.z)), f = b.path[Math.min(5, b.path.length - 1)], r = wrap(a - e.yaw); look = [b.foe ? Math.atan2(-(b.last[0] - e.x), -(b.last[2] - e.z)) : Math.atan2(-(f[0] - e.x), -(f[1] - e.z)), 0]; c.fwd = Math.cos(r); c.side = -Math.sin(r); c.sprint = !b.foe && b.path.length > 12 && Math.abs(r) < 0.5; }
  }
  if (look) { const k = Math.min(1, dt * lv.turn); c.yaw = e.yaw + wrap(look[0] - e.yaw) * k; c.pitch = e.pitch + (look[1] - e.pitch) * k + (c.nade ? 0.15 : 0); }
  // Wedged against something: hop, and think of another way round.
  if (Math.abs(c.fwd) + Math.abs(c.side) > 0.3 && Math.hypot(e.vx, e.vz) < 0.5) { b.stuck = (b.stuck || 0) + dt; if (b.stuck > 0.5) { c.jump = true; b.strafe = pick([-1, 1]); b.path = []; b.stuck = 0; } } else b.stuck = 0;
  return c;
}

// Advances the match. Everything worth seeing or hearing lands in m.events, which the caller empties.
export function step(m, cmd, dt) {
  if (m.over) return; m.clock += dt; m.time = Math.max(0, m.time - dt);
  if (m.client) { if (m.player.alive) control(m, m.player, cmd, dt); return; } // the host runs everything else
  for (const e of m.ents) { if (e.alive) { e.safe = Math.max(0, e.safe - dt); if (e.hp < 100 && m.clock - e.hurtAt > 5) e.hp = Math.min(100, e.hp + 32 * dt); if (!e.remote) control(m, e, e.bot ? think(m, e, dt) : cmd, dt); } else if (m.mode === 'tdm' && m.clock - e.deadAt > RESPAWN) { spawn(m, e); m.events.push({ type: 'spawn', e }); } if (m.over) return; }
  for (const a of m.ents) for (const b of m.ents) if (a.id < b.id && !a.remote && !b.remote && a.alive && b.alive && Math.abs(a.y - b.y) < 1.6) { const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 0.01; if (d < 0.7) for (const [e, s] of [[a, -1], [b, 1]]) { const x = e.x + dx / d * s * (0.7 - d) / 2, z = e.z + dz / d * s * (0.7 - d) / 2; if (!blocked(x, z, e.y, tall(e))) { e.x = x; e.z = z; } } }
  m.nades = m.nades.filter(n => stepNade(m, n, dt)); if (m.bomb) stepBomb(m, dt); else if (m.time <= 0) end(m); // a bomb round in play is always finished first
}
