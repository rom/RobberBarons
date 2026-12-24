// Procedural audio: every sound effect and every level's music is
// synthesised with the Web Audio API, so the game ships no audio files.
// The composer writes a western tune per level from a seed and a style.

import { RNG } from './util.js';

let ac = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
const vol = { master: 0.8, music: 0.55, sfx: 0.8 };

export function initAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return ac; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ac = new AC();
  master = ac.createGain(); master.gain.value = vol.master;
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp); comp.connect(ac.destination);
  sfxBus = ac.createGain(); sfxBus.gain.value = vol.sfx; sfxBus.connect(master);
  musicBus = ac.createGain(); musicBus.gain.value = vol.music; musicBus.connect(master);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ac;
}

export function setVolumes(m, mu, s) {
  vol.master = m; vol.music = mu; vol.sfx = s;
  if (!ac) return;
  master.gain.setTargetAtTime(m, ac.currentTime, 0.05);
  musicBus.gain.setTargetAtTime(mu, ac.currentTime, 0.05);
  sfxBus.gain.setTargetAtTime(s, ac.currentTime, 0.05);
}

const now = () => ac.currentTime;

function env(g, t, a, peak, d, sustain = 0) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
  g.gain.exponentialRampToValueAtTime(Math.max(sustain, 0.0001), t + a + d);
}

function noise(t, dur, filterType, freq, q, peak, dest = sfxBus, decay = dur) {
  const s = ac.createBufferSource(); s.buffer = noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ac.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
  const g = ac.createGain(); env(g, t, 0.003, peak, decay);
  s.connect(f); f.connect(g); g.connect(dest);
  s.start(t, Math.random()); s.stop(t + dur + 0.05);
  return f;
}

function tone(t, type, f0, f1, dur, peak, dest = sfxBus, attack = 0.005) {
  const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
  const g = ac.createGain(); env(g, t, attack, peak, dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  return o;
}

// --- sound effects -------------------------------------------------------------------
const SFX = {
  shot(o = {}) {
    const t = now(); const big = o.weapon === 'shotgun' || o.weapon === 'musket';
    const p = o.who === 'player' ? 1 : 0.55;
    noise(t, 0.35, 'lowpass', big ? 1800 : 3200, 0.7, 0.9 * p, sfxBus, big ? 0.35 : 0.22);
    tone(t, 'sine', big ? 140 : 190, 45, 0.18, 0.8 * p);
    noise(t + 0.02, 0.6, 'bandpass', 900, 2, 0.12 * p, sfxBus, 0.6);
    if (o.fan) tone(t, 'square', 2400, 2200, 0.02, 0.05);
  },
  ricochet() { const t = now(); tone(t, 'sine', 3200 + Math.random() * 800, 900, 0.35, 0.18); },
  dryfire() { const t = now(); noise(t, 0.03, 'highpass', 3000, 1, 0.3); },
  reload() { const t = now(); for (let i = 0; i < 3; i++) noise(t + i * 0.12, 0.03, 'bandpass', 2500 + i * 300, 4, 0.3); },
  reloaded() { const t = now(); noise(t, 0.05, 'bandpass', 1800, 3, 0.5); tone(t + 0.04, 'square', 900, 900, 0.03, 0.08); },
  hit() { const t = now(); noise(t, 0.12, 'lowpass', 900, 1, 0.6); tone(t, 'sine', 220, 80, 0.12, 0.35); },
  punch() { const t = now(); noise(t, 0.12, 'lowpass', 600, 1, 0.9); tone(t, 'sine', 160, 50, 0.14, 0.6); },
  swing() { const t = now(); noise(t, 0.2, 'bandpass', 1200, 0.8, 0.25, sfxBus, 0.2); },
  hurt(o = {}) { const t = now(); const f = o.who === 'player' ? 240 : 300; tone(t, 'sawtooth', f, f * 0.6, 0.22, 0.18); noise(t, 0.1, 'lowpass', 700, 1, 0.4); },
  ko(o = {}) {
    const t = now();
    if (o.animal) { tone(t, 'sawtooth', 200, 60, 0.6, 0.2); return; }
    // cartoon slide whistle down + bonk
    tone(t, 'sine', 1400, 300, 0.45, 0.14); tone(t + 0.45, 'triangle', 180, 120, 0.15, 0.3);
  },
  boom(o = {}) {
    const t = now();
    noise(t, 1.6, 'lowpass', o.big ? 500 : 900, 0.6, 1.2, sfxBus, 1.4);
    tone(t, 'sine', 90, 25, 0.9, 1.0);
    noise(t, 0.3, 'highpass', 2000, 0.5, 0.3);
  },
  cannon() { const t = now(); noise(t, 1.0, 'lowpass', 400, 0.6, 1.0, sfxBus, 0.9); tone(t, 'sine', 70, 30, 0.6, 1); },
  throw() { const t = now(); noise(t, 0.25, 'bandpass', 700, 1.2, 0.2, sfxBus, 0.25); },
  glass() { const t = now(); for (let i = 0; i < 6; i++) tone(t + Math.random() * 0.08, 'sine', 3000 + Math.random() * 3000, 2500, 0.2, 0.06); noise(t, 0.25, 'highpass', 4000, 1, 0.4); },
  thud() { const t = now(); tone(t, 'sine', 80, 40, 0.3, 0.8); noise(t, 0.2, 'lowpass', 300, 1, 0.5); },
  cash(o = {}) { const t = now(); tone(t, 'square', 1568, 1568, 0.06, 0.06); tone(t + 0.06, 'square', 2093, 2093, 0.12, 0.06); if (o.big) tone(t + 0.12, 'square', 2637, 2637, 0.15, 0.05); },
  kaching() { const t = now(); tone(t, 'triangle', 2600, 2600, 0.5, 0.25); tone(t, 'triangle', 3900, 3900, 0.6, 0.12); noise(t, 0.08, 'highpass', 5000, 1, 0.4); tone(t + 0.1, 'triangle', 5200, 5200, 0.6, 0.08); },
  vault() { const t = now(); tone(t, 'sawtooth', 60, 40, 0.8, 0.3); for (let i = 0; i < 5; i++) tone(t + 0.3 + i * 0.07, 'square', 1046 * (1 + i * 0.25), 1046 * (1 + i * 0.25), 0.1, 0.05); },
  tick() { const t = now(); noise(t, 0.02, 'bandpass', 4000, 8, 0.4); },
  heal() { const t = now(); [523, 659, 784, 1046].forEach((f, i) => tone(t + i * 0.07, 'triangle', f, f, 0.15, 0.12)); },
  pickup() { const t = now(); tone(t, 'square', 880, 1320, 0.12, 0.08); },
  jump() { const t = now(); tone(t, 'sine', 220, 520, 0.16, 0.12); },
  roll() { const t = now(); noise(t, 0.35, 'lowpass', 500, 1, 0.3, sfxBus, 0.35); },
  lasso() { const t = now(); for (let i = 0; i < 3; i++) noise(t + i * 0.1, 0.12, 'bandpass', 600 + i * 200, 2, 0.3, sfxBus, 0.12); },
  interact() { const t = now(); noise(t, 0.05, 'bandpass', 2000, 5, 0.3); },
  stickup() { const t = now(); tone(t, 'sine', 600, 900, 0.2, 0.15); SFX.cash({ big: true }); },
  neigh() {
    const t = now(); const o = ac.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(700, t); o.frequency.linearRampToValueAtTime(1100, t + 0.15); o.frequency.linearRampToValueAtTime(500, t + 0.9);
    const lfo = ac.createOscillator(); lfo.frequency.value = 22; const lg = ac.createGain(); lg.gain.value = 90; lfo.connect(lg); lg.connect(o.frequency);
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 1.5;
    const g = ac.createGain(); env(g, t, 0.05, 0.18, 0.9);
    o.connect(f); f.connect(g); g.connect(sfxBus); o.start(t); lfo.start(t); o.stop(t + 1); lfo.stop(t + 1);
  },
  moo() {
    const t = now(); const o = ac.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(140, t); o.frequency.linearRampToValueAtTime(170, t + 0.3); o.frequency.linearRampToValueAtTime(120, t + 1.1);
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(900, t + 0.4); f.frequency.linearRampToValueAtTime(400, t + 1.1);
    const g = ac.createGain(); env(g, t, 0.15, 0.3, 1.0);
    o.connect(f); f.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + 1.2);
  },
  howl() {
    const t = now(); const o = ac.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(400, t); o.frequency.linearRampToValueAtTime(800, t + 0.5); o.frequency.linearRampToValueAtTime(650, t + 1.6);
    const g = ac.createGain(); env(g, t, 0.3, 0.12, 1.5);
    o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + 1.9);
  },
  bark() { const t = now(); tone(t, 'sawtooth', 500, 250, 0.12, 0.2); noise(t, 0.1, 'bandpass', 900, 2, 0.3); },
  roar() { const t = now(); noise(t, 1.0, 'lowpass', 500, 2, 0.9, sfxBus, 1); tone(t, 'sawtooth', 90, 60, 0.9, 0.35); },
  yell() { const t = now(); tone(t, 'sawtooth', 330, 500, 0.35, 0.12); },
  drum() { const t = now(); for (let i = 0; i < 4; i++) noise(t + i * 0.06, 0.06, 'bandpass', 300, 2, 0.15); },
  rally() { const t = now(); [392, 523, 659, 784].forEach((f, i) => tone(t + i * 0.09, 'square', f, f, 0.18, 0.08)); },
  wave() {},
  arena() {},
  arenaClear() { const t = now(); [523, 784, 1046].forEach((f, i) => tone(t + i * 0.1, 'triangle', f, f, 0.25, 0.12)); },
  objective() { const t = now(); [523, 659, 784, 1046, 1318].forEach((f, i) => tone(t + i * 0.08, 'square', f, f, 0.22, 0.08)); },
  duel() { const t = now(); [0, 0.6].forEach((d) => tone(t + d, 'sine', 880, 880, 1.5, 0.2)); },
  duelTick() { const t = now(); tone(t, 'sine', 660, 660, 1.0, 0.15); },
  draw() { const t = now(); tone(t, 'square', 1200, 1200, 0.25, 0.15); tone(t, 'sine', 1800, 1800, 0.6, 0.15); },
  boss() { const t = now(); [110, 104, 98].forEach((f, i) => tone(t + i * 0.35, 'sawtooth', f, f * 0.98, 0.5, 0.2)); },
  phase2() { SFX.roar(); },
  bossDown() { SFX.boom({ big: true }); },
  playerDown() { const t = now(); [392, 370, 349, 330].forEach((f, i) => tone(t + i * 0.25, 'sawtooth', f, f * 0.97, 0.3, 0.12)); },
  gangDown() { SFX.ko({}); },
  respawn() { SFX.heal(); },
  win() { const t = now(); [523, 659, 784, 1046, 784, 1046].forEach((f, i) => { tone(t + i * 0.13, 'square', f, f, 0.2, 0.1); tone(t + i * 0.13, 'triangle', f / 2, f / 2, 0.2, 0.12); }); },
  gameover() { const t = now(); [294, 277, 262, 247].forEach((f, i) => { const o = tone(t + i * 0.5, 'sawtooth', f, f * 0.94, i === 3 ? 1.2 : 0.45, 0.16); void o; }); },
  click() { const t = now(); tone(t, 'square', 1200, 900, 0.04, 0.05); },
  hover() { const t = now(); tone(t, 'sine', 1800, 1800, 0.03, 0.03); },
  whistle() { const t = now(); [0, 0.25].forEach((d) => { tone(t + d, 'triangle', 620, 640, 0.6, 0.12); tone(t + d, 'triangle', 780, 800, 0.6, 0.1); tone(t + d, 'triangle', 930, 950, 0.6, 0.08); }); },
  levelStart() {},
  ko2() {},
  emote() {},
};

export function sfx(name, opts) {
  if (!ac || ac.state !== 'running') return;
  const f = SFX[name];
  if (f) try { f(opts); } catch (e) { /* ignore audio errors */ }
}

// --- music -------------------------------------------------------------------------------
const STYLES = {
  saloon:     { bpm: 150, lead: 'piano', bass: 'stride', drums: 'brush', scale: 'major', swing: 0.18 },
  store:      { bpm: 132, lead: 'banjo', bass: 'boom', drums: 'woodblock', scale: 'major', swing: 0.1 },
  undertaker: { bpm: 96, lead: 'organ', bass: 'boom', drums: 'none', scale: 'minor', swing: 0 },
  bank:       { bpm: 140, lead: 'whistle', bass: 'walk', drums: 'snare', scale: 'minor', swing: 0.05 },
  station:    { bpm: 138, lead: 'harmonica', bass: 'boom', drums: 'train', scale: 'mixo', swing: 0.05 },
  train:      { bpm: 160, lead: 'harmonica', bass: 'walk', drums: 'train', scale: 'mixo', swing: 0 },
  stagecoach: { bpm: 168, lead: 'trumpet', bass: 'gallop', drums: 'gallop', scale: 'minor', swing: 0 },
  mine:       { bpm: 120, lead: 'banjo', bass: 'boom', drums: 'anvil', scale: 'dorian', swing: 0.1 },
  posse:      { bpm: 150, lead: 'trumpet', bass: 'walk', drums: 'snare', scale: 'minor', swing: 0 },
  cavalry:    { bpm: 128, lead: 'fife', bass: 'march', drums: 'march', scale: 'major', swing: 0 },
  wild:       { bpm: 104, lead: 'whistle', bass: 'boom', drums: 'tom', scale: 'minor', swing: 0 },
  rustle:     { bpm: 144, lead: 'banjo', bass: 'gallop', drums: 'gallop', scale: 'major', swing: 0.08 },
  gang:       { bpm: 112, lead: 'trumpet', bass: 'boom', drums: 'tom', scale: 'phrygian', swing: 0 },
  boss:       { bpm: 172, lead: 'trumpet', bass: 'gallop', drums: 'snare', scale: 'phrygian', swing: 0 },
  title:      { bpm: 118, lead: 'whistle', bass: 'boom', drums: 'gallop', scale: 'minor', swing: 0 },
  victory:    { bpm: 140, lead: 'trumpet', bass: 'boom', drums: 'snare', scale: 'major', swing: 0 },
};
const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], mixo: [0, 2, 4, 5, 7, 9, 10], phrygian: [0, 1, 4, 5, 7, 8, 10] };
const PROGS = [[0, 3, 4, 0], [0, 0, 3, 4], [0, 5, 3, 4], [0, 3, 0, 4], [0, 6, 3, 4]];

let music = null;
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

function inst(name, t, freq, dur, vel) {
  const d = musicBus;
  switch (name) {
    case 'piano': {
      // honky-tonk: two slightly detuned voices
      for (const det of [-7, 7]) { const o = tone(t, 'triangle', freq, freq, dur * 1.3, 0.16 * vel, d, 0.004); o.detune.value = det; }
      tone(t, 'sine', freq * 2, freq * 2, dur * 0.6, 0.05 * vel, d, 0.004);
      break;
    }
    case 'banjo': {
      const o = tone(t, 'sawtooth', freq, freq, 0.25, 0.16 * vel, d, 0.002); void o;
      tone(t, 'square', freq * 2, freq * 2, 0.12, 0.05 * vel, d, 0.002);
      break;
    }
    case 'whistle': case 'fife': {
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = freq * (name === 'fife' ? 2 : 1);
      const lfo = ac.createOscillator(); lfo.frequency.value = 5.5; const lg = ac.createGain(); lg.gain.value = freq * 0.012; lfo.connect(lg); lg.connect(o.frequency);
      const g = ac.createGain(); env(g, t, 0.04, 0.13 * vel, dur * 0.95, 0.0001);
      o.connect(g); g.connect(d); o.start(t); lfo.start(t); o.stop(t + dur + 0.1); lfo.stop(t + dur + 0.1);
      break;
    }
    case 'harmonica': case 'organ': {
      const o = ac.createOscillator(); o.type = name === 'organ' ? 'square' : 'sawtooth'; o.frequency.value = freq;
      const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq * 2.5; f.Q.value = 1.2;
      const g = ac.createGain(); env(g, t, 0.03, (name === 'organ' ? 0.08 : 0.14) * vel, dur * 0.9, 0.0001);
      o.connect(f); f.connect(g); g.connect(d); o.start(t); o.stop(t + dur + 0.1);
      break;
    }
    case 'trumpet': {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq;
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(freq * 1.5, t); f.frequency.linearRampToValueAtTime(freq * 5, t + 0.06);
      const g = ac.createGain(); env(g, t, 0.03, 0.12 * vel, dur * 0.9, 0.0001);
      o.connect(f); f.connect(g); g.connect(d); o.start(t); o.stop(t + dur + 0.1);
      break;
    }
    case 'bass': tone(t, 'triangle', freq, freq, dur * 0.9, 0.3 * vel, d, 0.005); tone(t, 'sine', freq / 2, freq / 2, dur * 0.7, 0.18 * vel, d, 0.005); break;
    case 'chord': tone(t, 'triangle', freq, freq, dur, 0.05 * vel, d, 0.01); break;
  }
}

function drum(kind, t, vel = 1) {
  const d = musicBus;
  switch (kind) {
    case 'kick': tone(t, 'sine', 120, 40, 0.18, 0.45 * vel, d); break;
    case 'snare': noise(t, 0.15, 'bandpass', 1800, 0.8, 0.22 * vel, d, 0.14); break;
    case 'brush': noise(t, 0.12, 'highpass', 4000, 0.7, 0.08 * vel, d, 0.12); break;
    case 'block': tone(t, 'sine', 900, 880, 0.05, 0.16 * vel, d); break;
    case 'clop': tone(t, 'sine', 600 + Math.random() * 100, 500, 0.05, 0.15 * vel, d); noise(t, 0.04, 'bandpass', 1500, 3, 0.1 * vel, d, 0.04); break;
    case 'tom': tone(t, 'sine', 160, 90, 0.3, 0.3 * vel, d); break;
    case 'anvil': tone(t, 'square', 1700, 1700, 0.12, 0.05 * vel, d); tone(t, 'sine', 2500, 2500, 0.3, 0.04 * vel, d); break;
    case 'chug': noise(t, 0.1, 'bandpass', 600, 1, 0.12 * vel, d, 0.1); break;
  }
}

export function playMusic(styleName, seed = 1) {
  if (!ac) return;
  stopMusic();
  const style = STYLES[styleName] || STYLES.title;
  const rng = new RNG(seed * 9973 + styleName.length);
  const root = 50 + rng.int(0, 7);
  const scale = SCALES[style.scale];
  const prog = rng.pick(PROGS);
  // melody: 4 bars x 8 eighth notes, motif-based (A A' B A)
  const motif = [];
  let deg = rng.int(0, 4);
  for (let i = 0; i < 8; i++) { deg = Math.max(-2, Math.min(9, deg + rng.pick([-2, -1, -1, 0, 1, 1, 2, 3]))); motif.push(rng.chance(0.18) ? null : deg); }
  const motifB = motif.map((d, i) => (d === null ? null : d + (i % 2 ? 2 : 1)));
  const phrases = [motif, motif.map((d, i) => (i > 5 && d !== null ? d - 1 : d)), motifB, motif.map((d, i) => (i === 7 ? 0 : d))];
  const beat = 60 / style.bpm;
  const m = { style, root, scale, prog, phrases, beat, step: 0, next: ac.currentTime + 0.1, timer: 0, stopped: false, rng };
  const degToMidi = (d, octave) => { const n = scale.length; const o = Math.floor(d / n); const idx = ((d % n) + n) % n; return root + 12 * (octave + o) + scale[idx]; };
  const tick = () => {
    if (m.stopped) return;
    while (m.next < ac.currentTime + 0.25) {
      const s = m.step % 64; // 8 bars of 8 eighths
      const bar = Math.floor(s / 8) % 4;
      const e = s % 8;
      const swing = e % 2 ? style.swing * beat : 0;
      const t = m.next + swing;
      const chordDeg = prog[bar];
      const half = beat / 2;
      // bass
      if (style.bass === 'gallop') { if (e % 2 === 0) inst('bass', t, midi(degToMidi(chordDeg + (e % 4 ? 4 : 0), -1)), half, 1); }
      else if (style.bass === 'walk') inst('bass', t, midi(degToMidi(chordDeg + [0, 2, 4, 5, 4, 2, 1, 0][e], -1)), half, e % 2 ? 0.7 : 1);
      else if (style.bass === 'stride' || style.bass === 'boom' || style.bass === 'march') {
        if (e % 2 === 0) {
          if (e % 4 === 0) inst('bass', t, midi(degToMidi(chordDeg + (e === 4 ? 4 : 0), -1)), half, 1);
          else for (const c of [0, 2, 4]) inst('chord', t, midi(degToMidi(chordDeg + c, 0)), half * 0.8, 1);
        }
      }
      // melody: second half of the song an octave up, sparse in bar 4
      const phrase = phrases[bar];
      const note = phrase[e];
      const lift = Math.floor(m.step / 32) % 2;
      if (note !== null && !(bar === 3 && e > 5)) {
        const len = phrase[e + 1] === null ? beat : half;
        inst(style.lead, t, midi(degToMidi(note, 1 + (style.lead === 'banjo' ? 0 : lift * 0))), len * 0.95, e % 2 ? 0.75 : 1);
      }
      if (style.lead === 'banjo' && e % 2 === 1) inst('banjo', t, midi(degToMidi(chordDeg + 4, 1)), half, 0.5);
      // drums
      switch (style.drums) {
        case 'brush': if (e % 2 === 1) drum('brush', t); if (e % 4 === 0) drum('kick', t, 0.7); break;
        case 'woodblock': if (e % 2 === 0) drum('block', t, e % 4 ? 0.6 : 1); break;
        case 'snare': if (e % 4 === 2) drum('snare', t); if (e % 4 === 0) drum('kick', t); if (e % 2 === 1) drum('brush', t, 0.6); break;
        case 'train': drum('chug', t, e % 2 ? 0.6 : 1); if (e === 0) drum('kick', t); break;
        case 'gallop': drum('clop', t, e % 2 ? 0.5 : 1); if (e % 4 === 0) drum('kick', t, 0.8); break;
        case 'march': if (e % 2 === 0) drum('snare', t, e % 4 ? 0.6 : 1); if (e % 4 === 0) drum('kick', t); break;
        case 'tom': if (e === 0 || e === 3 || e === 6) drum('tom', t); break;
        case 'anvil': if (e % 4 === 0) drum('anvil', t); if (e % 2 === 0) drum('kick', t, 0.5); break;
      }
      m.next += half;
      m.step++;
    }
    m.timer = setTimeout(tick, 60);
  };
  tick();
  music = m;
}

export function stopMusic() {
  if (music) { music.stopped = true; clearTimeout(music.timer); music = null; }
}

export function suspendAudio(on) {
  if (!ac) return;
  if (on) ac.suspend(); else ac.resume();
}
