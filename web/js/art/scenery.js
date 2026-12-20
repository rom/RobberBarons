// Background painters: skies, far and mid parallax layers, building
// facades, interiors and the ground band. Everything is painted once into
// off-screen canvases (see render2d.js) and reused while the level runs.

import { RNG, shade, mix, rgba } from '../util.js';

const OUT = '#1d130c';
export const SIGN_FONT = "'Rye', 'Georgia', 'Times New Roman', serif";

function ell(ctx, x, y, rx, ry, r = 0) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, r, 0, Math.PI * 2); }

// --- sky ----------------------------------------------------------------------

export function paintSky(ctx, w, h, pal, seed = 1) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, pal.sky[0]); g.addColorStop(0.55, pal.sky[1]); g.addColorStop(1, pal.sky[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  const r = new RNG(seed);
  if (pal.stars) {
    for (let i = 0; i < 260; i++) {
      const x = r.next() * w, y = r.next() * h * 0.75, s = r.next() * 1.4 + 0.3;
      ctx.fillStyle = `rgba(255,255,${220 + r.int(0, 35)},${(0.3 + r.next() * 0.7) * pal.stars})`;
      ctx.fillRect(x, y, s, s);
    }
    if (pal.stars > 0.5) {
      // milky way smear
      const mg = ctx.createLinearGradient(0, h * 0.1, w, h * 0.5);
      mg.addColorStop(0, 'rgba(160,170,255,0)'); mg.addColorStop(0.5, 'rgba(170,180,255,0.08)'); mg.addColorStop(1, 'rgba(160,170,255,0)');
      ctx.fillStyle = mg; ctx.fillRect(0, 0, w, h);
    }
  }
  // sun or moon
  const sx = w * 0.72, sy = h * pal.sunY;
  const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, h * 0.5);
  halo.addColorStop(0, rgba(pal.sun, pal.moon ? 0.35 : 0.65)); halo.addColorStop(1, rgba(pal.sun, 0));
  ctx.fillStyle = halo; ctx.fillRect(0, 0, w, h);
  ell(ctx, sx, sy, h * 0.07, h * 0.07); ctx.fillStyle = pal.sun; ctx.fill();
  if (pal.moon) {
    ctx.fillStyle = rgba('#b9b59a', 0.6);
    [[-0.02, -0.01, 0.015], [0.02, 0.02, 0.012], [0.0, 0.03, 0.008]].forEach(([dx, dy, rr]) => { ell(ctx, sx + dx * h, sy + dy * h, rr * h, rr * h); ctx.fill(); });
  }
  // clouds
  for (let i = 0; i < 7; i++) {
    const cx = r.next() * w, cy = h * (0.08 + r.next() * 0.35), cw = 60 + r.next() * 120;
    const cg = ctx.createLinearGradient(0, cy - 20, 0, cy + 14);
    const top = pal.moon ? 'rgba(120,130,180,0.35)' : mix(pal.sky[2], '#ffffff', 0.7);
    cg.addColorStop(0, top); cg.addColorStop(1, rgba(mix(pal.sky[1], '#000000', 0.1), 0.5));
    ctx.fillStyle = cg;
    for (let j = 0; j < 5; j++) { ell(ctx, cx + (j - 2) * cw * 0.2, cy - Math.sin((j / 4) * Math.PI) * 12, cw * 0.22, 12 + Math.sin((j / 4) * Math.PI) * 6); ctx.fill(); }
  }
}

// --- far layer: mesas or mountains -----------------------------------------------

export function paintFar(ctx, w, h, pal, theme, seed) {
  const r = new RNG(seed * 7 + 3);
  const base = h;
  if (theme === 'mountains' || theme === 'fort') {
    // two ridges of jagged peaks with snow caps
    for (let layer = 0; layer < 2; layer++) {
      const c = layer ? pal.far : pal.far2;
      ctx.beginPath(); ctx.moveTo(0, base);
      let x = 0;
      const peaks = [];
      while (x <= w + 60) {
        const ph = h * (0.35 + r.next() * 0.45) * (layer ? 0.85 : 1);
        peaks.push([x + 40, base - ph]);
        ctx.lineTo(x + 40, base - ph);
        ctx.lineTo(x + 60 + r.next() * 50, base - ph * (0.45 + r.next() * 0.2));
        x += 100 + r.next() * 80;
      }
      ctx.lineTo(w, base); ctx.closePath();
      const g = ctx.createLinearGradient(0, base - h * 0.8, 0, base);
      g.addColorStop(0, shade(c, 0.15)); g.addColorStop(1, shade(c, -0.15));
      ctx.fillStyle = g; ctx.fill();
      // snow caps
      ctx.fillStyle = rgba(mix('#ffffff', pal.sky[2], 0.3), pal.moon ? 0.5 : 0.9);
      for (const [px, py] of peaks) {
        if (base - py < h * 0.5) continue;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 18, py + 22); ctx.lineTo(px + 8, py + 18); ctx.lineTo(px, py + 26); ctx.lineTo(px - 8, py + 17); ctx.lineTo(px - 16, py + 22); ctx.closePath(); ctx.fill();
      }
    }
  } else {
    // flat-topped mesas and buttes with banded strata
    ctx.fillStyle = pal.far2;
    ctx.beginPath(); ctx.moveTo(0, base);
    for (let x = 0; x <= w; x += 20) ctx.lineTo(x, base - h * 0.18 - Math.sin(x * 0.01 + seed) * h * 0.05);
    ctx.lineTo(w, base); ctx.fill();
    let x = r.next() * 80;
    while (x < w) {
      const mw = 80 + r.next() * 220, mh = h * (0.3 + r.next() * 0.45);
      const top = base - mh;
      ctx.beginPath();
      ctx.moveTo(x, base); ctx.lineTo(x + mw * 0.12, top + 8); ctx.lineTo(x + mw * 0.18, top);
      ctx.lineTo(x + mw * 0.82, top); ctx.lineTo(x + mw * 0.88, top + 10); ctx.lineTo(x + mw, base); ctx.closePath();
      const g = ctx.createLinearGradient(x, 0, x + mw, 0);
      g.addColorStop(0, shade(pal.far, 0.12)); g.addColorStop(0.7, pal.far); g.addColorStop(1, shade(pal.far, -0.25));
      ctx.fillStyle = g; ctx.fill();
      ctx.save(); ctx.clip();
      for (let s = 0; s < 6; s++) {
        ctx.fillStyle = rgba(s % 2 ? '#000000' : '#ffffff', 0.06);
        ctx.fillRect(x, top + 12 + s * mh * 0.13, mw, mh * 0.05);
      }
      ctx.restore();
      x += mw + 40 + r.next() * 200;
    }
  }
  // atmospheric haze at the base
  const hz = ctx.createLinearGradient(0, base - h * 0.4, 0, base);
  hz.addColorStop(0, rgba(pal.fog, 0)); hz.addColorStop(1, rgba(pal.fog, 0.55));
  ctx.fillStyle = hz; ctx.fillRect(0, base - h * 0.4, w, h * 0.4);
}

// --- mid layer -------------------------------------------------------------

function cactus(ctx, x, y, s, c) {
  ctx.fillStyle = c; ctx.strokeStyle = shade(c, -0.4); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x - 4 * s, y - 40 * s, 8 * s, 40 * s, 4 * s); ctx.fill();
  ctx.beginPath(); ctx.roundRect(x - 14 * s, y - 28 * s, 6 * s, 14 * s, 3 * s); ctx.fill();
  ctx.fillRect(x - 14 * s, y - 18 * s, 12 * s, 4 * s);
  ctx.beginPath(); ctx.roundRect(x + 8 * s, y - 34 * s, 6 * s, 16 * s, 3 * s); ctx.fill();
  ctx.fillRect(x + 2 * s, y - 22 * s, 10 * s, 4 * s);
}

function pine(ctx, x, y, s, c) {
  ctx.fillStyle = shade(c, -0.4); ctx.fillRect(x - 2 * s, y - 10 * s, 4 * s, 10 * s);
  for (let i = 0; i < 4; i++) {
    const w = (22 - i * 4.5) * s, top = y - (14 + i * 13) * s;
    ctx.beginPath(); ctx.moveTo(x - w, top + 16 * s); ctx.lineTo(x, top - 8 * s); ctx.lineTo(x + w, top + 16 * s); ctx.closePath();
    ctx.fillStyle = i % 2 ? c : shade(c, 0.08); ctx.fill();
  }
}

export function paintMid(ctx, w, h, pal, theme, seed) {
  const r = new RNG(seed * 13 + 5);
  const base = h;
  const c = theme === 'mountains' || theme === 'fort' ? mix(pal.mid, '#2f5a36', 0.55) : pal.mid;
  ctx.beginPath(); ctx.moveTo(0, base);
  for (let x = 0; x <= w; x += 16) ctx.lineTo(x, base - h * 0.22 - Math.sin(x * 0.006 + seed) * h * 0.1 - Math.sin(x * 0.017) * h * 0.04);
  ctx.lineTo(w, base); ctx.closePath();
  const g = ctx.createLinearGradient(0, base - h * 0.4, 0, base);
  g.addColorStop(0, shade(c, 0.1)); g.addColorStop(1, shade(c, -0.25));
  ctx.fillStyle = g; ctx.fill();
  if (theme === 'mountains' || theme === 'fort') {
    const tc = mix('#1f4a2c', pal.far, 0.35);
    for (let x = 0; x < w; x += 14 + r.next() * 20) pine(ctx, x, base - h * 0.18 - Math.sin(x * 0.006 + seed) * h * 0.1 + 6, 0.8 + r.next() * 0.7, tc);
    if (theme === 'fort') {
      // log palisade with a flag
      const fx = w * 0.3, fw = w * 0.4, fy = base - h * 0.15;
      for (let x = fx; x < fx + fw; x += 7) {
        ctx.fillStyle = shade('#7a5230', (x % 14) ? -0.1 : 0.05);
        ctx.beginPath(); ctx.moveTo(x, fy); ctx.lineTo(x, fy - 46); ctx.lineTo(x + 3.5, fy - 52); ctx.lineTo(x + 7, fy - 46); ctx.lineTo(x + 7, fy); ctx.fill();
      }
      ctx.fillStyle = '#4a3220'; ctx.fillRect(fx + fw / 2 - 1, fy - 110, 2.5, 64);
      // the regiment's own banner: a swallow-tailed red flag with a golden crown
      const px = fx + fw / 2 + 1, py = fy - 108;
      ctx.fillStyle = '#c8202a';
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 34, py + 2); ctx.lineTo(px + 26, py + 10); ctx.lineTo(px + 34, py + 19); ctx.lineTo(px, py + 20); ctx.fill();
      ctx.fillStyle = '#f2cf5a';
      ctx.beginPath(); ctx.moveTo(px + 6, py + 14); ctx.lineTo(px + 6, py + 6); ctx.lineTo(px + 9, py + 10); ctx.lineTo(px + 12, py + 5); ctx.lineTo(px + 15, py + 10); ctx.lineTo(px + 18, py + 6); ctx.lineTo(px + 18, py + 14); ctx.fill();
    }
  } else if (theme === 'town' || theme === 'station' || theme === 'bankx') {
    // distant rooftops, a windmill and a church spire
    for (let x = r.next() * 60; x < w; x += 70 + r.next() * 120) {
      const bw = 30 + r.next() * 40, bh = 20 + r.next() * 30, by = base - h * 0.2;
      ctx.fillStyle = shade(pal.mid, -0.2 - r.next() * 0.1); ctx.fillRect(x, by - bh, bw, bh + 10);
      if (r.chance(0.3)) { ctx.beginPath(); ctx.moveTo(x + bw / 2 - 6, by - bh); ctx.lineTo(x + bw / 2, by - bh - 30); ctx.lineTo(x + bw / 2 + 6, by - bh); ctx.fill(); }
    }
    const wx = w * 0.6, wy = base - h * 0.25;
    ctx.strokeStyle = shade(pal.mid, -0.35); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(wx - 10, wy + 10); ctx.lineTo(wx, wy - 50); ctx.lineTo(wx + 10, wy + 10); ctx.stroke();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(wx, wy - 50); ctx.lineTo(wx + Math.cos(a) * 16, wy - 50 + Math.sin(a) * 16); ctx.stroke(); }
  } else {
    const cc = mix('#3f6a3a', pal.mid, 0.5);
    for (let x = r.next() * 50; x < w; x += 40 + r.next() * 90) cactus(ctx, x, base - h * 0.2 - Math.sin(x * 0.006 + seed) * h * 0.1 + 12, 0.6 + r.next() * 0.6, cc);
    ctx.fillStyle = shade(pal.mid, -0.3);
    for (let x = 0; x < w; x += 30 + r.next() * 60) { ell(ctx, x, base - h * 0.12, 6 + r.next() * 10, 4 + r.next() * 5); ctx.fill(); }
  }
  const hz = ctx.createLinearGradient(0, base - h * 0.4, 0, base);
  hz.addColorStop(0, rgba(pal.fog, 0)); hz.addColorStop(1, rgba(pal.fog, 0.25));
  ctx.fillStyle = hz; ctx.fillRect(0, base - h * 0.4, w, h * 0.4);
}

// --- building facades ---------------------------------------------------------

function planks(ctx, x, y, w, h, c, r, vertical = true) {
  ctx.fillStyle = c; ctx.fillRect(x, y, w, h);
  const step = 9;
  if (vertical) {
    for (let px = x; px < x + w; px += step) {
      ctx.fillStyle = shade(c, (r.next() - 0.5) * 0.18); ctx.fillRect(px, y, step - 1, h);
      ctx.fillStyle = rgba('#000000', 0.35); ctx.fillRect(px + step - 1, y, 1, h);
      ctx.strokeStyle = rgba('#000000', 0.08); ctx.lineWidth = 0.6;
      for (let g = 0; g < 3; g++) { const gx = px + 2 + r.next() * (step - 4); ctx.beginPath(); ctx.moveTo(gx, y); ctx.bezierCurveTo(gx + 1.5, y + h * 0.3, gx - 1.5, y + h * 0.7, gx, y + h); ctx.stroke(); }
      ctx.fillStyle = rgba('#000000', 0.4); ctx.fillRect(px + 3, y + 4, 1.2, 1.2); ctx.fillRect(px + 3, y + h - 6, 1.2, 1.2);
    }
  } else {
    for (let py = y; py < y + h; py += 7) {
      ctx.fillStyle = shade(c, (r.next() - 0.5) * 0.15); ctx.fillRect(x, py, w, 6);
      ctx.fillStyle = rgba('#000000', 0.3); ctx.fillRect(x, py + 6, w, 1);
    }
  }
}

function bricks(ctx, x, y, w, h, c, r) {
  ctx.fillStyle = shade(c, -0.35); ctx.fillRect(x, y, w, h);
  for (let row = 0, py = y; py < y + h; py += 6, row++) {
    for (let px = x - (row % 2) * 7; px < x + w; px += 14) {
      ctx.fillStyle = shade(c, (r.next() - 0.5) * 0.22);
      ctx.fillRect(Math.max(x, px + 0.6), py + 0.6, Math.min(13, x + w - px - 0.6), 5);
    }
  }
}

function windowPane(ctx, x, y, w, h, pal, opts = {}) {
  ctx.fillStyle = opts.frame || '#e9e0c9'; ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
  ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.strokeRect(x - 3, y - 3, w + 6, h + 6);
  const lit = pal.moon || opts.lit;
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  if (lit) { g.addColorStop(0, '#ffd77a'); g.addColorStop(1, '#e08a2a'); }
  else { g.addColorStop(0, mix(pal.sky[1], '#1b2a3a', 0.5)); g.addColorStop(1, '#14202c'); }
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  if (opts.goods) {
    const r = new RNG(Math.round(x * 7 + y));
    for (let i = 0; i < 10; i++) { ctx.fillStyle = ['#c0392b', '#e9b949', '#2e86c1', '#7d5a3c', '#27ae60'][i % 5]; const gw = 4 + r.next() * 4, gh = 6 + r.next() * 8; ctx.fillRect(x + 2 + (i % 5) * (w / 5), y + h - gh - (i > 4 ? h * 0.5 : 0), gw, gh); }
  }
  if (opts.curtain) {
    ctx.fillStyle = opts.curtain;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w * 0.35, y); ctx.quadraticCurveTo(x + w * 0.1, y + h * 0.5, x + w * 0.2, y + h); ctx.lineTo(x, y + h); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + w, y); ctx.lineTo(x + w * 0.65, y); ctx.quadraticCurveTo(x + w * 0.9, y + h * 0.5, x + w * 0.8, y + h); ctx.lineTo(x + w, y + h); ctx.fill();
  }
  if (opts.bars) { ctx.fillStyle = '#2a2a2a'; for (let px = x + 4; px < x + w; px += 6) ctx.fillRect(px, y, 1.6, h); }
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath(); ctx.moveTo(x + w * 0.15, y + h); ctx.lineTo(x + w * 0.55, y); ctx.lineTo(x + w * 0.7, y); ctx.lineTo(x + w * 0.3, y + h); ctx.fill();
  ctx.fillStyle = opts.frame || '#e9e0c9'; ctx.fillRect(x + w / 2 - 1, y, 2, h); ctx.fillRect(x, y + h / 2 - 1, w, 2);
}

export function signBoard(ctx, text, cx, cy, w, h, bg, fg, opts = {}) {
  ctx.save();
  ctx.fillStyle = shade(bg, -0.45); ctx.fillRect(cx - w / 2 - 3, cy - h / 2 - 3, w + 6, h + 6);
  const g = ctx.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
  g.addColorStop(0, shade(bg, 0.15)); g.addColorStop(1, shade(bg, -0.15));
  ctx.fillStyle = g; ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
  ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.strokeRect(cx - w / 2 - 3, cy - h / 2 - 3, w + 6, h + 6);
  let size = h * 0.68;
  ctx.font = `bold ${size}px ${SIGN_FONT}`;
  while (ctx.measureText(text).width > w * 0.9 && size > 6) { size -= 1; ctx.font = `bold ${size}px ${SIGN_FONT}`; }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = rgba('#000000', 0.45); ctx.fillText(text, cx + 1.5, cy + 2);
  ctx.fillStyle = fg; ctx.fillText(text, cx, cy + 1);
  if (opts.gild) { ctx.strokeStyle = rgba('#fff3c4', 0.6); ctx.lineWidth = 0.6; ctx.strokeText(text, cx, cy + 1); }
  ctx.restore();
}

function porch(ctx, x, w, h, groundY, roof, r) {
  const ph = 70;
  // roof
  ctx.fillStyle = shade(roof, -0.1);
  ctx.beginPath(); ctx.moveTo(x - 4, groundY - ph - 8); ctx.lineTo(x + w + 4, groundY - ph - 8); ctx.lineTo(x + w + 8, groundY - ph); ctx.lineTo(x - 8, groundY - ph); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
  for (let px = x - 6; px < x + w + 4; px += 5) { ctx.fillStyle = rgba('#000000', 0.15); ctx.fillRect(px, groundY - ph - 7, 1, 7); }
  // shadow under the roof
  const sg = ctx.createLinearGradient(0, groundY - ph, 0, groundY - ph + 30);
  sg.addColorStop(0, 'rgba(0,0,0,0.35)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sg; ctx.fillRect(x, groundY - ph, w, 30);
  // posts
  for (let px = x; px <= x + w; px += Math.max(40, w / 4)) {
    ctx.fillStyle = shade(roof, -0.2); ctx.fillRect(px - 2, groundY - ph, 4, ph);
    ctx.strokeStyle = OUT; ctx.strokeRect(px - 2, groundY - ph, 4, ph);
  }
  // boardwalk
  planks(ctx, x - 8, groundY - 6, w + 16, 6, '#8a5a32', r, false);
}

function door(ctx, x, y, w, h, c, kind) {
  ctx.fillStyle = '#1a120c'; ctx.fillRect(x - 2, y - 2, w + 4, h + 2);
  if (kind === 'batwing') {
    ctx.fillStyle = '#2a1a10'; ctx.fillRect(x, y, w, h);
    const g = ctx.createLinearGradient(0, y + h * 0.25, 0, y + h * 0.75);
    g.addColorStop(0, shade(c, 0.2)); g.addColorStop(1, shade(c, -0.2));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(x, y + h * 0.3); ctx.quadraticCurveTo(x + w * 0.25, y + h * 0.22, x + w * 0.49, y + h * 0.3); ctx.lineTo(x + w * 0.49, y + h * 0.75); ctx.lineTo(x, y + h * 0.75); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + w * 0.51, y + h * 0.3); ctx.quadraticCurveTo(x + w * 0.75, y + h * 0.22, x + w, y + h * 0.3); ctx.lineTo(x + w, y + h * 0.75); ctx.lineTo(x + w * 0.51, y + h * 0.75); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; for (let i = 0; i < 6; i++) ctx.fillRect(x + 3 + i * (w / 6), y + h * 0.35, 1, h * 0.36);
    return;
  }
  const g = ctx.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, shade(c, -0.2)); g.addColorStop(1, shade(c, 0.1));
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = rgba('#000000', 0.35); ctx.lineWidth = 1;
  ctx.strokeRect(x + 4, y + 5, w / 2 - 6, h * 0.4); ctx.strokeRect(x + w / 2 + 2, y + 5, w / 2 - 6, h * 0.4);
  ctx.strokeRect(x + 4, y + h * 0.52, w / 2 - 6, h * 0.42); ctx.strokeRect(x + w / 2 + 2, y + h * 0.52, w / 2 - 6, h * 0.42);
  ctx.fillStyle = '#d9b44a'; ell(ctx, x + w - 6, y + h * 0.55, 1.8, 1.8); ctx.fill();
}

function lantern(ctx, x, y, pal) {
  ctx.strokeStyle = '#222'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x, y); ctx.stroke();
  ctx.fillStyle = '#2b2b2b'; ctx.fillRect(x - 4, y, 8, 2); ctx.fillRect(x - 3, y + 11, 6, 2);
  ctx.fillStyle = pal.moon ? '#ffd36a' : '#f6e7b0'; ctx.fillRect(x - 3, y + 2, 6, 9);
  if (pal.moon || pal.light < 0.9) {
    const g = ctx.createRadialGradient(x, y + 6, 0, x, y + 6, 40);
    g.addColorStop(0, 'rgba(255,200,90,0.55)'); g.addColorStop(1, 'rgba(255,200,90,0)');
    ctx.fillStyle = g; ctx.fillRect(x - 40, y - 34, 80, 80);
  }
}

function wanted(ctx, x, y, s, r) {
  ctx.save(); ctx.translate(x, y); ctx.rotate((r.next() - 0.5) * 0.15);
  ctx.fillStyle = '#efe1b8'; ctx.fillRect(-9 * s, -12 * s, 18 * s, 24 * s);
  ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 0.6; ctx.strokeRect(-9 * s, -12 * s, 18 * s, 24 * s);
  ctx.fillStyle = '#3a2a1a'; ctx.font = `bold ${4.2 * s}px ${SIGN_FONT}`; ctx.textAlign = 'center'; ctx.fillText('WANTED', 0, -7 * s);
  ctx.fillStyle = '#7a5a3a'; ell(ctx, 0, 1 * s, 4 * s, 5 * s); ctx.fill();
  ctx.fillStyle = '#3a2a1a'; ctx.fillRect(-5 * s, -3.5 * s, 10 * s, 1.8 * s); ctx.fillRect(-2.5 * s, -5 * s, 5 * s, 2 * s);
  ctx.font = `bold ${3.4 * s}px ${SIGN_FONT}`; ctx.fillText('$' + (r.int(1, 9) * 500), 0, 10 * s);
  ctx.restore();
}

/**
 * Paint one building facade into ctx (origin top-left, ground at y = h).
 * kind: saloon|bank|store|undertaker|sheriff|hotel|barber|smith|station|house|church|watertower
 */
export function paintBuilding(ctx, kind, w, h, pal, label, seed) {
  const r = new RNG(seed);
  const gy = h;
  const woods = ['#a0623a', '#8f6a45', '#b88a58', '#7b5a44', '#9d4f3a', '#6f7f8a', '#b9a37a'];
  let wall = woods[seed % woods.length];
  const roof = '#5a3a24';
  const top = kind === 'hotel' || kind === 'bank' ? h * 0.12 : kind === 'house' ? h * 0.45 : kind === 'watertower' ? 0 : h * 0.22 + r.next() * h * 0.08;
  ctx.save();
  ctx.lineJoin = 'round';
  if (kind === 'watertower') {
    ctx.fillStyle = '#5a3a24';
    [[w * 0.2, w * 0.3], [w * 0.8, w * 0.7]].forEach(([a, b]) => { ctx.beginPath(); ctx.moveTo(a - 3, gy); ctx.lineTo(b - 3, h * 0.45); ctx.lineTo(b + 3, h * 0.45); ctx.lineTo(a + 3, gy); ctx.fill(); });
    ctx.strokeStyle = '#4a2e1c'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(w * 0.22, gy - 20); ctx.lineTo(w * 0.78, h * 0.5); ctx.moveTo(w * 0.78, gy - 20); ctx.lineTo(w * 0.22, h * 0.5); ctx.stroke();
    planks(ctx, w * 0.12, h * 0.18, w * 0.76, h * 0.3, '#8f5a34', r, true);
    ctx.fillStyle = '#3a2a1c'; ctx.fillRect(w * 0.1, h * 0.25, w * 0.8, 3); ctx.fillRect(w * 0.1, h * 0.4, w * 0.8, 3);
    ctx.fillStyle = '#5a3a24'; ctx.beginPath(); ctx.moveTo(w * 0.08, h * 0.18); ctx.lineTo(w * 0.5, h * 0.04); ctx.lineTo(w * 0.92, h * 0.18); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
    return;
  }
  if (kind === 'bank') {
    bricks(ctx, 0, top, w, gy - top, '#b9a58a', r);
    // columns
    for (let i = 0; i < 4; i++) {
      const cx = w * (0.12 + i * 0.255);
      const g = ctx.createLinearGradient(cx - 7, 0, cx + 7, 0);
      g.addColorStop(0, '#9c9384'); g.addColorStop(0.4, '#f2ece0'); g.addColorStop(1, '#8a8275');
      ctx.fillStyle = g; ctx.fillRect(cx - 7, top + 50, 14, gy - top - 56);
      ctx.fillStyle = '#d9d0bf'; ctx.fillRect(cx - 10, top + 44, 20, 7); ctx.fillRect(cx - 10, gy - 10, 20, 6);
    }
    // pediment
    ctx.fillStyle = '#e8e0cf'; ctx.beginPath(); ctx.moveTo(-2, top + 46); ctx.lineTo(w / 2, top - 10); ctx.lineTo(w + 2, top + 46); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#c9bea8'; ctx.beginPath(); ctx.moveTo(14, top + 40); ctx.lineTo(w / 2, top + 2); ctx.lineTo(w - 14, top + 40); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d9b44a'; ctx.font = `bold 15px ${SIGN_FONT}`; ctx.textAlign = 'center'; ctx.fillText('$', w / 2, top + 34);
    signBoard(ctx, label, w / 2, top + 62, w * 0.6, 20, '#1f3a2a', '#f2cf5a', { gild: true });
    windowPane(ctx, w * 0.18, top + 85, 26, 40, pal, { bars: true, frame: '#d9d0bf' });
    windowPane(ctx, w * 0.82 - 26, top + 85, 26, 40, pal, { bars: true, frame: '#d9d0bf' });
    door(ctx, w / 2 - 17, gy - 62, 34, 56, '#3e2616');
    ctx.fillStyle = '#d9d0bf'; ctx.fillRect(-4, gy - 6, w + 8, 6);
    ctx.restore();
    return;
  }
  if (kind === 'undertaker') wall = '#3a3340';
  if (kind === 'sheriff') wall = '#8a7a64';
  if (kind === 'station') wall = '#b5463a';
  planks(ctx, 0, top, w, gy - top, wall, r, kind !== 'house');
  // false front cornice
  ctx.fillStyle = shade(wall, -0.35);
  if (kind === 'saloon' || kind === 'store' || kind === 'hotel') {
    ctx.beginPath(); ctx.moveTo(-3, top + 6); ctx.lineTo(-3, top); ctx.lineTo(w * 0.3, top); ctx.quadraticCurveTo(w * 0.5, top - 22, w * 0.7, top); ctx.lineTo(w + 3, top); ctx.lineTo(w + 3, top + 6); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = shade(wall, -0.45); for (let x = 2; x < w; x += 8) ctx.fillRect(x, top + 6, 3, 4);
  } else if (kind === 'house' || kind === 'church') {
    ctx.fillStyle = roof; ctx.beginPath(); ctx.moveTo(-8, top + 4); ctx.lineTo(w / 2, top - 40); ctx.lineTo(w + 8, top + 4); ctx.closePath(); ctx.fill(); ctx.strokeStyle = OUT; ctx.stroke();
    for (let i = 0; i < 6; i++) { ctx.strokeStyle = rgba('#000000', 0.25); ctx.beginPath(); ctx.moveTo(-8 + i * 4, top + 4 - i * 7.3); ctx.lineTo(w + 8 - i * 4, top + 4 - i * 7.3); ctx.stroke(); }
  } else {
    ctx.fillRect(-3, top - 4, w + 6, 8);
    ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.strokeRect(-3, top - 4, w + 6, 8);
  }
  // signs and windows per kind
  const signY = top + 22;
  switch (kind) {
    case 'saloon': {
      signBoard(ctx, label, w / 2, signY, w * 0.78, 26, '#7a1f1f', '#f8e3a0', { gild: true });
      windowPane(ctx, 10, top + 46, w / 2 - 22, 30, pal, { curtain: '#a02c3c', lit: true });
      windowPane(ctx, w / 2 + 12, top + 46, w / 2 - 22, 30, pal, { curtain: '#a02c3c', lit: true });
      porch(ctx, 0, w, h, gy, roof, r);
      door(ctx, w / 2 - 16, gy - 56, 32, 50, '#b0743c', 'batwing');
      windowPane(ctx, 10, gy - 52, 22, 30, pal, { lit: true });
      windowPane(ctx, w - 32, gy - 52, 22, 30, pal, { lit: true });
      // balcony railing
      ctx.fillStyle = shade(wall, -0.3); ctx.fillRect(0, top + 84, w, 3);
      for (let x = 2; x < w; x += 6) ctx.fillRect(x, top + 76, 2, 9);
      ctx.fillRect(0, top + 75, w, 2);
      break;
    }
    case 'store': {
      signBoard(ctx, label, w / 2, signY, w * 0.86, 22, '#efe2c0', '#7a2a1a');
      windowPane(ctx, 12, top + 44, 28, 32, pal, { curtain: '#3f6ea8' });
      windowPane(ctx, w - 40, top + 44, 28, 32, pal, { curtain: '#3f6ea8' });
      porch(ctx, 0, w, h, gy, roof, r);
      // striped awning
      for (let i = 0; i < 10; i++) { ctx.fillStyle = i % 2 ? '#f1ece0' : '#b8322a'; ctx.fillRect(i * (w / 10), gy - 78, w / 10, 10); }
      windowPane(ctx, 8, gy - 54, 32, 40, pal, { goods: true });
      windowPane(ctx, w - 40, gy - 54, 32, 40, pal, { goods: true });
      door(ctx, w / 2 - 14, gy - 56, 28, 50, '#4e6a3a');
      break;
    }
    case 'undertaker': {
      signBoard(ctx, label, w / 2, signY, w * 0.9, 20, '#121014', '#e8e4dc');
      windowPane(ctx, w / 2 - 14, top + 42, 28, 30, pal, { curtain: '#3a1a3a' });
      porch(ctx, 0, w, h, gy, '#2a2430', r);
      door(ctx, w / 2 - 14, gy - 56, 28, 50, '#1e1a22');
      // coffins leaning on the wall
      for (const cx of [10, w - 26]) {
        ctx.fillStyle = '#5a3a22'; ctx.beginPath(); ctx.moveTo(cx + 4, gy - 56); ctx.lineTo(cx + 12, gy - 56); ctx.lineTo(cx + 16, gy - 42); ctx.lineTo(cx + 12, gy - 6); ctx.lineTo(cx + 4, gy - 6); ctx.lineTo(cx, gy - 42); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = '#d9b44a'; ctx.fillRect(cx + 6, gy - 40, 4, 1.5); ctx.fillRect(cx + 7.25, gy - 43, 1.5, 7);
      }
      break;
    }
    case 'sheriff': {
      signBoard(ctx, label, w / 2, signY, w * 0.8, 20, '#2a2016', '#f2cf5a');
      windowPane(ctx, 14, top + 44, 24, 28, pal, { bars: true });
      windowPane(ctx, w - 38, top + 44, 24, 28, pal, { bars: true });
      porch(ctx, 0, w, h, gy, roof, r);
      door(ctx, w / 2 - 14, gy - 56, 28, 50, '#5a3a24');
      wanted(ctx, 18, gy - 40, 1.4, r); wanted(ctx, w - 18, gy - 38, 1.4, r);
      ctx.save(); ctx.translate(w / 2, top + 10);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, rr = i % 2 ? 4 : 9; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      ctx.closePath(); ctx.fillStyle = '#f2cf5a'; ctx.fill(); ctx.strokeStyle = OUT; ctx.stroke(); ctx.restore();
      break;
    }
    case 'hotel': {
      signBoard(ctx, label, w / 2, signY, w * 0.7, 20, '#24425a', '#f6edd2');
      for (let i = 0; i < 3; i++) windowPane(ctx, 10 + i * ((w - 20) / 3), top + 40, (w - 20) / 3 - 14, 28, pal, { curtain: '#d8c79a', lit: i === 1 });
      for (let i = 0; i < 3; i++) windowPane(ctx, 10 + i * ((w - 20) / 3), top + 84, (w - 20) / 3 - 14, 28, pal, { curtain: '#d8c79a' });
      porch(ctx, 0, w, h, gy, roof, r);
      door(ctx, w / 2 - 14, gy - 56, 28, 50, '#6a3a24');
      break;
    }
    case 'barber': {
      signBoard(ctx, label, w / 2, signY, w * 0.8, 18, '#efe2c0', '#24425a');
      windowPane(ctx, 12, gy - 54, w - 50, 36, pal, { curtain: '#e9e9e9' });
      door(ctx, w - 34, gy - 56, 26, 50, '#6a3a24');
      // barber pole
      ctx.save(); ctx.beginPath(); ctx.rect(w - 44, gy - 60, 7, 40); ctx.clip();
      ctx.fillStyle = '#fff'; ctx.fillRect(w - 44, gy - 60, 7, 40);
      ctx.fillStyle = '#c0392b'; for (let i = -2; i < 8; i++) { ctx.beginPath(); ctx.moveTo(w - 44, gy - 60 + i * 7); ctx.lineTo(w - 37, gy - 64 + i * 7); ctx.lineTo(w - 37, gy - 60 + i * 7); ctx.lineTo(w - 44, gy - 56 + i * 7); ctx.fill(); }
      ctx.restore();
      break;
    }
    case 'smith': {
      signBoard(ctx, label, w / 2, signY, w * 0.8, 18, '#2a2a2a', '#e86a2a');
      ctx.fillStyle = '#140c08'; ctx.fillRect(w * 0.15, gy - 70, w * 0.7, 64);
      const fg = ctx.createRadialGradient(w / 2, gy - 20, 2, w / 2, gy - 20, 40);
      fg.addColorStop(0, 'rgba(255,140,40,0.9)'); fg.addColorStop(1, 'rgba(255,80,0,0)');
      ctx.fillStyle = fg; ctx.fillRect(w * 0.15, gy - 70, w * 0.7, 64);
      ctx.fillStyle = '#3a3a3a'; ctx.fillRect(w / 2 - 12, gy - 22, 24, 6); ctx.fillRect(w / 2 - 5, gy - 16, 10, 10);
      break;
    }
    case 'station': {
      signBoard(ctx, label, w / 2, signY, w * 0.7, 22, '#1f2b3a', '#f6edd2');
      // clock
      ell(ctx, w / 2, top - 12, 12, 12); ctx.fillStyle = '#f7f1e1'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(w / 2, top - 12); ctx.lineTo(w / 2, top - 20); ctx.moveTo(w / 2, top - 12); ctx.lineTo(w / 2 + 6, top - 10); ctx.stroke();
      for (let i = 0; i < 4; i++) windowPane(ctx, 14 + i * ((w - 28) / 4), top + 44, (w - 28) / 4 - 14, 34, pal, { frame: '#f1e6cc' });
      porch(ctx, 0, w, h, gy, '#3a2a20', r);
      door(ctx, w * 0.25 - 14, gy - 58, 28, 52, '#2a3a4a');
      // ticket window
      windowPane(ctx, w * 0.62, gy - 52, 34, 26, pal, { bars: true, lit: true });
      signBoard(ctx, label === 'STATION' ? 'TICKETS' : label === 'STATION' ? 'TICKETS' : 'TICKETS', w * 0.62 + 17, gy - 60, 40, 9, '#efe2c0', '#2a2016');
      break;
    }
    case 'church': {
      ctx.fillStyle = '#efe7d6'; ctx.fillRect(w / 2 - 10, top - 80, 20, 60);
      ctx.beginPath(); ctx.moveTo(w / 2 - 12, top - 80); ctx.lineTo(w / 2, top - 112); ctx.lineTo(w / 2 + 12, top - 80); ctx.fillStyle = '#5a3a24'; ctx.fill();
      ctx.fillStyle = '#3a2a1a'; ctx.fillRect(w / 2 - 1, top - 130, 2, 18); ctx.fillRect(w / 2 - 6, top - 125, 12, 2);
      windowPane(ctx, w / 2 - 8, top + 10, 16, 30, pal, { lit: true, frame: '#efe7d6' });
      door(ctx, w / 2 - 14, gy - 56, 28, 50, '#7a4a2a');
      break;
    }
    default: {
      windowPane(ctx, 12, top + 30, 22, 26, pal, { curtain: '#c9b98a' });
      windowPane(ctx, w - 34, top + 30, 22, 26, pal, { curtain: '#c9b98a', lit: r.chance(0.4) });
      door(ctx, w / 2 - 12, gy - 52, 24, 46, '#6a4a2a');
    }
  }
  if (kind !== 'house' && kind !== 'church' && kind !== 'barber' && kind !== 'smith') { lantern(ctx, 6, gy - 66, pal); lantern(ctx, w - 6, gy - 66, pal); }
  // weathering + light gradient
  const lg = ctx.createLinearGradient(0, top, 0, gy);
  lg.addColorStop(0, rgba('#ffffff', 0.06)); lg.addColorStop(1, rgba('#000000', 0.22));
  ctx.fillStyle = lg; ctx.fillRect(0, top, w, gy - top);
  ctx.restore();
}

// --- interiors ------------------------------------------------------------------

/** Paint an interior wall section (origin top-left, floor line at y = h). */
export function paintInterior(ctx, kind, w, h, pal, seed, label) {
  const r = new RNG(seed);
  const gy = h;
  ctx.save();
  // wallpaper
  const paper = { saloon: '#6e2430', bank: '#3c4f3e', store: '#7d6a48', undertaker: '#2d2333' }[kind] || '#5a3a2a';
  ctx.fillStyle = paper; ctx.fillRect(0, 0, w, gy);
  ctx.fillStyle = rgba('#ffffff', 0.07);
  for (let y = 10; y < gy - 70; y += 26) for (let x = (y / 26) % 2 ? 0 : 13; x < w; x += 26) {
    ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.quadraticCurveTo(x + 6, y, x, y + 7); ctx.quadraticCurveTo(x - 6, y, x, y - 7); ctx.fill();
  }
  // ceiling beam
  planks(ctx, 0, 0, w, 16, '#4a2e1b', r, false);
  ctx.fillStyle = rgba('#000000', 0.35); ctx.fillRect(0, 16, w, 4);
  // wainscot
  planks(ctx, 0, gy - 70, w, 70, '#5a3820', r, true);
  ctx.fillStyle = '#3a2414'; ctx.fillRect(0, gy - 72, w, 4);
  switch (kind) {
    case 'saloon': {
      // back bar with mirror and bottles
      const bx = 20, bw = w - 40;
      ctx.fillStyle = '#3a2414'; ctx.fillRect(bx, 50, bw, gy - 120);
      const mg = ctx.createLinearGradient(bx, 60, bx + bw, 140);
      mg.addColorStop(0, '#8fa6b0'); mg.addColorStop(0.5, '#cfe0e6'); mg.addColorStop(1, '#6f8690');
      ctx.fillStyle = mg; ctx.fillRect(bx + 14, 60, bw - 28, 70);
      ctx.strokeStyle = '#d9b44a'; ctx.lineWidth = 3; ctx.strokeRect(bx + 14, 60, bw - 28, 70);
      for (let s = 0; s < 2; s++) {
        const sy = 145 + s * 32;
        ctx.fillStyle = '#5a3820'; ctx.fillRect(bx + 6, sy, bw - 12, 4);
        for (let x = bx + 12; x < bx + bw - 14; x += 8 + r.next() * 6) {
          const c = r.pick(['#2f7a3a', '#7a3a1a', '#c9a24a', '#5a2a5a', '#2a4a7a']);
          const bh = 14 + r.next() * 8;
          ctx.fillStyle = c; ctx.fillRect(x, sy - bh, 5, bh); ctx.fillRect(x + 1.5, sy - bh - 5, 2, 5);
          ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x + 1, sy - bh + 2, 1, bh - 4);
          ctx.fillStyle = '#efe2c0'; ctx.fillRect(x, sy - bh * 0.6, 5, 4);
        }
      }
      signBoard(ctx, label, w / 2, 36, Math.min(220, w * 0.5), 22, '#7a1f1f', '#f8e3a0', { gild: true });
      // moose head
      const mx = w * 0.85, my = 40;
      ctx.fillStyle = '#5a3a22'; ell(ctx, mx, my + 10, 10, 13); ctx.fill();
      ctx.strokeStyle = '#d8c79a'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(mx - 6, my); ctx.quadraticCurveTo(mx - 26, my - 10, mx - 22, my - 24); ctx.moveTo(mx + 6, my); ctx.quadraticCurveTo(mx + 26, my - 10, mx + 22, my - 24); ctx.stroke();
      break;
    }
    case 'bank': {
      for (let i = 0; i < Math.floor(w / 90); i++) {
        const x = 20 + i * 90;
        ctx.fillStyle = '#4a2e1b'; ctx.fillRect(x, 60, 70, gy - 132);
        ctx.fillStyle = '#d9b44a'; for (let b = x + 4; b < x + 68; b += 6) ctx.fillRect(b, 70, 1.5, 70);
        ctx.fillStyle = rgba('#d9e6ea', 0.3); ctx.fillRect(x + 3, 70, 64, 70);
        ctx.fillStyle = '#efe2c0'; ctx.fillRect(x + 20, 50, 30, 10); ctx.fillStyle = '#2a2016'; ctx.font = `bold 7px ${SIGN_FONT}`; ctx.textAlign = 'center'; ctx.fillText('TELLER', x + 35, 57.5);
      }
      // portrait of the Baron
      const px = w * 0.5;
      ctx.fillStyle = '#d9b44a'; ctx.fillRect(px - 22, 24, 44, 30);
      ctx.fillStyle = '#2a3a2a'; ctx.fillRect(px - 19, 27, 38, 24);
      ctx.fillStyle = '#e7b48f'; ell(ctx, px, 39, 7, 8); ctx.fill();
      ctx.fillStyle = '#111'; ctx.fillRect(px - 6, 26, 12, 7); ctx.fillRect(px - 9, 32, 18, 2);
      ctx.fillStyle = '#3a2a1a'; ctx.fillRect(px - 5, 41, 10, 2);
      break;
    }
    case 'store': {
      for (let s = 0; s < 4; s++) {
        const sy = 50 + s * 38;
        ctx.fillStyle = '#5a3820'; ctx.fillRect(10, sy + 30, w - 20, 5);
        for (let x = 14; x < w - 20; x += 12 + r.next() * 8) {
          const kind2 = r.int(0, 3);
          if (kind2 === 0) { ctx.fillStyle = r.pick(['#c0392b', '#2e86c1', '#e9b949', '#27ae60']); ctx.fillRect(x, sy + 16, 9, 14); ctx.fillStyle = '#efe2c0'; ctx.fillRect(x, sy + 20, 9, 5); }
          else if (kind2 === 1) { ctx.fillStyle = rgba('#cfe0e6', 0.7); ctx.fillRect(x, sy + 12, 10, 18); ctx.fillStyle = r.pick(['#e74c3c', '#f39c12', '#8e44ad']); ctx.fillRect(x + 1, sy + 18, 8, 11); ctx.fillStyle = '#7a5a3a'; ctx.fillRect(x, sy + 10, 10, 3); }
          else if (kind2 === 2) { ctx.fillStyle = '#c9b48a'; ell(ctx, x + 6, sy + 22, 7, 9); ctx.fill(); ctx.fillStyle = '#8a6a3a'; ctx.fillRect(x + 3, sy + 12, 6, 3); }
          else { ctx.fillStyle = '#8a8f96'; ctx.fillRect(x, sy + 18, 12, 12); ctx.fillStyle = '#b0b6bd'; ctx.fillRect(x + 1, sy + 19, 10, 2); }
        }
      }
      signBoard(ctx, label, w / 2, 32, Math.min(240, w * 0.6), 18, '#efe2c0', '#7a2a1a');
      break;
    }
    case 'undertaker': {
      for (let x = 30; x < w - 30; x += 46) {
        const g = ctx.createLinearGradient(x, 0, x + 24, 0); g.addColorStop(0, '#3a2414'); g.addColorStop(0.5, '#6a4426'); g.addColorStop(1, '#2a1a0e');
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x + 6, 60); ctx.lineTo(x + 18, 60); ctx.lineTo(x + 26, 90); ctx.lineTo(x + 18, gy - 74); ctx.lineTo(x + 6, gy - 74); ctx.lineTo(x - 2, 90); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = '#d9b44a'; ctx.fillRect(x + 10, 96, 4, 22); ctx.fillRect(x + 5, 104, 14, 4);
      }
      signBoard(ctx, label, w / 2, 34, Math.min(240, w * 0.6), 18, '#121014', '#e8e4dc');
      // candles
      for (let x = 20; x < w; x += 70) {
        ctx.fillStyle = '#efe7d6'; ctx.fillRect(x, gy - 96, 4, 16);
        const g = ctx.createRadialGradient(x + 2, gy - 100, 0, x + 2, gy - 100, 22);
        g.addColorStop(0, 'rgba(255,210,120,0.8)'); g.addColorStop(1, 'rgba(255,210,120,0)');
        ctx.fillStyle = g; ctx.fillRect(x - 20, gy - 122, 44, 44);
        ctx.fillStyle = '#ffd36a'; ell(ctx, x + 2, gy - 100, 1.6, 3); ctx.fill();
      }
      break;
    }
  }
  // chandelier glow
  const g = ctx.createRadialGradient(w / 2, 20, 0, w / 2, 20, w * 0.6);
  g.addColorStop(0, 'rgba(255,210,130,0.18)'); g.addColorStop(1, 'rgba(255,210,130,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, gy);
  ctx.restore();
}

// --- ground -----------------------------------------------------------------

/** Paint a tile of ground texture (w x h logical, tiles horizontally). */
export function paintGround(ctx, w, h, pal, theme, seed) {
  const r = new RNG(seed);
  const interior = theme === 'saloon' || theme === 'bank' || theme === 'store' || theme === 'undertaker';
  if (interior) {
    const base = theme === 'bank' ? '#7a6a5a' : '#8a5a32';
    for (let y = 0, i = 0; y < h; y += 10 + i * 0.6, i++) {
      ctx.fillStyle = shade(base, ((i % 3) - 1) * 0.06); ctx.fillRect(0, y, w, 10 + i * 0.6);
      ctx.fillStyle = rgba('#000000', 0.3); ctx.fillRect(0, y, w, 1);
      for (let x = (i * 37) % 90; x < w; x += 90) ctx.fillRect(x, y, 1, 10 + i * 0.6);
    }
    if (theme === 'bank') {
      ctx.globalAlpha = 0.3;
      for (let x = 0; x < w; x += 40) for (let y = 0; y < h; y += 40) { ctx.fillStyle = (x + y) % 80 ? '#e8e0d0' : '#2a2a2a'; ctx.fillRect(x, y, 40, 40); }
      ctx.globalAlpha = 1;
    } else if (theme === 'saloon') {
      // sawdust and a rug
      ctx.fillStyle = rgba('#e6c98a', 0.4);
      for (let i = 0; i < 300; i++) ctx.fillRect(r.next() * w, r.next() * h, 1.2, 1.2);
    }
    return;
  }
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, shade(pal.ground, -0.05)); g.addColorStop(1, shade(pal.groundDark, 0.05));
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // noise speckles and pebbles
  for (let i = 0; i < w * h * 0.012; i++) {
    const x = r.next() * w, y = r.next() * h;
    ctx.fillStyle = rgba(r.chance(0.5) ? '#ffffff' : '#000000', 0.05 + r.next() * 0.08);
    ctx.fillRect(x, y, 1 + r.next() * 2, 1 + r.next());
  }
  for (let i = 0; i < w * 0.06; i++) {
    const x = r.next() * w, y = r.next() * h, s = 1 + r.next() * 3;
    ctx.fillStyle = shade(pal.groundDark, -0.2); ell(ctx, x, y + 1, s, s * 0.6); ctx.fill();
    ctx.fillStyle = shade(pal.ground, 0.15); ell(ctx, x, y, s, s * 0.6); ctx.fill();
  }
  if (theme === 'town' || theme === 'desert' || theme === 'station') {
    // wagon wheel ruts
    ctx.strokeStyle = rgba('#000000', 0.12); ctx.lineWidth = 3;
    for (const ry of [h * 0.35, h * 0.45, h * 0.7, h * 0.8]) { ctx.beginPath(); ctx.moveTo(0, ry); for (let x = 0; x <= w; x += 32) ctx.lineTo(x, ry + Math.sin(x * 0.02 + ry) * 2); ctx.stroke(); }
    // hoofprints
    ctx.fillStyle = rgba('#000000', 0.12);
    for (let x = 10; x < w; x += 26) { ell(ctx, x, h * 0.56 + (x % 52 ? 4 : -4), 2.4, 1.6); ctx.fill(); }
  }
  if (theme === 'mountains' || theme === 'fort') {
    ctx.fillStyle = rgba('#3f6a2a', 0.5);
    for (let i = 0; i < w * 0.5; i++) { const x = r.next() * w, y = r.next() * h; ctx.fillRect(x, y, 1, -2 - r.next() * 3); }
  }
}

/** Railway track drawn along the back of the walk band (train levels). */
export function paintTrack(ctx, w, pal) {
  for (let x = 0; x < w; x += 14) {
    ctx.fillStyle = '#4a3020'; ctx.fillRect(x, 6, 9, 14);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x, 17, 9, 3);
  }
  ctx.fillStyle = '#8d949c'; ctx.fillRect(0, 7, w, 3); ctx.fillRect(0, 15, w, 3);
  ctx.fillStyle = '#d6dde4'; ctx.fillRect(0, 7, w, 1); ctx.fillRect(0, 15, w, 1);
}
