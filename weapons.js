// dmg per bullet (chest), rpm, spread in degrees [hip, aimed], kick in degrees per shot [up, sideways], range = metres before damage falls off.
export const WEAPONS = {
  m4:      { name: 'M4',            slot: 0, dmg: 29, head: 3.4, rpm: 700, mag: 30, reserve: 120, reload: 2.3, auto: true,  spread: [2.6, 0.18], kick: [0.62, 0.28], range: 42, zoom: 1.35, ads: 0.2,  move: 0.93, sound: 'rifle', rate: 1.12 },
  battle:  { name: 'GALIL',         slot: 0, dmg: 35, head: 3.9, rpm: 590, mag: 30, reserve: 90,  reload: 2.6, auto: true,  spread: [3, 0.2],    kick: [0.85, 0.42], range: 48, zoom: 1.35, ads: 0.24, move: 0.9,  sound: 'rifle', rate: 0.92 },
  smg:     { name: 'SMG-9',         slot: 0, dmg: 24, head: 3,   rpm: 830, mag: 32, reserve: 128, reload: 2.1, auto: true,  spread: [1.9, 0.4],  kick: [0.42, 0.26], range: 20, zoom: 1.25, ads: 0.15, move: 0.99, sound: 'pistol', rate: 1.2 },
  smgk:    { name: 'MACHINE PISTOL', slot: 0, dmg: 21, head: 2.8, rpm: 1050, mag: 30, reserve: 150, reload: 1.9, auto: true, spread: [2.4, 0.75], kick: [0.5, 0.46], range: 15, zoom: 1.2,  ads: 0.13, move: 1.02, sound: 'pistol', rate: 1.38 },
  pump:    { name: 'PUMP SHOTGUN',  slot: 0, dmg: 15, head: 1.5, rpm: 72,  mag: 7,  reserve: 35,  reload: 0.55, shells: true, pellets: 9, spread: [3.6, 2.7], kick: [2.6, 0.6], range: 9, zoom: 1.15, ads: 0.2, move: 0.94, sound: 'shotgun', rate: 0.95 },
  sniper:  { name: 'HEAVY SNIPER',  slot: 0, dmg: 105, head: 2.5, rpm: 48, mag: 5,  reserve: 25,  reload: 3.2, spread: [6.5, 0.02], kick: [3.4, 0.7], range: 200, zoom: 4.2, ads: 0.33, move: 0.84, scope: true, sound: 'sniper', rate: 1 },
  pistol:  { name: 'M9',            slot: 1, dmg: 27, head: 3.4, rpm: 420, mag: 15, reserve: 60,  reload: 1.6, spread: [1.5, 0.3], kick: [0.9, 0.35], range: 22, zoom: 1.2, ads: 0.13, move: 1.03, sound: 'pistol', rate: 1 },
  deagle:  { name: 'DESERT EAGLE',  slot: 1, dmg: 54, head: 2.6, rpm: 210, mag: 7,  reserve: 35,  reload: 1.9, spread: [2.5, 0.25], kick: [2.7, 0.8], range: 30, zoom: 1.25, ads: 0.17, move: 1, sound: 'pistol', rate: 0.72 },
  kabar:   { name: 'COMBAT KNIFE',  slot: 2, melee: true, dmg: 55, rpm: 120, reach: 2.1, move: 1.12 },
  machete: { name: 'MACHETE',       slot: 2, melee: true, dmg: 75, rpm: 80,  reach: 2.4, move: 1.08 },
  katana:  { name: 'KATANA',        slot: 2, melee: true, dmg: 100, rpm: 58, reach: 2.8, move: 1.05 },
};
export const SLOTS = [0, 1, 2].map(s => Object.keys(WEAPONS).filter(k => WEAPONS[k].slot === s));
