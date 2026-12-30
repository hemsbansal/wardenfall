// All sound is synthesised with WebAudio.
(function (root) {
'use strict';
let ac = null, out, noiseBuf, muted = false, nextNote = 0, bar = 0, music;
function init() {
  if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return; }
  const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
  ac = new C(); out = ac.createGain(); out.gain.value = muted ? 0 : 0.5; const comp = ac.createDynamicsCompressor(); out.connect(comp); comp.connect(ac.destination);
  music = ac.createGain(); music.gain.value = 0.32; music.connect(out);
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
function env(v, t, len, dest) { const g = ac.createGain(); g.gain.setValueAtTime(Math.max(0.0001, v), t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); g.connect(dest || out); return g; }
function tone(type, f0, f1, len, v, delay = 0, dest) { const t = ac.currentTime + delay, o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len); o.connect(env(v, t, len, dest)); o.start(t); o.stop(t + len); }
function noise(f0, f1, len, v, delay = 0, type = 'lowpass', dest) { const t = ac.currentTime + delay, s = ac.createBufferSource(), f = ac.createBiquadFilter(); s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + len); s.connect(f); f.connect(env(v, t, len, dest)); s.start(t, Math.random() * 0.5); s.stop(t + len); }
const voice = { ghoul: [150, 70], imp: [260, 120], wraith: [620, 240], brute: [90, 40], boss: [70, 28] };
const S = {
  fire: (v, e) => { if (e.w === 0) { noise(5000, 300, 0.16, 0.7); tone('square', 320, 60, 0.12, 0.35); } else if (e.w === 1) { noise(3500, 120, 0.42, 1.2); tone('sawtooth', 160, 32, 0.3, 0.6); noise(1800, 1200, 0.05, 0.3, 0.42, 'bandpass'); noise(2400, 1500, 0.05, 0.3, 0.56, 'bandpass'); } else { tone('sawtooth', 900, 240, 0.12, 0.25); tone('square', 1500, 500, 0.08, 0.1); } },
  boom: v => { noise(1600, 90, 0.25, 0.5 * v); }, puff: v => noise(3000, 900, 0.05, 0.12 * v, 0, 'bandpass'),
  empty: () => tone('square', 220, 180, 0.05, 0.2), switch: () => { noise(2500, 1800, 0.05, 0.3, 0, 'bandpass'); noise(3000, 2000, 0.05, 0.3, 0.08, 'bandpass'); },
  door: v => { noise(500, 200, 0.4, 0.5 * v); tone('sawtooth', 60, 95, 0.38, 0.22 * v); }, locked: () => { tone('square', 140, 120, 0.12, 0.3); tone('square', 110, 95, 0.16, 0.3, 0.14); },
  secret: () => [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.3, 0.35, i * 0.09)),
  pickup: (v, e) => { const n = e.kind.startsWith('key') ? [660, 880, 1320] : e.kind.includes('health') ? [440, 660] : e.kind === 'treasure' ? [990, 1320] : e.kind === 'shotgun' || e.kind === 'plasma' ? [330, 440, 660, 880] : [520, 620]; n.forEach((f, i) => tone('square', f, f * 1.01, 0.12, 0.17, i * 0.07)); },
  ouch: () => { tone('sawtooth', 240, 110, 0.18, 0.5); noise(900, 200, 0.12, 0.4); }, playerdie: () => { tone('sawtooth', 300, 40, 1.2, 0.6); noise(800, 60, 1.0, 0.5); },
  wake: (v, e) => { const [a, b] = voice[e.m]; tone('sawtooth', a, b, 0.4, 0.4 * v); noise(a * 6, b * 4, 0.35, 0.25 * v, 0, 'bandpass'); },
  pain: (v, e) => tone('sawtooth', voice[e.m][0] * 1.5, voice[e.m][0], 0.12, 0.25 * v), die: (v, e) => { const [a, b] = voice[e.m]; tone('sawtooth', a * 1.4, b * 0.6, e.m === 'boss' ? 2 : 0.5, 0.45 * v); noise(1200, 100, e.m === 'boss' ? 2 : 0.35, 0.5 * v); },
  claw: v => noise(4000, 900, 0.12, 0.35 * v, 0, 'bandpass'), ball: v => { noise(700, 2200, 0.25, 0.4 * v, 0, 'bandpass'); tone('triangle', 420, 160, 0.25, 0.25 * v); }, charge: (v, e) => tone('sawtooth', voice[e.m][1], voice[e.m][0] * 1.6, 0.4, 0.4 * v), thud: v => { noise(300, 60, 0.3, 0.9 * v); tone('sine', 90, 35, 0.3, 0.8 * v); },
  ring: v => tone('square', 110, 440, 0.4, 0.3 * v), roar: v => { tone('sawtooth', 95, 38, 0.6, 0.4 * v); noise(500, 120, 0.5, 0.35 * v); }, summon: v => tone('sine', 120, 700, 0.5, 0.4 * v),
  levelclear: () => [392, 523, 659, 784].forEach((f, i) => tone('square', f, f, 0.28, 0.2, i * 0.13)), win: () => [392, 523, 659, 784, 1047, 1319].forEach((f, i) => { tone('square', f, f, 0.5, 0.2, i * 0.16); tone('triangle', f / 2, f / 2, 0.6, 0.3, i * 0.16); }),
};
function play(e, p) { if (!ac || muted || !S[e.t]) return; let v = 1; if (e.x !== undefined && p) v = Math.max(0, 1 - Math.hypot(e.x - p.x, e.y - p.y) / 16) ** 1.5; if (v > 0.03) S[e.t](v, e); }
const RIFF = [[0, 0, 12, 0, 10, 0, 7, 3], [0, 0, 12, 0, 8, 0, 7, 5], [0, 0, 12, 0, 10, 0, 7, 3], [-4, -4, 8, -4, -2, -2, 10, 1]];
function tickMusic(level, boss) { // driving bass line; the key drops each level
  if (!ac || muted) return; const t = ac.currentTime; if (nextNote < t) nextNote = t + 0.05; const len = boss ? 0.125 : 0.17, root = 55 * Math.pow(2, -((level - 1) % 5) / 12);
  while (nextNote < t + 0.25) { const n = RIFF[(bar >> 3) % 4][bar & 7], f = root * Math.pow(2, n / 12), d = nextNote - t; tone('sawtooth', f, f * 0.995, len * 0.9, 0.35, d, music); if ((bar & 3) === 0) tone('sine', 110, 38, 0.13, 0.9, d, music); if ((bar & 3) === 2) noise(6000, 3000, 0.05, 0.22, d, 'highpass', music); if (boss && bar % 16 === 8) tone('square', f * 8, f * 7.5, 0.4, 0.1, d, music); bar++; nextNote += len; }
}
root.Sound = { init, play, tickMusic, toggle() { muted = !muted; if (out) out.gain.value = muted ? 0 : 0.5; return muted; }, get muted() { return muted; } };
})(window);
