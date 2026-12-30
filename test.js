// node test.js : plays whole matches without graphics and checks the rules that would ruin the game if wrong.
import assert from 'node:assert';
import { W, D, heightAt, SPAWNS } from './map.js';
import { WEAPONS } from './weapons.js';
import { newMatch, step, idle, castWorld, clear, findPath, openCells, hurt, gunOf, eyeY, KILLS_TO_WIN } from './sim.js';
const near = (a, b, e = 0.02) => assert(Math.abs(a - b) < e, `${a} should be ${b}`), DT = 1 / 60;

for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) assert.equal(heightAt(x, z), heightAt(W - 1 - x, D - 1 - z), 'map must be fair');
for (const s of SPAWNS.flat()) assert.equal(heightAt(s.x, s.z), 0, 'spawn inside a wall');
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

// Full bot matches, with the player's body driven by nobody.
let wins = [0, 0];
for (const level of ['easy', 'normal', 'hard']) for (let g = 0; g < 2; g++) {
  const m = newMatch({ level }), used = {}, still = new Map(); let t = 0, maxStill = 0; m.player.bot = true; m.player.brain = { path: [], think: 0 };
  while (!m.over && t < 500) {
    step(m, idle(), DT); t += DT;
    for (const e of m.ents) if (e.alive) { assert(Number.isFinite(e.x + e.y + e.z + e.yaw + e.pitch), 'NaN'); assert(e.y >= heightAt(e.x, e.z) - 0.01, `inside the ground at ${e.x},${e.z}`); assert(e.y < 6, 'on a roof'); assert(e.ammo.every(v => v >= 0) && e.spare.every(v => v >= 0)); const s = still.get(e) || [e.x, e.z, t]; if (Math.hypot(e.x - s[0], e.z - s[1]) > 1) still.set(e, [e.x, e.z, t]); else { still.set(e, s); maxStill = Math.max(maxStill, t - s[2]); } } else still.delete(e);
    for (const v of m.events) if (v.type === 'kill') used[v.gun || 'fall'] = (used[v.gun || 'fall'] || 0) + 1; m.events.length = 0;
  }
  assert(m.over); assert(m.score[0] + m.score[1] > 25, 'bots never fight'); wins[m.score[0] > m.score[1] ? 0 : 1]++;
  console.log(level.padEnd(7), m.score.join('-'), `${t.toFixed(0)} s, longest standstill ${maxStill.toFixed(1)} s`, JSON.stringify(used));
}
console.log('ok, wins', wins.join('-'));
