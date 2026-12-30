// Pictures for faces, outfits and weapons. They live in this browser only: nothing is uploaded or sent to other players.
import * as THREE from 'three';
export const SKIN_SLOTS = { foeFace: 'Enemy faces', palFace: 'Teammate faces', foeBody: 'Enemy outfits', palBody: 'Teammate outfits', myGun: 'My weapons', foeGun: 'Enemy weapons', palGun: 'Teammate weapons' };
export const isFace = slot => slot.endsWith('Face');
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const blobs = (bg, cols) => x => { x.fillStyle = bg; x.fillRect(0, 0, 512, 512); for (let i = 0; i < 130; i++) { x.fillStyle = cols[i % cols.length]; const cx = rnd() * 512, cy = rnd() * 512, r = 14 + rnd() * 34; x.beginPath(); for (let k = 0; k < 9; k++) { const a = k / 9 * 6.28, q = r * (0.6 + rnd() * 0.8); x.lineTo(cx + Math.cos(a) * q * 1.6, cy + Math.sin(a) * q); } x.fill(); } };
export const PRESETS = {
  Woodland: blobs('#5d6b3f', ['#2f3a24', '#7d7348', '#1d2018', '#4a3a26']), Desert: blobs('#c9ad7c', ['#a5824f', '#e0cda4', '#7d6340']), Arctic: blobs('#e6ebf0', ['#b4c0cc', '#8494a5', '#ffffff']),
  Gold: x => { const g = x.createLinearGradient(0, 0, 512, 512); for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, i % 2 ? '#fff0a8' : '#d79a1e'); x.fillStyle = g; x.fillRect(0, 0, 512, 512); },
  Tiger: x => { x.fillStyle = '#e8862a'; x.fillRect(0, 0, 512, 512); x.fillStyle = '#17120e'; for (let i = 0; i < 26; i++) { const a = i * 20; x.beginPath(); x.moveTo(a, 0); x.quadraticCurveTo(a + 30, 130, a - 6 + rnd() * 20, 170 + rnd() * 90); x.quadraticCurveTo(a + 8, 120, a - 9, 0); x.fill(); x.beginPath(); x.moveTo(a + 10, 512); x.quadraticCurveTo(a - 20, 400, a + 12 + rnd() * 16, 330 - rnd() * 60); x.quadraticCurveTo(a + 14, 400, a + 22, 512); x.fill(); } },
  Neon: x => { x.fillStyle = '#171226'; x.fillRect(0, 0, 512, 512); x.lineWidth = 7; for (let i = 0; i < 30; i++) { x.strokeStyle = ['#ff3fa4', '#35e0ff', '#a6ff3f'][i % 3]; x.beginPath(); const a = rnd() * 512, b = rnd() * 512; x.moveTo(a, b); x.lineTo(a + 90, b - 60); x.lineTo(a + 150, b + 10); x.stroke(); } },
};
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), saved = {}, textures = {}, listeners = [];
const put = (slot, c) => { textures[slot]?.dispose(); if (!c) { delete textures[slot]; return; } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = isFace(slot) || slot.endsWith('Body') ? THREE.ClampToEdgeWrapping : THREE.MirroredRepeatWrapping; t.anisotropy = 4; textures[slot] = t; };
// Outfits keep a white strip along the top edge for the parts that must not be covered, such as hands and hair.
const finish = (slot, c) => { if (slot.endsWith('Body')) { const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, Math.ceil(c.height * 0.02)); } return c; };
export const tex = slot => textures[slot] || null;
export const thumb = slot => saved[slot] || null;
export const onChange = f => listeners.push(f);
export function set(slot, c) { // returns false if the browser has no room to remember it
  if (c) { finish(slot, c); saved[slot] = c.toDataURL(isFace(slot) ? 'image/webp' : 'image/jpeg', 0.86); } else delete saved[slot]; put(slot, c); listeners.forEach(f => f(slot)); try { localStorage.dustlineSkins = JSON.stringify(saved); return true; } catch { return false; }
}
export const preset = name => { const c = canvas(512, 512); PRESETS[name](c.getContext('2d')); return c; };
export async function restore() {
  let all = {}; try { all = JSON.parse(localStorage.dustlineSkins) || {}; } catch { /* nothing saved yet */ }
  await Promise.all(Object.keys(SKIN_SLOTS).map(async s => { if (typeof all[s] !== 'string' || !all[s].startsWith('data:image/')) return; try { const i = new Image(); i.src = all[s]; await i.decode(); const c = canvas(i.width, i.height); c.getContext('2d').drawImage(i, 0, 0); saved[s] = all[s]; put(s, c); } catch { /* a damaged picture is simply dropped */ } }));
}
export async function open(file) { if (!file.type.startsWith('image/')) throw new Error('That file is not a picture.'); try { return await createImageBitmap(file); } catch { throw new Error('This browser cannot read that picture. Try a JPG or PNG.'); } }
// Draws the picture into its frame. Faces are cut to a soft oval so the edges melt into the head.
export function crop(slot, img, { x = 0, y = 0, zoom = 1 } = {}) {
  const face = isFace(slot), c = canvas(face ? 256 : 512, face ? 320 : 512), g = c.getContext('2d'), k = Math.max(c.width / img.width, c.height / img.height) * zoom, w = img.width * k, h = img.height * k; g.drawImage(img, (c.width - w) / 2 + x * c.width, (c.height - h) / 2 + y * c.height, w, h);
  if (face) { g.globalCompositeOperation = 'destination-in'; g.translate(c.width / 2, c.height / 2); g.scale(c.width / 2, c.height / 2); const o = g.createRadialGradient(0, 0, 0.8, 0, 0, 1); o.addColorStop(0, '#000'); o.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = o; g.fillRect(-1, -1, 2, 2); } return c;
}
