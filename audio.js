// Sound: recorded samples placed by distance and direction, plus a few tiny synthesised cues.
const FILES = { rifle: 'rifle.wav', sniper: 'sniper.wav', pistol: 'pistol.wav', shotgun: 'shotgun.wav', reload: 'reload.wav', reload2: 'reload2.wav', cock: 'cock.wav', click: 'click.wav', shell: 'shell.mp3', boom: 'boom.mp3', step1: 'step1.ogg', step2: 'step2.ogg', step3: 'step3.ogg', step4: 'step4.ogg' };
let ctx = null, master, noise; const raw = {}, buf = {};
export const loadAudio = () => Promise.all(Object.entries(FILES).map(async ([k, f]) => { raw[k] = await (await fetch('assets/audio/' + f)).arrayBuffer(); }));
// Browsers only allow sound after a click, so this runs from the first button press.
export function startAudio(volume) {
  if (ctx) { ctx.resume(); return; } ctx = new AudioContext(); const squash = ctx.createDynamicsCompressor(); master = ctx.createGain(); master.connect(squash).connect(ctx.destination); setVolume(volume);
  noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; for (const k in raw) ctx.decodeAudioData(raw[k]).then(b => { buf[k] = b; }).catch(e => console.warn('sound', k, e));
}
export const setVolume = v => { if (master) master.gain.value = v; };
export function play(k, { gain = 1, rate = 1, at = null, ear = null, reach = 60 } = {}) {
  if (!ctx || !buf[k] || ctx.state !== 'running') return; const s = ctx.createBufferSource(); s.buffer = buf[k]; s.playbackRate.value = rate * (0.97 + Math.random() * 0.06); const g = ctx.createGain(); let tail = g;
  if (at && ear) { const dx = at.x - ear.x, dz = at.z - ear.z, d = Math.hypot(dx, dz); if (d > reach) return; gain *= (1 - d / reach) ** 1.6; const p = ctx.createStereoPanner(), f = ctx.createBiquadFilter(); p.pan.value = d < 0.5 ? 0 : (dx * Math.cos(ear.yaw) - dz * Math.sin(ear.yaw)) / d * 0.8; f.type = 'lowpass'; f.frequency.value = 16000 * Math.exp(-d / 22) + 500; g.connect(f).connect(p); tail = p; }
  g.gain.value = gain; s.connect(g); tail.connect(master); s.start();
}
export function whoosh() { if (!ctx) return; const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime; s.buffer = noise; f.type = 'bandpass'; f.Q.value = 1.5; f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.12); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.35, t + 0.06); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); s.connect(f).connect(g).connect(master); s.start(t, 0, 0.25); }
export function beep(freq, len = 0.05, gain = 0.2, type = 'triangle') { if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(master); o.start(t); o.stop(t + len); }
