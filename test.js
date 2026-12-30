// node test.js : plays whole matches without graphics and checks the rules that would ruin the game if wrong.
import assert from 'node:assert';
import { MAPS, useMap, W, D, heightAt, SPAWNS, SITES } from './map.js';
import { WEAPONS } from './weapons.js';
import { newMatch, step, idle, castWorld, clear, findPath, openCells, hurt, gunOf, eyeY, KILLS_TO_WIN, ROUNDS_TO_WIN } from './sim.js';
const near = (a, b, e = 0.02) => assert(Math.abs(a - b) < e, `${a} should be ${b}`), DT = 1 / 60;

for (const id in MAPS) {
  useMap(id); for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) assert.equal(heightAt(x, z), heightAt(W - 1 - x, D - 1 - z), 'map must be fair');
  for (const s of SPAWNS.flat()) assert.equal(heightAt(s.x, s.z), 0, 'spawn inside a wall on ' + id);
  for (const [x, z] of SITES.flat()) { assert(heightAt(x, z) === 0, 'bomb site blocked on ' + id); for (const t of [0, 1]) assert(findPath(SPAWNS[t][0].x, SPAWNS[t][0].z, x, z).length > 5, 'no way to a bomb site on ' + id); }
}
useMap('dust');
near(castWorld(5, 1.6, 28, -1, 0, 0, 99).t, 3); near(castWorld(5, 1.6, 28, 0, -1, 0, 99).t, 1.6); assert(clear([5, 1.6, 28], [9, 1.6, 28])); assert(!clear([5, 1.6, 22], [20, 1.6, 22]), 'saw through a wall');
assert(findPath(4, 28, 68, 28).length > 50); assert(findPath(4, 28, 25.5, 4.5).length, 'balcony unreachable');

// A lone player: walking, walls, jumping, stairs.
const solo = () => { const m = newMatch({ perTeam: 1 }); m.ents[1].alive = false; m.ents[1].deadAt = 1e9; Object.assign(m.player, { x: 5, z: 28, yaw: 0, safe: 0 }); return m; }, run = (m, c, s) => { for (let t = 0; t < s; t += DT) step(m, { ...idle(), ...c }, DT); };
let m = solo(); run(m, { yaw: Math.PI / 2, fwd: 1 }, 3); near(m.player.x, 2.34, 0.1); m = solo(); run(m, { side: 1, yaw: 0 }, 0.5); assert(m.player.x > 6, 'D must go right');
m = solo(); let top = 0; for (let i = 0; i < 60; i++) { step(m, { ...idle(), jump: i < 2 }, DT); top = Math.max(top, m.player.y); } assert(top > 1.15 && top < 1.4, 'jump clears a crate: ' + top); near(m.player.y, 0);
m = solo(); Object.assign(m.player, { x: 13, z: 4 }); run(m, { yaw: -Math.PI / 2, fwd: 1 }, 2); near(m.player.y, 2.5);
// Ammo, reload, recoil, damage.
m = solo(); m.player.yaw = 0; run(m, { fire: true }, 1.5); assert(m.player.ammo[0] < 20 && m.player.kickP > 0.01); run(m, { reload: true }, 3); assert.equal(m.player.ammo[0], 30); assert.equal(m.player.ammo[0] + m.player.spare[0] < 150, true);
m = newMatch({ perTeam: 1 }); const [a, b] = m.ents; b.bot = false; Object.assign(a, { x: 8.5, z: 42, safe: 0, draw: 0 }); Object.assign(b, { x: 8.5, z: 30, safe: 0 }); Object.assign(b, { y: 0 }); a.ads = 1;
{ let shots = 0; while (b.alive && shots < 400) { b.x = 8.5; b.z = 30; step(m, { ...idle(), yaw: 0, pitch: -0.03, fire: true, aim: true }, DT); shots++; } assert(!b.alive && a.kills === 1 && m.score[0] === 1, 'aimed fire must kill'); }
m = solo(); m.player.hp = 40; m.player.hurtAt = m.clock; run(m, {}, 8); assert.equal(m.player.hp, 100);

// Bomb rules: planting, defusing and the blast, by hand.
{
  const setup = () => { const m = newMatch({ perTeam: 1, mode: 'bomb' }), [a, b] = m.ents; b.bot = false; assert.equal(m.atk, 0); assert.equal(m.bomb.by, a); const [x, z] = SITES[1][0]; Object.assign(a, { x, z }); Object.assign(b, { x: 60, z: 28 }); return m; };
  let m = setup(); run(m, { use: true }, 2); assert.equal(m.bomb.state, 'carried'); run(m, {}, 0.1); run(m, { use: true }, 2); assert.equal(m.bomb.state, 'carried', 'letting go must start the plant again'); run(m, { use: true }, 1.4); assert.equal(m.bomb.state, 'planted');
  const boom = setup(); run(boom, { use: true }, 3.4); Object.assign(boom.player, { x: 5, z: 28 }); run(boom, {}, 40.2); assert.deepEqual(boom.score, [1, 0]); assert.equal(boom.round.why, 'Target destroyed');
  const d = m.ents[1]; m.player.alive = false; m.player = d; Object.assign(d, { x: m.bomb.x + 1, z: m.bomb.z }); run(m, {}, 0.2); assert.equal(m.round.phase, 'live', 'a planted bomb outlives the attackers'); run(m, { use: true }, 5.2); assert.deepEqual(m.score, [0, 1]); assert.equal(m.bomb.state, 'defused');
  run(m, {}, 6); assert.equal(m.round.n, 2); assert(m.ents.every(e => e.alive), 'everyone is back next round');
  m = setup(); run(m, {}, 106); assert.deepEqual(m.score, [0, 1], 'defenders win on time');
  m = newMatch({ perTeam: 1, minutes: 0.05 }); m.ents[1].bot = false; run(m, {}, 4); assert(m.over && m.time === 0, 'the match clock ends the game');
}

// Full bot matches on every map, in both modes, with the player's body driven by a bot too.
// Give map names to run only those: node test.js dust snow
const wins = [0, 0], ids = process.argv.slice(2).filter(a => a in MAPS);
for (const id of ids.length ? ids : Object.keys(MAPS)) for (const [mode, level] of [['tdm', 'normal'], ['bomb', 'hard']]) {
  useMap(id); const m = newMatch({ level, mode, minutes: 10 }), used = {}, why = {}, still = new Map(); let t = 0, maxStill = 0; m.player.bot = true; m.player.brain = { path: [], think: 0 };
  while (!m.over && t < 800) {
    step(m, idle(), DT); t += DT;
    for (const e of m.ents) if (e.alive) { assert(Number.isFinite(e.x + e.y + e.z + e.yaw + e.pitch), 'NaN'); assert(e.y >= heightAt(e.x, e.z) - 0.01, `inside the ground at ${e.x},${e.z}`); assert(e.y < 6, 'on a roof'); assert(e.ammo.every(v => v >= 0) && e.spare.every(v => v >= 0)); const s = still.get(e) || [e.x, e.z, t]; if (Math.hypot(e.x - s[0], e.z - s[1]) > 1) still.set(e, [e.x, e.z, t]); else { still.set(e, s); maxStill = Math.max(maxStill, t - s[2]); } } else still.delete(e);
    for (const v of m.events) { if (v.type === 'kill') used[v.gun || 'fall'] = (used[v.gun || 'fall'] || 0) + 1; if (v.type === 'roundover') why[v.why] = (why[v.why] || 0) + 1; } m.events.length = 0;
  }
  assert(m.over); if (mode === 'tdm') { assert(m.score[0] + m.score[1] > 25, 'bots never fight'); assert(maxStill < 15, 'a bot got stuck'); } else assert(Math.max(...m.score) === ROUNDS_TO_WIN || m.time === 0); wins[m.score[0] > m.score[1] ? 0 : 1]++;
  console.log(id.padEnd(5), mode.padEnd(5), m.score.join('-').padEnd(6), `${t.toFixed(0)} s, standstill ${maxStill.toFixed(1)} s`, JSON.stringify(mode === 'bomb' ? why : used));
}
console.log('ok, wins', wins.join('-'));

// Smoothing a model must round it off without opening gaps: every edge still belongs to exactly two triangles.
{ const { rounded } = await import('./bake.js'), { IcosahedronGeometry, BoxGeometry } = await import('three'), low = new IcosahedronGeometry(1, 1), g = rounded(low, 75, 0.001), p = g.attributes.position, key = i => [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1e4)).join(), seen = {}; let flat = 1;
  for (let i = 0; i < p.count; i += 3) { const c = [0, 1, 2].map(k => key(i + k)); c.forEach((a, k) => { const e = [a, c[(k + 1) % 3]].sort().join('|'); seen[e] = (seen[e] || 0) + 1; }); flat = Math.min(flat, Math.hypot((p.getX(i) + p.getX(i + 1)) / 2, (p.getY(i) + p.getY(i + 1)) / 2, (p.getZ(i) + p.getZ(i + 1)) / 2)); }
  assert.ok(Object.values(seen).every(n => n === 2), 'smoothing tore the surface'); assert.ok(p.count === low.attributes.position.count * 4 && flat > 0.95, 'smoothing did not round the ball'); assert.equal(rounded(new BoxGeometry(), 75, 0.001).attributes.position.count, 36, 'a box must keep its sharp edges'); console.log('ok, smoothing'); }
