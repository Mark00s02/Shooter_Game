// dmg per bullet (chest), rpm, spread in degrees [hip, aimed], kick in degrees per shot [up, sideways], range = metres before damage falls off.
// anim picks how the hands move: reloads for guns, swings for blades. two = held in both hands. quiet = firing does not show on the minimap.
export const WEAPONS = {
  m4:      { name: 'M4',             slot: 0, anim: 'rifle',   dmg: 29, head: 3.4, rpm: 700, mag: 30, reserve: 120, reload: 2.3, auto: true,  spread: [2.6, 0.18], kick: [0.62, 0.28], range: 42, zoom: 1.35, ads: 0.2,  move: 0.93, sound: 'rifle', rate: 1.12 },
  ak:      { name: 'AK-12',          slot: 0, anim: 'ak',      dmg: 36, head: 4,   rpm: 620, mag: 30, reserve: 90,  reload: 2.5, auto: true,  spread: [3.1, 0.22], kick: [0.95, 0.46], range: 44, zoom: 1.3,  ads: 0.23, move: 0.91, sound: 'rifle', rate: 0.98 },
  battle:  { name: 'GALIL',          slot: 0, anim: 'ak',      dmg: 33, head: 3.9, rpm: 640, mag: 35, reserve: 105, reload: 2.6, auto: true,  spread: [3, 0.2],    kick: [0.8, 0.4],   range: 46, zoom: 1.35, ads: 0.24, move: 0.9,  sound: 'rifle', rate: 0.92 },
  scar:    { name: 'SCAR-H',         slot: 0, anim: 'rifle',   dmg: 44, head: 3.4, rpm: 520, mag: 20, reserve: 80,  reload: 2.5, auto: true,  spread: [3.2, 0.12], kick: [1.1, 0.4],   range: 60, zoom: 1.6,  ads: 0.26, move: 0.88, sound: 'rifle', rate: 0.84, optic: 'reddot' },
  smg:     { name: 'SMG-9',          slot: 0, anim: 'smg',     dmg: 24, head: 3,   rpm: 830, mag: 32, reserve: 128, reload: 2.1, auto: true,  spread: [1.9, 0.4],  kick: [0.42, 0.26], range: 20, zoom: 1.25, ads: 0.15, move: 0.99, sound: 'pistol', rate: 1.2 },
  smge:    { name: 'VITYAZ',         slot: 0, anim: 'smg',     dmg: 27, head: 3,   rpm: 720, mag: 30, reserve: 120, reload: 2.2, auto: true,  spread: [2, 0.32],   kick: [0.4, 0.2],   range: 24, zoom: 1.25, ads: 0.16, move: 0.98, sound: 'pistol', rate: 1.1 },
  smgk:    { name: 'MACHINE PISTOL', slot: 0, anim: 'uzi',     dmg: 21, head: 2.8, rpm: 1050, mag: 30, reserve: 150, reload: 1.9, auto: true, spread: [2.4, 0.75], kick: [0.5, 0.46],  range: 15, zoom: 1.2,  ads: 0.13, move: 1.02, sound: 'pistol', rate: 1.38 },
  pump:    { name: 'PUMP SHOTGUN',   slot: 0, anim: 'pump',    dmg: 15, head: 1.5, rpm: 72,  mag: 7,  reserve: 35,  reload: 0.55, shells: true, pellets: 9, spread: [3.6, 2.7], kick: [2.6, 0.6], range: 9, zoom: 1.15, ads: 0.2, move: 0.94, sound: 'shotgun', rate: 0.95 },
  auto:    { name: 'AUTO SHOTGUN',   slot: 0, anim: 'drum',    dmg: 9,  head: 1.4, rpm: 260, mag: 20, reserve: 60,  reload: 3.1, auto: true,  pellets: 8, spread: [4.6, 3.8], kick: [1.5, 0.7], range: 7, zoom: 1.12, ads: 0.26, move: 0.86, sound: 'shotgun', rate: 1.12 },
  dmr:     { name: 'DMR-14',         slot: 0, anim: 'rifle',   dmg: 62, head: 3,   rpm: 290, mag: 12, reserve: 60,  reload: 2.5, spread: [4.4, 0.04], kick: [1.7, 0.5],  range: 90, zoom: 2.6, ads: 0.27, move: 0.88, scope: true, sound: 'rifle', rate: 0.78, optic: 'scope' },
  svd:     { name: 'DRAGUNOV',       slot: 0, anim: 'ak',      dmg: 82, head: 2.8, rpm: 170, mag: 10, reserve: 40,  reload: 2.8, spread: [5.4, 0.03], kick: [2.5, 0.8],  range: 150, zoom: 3.4, ads: 0.3, move: 0.86, scope: true, sound: 'sniper', rate: 1.18, optic: 'scope' },
  sniper:  { name: 'HEAVY SNIPER',   slot: 0, anim: 'bolt',    dmg: 105, head: 2.5, rpm: 48, mag: 5,  reserve: 25,  reload: 3.2, spread: [6.5, 0.02], kick: [3.4, 0.7],  range: 200, zoom: 4.2, ads: 0.33, move: 0.84, scope: true, sound: 'sniper', rate: 1, optic: 'scope' },
  pistol:  { name: 'M9',             slot: 1, anim: 'pistol',  dmg: 27, head: 3.4, rpm: 420, mag: 15, reserve: 60,  reload: 1.6, spread: [1.5, 0.3], kick: [0.9, 0.35], range: 22, zoom: 1.2, ads: 0.13, move: 1.03, sound: 'pistol', rate: 1 },
  usp:     { name: 'SILENCED .45',   slot: 1, anim: 'pistol',  dmg: 32, head: 3.6, rpm: 360, mag: 12, reserve: 48,  reload: 1.7, spread: [1.2, 0.2], kick: [0.8, 0.25], range: 26, zoom: 1.2, ads: 0.14, move: 1.02, sound: 'pistol', rate: 1.5, quiet: true },
  makarov: { name: 'MAKAROV',        slot: 1, anim: 'pistol',  dmg: 24, head: 3.2, rpm: 520, mag: 8,  reserve: 64,  reload: 1.25, spread: [1.4, 0.35], kick: [0.75, 0.4], range: 16, zoom: 1.15, ads: 0.1, move: 1.06, sound: 'pistol', rate: 1.12 },
  deagle:  { name: 'DESERT EAGLE',   slot: 1, anim: 'pistol',  dmg: 54, head: 2.6, rpm: 210, mag: 7,  reserve: 35,  reload: 1.9, spread: [2.5, 0.25], kick: [2.7, 0.8], range: 30, zoom: 1.25, ads: 0.17, move: 1, sound: 'pistol', rate: 0.72 },
  mini:    { name: 'MINI UZI',       slot: 1, anim: 'uzi',     dmg: 17, head: 2.6, rpm: 950, mag: 24, reserve: 96,  reload: 1.8, auto: true, spread: [3, 1], kick: [0.55, 0.6], range: 11, zoom: 1.15, ads: 0.14, move: 1, sound: 'pistol', rate: 1.3 },
  kabar:   { name: 'COMBAT KNIFE',   slot: 2, melee: true, anim: 'stab',  dmg: 55,  rpm: 120, reach: 2.1, move: 1.12 },
  hatchet: { name: 'HATCHET',        slot: 2, melee: true, anim: 'chop',  dmg: 65,  rpm: 95,  reach: 2.2, move: 1.1 },
  machete: { name: 'MACHETE',        slot: 2, melee: true, anim: 'slash', dmg: 75,  rpm: 80,  reach: 2.4, move: 1.08 },
  crowbar: { name: 'CROWBAR',        slot: 2, melee: true, anim: 'slash', dmg: 60,  rpm: 92,  reach: 2.4, move: 1.08 },
  pan:     { name: 'FRYING PAN',     slot: 2, melee: true, anim: 'slash', dmg: 70,  rpm: 84,  reach: 2.1, move: 1.08 },
  bat:     { name: 'BASEBALL BAT',   slot: 2, melee: true, anim: 'swing', dmg: 80,  rpm: 70,  reach: 2.6, move: 1.05, two: true },
  katana:  { name: 'KATANA',         slot: 2, melee: true, anim: 'swing', dmg: 100, rpm: 58,  reach: 2.8, move: 1.05, two: true },
  axe:     { name: 'FIRE AXE',       slot: 2, melee: true, anim: 'heavy', dmg: 120, rpm: 48,  reach: 2.7, move: 1,    two: true },
  sledge:  { name: 'SLEDGEHAMMER',   slot: 2, melee: true, anim: 'heavy', dmg: 150, rpm: 38,  reach: 2.7, move: 0.96, two: true },
};
export const SLOTS = [0, 1, 2].map(s => Object.keys(WEAPONS).filter(k => WEAPONS[k].slot === s));
export const validLoad = l => Array.isArray(l) && l.length === 3 && l.every((k, i) => SLOTS[i].includes(k));
