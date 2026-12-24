// Procedural quadrupeds: horses, cows, bears and wolves, plus the giant
// boss bear. Same approach as the humans: shaded vector shapes in layers.

import { shade, mix, rgba } from '../util.js';

const OUT = '#1d130c';
const S = Math.sin;
const C = Math.cos;

function ell(ctx, x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(rx, 0.01), Math.max(ry, 0.01), rot, 0, Math.PI * 2); }

function grad(ctx, c, y0, y1, k = 1) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, shade(c, 0.25 * k)); g.addColorStop(0.5, c); g.addColorStop(1, shade(c, -0.4 * k));
  return g;
}

function legSeg(ctx, c, ax, ay, a1, l1, a2, l2, w1, w2, hoof) {
  const kx = ax + S(a1) * l1, ky = ay + C(a1) * l1;
  const fx = kx + S(a1 + a2) * l2, fy = ky + C(a1 + a2) * l2;
  ctx.lineCap = 'round';
  ctx.strokeStyle = OUT; ctx.lineWidth = w1 + 2.6;
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(kx, ky); ctx.stroke();
  ctx.lineWidth = w2 + 2.6; ctx.beginPath(); ctx.moveTo(kx, ky); ctx.lineTo(fx, fy); ctx.stroke();
  ctx.strokeStyle = c; ctx.lineWidth = w1;
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(kx, ky); ctx.stroke();
  ctx.lineWidth = w2; ctx.beginPath(); ctx.moveTo(kx, ky); ctx.lineTo(fx, fy); ctx.stroke();
  ctx.strokeStyle = rgba('#ffffff', 0.18); ctx.lineWidth = w2 * 0.3;
  ctx.beginPath(); ctx.moveTo(kx + 1.5, ky); ctx.lineTo(fx + 1, fy - 2); ctx.stroke();
  if (hoof) {
    ctx.fillStyle = hoof; ctx.strokeStyle = OUT; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(fx - w2 * 0.6, fy - 3); ctx.lineTo(fx + w2 * 0.7, fy - 3); ctx.lineTo(fx + w2 * 0.9, fy + 2); ctx.lineTo(fx - w2 * 0.7, fy + 2); ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else {
    ctx.fillStyle = shade(c, -0.3); ell(ctx, fx + 2, fy, w2 * 0.75, w2 * 0.45); ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
    ctx.strokeStyle = '#f4efe2'; ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(fx + 3 + i * 1.5, fy + 1); ctx.lineTo(fx + 5 + i * 1.6, fy + 3); ctx.stroke(); }
  }
  ctx.lineCap = 'butt';
}

function gait(anim, t, speed) {
  const f = anim === 'run' ? 13 : anim === 'walk' ? 6.5 : 0;
  const ph = t * f * Math.max(0.6, speed || 1);
  const amp = anim === 'run' ? 0.75 : anim === 'walk' ? 0.38 : 0.03;
  const leg = (o) => [S(ph + o) * amp, -Math.max(0, S(ph + o + 1.4)) * (anim === 'run' ? 1.3 : 0.7)];
  return { ph, legs: [leg(0), leg(Math.PI), leg(Math.PI * 0.5), leg(Math.PI * 1.5)], bob: anim === 'idle' ? S(t * 2) * 0.6 : -Math.abs(S(ph)) * (anim === 'run' ? 4 : 1.5) };
}

export const ANIMAL_LOOKS = {
  horse: { kind: 'horse', coat: '#8a4b23', mane: '#24150c', socks: '#f2ece0', blaze: true, saddle: '#5b2f16', blanket: '#b8322a' },
  horseBlack: { kind: 'horse', coat: '#2a2220', mane: '#0d0a09', socks: null, blaze: false, saddle: '#7a4422', blanket: '#2a5aa8' },
  horseWhite: { kind: 'horse', coat: '#e9e4da', mane: '#bdb6aa', socks: null, blaze: false, saddle: '#5b2f16', blanket: '#d9a33a', spots: '#8a6f5a' },
  horsePalomino: { kind: 'horse', coat: '#d6a24c', mane: '#f4ead2', socks: '#f4ead2', blaze: true, saddle: null },
  cow: { kind: 'cow', coat: '#f3efe6', spots: '#24201d', horn: '#efe4c4', bell: true },
  cowBrown: { kind: 'cow', coat: '#8c5428', spots: '#f3efe6', horn: '#efe4c4', bell: true, longhorn: true },
  bear: { kind: 'bear', coat: '#6b4423', belly: '#9c6c43' },
  bearBlack: { kind: 'bear', coat: '#2c2420', belly: '#5d4a3c' },
  grizzelda: { kind: 'bear', coat: '#7a4b26', belly: '#ae7d4e', bonnet: '#e35d9b', scale: 1.9, boss: true },
  wolf: { kind: 'wolf', coat: '#8b8f96', belly: '#d9d6cf' },
  wolfDark: { kind: 'wolf', coat: '#4b4d53', belly: '#9a9590' },
};

/**
 * st: { anim: idle|walk|run|attack|hurt|dead|stand|howl|rear|eat, t, speed }
 * opts: { x, y, scale, facing, flash, rider: fn(ctx) painted in the saddle, alpha, lift }
 */
export function drawAnimal(ctx, look, st, opts) {
  const flash = opts.flash || 0;
  const col = flash > 0 ? (c) => mix(c, '#ffffff', flash) : (c) => c;
  const sc = (opts.scale || 1) * (look.scale || 1);
  ctx.save();
  if (opts.alpha !== undefined) ctx.globalAlpha *= opts.alpha;
  ctx.translate(opts.x, opts.y);
  const big = look.kind === 'horse' ? 40 : look.kind === 'cow' ? 42 : look.kind === 'bear' ? 38 : 26;
  ctx.fillStyle = 'rgba(0,0,0,0.28)'; ell(ctx, 0, 0, big * sc, 7 * sc); ctx.fill();
  ctx.translate(0, -(opts.lift || 0) * sc);
  ctx.scale(sc * (opts.facing || 1), sc);
  ctx.lineJoin = 'round';
  const t = st.t || 0;
  if (st.anim === 'dead') {
    const k = Math.min(1, t / 0.6);
    ctx.translate(0, -6 * k); ctx.rotate(-k * 1.45 * 0.08);
    ctx.scale(1, 1 - 0.0 * k);
  }
  switch (look.kind) {
    case 'horse': horse(ctx, look, st, col, opts); break;
    case 'cow': cow(ctx, look, st, col); break;
    case 'bear': bear(ctx, look, st, col); break;
    case 'wolf': wolf(ctx, look, st, col); break;
  }
  ctx.restore();
}

function deadLegs(st) { return st.anim === 'dead' ? Math.min(1, (st.t || 0) / 0.5) : 0; }

function horse(ctx, L, st, col, opts) {
  const g = gait(st.anim === 'rear' ? 'idle' : st.anim, st.t || 0, st.speed);
  const coat = col(L.coat);
  const dl = deadLegs(st);
  let rear = 0;
  if (st.anim === 'rear') rear = Math.min(1, (st.t || 0) / 0.3) * 0.5;
  ctx.save();
  ctx.translate(-26, -40); ctx.rotate(-rear); ctx.translate(26, 40);
  const by = -52 + g.bob;
  const legs = dl ? [[1.4 * dl, -0.2], [1.2 * dl, -0.2], [1.5 * dl, -0.2], [1.3 * dl, -0.2]] : g.legs;
  if (rear) { legs[0] = [1.6, -1.8]; legs[1] = [1.2, -1.5]; }
  // far legs
  legSeg(ctx, shade(coat, -0.25), 22, by + 6, legs[1][0], 20, legs[1][1], 22, 8, 5.5, col('#2b2420'));
  legSeg(ctx, shade(coat, -0.25), -24, by + 4, legs[3][0] * 0.9, 20, legs[3][1] - 0.2, 22, 10, 5.5, col('#2b2420'));
  // tail
  const sw = S((st.t || 0) * 3) * 0.2 + (st.anim === 'run' ? -0.6 : 0);
  ctx.save(); ctx.translate(-36, by - 6); ctx.rotate(sw);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-14, 4, -14, 24, -8, 38); ctx.bezierCurveTo(-2, 30, -2, 12, 4, 4); ctx.closePath();
  ctx.fillStyle = col(L.mane); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.restore();
  // body
  ell(ctx, 0, by, 38, 17);
  ctx.fillStyle = grad(ctx, coat, by - 17, by + 17); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.8; ctx.stroke();
  ell(ctx, 26, by - 2, 16, 18, 0.3); ctx.fillStyle = grad(ctx, coat, by - 18, by + 18); ctx.fill();
  ell(ctx, -26, by - 2, 16, 17); ctx.fill();
  ctx.fillStyle = rgba('#ffffff', 0.12); ell(ctx, 0, by - 9, 26, 5); ctx.fill();
  if (L.spots) { ctx.fillStyle = col(L.spots); for (let i = 0; i < 6; i++) { ell(ctx, -24 + i * 6, by - 4 + (i % 3) * 4, 3, 2.5); ctx.fill(); } }
  // muscle lines
  ctx.strokeStyle = rgba('#000000', 0.25); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(-24, by + 2, 12, -1.4, 1.2); ctx.stroke();
  ctx.beginPath(); ctx.arc(24, by + 2, 11, 1.9, 4.2); ctx.stroke();
  // saddle + blanket
  if (L.saddle && !opts.noSaddle) {
    if (L.blanket) { ctx.fillStyle = col(L.blanket); ctx.beginPath(); ctx.roundRect(-14, by - 16, 26, 20, 3); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.strokeStyle = rgba('#ffffff', 0.5); ctx.setLineDash([2, 2]); ctx.strokeRect(-12, by - 14, 22, 16); ctx.setLineDash([]); }
    ctx.beginPath(); ctx.moveTo(-14, by - 15); ctx.quadraticCurveTo(-2, by - 8, 10, by - 15); ctx.lineTo(13, by - 22); ctx.lineTo(9, by - 22);
    ctx.quadraticCurveTo(-2, by - 14, -11, by - 21); ctx.lineTo(-16, by - 20); ctx.closePath();
    ctx.fillStyle = grad(ctx, col(L.saddle), by - 22, by - 8); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.strokeStyle = col('#3a2414'); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-1, by - 10); ctx.lineTo(-1, by + 6); ctx.stroke();
    ctx.fillStyle = col('#c9cfd6'); ctx.fillRect(-4, by + 5, 6, 2.5);
  }
  // rider sits here
  if (opts.rider) { ctx.save(); ctx.translate(-2, by - 13); opts.rider(ctx); ctx.restore(); }
  // near legs
  legSeg(ctx, coat, 24, by + 6, legs[0][0], 20, legs[0][1], 22, 9, 6, col('#2b2420'));
  legSeg(ctx, coat, -22, by + 4, legs[2][0] * 0.9, 20, legs[2][1] - 0.2, 22, 11, 6, col('#2b2420'));
  if (L.socks) { ctx.strokeStyle = col(L.socks); ctx.lineWidth = 6; }
  // neck + head
  const nod = S((st.t || 0) * (st.anim === 'run' ? 13 : 6.5)) * (st.anim === 'idle' ? 0.02 : 0.08) + (st.anim === 'eat' ? 0.9 : 0);
  ctx.save(); ctx.translate(30, by - 8); ctx.rotate(nod);
  ctx.beginPath(); ctx.moveTo(-8, 10); ctx.quadraticCurveTo(-2, -16, 12, -34); ctx.lineTo(24, -28); ctx.quadraticCurveTo(14, -10, 14, 10); ctx.closePath();
  ctx.fillStyle = grad(ctx, coat, -34, 10); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.6; ctx.stroke();
  // mane
  ctx.beginPath(); ctx.moveTo(-9, 6);
  for (let i = 0; i <= 6; i++) { const k = i / 6; ctx.quadraticCurveTo(-8 + k * 20 - 7, 4 - k * 40 - 3, -6 + k * 19, 4 - k * 38); }
  ctx.lineTo(10, -30); ctx.quadraticCurveTo(0, -12, -3, 8); ctx.closePath();
  ctx.fillStyle = col(L.mane); ctx.fill(); ctx.lineWidth = 1.2; ctx.stroke();
  // head
  ctx.save(); ctx.translate(18, -32); ctx.rotate(0.95);
  ctx.beginPath(); ctx.moveTo(-6, -8); ctx.quadraticCurveTo(10, -10, 26, -6); ctx.quadraticCurveTo(32, 0, 26, 7); ctx.quadraticCurveTo(10, 10, -6, 8); ctx.closePath();
  ctx.fillStyle = grad(ctx, coat, -10, 10); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.6; ctx.stroke();
  if (L.blaze) { ctx.fillStyle = col('#f5efe3'); ctx.beginPath(); ctx.moveTo(2, -7); ctx.quadraticCurveTo(16, -9, 27, -4); ctx.lineTo(26, -1); ctx.quadraticCurveTo(14, -5, 2, -4); ctx.fill(); }
  ell(ctx, 25, 2, 5, 5); ctx.fillStyle = shade(coat, -0.3); ctx.fill();
  ell(ctx, 26, 0, 1.4, 1.1); ctx.fillStyle = '#1a0f0a'; ctx.fill();
  ell(ctx, 4, -3, 3.2, 3); ctx.fillStyle = '#1a0f0a'; ctx.fill();
  ell(ctx, 5, -4, 1, 1); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = OUT; ctx.lineWidth = 0.8; ell(ctx, 3.5, -3, 3.4, 3.2); ctx.stroke();
  // ears
  ctx.beginPath(); ctx.moveTo(-5, -6); ctx.lineTo(-12, -14); ctx.lineTo(-1, -8); ctx.closePath(); ctx.fillStyle = coat; ctx.fill(); ctx.stroke();
  // bridle
  ctx.strokeStyle = col('#3a2414'); ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(-2, -8); ctx.lineTo(-2, 8); ctx.moveTo(-2, 0); ctx.lineTo(22, 4); ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.restore();
}

function cow(ctx, L, st, col) {
  const g = gait(st.anim, st.t || 0, (st.speed || 1) * 0.8);
  const coat = col(L.coat);
  const dl = deadLegs(st);
  const legs = dl ? [[1.4, 0], [1.2, 0], [1.4, 0], [1.2, 0]] : g.legs;
  const by = -44 + g.bob;
  legSeg(ctx, shade(coat, -0.25), 22, by + 8, legs[1][0], 15, legs[1][1], 17, 9, 7, col('#3a2c22'));
  legSeg(ctx, shade(coat, -0.25), -26, by + 8, legs[3][0], 15, legs[3][1], 17, 10, 7, col('#3a2c22'));
  // tail
  const sw = S((st.t || 0) * 2.4) * 0.3;
  ctx.save(); ctx.translate(-40, by - 10); ctx.rotate(sw);
  ctx.strokeStyle = OUT; ctx.lineWidth = 3.6; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-6, 14, -3, 28); ctx.stroke();
  ctx.strokeStyle = coat; ctx.lineWidth = 2; ctx.stroke();
  ell(ctx, -3, 30, 3, 5); ctx.fillStyle = col('#2b211b'); ctx.fill();
  ctx.restore();
  // body (boxy)
  ctx.beginPath(); ctx.roundRect(-42, by - 18, 76, 34, 16);
  ctx.fillStyle = grad(ctx, coat, by - 18, by + 16); ctx.fill();
  ctx.save(); ctx.clip();
  ctx.fillStyle = col(L.spots);
  const sp = [[-30, -8, 11, 8], [-6, 2, 13, 9], [14, -10, 9, 7], [-20, 10, 8, 5], [24, 6, 7, 6]];
  for (const s of sp) { ctx.beginPath(); ctx.ellipse(s[0], by + s[1], s[2], s[3], s[0] * 0.03, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = rgba('#000000', 0.18); ctx.fillRect(-45, by + 6, 85, 12);
  ctx.restore();
  ctx.beginPath(); ctx.roundRect(-42, by - 18, 76, 34, 16); ctx.strokeStyle = OUT; ctx.lineWidth = 1.8; ctx.stroke();
  // udder
  ell(ctx, -14, by + 17, 8, 5); ctx.fillStyle = col('#f2a9b5'); ctx.fill(); ctx.lineWidth = 1.2; ctx.stroke();
  legSeg(ctx, coat, 24, by + 8, legs[0][0], 15, legs[0][1], 17, 10, 7.5, col('#3a2c22'));
  legSeg(ctx, coat, -24, by + 8, legs[2][0], 15, legs[2][1], 17, 11, 7.5, col('#3a2c22'));
  // head
  const nod = st.anim === 'eat' ? 0.8 + S((st.t || 0) * 5) * 0.1 : S((st.t || 0) * 2) * 0.05;
  ctx.save(); ctx.translate(34, by - 8); ctx.rotate(nod);
  ell(ctx, 10, 4, 13, 12); ctx.fillStyle = grad(ctx, coat, -8, 16); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.6; ctx.stroke();
  ell(ctx, 18, 12, 10, 8); ctx.fillStyle = col('#f0b4b9'); ctx.fill(); ctx.stroke();
  ell(ctx, 22, 12, 1.6, 2.2); ctx.fillStyle = '#5a2a2a'; ctx.fill();
  ell(ctx, 14, 0, 3, 3.4); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke();
  ell(ctx, 15, 0.5, 1.8, 2.2); ctx.fillStyle = '#1a0f0a'; ctx.fill();
  // lashes
  ctx.beginPath(); ctx.moveTo(12, -3); ctx.lineTo(10, -6); ctx.moveTo(14, -3.5); ctx.lineTo(14, -7); ctx.stroke();
  // horns + ear
  const hl = L.longhorn ? 2.2 : 1;
  ctx.beginPath(); ctx.moveTo(4, -6); ctx.quadraticCurveTo(-2 * hl, -14 * hl, 6 * hl - 4, -16 * hl); ctx.quadraticCurveTo(0, -10, 8, -6); ctx.closePath();
  ctx.fillStyle = col(L.horn); ctx.fill(); ctx.lineWidth = 1.1; ctx.stroke();
  ell(ctx, -2, -1, 7, 3.5, -0.4); ctx.fillStyle = coat; ctx.fill(); ctx.stroke();
  if (L.bell) {
    ctx.strokeStyle = col('#6b3a1e'); ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(4, 8, 10, 0.8, 2.6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-1, 18); ctx.lineTo(6, 18); ctx.lineTo(8, 26); ctx.lineTo(-3, 26); ctx.closePath();
    ctx.fillStyle = col('#d9ab43'); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
  }
  ctx.restore();
}

function bear(ctx, L, st, col) {
  const coat = col(L.coat);
  const t = st.t || 0;
  const standing = st.anim === 'stand' || st.anim === 'attack' || st.anim === 'roar';
  const dl = deadLegs(st);
  if (standing) {
    // upright on hind legs, paws raised
    const sw = st.anim === 'attack' ? S(Math.min(1, t / 0.35) * Math.PI) : S(t * 3) * 0.15;
    legSeg(ctx, shade(coat, -0.2), -6, -42, 0.15, 18, -0.2, 18, 16, 13, null);
    // body
    ell(ctx, 0, -72, 26, 38, 0.1); ctx.fillStyle = grad(ctx, coat, -110, -34); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.stroke();
    ell(ctx, 8, -66, 14, 26, 0.1); ctx.fillStyle = col(L.belly); ctx.fill();
    legSeg(ctx, coat, 4, -40, -0.1, 18, 0.2, 18, 17, 14, null);
    // arms raised
    const a1 = 2.4 - sw * 1.4;
    legSeg(ctx, shade(coat, -0.2), 0, -96, a1 + 0.2, 20, 0.3, 18, 13, 11, null);
    bearHead(ctx, L, col, 14, -112, st.anim === 'attack' || st.anim === 'roar' ? 1 : 0.3, t);
    legSeg(ctx, coat, 8, -94, a1, 20, 0.4, 18, 14, 12, null);
    return;
  }
  const g = gait(st.anim === 'run' ? 'run' : st.anim, t, (st.speed || 1) * 0.85);
  const legs = dl ? [[1.3, 0], [1.2, 0], [1.3, 0], [1.2, 0]] : g.legs;
  const by = -40 + g.bob;
  legSeg(ctx, shade(coat, -0.25), 22, by + 6, legs[1][0] * 0.8, 14, legs[1][1] * 0.7, 14, 14, 12, null);
  legSeg(ctx, shade(coat, -0.25), -22, by + 6, legs[3][0] * 0.8, 14, legs[3][1] * 0.7, 14, 15, 12, null);
  ctx.beginPath(); ctx.moveTo(-40, by + 6); ctx.quadraticCurveTo(-44, by - 30, -6, by - 28); ctx.quadraticCurveTo(26, by - 30, 36, by - 8); ctx.quadraticCurveTo(38, by + 18, 0, by + 18); ctx.quadraticCurveTo(-36, by + 20, -40, by + 6); ctx.closePath();
  ctx.fillStyle = grad(ctx, coat, by - 30, by + 18); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.stroke();
  // fur strokes
  ctx.strokeStyle = rgba('#000000', 0.22); ctx.lineWidth = 1;
  for (let i = 0; i < 10; i++) { const x = -32 + i * 7; ctx.beginPath(); ctx.moveTo(x, by - 18 + (i % 3) * 6); ctx.lineTo(x - 3, by - 12 + (i % 3) * 6); ctx.stroke(); }
  legSeg(ctx, coat, 24, by + 6, legs[0][0] * 0.8, 14, legs[0][1] * 0.7, 14, 15, 13, null);
  legSeg(ctx, coat, -20, by + 6, legs[2][0] * 0.8, 14, legs[2][1] * 0.7, 14, 16, 13, null);
  bearHead(ctx, L, col, 40, by - 12, st.anim === 'hurt' ? 0.6 : 0, t);
}

function bearHead(ctx, L, col, x, y, open, t) {
  const coat = col(L.coat);
  ctx.save(); ctx.translate(x, y);
  ell(ctx, -6, -14, 6, 6); ctx.fillStyle = coat; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.stroke();
  ell(ctx, -6, -14, 3, 3); ctx.fillStyle = col(L.belly); ctx.fill();
  ell(ctx, 0, 0, 17, 15); ctx.fillStyle = grad(ctx, coat, -15, 15); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.8; ctx.stroke();
  ell(ctx, 14, 4 + open * 2, 10, 7); ctx.fillStyle = col(L.belly); ctx.fill(); ctx.stroke();
  if (open > 0.2) {
    ctx.beginPath(); ctx.moveTo(8, 8); ctx.lineTo(24, 6); ctx.lineTo(22, 8 + open * 10); ctx.lineTo(8, 10 + open * 6); ctx.closePath();
    ctx.fillStyle = '#5a1414'; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(11 + i * 4, 7.5); ctx.lineTo(13 + i * 4, 11); ctx.lineTo(15 + i * 4, 7.2); ctx.fill(); }
  }
  ell(ctx, 23, 1, 3.4, 2.6); ctx.fillStyle = '#1a120d'; ctx.fill();
  ell(ctx, 8, -5, 2.4, 2.6); ctx.fillStyle = '#1a120d'; ctx.fill();
  ell(ctx, 8.6, -5.8, 0.8, 0.8); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.strokeStyle = OUT; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(4, -10); ctx.lineTo(11, -8 + open * 2); ctx.stroke();
  if (L.bonnet) {
    ctx.beginPath(); ctx.moveTo(14, 8); ctx.quadraticCurveTo(22, -20, -4, -22); ctx.quadraticCurveTo(-22, -18, -16, 10); ctx.closePath();
    ctx.fillStyle = grad(ctx, col(L.bonnet), -22, 10); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.setLineDash([3, 2]);
    ctx.beginPath(); ctx.moveTo(14, 7); ctx.quadraticCurveTo(21, -19, -4, -21); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = col(L.bonnet); ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(-10, 9); ctx.quadraticCurveTo(-4, 22 + S(t * 4) * 2, 6, 18); ctx.stroke();
    // pearls
    ctx.fillStyle = '#fbf7ef'; for (let i = 0; i < 7; i++) { ell(ctx, -10 + i * 3.5, 15 + Math.sin(i) * 1.5, 1.6, 1.6); ctx.fill(); }
  }
  ctx.restore();
}

function wolf(ctx, L, st, col) {
  const coat = col(L.coat);
  const t = st.t || 0;
  const dl = deadLegs(st);
  const anim = st.anim === 'attack' ? 'run' : st.anim;
  const g = gait(anim, t, (st.speed || 1) * 1.1);
  const legs = dl ? [[1.4, 0], [1.2, 0], [1.4, 0], [1.2, 0]] : g.legs;
  const by = -32 + g.bob;
  const lunge = st.anim === 'attack' ? S(Math.min(1, t / 0.3) * Math.PI) : 0;
  ctx.rotate(-lunge * 0.25);
  legSeg(ctx, shade(coat, -0.25), 16, by + 6, legs[1][0], 12, legs[1][1], 14, 5.5, 4, null);
  legSeg(ctx, shade(coat, -0.25), -18, by + 6, legs[3][0], 12, legs[3][1] - 0.3, 14, 7, 4, null);
  // tail
  const wag = st.anim === 'howl' ? 0.6 : S(t * 6) * 0.25 - (st.anim === 'run' ? 0.5 : 0.1);
  ctx.save(); ctx.translate(-26, by - 4); ctx.rotate(wag + 0.4);
  ell(ctx, -10, 6, 14, 5.5, 0.6); ctx.fillStyle = grad(ctx, coat, 0, 12); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.stroke();
  ell(ctx, -19, 13, 4, 3); ctx.fillStyle = col(L.belly); ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.moveTo(-28, by); ctx.quadraticCurveTo(-24, by - 14, 0, by - 12); ctx.quadraticCurveTo(20, by - 14, 26, by - 4);
  ctx.quadraticCurveTo(24, by + 10, 10, by + 8); ctx.quadraticCurveTo(-6, by + 4, -22, by + 9); ctx.closePath();
  ctx.fillStyle = grad(ctx, coat, by - 14, by + 9); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = col(L.belly); ctx.beginPath(); ctx.moveTo(-14, by + 7); ctx.quadraticCurveTo(0, by + 2, 14, by + 7); ctx.quadraticCurveTo(0, by + 9, -14, by + 7); ctx.fill();
  // fur spikes on the back
  ctx.fillStyle = shade(coat, -0.2);
  for (let i = 0; i < 6; i++) { const x = -18 + i * 6; ctx.beginPath(); ctx.moveTo(x, by - 11); ctx.lineTo(x + 2, by - 16); ctx.lineTo(x + 5, by - 11); ctx.fill(); }
  legSeg(ctx, coat, 18, by + 6, legs[0][0], 12, legs[0][1], 14, 6, 4.5, null);
  legSeg(ctx, coat, -16, by + 6, legs[2][0], 12, legs[2][1] - 0.3, 14, 7.5, 4.5, null);
  // head
  const howl = st.anim === 'howl' ? Math.min(1, t / 0.4) : 0;
  ctx.save(); ctx.translate(24, by - 8); ctx.rotate(-howl * 0.9 + lunge * 0.1);
  ctx.beginPath(); ctx.moveTo(-6, 6); ctx.lineTo(-4, -8); ctx.lineTo(-1, -16); ctx.lineTo(3, -8); ctx.lineTo(6, -15); ctx.lineTo(9, -6);
  ctx.quadraticCurveTo(22, -4, 26, 2); ctx.lineTo(24, 6); ctx.quadraticCurveTo(12, 10, -6, 6); ctx.closePath();
  ctx.fillStyle = grad(ctx, coat, -16, 8); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.stroke();
  const open = st.anim === 'attack' || st.anim === 'howl' ? 1 : 0;
  if (open) { ctx.beginPath(); ctx.moveTo(10, 5); ctx.lineTo(24, 6); ctx.lineTo(18, 12); ctx.closePath(); ctx.fillStyle = '#5a1414'; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(20, 6); ctx.lineTo(21, 9); ctx.lineTo(22, 6); ctx.fill(); }
  ell(ctx, 25, 1.5, 2, 1.6); ctx.fillStyle = '#111'; ctx.fill();
  ell(ctx, 9, -3, 2.4, 1.6, -0.2); ctx.fillStyle = '#f2d23a'; ctx.fill();
  ell(ctx, 9.6, -3, 0.9, 1.2); ctx.fillStyle = '#111'; ctx.fill();
  ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(6, -6); ctx.lineTo(12, -4.5); ctx.stroke();
  ctx.restore();
}
