// Online play. One player's browser hosts the match and the others connect straight to it (WebRTC); a public PeerJS
// server only introduces them, using a room code. Guests move and shoot on their own machine so it feels instant, and
// tell the host what they hit; the host checks it, applies it and sends everyone the result.
// shortcut: the host believes where guests say they are and what they hit, fine among friends; needs a real server for strangers.
import { MAP, W, D, heightAt } from './map.js';
import { WEAPONS, validLoad } from './weapons.js';
import { spawn, hurt, wrap, clamp } from './sim.js';

const KEY = new Map(Object.entries(WEAPONS).map(([k, g]) => [g, k])), LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', ID = c => 'dustline-game-' + c, num = Number.isFinite, r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
const OWN = new Set(['shot', 'swing', 'reload', 'draw', 'step', 'jump', 'land', 'toss', 'empty']); // things a player's own machine has already shown them
export const cleanName = s => String(s ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 14) || 'Player';
export const net = { role: null, code: '', people: 0 };
let peer = null, conns = [], up = null, inbox = [], targets = null, lastSnap = 0, hooks = {};

const loadPeer = () => (window.Peer ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'node_modules/peerjs/dist/peerjs.min.js'; s.onload = ok; s.onerror = () => no(new Error('Could not load the online part of the game.')); document.head.append(s); }));
const explain = e => new Error({ 'peer-unavailable': 'No game with that code. Check it with your friend, and that their game is still open.', network: 'Cannot reach the matchmaking server. Check your internet connection.', 'browser-incompatible': 'This browser cannot play online. Try Chrome, Edge or Firefox.' }[e?.type] || e?.message || 'The connection failed.');
const start = id => new Promise((ok, no) => { const p = new window.Peer(id); p.on('open', () => ok(p)); p.on('error', e => { if (e.type === 'unavailable-id') { p.destroy(); start(ID(net.code = newCode())).then(ok, no); } else no(explain(e)); }); });
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), v => LETTERS[v % LETTERS.length]).join('');
export function leave() { for (const c of conns) c.close(); up?.close(); peer?.destroy(); peer = up = targets = null; conns = []; inbox = []; Object.assign(net, { role: null, code: '', people: 0 }); }

// ---------- host ----------
export async function host(h) {
  leave(); hooks = h; await loadPeer(); net.code = newCode(); peer = await start(ID(net.code)); net.role = 'host';
  peer.on('connection', c => { c.on('data', d => { try { fromGuest(c, d); } catch (e) { console.warn('ignored a bad message', e); } }); const gone = () => { if (!conns.includes(c)) return; conns = conns.filter(x => x !== c); net.people = conns.length; hooks.changed(); if (c.e) { Object.assign(c.e, { bot: true, remote: false, use: false, brain: { path: [], think: 0 } }); hooks.say(`${c.name} left`); } }; c.on('close', gone); c.on('error', gone); });
  peer.on('disconnected', () => { if (net.role === 'host') setTimeout(() => peer?.disconnected && !peer.destroyed && peer.reconnect(), 2000); }); return net.code;
}
const send = (c, d) => { if (c.open) c.send(d); };
// Gives a guest a bot's place, on the side they asked for if there is room.
function seat(m, c) {
  const crowd = t => m.ents.filter(e => e.team === t && !e.bot).length, us = m.player.team, want = c.side === 'with' ? us : c.side === 'against' ? 1 - us : crowd(0) <= crowd(1) ? 0 : 1, e = m.ents.find(e => e.bot && e.team === want) || m.ents.find(e => e.bot); if (!e) return false;
  Object.assign(e, { bot: false, remote: true, name: c.name, next: [...c.load], kills: 0, deaths: 0, use: false }); c.e = e; if (m.mode === 'tdm') spawn(m, e); return true;
}
const welcome = (m, c) => send(c, { t: 'start', map: MAP, mode: m.mode, you: c.e.id, ents: m.ents.map(e => [e.team, e.name]), snap: snapshot(m) });
export function newGame(m) { for (const c of conns) { c.e = null; if (c.name) seat(m, c) ? welcome(m, c) : c.close(); } }
function fromGuest(c, d) {
  const m = hooks.match(); if (!d || typeof d !== 'object') return;
  if (d.t === 'join' && !c.name) { c.name = cleanName(d.name); c.side = d.side; c.load = validLoad(d.load) ? d.load : ['m4', 'pistol', 'kabar']; if (!m || m.over) { if (conns.length >= 9) { send(c, { t: 'full' }); return; } conns.push(c); net.people = conns.length; send(c, { t: 'wait' }); hooks.changed(); return; } if (!seat(m, c)) { send(c, { t: 'full' }); setTimeout(() => c.close(), 500); return; } conns.push(c); net.people = conns.length; welcome(m, c); hooks.say(`${c.name} joined`); return; }
  const e = c.e; if (d.t !== 'me' || !e || !m || m.over) return; if (validLoad(d.next)) e.next = c.load = d.next;
  const p = d.p; if (d.life === e.life && e.alive && Array.isArray(p) && p.length === 9 && p.every(num) && p[0] > 0 && p[0] < W && p[2] > 0 && p[2] < D && p[1] >= heightAt(p[0], p[2]) - 0.6 && p[1] < 12) {
    [e.x, e.y, e.z, e.vx, e.vz, e.yaw, e.pitch, e.crouch, e.ads] = p; e.slot = [0, 1, 2].includes(d.s) ? d.s : 0; e.sprinting = !!(d.f & 1); e.ground = !!(d.f & 2); e.use = !!(d.f & 4); e.reloading = num(d.r?.[0]) ? clamp(d.r[0], 0, 9) : 0; e.reloadLen = num(d.r?.[1]) ? clamp(d.r[1], 0.1, 9) : 1; }
  const spot = v => Array.isArray(v) && v.length === 3 && v.every(num);
  for (const v of (Array.isArray(d.ev) ? d.ev : []).slice(0, 12)) { if (!OWN.has(v?.type)) continue; const o = { type: v.type, e, g: WEAPONS[v.g] || WEAPONS[e.load[e.slot]], v: num(v.v) ? v.v : 0 }; if (o.type === 'shot') { o.traces = (Array.isArray(v.traces) ? v.traces : []).slice(0, 12).filter(t => spot(t?.at)).map(t => ({ at: t.at, n: spot(t.n) ? t.n : null })); e.safe = 0; } m.events.push(o); }
  if (e.alive || m.clock - e.deadAt < 0.5) for (const h of (Array.isArray(d.h) ? d.h : []).slice(0, 12)) {
    const v = m.ents[h?.id], g = WEAPONS[h?.gun]; if (!v || !num(h.dmg) || h.dmg <= 0) continue; if (h.fall) { if (v === e) hurt(m, e, Math.min(h.dmg, 200), null, { fall: true }); continue; }
    if (g && e.load.includes(h.gun) && v.team !== e.team) hurt(m, v, Math.min(h.dmg, g.melee ? 150 : g.dmg * (g.pellets || 1) * g.head), e, { head: !!h.head, back: !!h.back, gun: h.gun }); }
  if (Array.isArray(d.n) && d.n.length === 6 && d.n.every(num) && e.alive && e.nades > 0 && Math.hypot(d.n[0] - e.x, d.n[2] - e.z) < 3) { e.nades--; const [x, y, z, vx, vy, vz] = d.n; m.nades.push({ x, y, z, vx: clamp(vx, -30, 30), vy: clamp(vy, -30, 30), vz: clamp(vz, -30, 30), fuse: 2.3, by: e, id: m.clock + e.id }); }
}
const snapshot = m => ({ c: r2(m.clock), tm: r2(m.time), sc: m.score, ov: m.over, at: m.atk, rd: m.round, b: m.bomb && { ...m.bomb, by: m.bomb.by?.id ?? -1, who: m.bomb.who?.id ?? -1 }, n: m.nades.map(n => [r2(n.x), r2(n.y), r2(n.z), r2(n.vx), r2(n.vz)]),
  e: m.ents.map(e => [r2(e.x), r2(e.y), r2(e.z), r2(e.vx), r2(e.vz), r3(e.yaw), r3(e.pitch), Math.ceil(e.hp), (e.alive ? 1 : 0) | (e.sprinting ? 2 : 0) | (e.ground ? 4 : 0) | (e.bot ? 8 : 0), r2(e.crouch), r2(e.ads), e.slot, e.load.join(), e.kills, e.deaths, e.life, r2(e.reloading), r2(e.reloadLen), r2(e.busy), r2(e.safe), e.name, r2(e.deadAt)]) });
const pack = v => { const o = { ...v }; if (v.e) o.e = v.e.id; if (v.by) o.by = v.by.id; if (v.g) o.g = KEY.get(v.g); if (v.type === 'bounce') o.n = { x: r2(v.n.x), y: r2(v.n.y), z: r2(v.n.z) }; if (v.traces) o.traces = v.traces.map(t => ({ at: t.at.map(r2), n: t.n })); return o; };
const unpack = (m, v) => { const o = { ...v }; if (v.e !== undefined) o.e = m.ents[v.e]; if (v.by !== undefined) o.by = m.ents[v.by]; if (v.g) o.g = WEAPONS[v.g]; return o; };
// Everything that just happened goes out at once; positions follow twenty times a second.
export function broadcast(m, now) { if (!conns.length) return; const d = { t: 's' }; if (m.events.length) d.ev = m.events.map(pack); if (now - lastSnap > 48 || m.over) { lastSnap = now; d.snap = snapshot(m); } if (d.ev || d.snap) for (const c of conns) if (c.e) send(c, d); }

// ---------- guest ----------
export async function join(code, me, h) {
  leave(); hooks = h; await loadPeer(); code = String(code).toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length !== 5) throw new Error('A room code is 5 letters or numbers.'); peer = await start(undefined);
  await new Promise((ok, no) => {
    const c = up = peer.connect(ID(code), { reliable: true, serialization: 'json' }), slow = setTimeout(() => { leave(); no(new Error('No answer. The connection may be blocked by a strict network or firewall.')); }, 15000), fail = e => { clearTimeout(slow); leave(); no(explain(e)); }; peer.on('error', fail); c.on('error', fail);
    c.on('open', () => c.send({ t: 'join', ...me })); c.on('close', () => { clearTimeout(slow); if (net.role === 'guest') { leave(); hooks.lost(); } });
    c.on('data', d => { if (d?.t === 'full') fail(new Error('That game is full.')); else if (d?.t === 'wait') { clearTimeout(slow); net.role = 'guest'; net.code = code; ok(); } else if (d?.t === 'start') { clearTimeout(slow); net.role = 'guest'; net.code = code; inbox = []; targets = null; hooks.started(d); ok(); } else if (d?.t === 's' && net.role === 'guest') { if (d.ev) inbox.push(...d.ev); if (d.snap) targets = d.snap; } });
  });
}
// Copies the host's word onto our match. Other players glide to where they were last seen.
export function apply(m, s, jump = false) {
  Object.assign(m, { clock: s.c, time: s.tm, score: s.sc, atk: s.at, round: s.rd }); if (s.b) m.bomb = { ...s.b, by: m.ents[s.b.by] || null, who: m.ents[s.b.who] || null }; m.nades = s.n.map(([x, y, z, vx, vz]) => ({ x, y, z, vx, vz }));
  s.e.forEach((a, i) => { const e = m.ents[i]; if (!e) return; const [x, y, z, vx, vz, yaw, pitch, hp, f, crouch, ads, slot, load, kills, deaths, life, rl, len, busy, safe, name, deadAt] = a, fresh = e.life !== life, me = e === m.player; Object.assign(e, { hp, kills, deaths, busy, name, deadAt });
    if (fresh) { if (me) { e.life = life - 1; const next = e.next; e.next = load.split(','); spawn(m, e); e.next = next; e.yaw = yaw; hooks.placed(e); } Object.assign(e, { life, x, y, z, yaw, pitch }); } e.alive = !!(f & 1); e.safe = safe;
    if (!me) { Object.assign(e, { vx, vz, pitch, crouch, ads, slot, load: load.split(','), sprinting: !!(f & 2), ground: !!(f & 4), reloading: rl, reloadLen: len }); e.goal = [x, y, z, yaw]; if (jump) [e.x, e.y, e.z, e.yaw] = e.goal; } });
}
export function receive(m, dt) {
  if (targets) { apply(m, targets); targets = null; } const k = 1 - Math.exp(-dt * 13); for (const e of m.ents) if (e !== m.player && e.goal) { const [x, y, z, yaw] = e.goal; if (Math.hypot(x - e.x, z - e.z) > 4) { e.x = x; e.z = z; e.y = y; } e.x += (x - e.x) * k; e.y += (y - e.y) * k; e.z += (z - e.z) * k; e.yaw += wrap(yaw - e.yaw) * k; e.goal[0] += e.vx * dt; e.goal[2] += e.vz * dt; if (e.reloading) e.reloading = Math.max(0.01, e.reloading - dt); }
  for (const v of inbox.splice(0)) { const o = unpack(m, v); if (!(OWN.has(o.type) && o.e === m.player)) m.events.push(o); if (o.type === 'over') m.over = true; }
}
let owed = { ev: [], h: [], n: null }, lastMe = 0;
export function report(m, now) { // called before receive(), while m.events only holds our own doings
  const e = m.player; owed.ev.push(...m.events.filter(v => OWN.has(v.type)).map(v => { const o = pack(v); delete o.e; return o; })); owed.h.push(...m.out.splice(0)); if (m.thrown) { const n = m.thrown; owed.n = [n.x, n.y, n.z, n.vx, n.vy, n.vz]; m.thrown = null; }
  if (now - lastMe < 30 && !owed.h.length && !owed.n) return; lastMe = now; if (up?.open) up.send({ t: 'me', life: e.life, p: [r3(e.x), r3(e.y), r3(e.z), r2(e.vx), r2(e.vz), r3(e.yaw), r3(e.pitch), r2(e.crouch), r2(e.ads)], s: e.slot, f: (e.sprinting ? 1 : 0) | (e.ground ? 2 : 0) | (e.use ? 4 : 0), r: [r2(e.reloading), r2(e.reloadLen)], next: e.next, ...owed }); owed = { ev: [], h: [], n: null };
}
