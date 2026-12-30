// Everything flat on top of the picture.
import { W, D, heights } from './map.js';
import { WEAPONS } from './weapons.js';
import { gunOf, KILLS_TO_WIN } from './sim.js';
const $ = id => document.getElementById(id), set = (el, v) => { if (el._v !== v) { el._v = v; el.textContent = v; } };
const img = document.createElement('canvas'), Z = 4; img.width = W * Z; img.height = D * Z; { const x = img.getContext('2d'); for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) { const h = heights[j * W + i]; x.fillStyle = h > 5.9 ? '#4a4338' : h > 3 ? '#6b604d' : h > 1.6 ? '#8d8063' : h > 0 ? '#a4946f' : 'rgba(222,202,158,.42)'; x.fillRect(i * Z, j * Z, Z, Z); } }
const map = $('map').getContext('2d'); let markT = 0, medalT = 0; const arcs = [];

export function feed(ev, me) { const d = document.createElement('div'), n = (e, own) => { const b = document.createElement('b'); b.textContent = e.name; b.className = e === me ? 'me' : e.team === me.team ? 'ally' : 'foe'; return b; }, g = document.createElement('span'); g.textContent = (ev.gun === 'frag' ? 'FRAG' : WEAPONS[ev.gun]?.name || 'FELL') + (ev.head ? ' ◎' : ''); if (ev.by && ev.by !== ev.e) d.append(n(ev.by)); d.append(g, n(ev.e)); $('feed').prepend(d); while ($('feed').children.length > 5) $('feed').lastChild.remove(); setTimeout(() => d.remove(), 5500); }
export function mark(kill, head) { const m = $('mark'); m.className = kill ? 'kill' : head ? 'head' : ''; markT = kill ? 0.32 : 0.16; }
export function medal(big, small) { set($('medalA'), big); set($('medalB'), small); medalT = 1.7; }
export function damageFrom(e, by) { arcs.push({ x: by.x, z: by.z, t: 1.1 }); }
export function reset() { $('feed').replaceChildren(); arcs.length = 0; markT = medalT = 0; }

export function draw(m, dt, view) {
  const e = m.player, g = gunOf(e), s = Math.max(0, Math.ceil(m.time)); set($('time'), `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); set($('us'), m.score[0]); set($('them'), m.score[1]); $('usBar').style.width = m.score[0] / KILLS_TO_WIN * 100 + '%'; $('themBar').style.width = m.score[1] / KILLS_TO_WIN * 100 + '%';
  $('live').hidden = !e.alive; $('dead').hidden = e.alive || m.over; if (!e.alive) set($('wait'), Math.max(0, 3 - (m.clock - e.deadAt)).toFixed(1));
  set($('gun'), g.name); set($('ammo'), g.melee ? '—' : e.ammo[e.slot]); set($('spare'), g.melee ? '' : '/ ' + e.spare[e.slot]); $('ammo').classList.toggle('low', !g.melee && e.ammo[e.slot] <= g.mag * 0.25); set($('nades'), '●'.repeat(e.nades) || '○'); set($('hp'), Math.max(0, Math.ceil(e.hp))); $('hpBar').style.width = Math.max(0, e.hp) + '%';
  set($('hint'), e.reloading ? 'RELOADING' : !g.melee && !e.ammo[e.slot] ? (e.spare[e.slot] ? 'RELOAD  [R]' : 'NO AMMO') : ''); $('safe').hidden = !(e.safe > 0 && e.alive); $('hurt').style.opacity = e.alive ? Math.min(1, (100 - e.hp) / 85) : 0.9;
  // The crosshair opens with the real spread.
  const sp = Math.hypot(e.vx, e.vz), open = g.melee ? 8 : 5 + g.spread[0] * (1 + sp * 0.22) * (e.ground ? 1 : 2) * (1 + e.heat * 0.09) * innerHeight / 210; $('cross').style.setProperty('--o', Math.min(70, open) + 'px'); $('cross').style.opacity = e.ads > 0.35 || e.sprinting ? 0 : 1; $('scope').hidden = !(g.scope && e.ads > 0.92 && e.alive);
  markT -= dt; $('mark').style.opacity = markT > 0 ? 1 : 0; medalT -= dt; $('medal').style.opacity = Math.max(0, Math.min(1, medalT * 3));
  const box = $('arcs'); while (box.children.length < arcs.length) box.append(document.createElement('i')); [...box.children].forEach((el, i) => { const a = arcs[i]; if (!a) { el.style.opacity = 0; return; } a.t -= dt; el.style.opacity = Math.max(0, Math.min(1, a.t * 1.5)); el.style.transform = `rotate(${view.yaw - Math.atan2(-(a.x - e.x), -(a.z - e.z))}rad)`; }); while (arcs[0]?.t <= 0) arcs.shift();
  // Minimap turns with you. Enemies only show for a moment after they fire.
  map.setTransform(1, 0, 0, 1, 0, 0); map.clearRect(0, 0, 180, 180); map.save(); map.beginPath(); map.arc(90, 90, 88, 0, 7); map.clip(); map.fillStyle = 'rgba(20,17,13,.62)'; map.fillRect(0, 0, 180, 180); map.translate(90, 90); map.rotate(view.yaw); map.scale(3.4, 3.4); map.translate(-e.x, -e.z); map.imageSmoothingEnabled = false; map.drawImage(img, 0, 0, W, D);
  for (const o of m.ents) { if (o === e || !o.alive || (o.team !== e.team && m.clock - (o.firedAt ?? -9) > 1.6)) continue; map.fillStyle = o.team === e.team ? '#7cc4ff' : '#ff5a3c'; map.beginPath(); map.arc(o.x, o.z, 1.25, 0, 7); map.fill(); } map.restore(); map.fillStyle = '#fff'; map.beginPath(); map.moveTo(90, 82); map.lineTo(96, 97); map.lineTo(90, 93); map.lineTo(84, 97); map.fill();
}
export function board(m, el) { el.replaceChildren(...[0, 1].map(t => { const tb = document.createElement('table'), row = (c, tag = 'td', k = '') => { const r = tb.insertRow(); r.className = k; for (const v of c) { const x = document.createElement(tag); x.textContent = v; r.append(x); } }; tb.className = t ? 'foe' : 'ally'; row([t ? 'RAIDERS' : 'WARDENS', m.score[t], 'K', 'D'], 'th'); for (const e of m.ents.filter(e => e.team === t).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)) row([e.name, '', e.kills, e.deaths], 'td', e === m.player ? 'me' : ''); return tb; })); }
