// Everything flat on top of the picture.
import { W, D, heights, SITES } from './map.js';
import { WEAPONS } from './weapons.js';
import { gunOf, goalOf, canUse } from './sim.js';
export const TEAMS = ['WARDENS', 'RAIDERS'];
const $ = id => document.getElementById(id), set = (el, v) => { if (el._v !== v) { el._v = v; el.textContent = v; } }, clock = s => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const img = document.createElement('canvas'), Z = 4, map = $('map').getContext('2d'); let markT = 0, medalT = 0, bannerT = 0; const arcs = [];
export function loadMap() { img.width = W * Z; img.height = D * Z; const x = img.getContext('2d'); for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) { const h = heights[j * W + i]; x.fillStyle = h > 5.9 ? '#4a4338' : h > 3 ? '#6b604d' : h > 1.6 ? '#8d8063' : h > 0 ? '#a4946f' : 'rgba(222,202,158,.42)'; x.fillRect(i * Z, j * Z, Z, Z); } }

const push = d => { $('feed').prepend(d); while ($('feed').children.length > 5) $('feed').lastChild.remove(); setTimeout(() => d.remove(), 5500); };
export function say(text) { const d = document.createElement('div'); d.textContent = text; push(d); }
export function feed(ev, me) { const d = document.createElement('div'), n = e => { const b = document.createElement('b'); b.textContent = e.name; b.className = e === me ? 'me' : e.team === me.team ? 'ally' : 'foe'; return b; }, g = document.createElement('span'); g.textContent = ({ frag: 'FRAG', bomb: 'BOMB' }[ev.gun] || WEAPONS[ev.gun]?.name || 'FELL') + (ev.head ? ' ◎' : ''); if (ev.by && ev.by !== ev.e) d.append(n(ev.by)); d.append(g, n(ev.e)); push(d); }
export function mark(kill, head) { const m = $('mark'); m.className = kill ? 'kill' : head ? 'head' : ''; markT = kill ? 0.32 : 0.16; }
export function medal(big, small) { set($('medalA'), big); set($('medalB'), small); medalT = 1.7; }
export function banner(big, small, tone = '', secs = 4) { $('banner').className = tone; set($('bannerA'), big); set($('bannerB'), small); bannerT = secs; }
export function damageFrom(e, by) { arcs.push({ x: by.x, z: by.z, t: 1.1 }); }
export function reset() { $('feed').replaceChildren(); arcs.length = 0; markT = medalT = bannerT = 0; }

export function draw(m, dt, view, watching) {
  const e = m.player, g = gunOf(e), us = e.team, goal = goalOf(m), b = m.bomb, r = m.round, planted = b?.state === 'planted', live = r?.phase === 'live';
  // In bomb mode the big clock is the round, the small one the whole match.
  set($('time'), !b ? clock(m.time) : planted ? 'BOMB' : clock(r.time)); $('time').classList.toggle('hot', b ? planted || (live && r.time < 15) : m.time < 30); set($('sub'), !b ? `FIRST TO ${goal}` : `ROUND ${r.n}   MATCH ${clock(m.time)}`);
  set($('us'), m.score[us]); set($('them'), m.score[1 - us]); $('usBar').style.width = m.score[us] / goal * 100 + '%'; $('themBar').style.width = m.score[1 - us] / goal * 100 + '%';
  $('live').hidden = !e.alive; $('dead').hidden = e.alive || m.over || !!watching; $('watch').hidden = e.alive || !watching; if (watching) set($('watch'), `Watching ${watching.name}. Click for the next teammate`); if (!e.alive) set($('wait'), b ? 'Back next round' : 'Back in ' + Math.max(0, 3 - (m.clock - e.deadAt)).toFixed(1));
  set($('gun'), g.name); set($('ammo'), g.melee ? '—' : e.ammo[e.slot]); set($('spare'), g.melee ? '' : '/ ' + e.spare[e.slot]); $('ammo').classList.toggle('low', !g.melee && e.ammo[e.slot] <= g.mag * 0.25); set($('nades'), '●'.repeat(e.nades) || '○'); set($('hp'), Math.max(0, Math.ceil(e.hp))); $('hpBar').style.width = Math.max(0, Math.min(100, e.hp)) + '%';
  const can = b && canUse(m, e), carry = b?.by === e; set($('hint'), e.busy ? (carry ? 'PLANTING' : 'DEFUSING') : can ? (carry ? 'HOLD  [E]  TO PLANT' : 'HOLD  [E]  TO DEFUSE') : e.reloading ? 'RELOADING' : !g.melee && !e.ammo[e.slot] ? (e.spare[e.slot] ? 'RELOAD  [R]' : 'NO AMMO') : ''); $('work').hidden = !e.busy; $('work').style.setProperty('--v', e.busy);
  $('job').hidden = !b || !live; if (b) { set($('job'), carry ? 'YOU HAVE THE BOMB: PLANT IT AT A OR B' : planted ? (us === m.atk ? 'GUARD THE BOMB' : 'DEFUSE THE BOMB') : us === m.atk ? (b.state === 'dropped' ? 'THE BOMB IS DOWN: PICK IT UP' : 'ATTACK: GET THE BOMB TO A OR B') : 'DEFEND A AND B'); $('job').classList.toggle('hot', carry || planted); }
  $('safe').hidden = !(e.safe > 0 && e.alive); $('hurt').style.opacity = e.alive ? Math.min(1, (100 - e.hp) / 85) : watching ? 0 : 0.9;
  // The crosshair opens with the real spread.
  const sp = Math.hypot(e.vx, e.vz), open = g.melee ? 8 : 5 + g.spread[0] * (1 + sp * 0.22) * (e.ground ? 1 : 2) * (1 + e.heat * 0.09) * innerHeight / 210; $('cross').style.setProperty('--o', Math.min(70, open) + 'px'); $('cross').style.opacity = e.ads > 0.35 || e.sprinting || e.busy ? 0 : 1; $('scope').hidden = !(g.scope && e.ads > 0.92 && e.alive);
  markT -= dt; $('mark').style.opacity = markT > 0 ? 1 : 0; medalT -= dt; $('medal').style.opacity = Math.max(0, Math.min(1, medalT * 3)); bannerT -= dt; $('banner').style.opacity = Math.max(0, Math.min(1, bannerT * 2));
  const box = $('arcs'); while (box.children.length < arcs.length) box.append(document.createElement('i')); [...box.children].forEach((el, i) => { const a = arcs[i]; if (!a) { el.style.opacity = 0; return; } a.t -= dt; el.style.opacity = Math.max(0, Math.min(1, a.t * 1.5)); el.style.transform = `rotate(${view.yaw - Math.atan2(-(a.x - e.x), -(a.z - e.z))}rad)`; }); while (arcs[0]?.t <= 0) arcs.shift();
  // Minimap turns with you. Enemies only show for a moment after they fire.
  const c = watching || e; map.setTransform(1, 0, 0, 1, 0, 0); map.clearRect(0, 0, 180, 180); map.save(); map.beginPath(); map.arc(90, 90, 88, 0, 7); map.clip(); map.fillStyle = 'rgba(20,17,13,.62)'; map.fillRect(0, 0, 180, 180); map.translate(90, 90); map.rotate(view.yaw); map.scale(3.4, 3.4); map.translate(-c.x, -c.z); map.imageSmoothingEnabled = false; map.drawImage(img, 0, 0, W, D);
  if (b) { map.fillStyle = '#ffb02e'; map.font = '700 6px Rajdhani,sans-serif'; map.textAlign = 'center'; map.textBaseline = 'middle'; SITES[1 - m.atk].forEach(([x, z], i) => { map.save(); map.translate(x, z); map.rotate(-view.yaw); map.fillText('AB'[i], 0, 0); map.restore(); }); if ((planted || us === m.atk) && b.state !== 'gone' && b.state !== 'defused') { map.fillStyle = '#fff'; map.fillRect(b.x - 1.1, b.z - 0.8, 2.2, 1.6); } }
  for (const o of m.ents) { if (o === c || !o.alive || (o.team !== us && m.clock - (o.firedAt ?? -9) > 1.6)) continue; map.fillStyle = o.team === us ? '#7cc4ff' : '#ff5a3c'; map.beginPath(); map.arc(o.x, o.z, 1.25, 0, 7); map.fill(); } map.restore(); map.fillStyle = '#fff'; map.beginPath(); map.moveTo(90, 82); map.lineTo(96, 97); map.lineTo(90, 93); map.lineTo(84, 97); map.fill();
}
export function board(m, el) { const us = m.player.team; el.replaceChildren(...[us, 1 - us].map(t => { const tb = document.createElement('table'), row = (c, tag = 'td', k = '') => { const r = tb.insertRow(); r.className = k; for (const v of c) { const x = document.createElement(tag); x.textContent = v; r.append(x); } }; tb.className = t === us ? 'ally' : 'foe'; row([TEAMS[t], m.score[t], 'K', 'D'], 'th'); for (const e of m.ents.filter(e => e.team === t).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)) row([e.name, '', e.kills, e.deaths], 'td', e === m.player ? 'me' : ''); return tb; })); }
