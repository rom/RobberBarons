// Procedural painter for the humanoid characters. Everything is drawn with
// vector paths: shaded limbs, layered clothing, expressive faces, hats that
// fly off and weapons with muzzle flashes. One call paints one character in
// the pose produced by pose.js.

import { shade, mix, rgba } from '../util.js';

const OUT = '#1d130c';
const S = Math.sin;
const C = Math.cos;

export const DEFAULT_LOOK = {
  height: 1, girth: 1, belly: 0, headSize: 1, nose: 1,
  skin: '#e7b48f', hair: '#4a2c17', hairStyle: 'short',
  facial: 'none', facialColor: null, stubble: false,
  hat: 'stetson', hatColor: '#6b4527', hatBand: '#2b1a10', plume: null,
  shirt: '#d8cfb8', shirtPattern: null, vest: null, coat: null, coatLen: 1,
  military: false, crossbelt: false,
  pants: '#4c5a6e', chaps: null, boots: '#4a2a17', skirt: null,
  belt: '#3a2414', buckle: '#d9b44a', holster: true,
  bandana: null, mask: false, badge: false, suspenders: null, apron: null,
  eyepatch: false, monocle: false, specs: false, goldTooth: false, female: false,
  eyes: '#3b2a1a', lips: null, weapon: 'revolver', glove: null, epaulettes: false,
  scarf: null, poncho: null, dynabelt: false,
};

export function withDefaults(look) { return Object.assign({}, DEFAULT_LOOK, look); }

// --- low level shapes -------------------------------------------------------

function capsulePath(ctx, ax, ay, bx, by, ra, rb) {
  const dx = bx - ax, dy = by - ay;
  const len = Math.hypot(dx, dy) || 0.0001;
  const ang = Math.atan2(dy, dx);
  ctx.beginPath();
  ctx.arc(ax, ay, ra, ang + Math.PI / 2, ang - Math.PI / 2, false);
  // around the far end
  const bx2 = ax + C(ang) * len, by2 = ay + S(ang) * len;
  ctx.arc(bx2, by2, rb, ang - Math.PI / 2, ang + Math.PI / 2, false);
  ctx.closePath();
}

function shadedFill(ctx, color, ax, ay, bx, by, r, k) {
  // cylinder shading across the limb (light from the upper front)
  const dx = bx - ax, dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const mx = (ax + bx) / 2, my = (ay + by) / 2;
  const g = ctx.createLinearGradient(mx + nx * r, my + ny * r, mx - nx * r, my - ny * r);
  g.addColorStop(0, shade(color, -0.42 * k));
  g.addColorStop(0.55, color);
  g.addColorStop(0.85, shade(color, 0.22 * k));
  g.addColorStop(1, shade(color, 0.05));
  ctx.fillStyle = g;
  ctx.fill();
}

function limb(ctx, col, ax, ay, bx, by, ra, rb, lw) {
  capsulePath(ctx, ax, ay, bx, by, ra, rb);
  shadedFill(ctx, col, ax, ay, bx, by, Math.max(ra, rb), 1);
  ctx.lineWidth = lw;
  ctx.strokeStyle = OUT;
  ctx.stroke();
}

function ellipse(ctx, x, y, rx, ry, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, Math.PI * 2);
}

function star(ctx, x, y, r1, r2, n, rot = 0) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1;
    const a = rot + (i * Math.PI) / n - Math.PI / 2;
    const px = x + C(a) * r, py = y + S(a) * r;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath();
}

const at = (x, y, a, l) => [x + S(a) * l, y + C(a) * l];

// --- weapons ----------------------------------------------------------------

const METAL = '#9aa3ad';
const DARKMETAL = '#4c535c';
const WOOD = '#7a4a24';
const BRASS = '#d8ad49';

export function drawWeapon(ctx, type, col, muzzle, spin) {
  ctx.save();
  if (spin) ctx.rotate(spin);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = OUT;
  let mx = 14, my = -2.6;
  const metal = (x0, y0, x1, y1) => {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, col(shade(METAL, 0.45)));
    g.addColorStop(0.4, col(METAL));
    g.addColorStop(1, col(DARKMETAL));
    return g;
  };
  switch (type) {
    case 'revolver':
    case 'dual':
    case 'gold': {
      const gold = type === 'gold';
      // grip
      ctx.beginPath();
      ctx.moveTo(-1, -2); ctx.quadraticCurveTo(-4, 3, -3, 6.5); ctx.lineTo(1.2, 6.5); ctx.quadraticCurveTo(1.6, 2, 3, -1); ctx.closePath();
      ctx.fillStyle = col(gold ? '#f3e2b3' : WOOD); ctx.fill(); ctx.stroke();
      // frame + cylinder
      ctx.beginPath(); ctx.rect(-0.5, -4.6, 6.5, 4.4);
      ctx.fillStyle = gold ? col(BRASS) : metal(0, -4.6, 0, 0); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.rect(1.4, -5, 4.2, 5); ctx.fillStyle = gold ? col('#f0c75a') : metal(0, -5, 0, 0); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = rgba('#000000', 0.35); ctx.beginPath(); ctx.moveTo(1.6, -3.3); ctx.lineTo(5.4, -3.3); ctx.moveTo(1.6, -1.7); ctx.lineTo(5.4, -1.7); ctx.stroke();
      ctx.strokeStyle = OUT;
      // barrel
      ctx.beginPath(); ctx.rect(5.8, -4.2, 8.6, 2.3); ctx.fillStyle = gold ? col(BRASS) : metal(0, -4.2, 0, -1.9); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.rect(5.8, -2.2, 6.5, 1.3); ctx.fillStyle = col(gold ? '#b8892e' : DARKMETAL); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(13.2, -4.2); ctx.lineTo(13.6, -5.4); ctx.lineTo(14.2, -4.2); ctx.fillStyle = col(DARKMETAL); ctx.fill();
      // hammer and trigger guard
      ctx.beginPath(); ctx.moveTo(-0.4, -4.4); ctx.lineTo(-2.6, -6.2); ctx.lineTo(-1.4, -3.6); ctx.fillStyle = col(DARKMETAL); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(2.6, 0.6, 1.7, 0, Math.PI); ctx.stroke();
      mx = 14.6; my = -3.1;
      break;
    }
    case 'shotgun':
    case 'rifle':
    case 'musket': {
      const L = type === 'musket' ? 34 : type === 'shotgun' ? 26 : 28;
      // stock
      ctx.beginPath();
      ctx.moveTo(-14, -1); ctx.lineTo(-14, 5); ctx.lineTo(-4, 2.6); ctx.lineTo(2, 1.8); ctx.lineTo(2, -2.2); ctx.lineTo(-4, -1.6); ctx.closePath();
      const gw = ctx.createLinearGradient(0, -2, 0, 5); gw.addColorStop(0, col(shade(WOOD, 0.3))); gw.addColorStop(1, col(shade(WOOD, -0.3)));
      ctx.fillStyle = gw; ctx.fill(); ctx.stroke();
      if (type === 'musket') {
        ctx.beginPath(); ctx.rect(2, -2.2, L - 8, 3.6); ctx.fillStyle = gw; ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.rect(2, -3.6, L - 2, 1.6); ctx.fillStyle = metal(0, -3.6, 0, -2); ctx.fill(); ctx.stroke();
        // flintlock
        ctx.beginPath(); ctx.rect(1, -4.6, 4, 2.6); ctx.fillStyle = col(BRASS); ctx.fill(); ctx.stroke();
        // bayonet
        ctx.beginPath(); ctx.moveTo(L, -3.4); ctx.lineTo(L + 10, -2.8); ctx.lineTo(L, -2.2); ctx.closePath();
        ctx.fillStyle = col('#dfe6ee'); ctx.fill(); ctx.stroke();
        mx = L; my = -2.8;
      } else if (type === 'shotgun') {
        ctx.beginPath(); ctx.rect(2, -3.4, L - 2, 2.1); ctx.fillStyle = metal(0, -3.4, 0, -1.3); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.rect(2, -1.4, L - 2, 2.1); ctx.fillStyle = metal(0, -1.4, 0, 0.7); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.rect(2, 0.6, 10, 2.2); ctx.fillStyle = gw; ctx.fill(); ctx.stroke();
        mx = L + 0.5; my = -1.3;
      } else {
        ctx.beginPath(); ctx.rect(1, -3, 7, 4); ctx.fillStyle = col(BRASS); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.rect(8, -2.8, L - 8, 1.8); ctx.fillStyle = metal(0, -2.8, 0, -1); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.rect(8, -1, L - 14, 1.6); ctx.fillStyle = metal(0, -1, 0, 0.6); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(2, 1); ctx.quadraticCurveTo(4, 6, 8, 1); ctx.stroke();
        mx = L; my = -1.9;
      }
      break;
    }
    case 'pickaxe':
    case 'shovel':
    case 'broom':
    case 'cane': {
      const L = type === 'broom' ? 30 : type === 'cane' ? 22 : 26;
      ctx.beginPath(); ctx.rect(-6, -1.3, L, 2.6);
      ctx.fillStyle = col(type === 'cane' ? '#1d1a22' : '#a0703f'); ctx.fill(); ctx.stroke();
      if (type === 'pickaxe') {
        ctx.beginPath(); ctx.moveTo(L - 7, -11); ctx.quadraticCurveTo(L - 3, -2, L - 6, 11); ctx.lineTo(L - 3, 0); ctx.closePath();
        ctx.fillStyle = metal(0, -11, 0, 11); ctx.fill(); ctx.stroke();
      } else if (type === 'shovel') {
        ctx.beginPath(); ctx.moveTo(L - 7, -5); ctx.lineTo(L + 6, -4); ctx.quadraticCurveTo(L + 11, 0, L + 6, 4); ctx.lineTo(L - 7, 5); ctx.closePath();
        ctx.fillStyle = metal(0, -5, 0, 5); ctx.fill(); ctx.stroke();
      } else if (type === 'broom') {
        ctx.beginPath(); ctx.moveTo(L - 7, -2); ctx.lineTo(L + 8, -7); ctx.lineTo(L + 9, 7); ctx.lineTo(L - 7, 2); ctx.closePath();
        ctx.fillStyle = col('#d9b862'); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = rgba('#7a5a20', 0.7);
        for (let i = -5; i <= 5; i += 2.5) { ctx.beginPath(); ctx.moveTo(L - 4, i * 0.3); ctx.lineTo(L + 8.5, i); ctx.stroke(); }
      } else {
        ellipse(ctx, L - 6, 0, 2.6, 2.6); ctx.fillStyle = col(BRASS); ctx.fill(); ctx.stroke();
      }
      mx = L; my = 0;
      break;
    }
    case 'sabre': {
      ctx.beginPath(); ctx.moveTo(2, -1.5); ctx.quadraticCurveTo(18, -4, 30, 0.5); ctx.quadraticCurveTo(18, -1, 2, 1.2); ctx.closePath();
      const g = ctx.createLinearGradient(0, -3, 0, 2); g.addColorStop(0, col('#ffffff')); g.addColorStop(1, col('#8f9aa6'));
      ctx.fillStyle = g; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.rect(-3, -1.3, 5, 2.6); ctx.fillStyle = col('#3b2a1c'); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(1, 2, 4, Math.PI, 0); ctx.strokeStyle = col(BRASS); ctx.lineWidth = 1.4; ctx.stroke();
      mx = 30; my = 0;
      break;
    }
    case 'bottle': {
      ctx.beginPath(); ctx.moveTo(-2, -3); ctx.lineTo(7, -3); ctx.lineTo(10, -1.3); ctx.lineTo(15, -1.3); ctx.lineTo(15, 1.3); ctx.lineTo(10, 1.3); ctx.lineTo(7, 3); ctx.lineTo(-2, 3); ctx.closePath();
      ctx.fillStyle = col('#2f7a3a'); ctx.fill(); ctx.stroke();
      ctx.fillStyle = rgba('#ffffff', 0.45); ctx.fillRect(0, -2.2, 6, 1);
      ctx.fillStyle = col('#f1e7c6'); ctx.fillRect(1, -1, 4, 2.6);
      mx = 15; my = 0;
      break;
    }
    case 'measure': {
      ctx.beginPath(); ctx.rect(-2, -3.5, 7, 7); ctx.fillStyle = col('#e6c13a'); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col('#f7efc9'); ctx.fillRect(5, -1, 14, 2);
      ctx.fillStyle = OUT; for (let i = 6; i < 19; i += 2) ctx.fillRect(i, -1, 0.4, 1);
      mx = 19; my = 0;
      break;
    }
    case 'dynamite': {
      ctx.beginPath(); ctx.rect(-2, -2.2, 10, 4.4); ctx.fillStyle = col('#c62f22'); ctx.fill(); ctx.stroke();
      ctx.fillStyle = rgba('#ffffff', 0.3); ctx.fillRect(-1.5, -1.8, 9, 1);
      ctx.strokeStyle = '#333'; ctx.beginPath(); ctx.moveTo(8, 0); ctx.quadraticCurveTo(11, -3, 12, -5); ctx.stroke();
      star(ctx, 12, -5, 2.6, 1, 5, performance.now() / 60); ctx.fillStyle = '#ffd34d'; ctx.fill();
      mx = 12; my = -5;
      break;
    }
    default:
      ctx.restore();
      return null;
  }
  if (muzzle > 0 && !['pickaxe', 'shovel', 'broom', 'cane', 'sabre', 'bottle', 'measure', 'dynamite'].includes(type)) {
    const r = 9 + muzzle * 9;
    const g = ctx.createRadialGradient(mx + 3, my, 0, mx + 3, my, r);
    g.addColorStop(0, 'rgba(255,255,240,1)');
    g.addColorStop(0.3, 'rgba(255,220,90,0.95)');
    g.addColorStop(0.7, 'rgba(255,120,20,0.5)');
    g.addColorStop(1, 'rgba(255,80,0,0)');
    ctx.fillStyle = g;
    star(ctx, mx + 4, my, r, r * 0.4, 7, muzzle * 3);
    ctx.fill();
  }
  ctx.restore();
  return [mx, my];
}

// --- hats -----------------------------------------------------------------

function drawHat(ctx, L, R, col) {
  const hc = col(L.hatColor);
  const band = col(L.hatBand);
  const fill = (c, x0, y0, x1, y1) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, shade(c, 0.28)); g.addColorStop(0.5, c); g.addColorStop(1, shade(c, -0.35));
    ctx.fillStyle = g; ctx.fill(); ctx.stroke();
  };
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = OUT;
  const y0 = -R * 0.62;
  switch (L.hat) {
    case 'stetson':
    case 'sheriff':
    case 'white': {
      // back brim, crown with a pinch, band, front brim curling up
      ctx.beginPath();
      ctx.moveTo(-R * 1.55, y0 + 1); ctx.quadraticCurveTo(-R * 1.75, y0 - 4, -R * 1.45, y0 - 4);
      ctx.quadraticCurveTo(0, y0 + 1, R * 1.5, y0 - 4); ctx.quadraticCurveTo(R * 1.8, y0 - 4, R * 1.6, y0 + 1);
      ctx.quadraticCurveTo(0, y0 + 6, -R * 1.55, y0 + 1); ctx.closePath();
      fill(hc, 0, y0 - 4, 0, y0 + 6);
      ctx.beginPath();
      ctx.moveTo(-R * 0.85, y0); ctx.quadraticCurveTo(-R * 0.95, y0 - R * 0.9, -R * 0.55, y0 - R * 1.0);
      ctx.quadraticCurveTo(-R * 0.1, y0 - R * 0.75, R * 0.1, y0 - R * 0.95);
      ctx.quadraticCurveTo(R * 0.55, y0 - R * 1.05, R * 0.82, y0 - R * 0.85);
      ctx.quadraticCurveTo(R * 0.98, y0 - R * 0.4, R * 0.9, y0); ctx.closePath();
      fill(hc, -R, y0 - R, R, y0);
      ctx.beginPath(); ctx.moveTo(-R * 0.88, y0 - 1); ctx.lineTo(R * 0.92, y0 - 1); ctx.lineTo(R * 0.95, y0 - R * 0.28); ctx.lineTo(-R * 0.9, y0 - R * 0.28); ctx.closePath();
      ctx.fillStyle = band; ctx.fill();
      if (L.hat === 'sheriff') { star(ctx, R * 0.35, y0 - R * 0.5, 3.2, 1.4, 5); ctx.fillStyle = col('#f2cf5a'); ctx.fill(); ctx.stroke(); }
      ctx.fillStyle = rgba('#ffffff', 0.15); ellipse(ctx, -R * 0.2, y0 - R * 0.8, R * 0.4, R * 0.12); ctx.fill();
      break;
    }
    case 'bowler':
    case 'derby': {
      ctx.beginPath(); ellipse(ctx, 0, y0, R * 1.2, R * 0.22); fill(hc, 0, y0 - 2, 0, y0 + 3);
      ctx.beginPath(); ctx.moveTo(-R * 0.85, y0); ctx.bezierCurveTo(-R * 0.9, y0 - R * 1.3, R * 0.9, y0 - R * 1.3, R * 0.85, y0); ctx.closePath();
      fill(hc, -R, y0 - R, R, y0);
      ctx.fillStyle = band; ctx.fillRect(-R * 0.86, y0 - R * 0.25, R * 1.72, R * 0.2);
      break;
    }
    case 'tophat': {
      ctx.beginPath(); ellipse(ctx, 0, y0, R * 1.25, R * 0.2); fill(hc, 0, y0 - 2, 0, y0 + 3);
      ctx.beginPath(); ctx.moveTo(-R * 0.75, y0); ctx.lineTo(-R * 0.82, y0 - R * 1.9); ctx.quadraticCurveTo(0, y0 - R * 2.05, R * 0.82, y0 - R * 1.9); ctx.lineTo(R * 0.75, y0); ctx.closePath();
      fill(hc, -R, 0, R, 0);
      ctx.fillStyle = band; ctx.fillRect(-R * 0.77, y0 - R * 0.45, R * 1.54, R * 0.3);
      break;
    }
    case 'sombrero': {
      ctx.beginPath();
      ctx.moveTo(-R * 2.5, y0 - 3); ctx.quadraticCurveTo(-R * 2.7, y0 - 9, -R * 2.3, y0 - 8);
      ctx.quadraticCurveTo(0, y0 + 2, R * 2.3, y0 - 8); ctx.quadraticCurveTo(R * 2.7, y0 - 9, R * 2.5, y0 - 3);
      ctx.quadraticCurveTo(0, y0 + 8, -R * 2.5, y0 - 3); ctx.closePath();
      fill(hc, 0, y0 - 8, 0, y0 + 8);
      ctx.beginPath(); ctx.moveTo(-R * 0.8, y0); ctx.quadraticCurveTo(-R * 0.6, y0 - R * 1.8, 0, y0 - R * 1.85); ctx.quadraticCurveTo(R * 0.6, y0 - R * 1.8, R * 0.8, y0); ctx.closePath();
      fill(hc, -R, 0, R, 0);
      ctx.strokeStyle = band; ctx.lineWidth = 1.6; ctx.beginPath();
      for (let i = 0; i <= 8; i++) { const x = -R * 0.75 + (i * R * 1.5) / 8; ctx.lineTo(x, y0 - R * 0.3 - (i % 2) * 3); }
      ctx.stroke();
      ctx.fillStyle = col('#e24a3b'); for (let i = -2; i <= 2; i++) { ellipse(ctx, i * R * 0.8, y0 - 1 + Math.abs(i) * -1.5, 1.3, 1.3); ctx.fill(); }
      break;
    }
    case 'tricorne':
    case 'bicorne': {
      const big = L.hat === 'bicorne';
      ctx.beginPath(); ctx.moveTo(-R * (big ? 1.6 : 1.25), y0 - R * (big ? 0.9 : 0.6));
      ctx.quadraticCurveTo(0, y0 + 4, R * (big ? 1.6 : 1.3), y0 - R * (big ? 0.9 : 0.55));
      ctx.quadraticCurveTo(R * 0.5, y0 - R * (big ? 1.9 : 1.4), 0, y0 - R * (big ? 1.5 : 1.15));
      ctx.quadraticCurveTo(-R * 0.6, y0 - R * (big ? 1.9 : 1.4), -R * (big ? 1.6 : 1.25), y0 - R * (big ? 0.9 : 0.6)); ctx.closePath();
      fill(hc, 0, y0 - R * 1.5, 0, y0 + 4);
      ctx.strokeStyle = col('#e9c55a'); ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-R * 1.2, y0 - R * 0.55); ctx.quadraticCurveTo(0, y0 + 2, R * 1.25, y0 - R * 0.5); ctx.stroke();
      ctx.strokeStyle = OUT;
      ellipse(ctx, R * 0.3, y0 - R * 0.7, 2.2, 2.2); ctx.fillStyle = col(big ? '#ffffff' : '#1e3c8c'); ctx.fill(); ctx.stroke();
      if (L.plume) {
        ctx.beginPath(); ctx.moveTo(R * 0.2, y0 - R * 1.1);
        ctx.bezierCurveTo(-R * 0.4, y0 - R * 3.2, -R * 2.2, y0 - R * 2.6, -R * 2.6, y0 - R * 1.4);
        ctx.bezierCurveTo(-R * 1.5, y0 - R * 2.0, -R * 0.6, y0 - R * 2.0, R * 0.2, y0 - R * 1.1);
        ctx.fillStyle = col(L.plume); ctx.fill(); ctx.stroke();
      }
      break;
    }
    case 'kepi':
    case 'cap': {
      ctx.beginPath(); ctx.moveTo(-R * 0.85, y0 + 1); ctx.lineTo(-R * 0.7, y0 - R * 0.95); ctx.lineTo(R * 0.6, y0 - R * 0.75); ctx.lineTo(R * 0.85, y0 + 1); ctx.closePath();
      fill(hc, 0, y0 - R, 0, y0);
      ctx.beginPath(); ctx.moveTo(R * 0.5, y0 + 1); ctx.quadraticCurveTo(R * 1.3, y0 + 1, R * 1.45, y0 + 4); ctx.lineTo(R * 0.6, y0 + 3.5); ctx.closePath();
      ctx.fillStyle = col('#1a1a1a'); ctx.fill(); ctx.stroke();
      ctx.fillStyle = band; ctx.fillRect(-R * 0.82, y0 - R * 0.3, R * 1.65, R * 0.22);
      break;
    }
    case 'miner': {
      ctx.beginPath(); ellipse(ctx, 0, y0 + 1, R * 1.15, R * 0.2); fill(hc, 0, y0 - 2, 0, y0 + 3);
      ctx.beginPath(); ctx.arc(0, y0 + 1, R * 0.92, Math.PI, 0); ctx.closePath(); fill(hc, -R, y0 - R, R, y0);
      ctx.fillStyle = col('#6f6f6f'); ctx.fillRect(R * 0.45, y0 - R * 0.6, 4, 4);
      const g = ctx.createRadialGradient(R * 0.7, y0 - R * 0.42, 0, R * 0.7, y0 - R * 0.42, 9);
      g.addColorStop(0, 'rgba(255,250,200,1)'); g.addColorStop(1, 'rgba(255,230,120,0)');
      ctx.fillStyle = g; ellipse(ctx, R * 0.7, y0 - R * 0.42, 9, 9); ctx.fill();
      break;
    }
    case 'bonnet': {
      ctx.beginPath(); ctx.moveTo(R * 0.9, y0 + R * 0.6); ctx.quadraticCurveTo(R * 1.3, y0 - R * 1.2, -R * 0.2, y0 - R * 0.95);
      ctx.quadraticCurveTo(-R * 1.25, y0 - R * 0.7, -R * 1.05, y0 + R * 0.9); ctx.closePath();
      fill(hc, 0, y0 - R, 0, y0 + R);
      ctx.strokeStyle = col('#ffffff'); ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-R * 0.2, y0 + R * 1.0); ctx.quadraticCurveTo(R * 0.2, y0 + R * 1.8, R * 0.6, y0 + R * 1.5); ctx.stroke();
      break;
    }
    case 'coonskin': {
      ctx.beginPath(); ctx.moveTo(-R * 0.95, y0 + 2); ctx.quadraticCurveTo(-R, y0 - R * 1.15, 0, y0 - R * 1.1); ctx.quadraticCurveTo(R, y0 - R * 1.1, R * 0.95, y0 + 2); ctx.closePath();
      fill(hc, 0, y0 - R, 0, y0);
      ctx.beginPath(); ctx.moveTo(-R * 0.8, y0 - 2); ctx.bezierCurveTo(-R * 1.6, y0 + 2, -R * 1.7, y0 + R * 1.3, -R * 1.9, y0 + R * 1.9);
      ctx.lineWidth = 6; ctx.strokeStyle = hc; ctx.stroke();
      ctx.lineWidth = 6; ctx.setLineDash([2.5, 2.5]); ctx.strokeStyle = col('#2a1a0c'); ctx.stroke(); ctx.setLineDash([]);
      break;
    }
    case 'headband': {
      ctx.fillStyle = hc; ctx.fillRect(-R * 0.95, y0 + R * 0.05, R * 1.9, R * 0.32);
      ctx.beginPath(); ctx.moveTo(-R * 0.9, y0 + R * 0.2); ctx.lineTo(-R * 1.6, y0 + R * 0.8); ctx.lineTo(-R * 1.3, y0 + R * 0.95); ctx.closePath(); ctx.fill();
      if (L.plume) { ctx.beginPath(); ellipse(ctx, -R * 0.6, y0 - R * 0.5, 2.4, R * 0.75, -0.4); ctx.fillStyle = col(L.plume); ctx.fill(); ctx.stroke(); }
      break;
    }
    case 'crown': {
      ctx.beginPath(); ctx.moveTo(-R * 0.85, y0 + 1); ctx.lineTo(-R * 0.95, y0 - R * 1.0); ctx.lineTo(-R * 0.45, y0 - R * 0.55);
      ctx.lineTo(0, y0 - R * 1.25); ctx.lineTo(R * 0.45, y0 - R * 0.55); ctx.lineTo(R * 0.95, y0 - R * 1.0); ctx.lineTo(R * 0.85, y0 + 1); ctx.closePath();
      fill(col('#f4c93b'), 0, y0 - R, 0, y0);
      ctx.fillStyle = col('#d8243b'); ellipse(ctx, 0, y0 - R * 0.3, 2, 2); ctx.fill();
      break;
    }
    default:
      break;
  }
}

// --- the head ---------------------------------------------------------------

function drawHead(ctx, L, p, R, col, opts) {
  const skin = col(L.skin);
  const parts = () => {
    ellipse(ctx, 0, 0, R, R * 1.06);
    ellipse(ctx, R * 0.3, R * 0.5, R * 0.74, R * 0.58);
    ellipse(ctx, R * 0.98, R * 0.1, R * 0.33 * L.nose, R * 0.27 * L.nose);
    ellipse(ctx, -R * 0.18, R * 0.08, R * 0.24, R * 0.32);
  };
  // long hair behind the head
  if (L.hairStyle === 'long' || L.hairStyle === 'ponytail' || L.hairStyle === 'braid') {
    ctx.save();
    ctx.beginPath();
    const sway = (p.coat || 0) * 6;
    if (L.hairStyle === 'long') {
      ctx.moveTo(-R * 0.2, -R * 0.9);
      ctx.bezierCurveTo(-R * 1.6 - sway, -R * 0.2, -R * 1.3 - sway, R * 1.8, -R * 0.4 - sway * 0.6, R * 2.2);
      ctx.quadraticCurveTo(-R * 0.2, R * 1.2, R * 0.1, R * 0.5);
    } else {
      ctx.moveTo(-R * 0.7, -R * 0.2);
      ctx.bezierCurveTo(-R * 1.8 - sway, R * 0.2, -R * 1.4 - sway, R * 1.6, -R * 1.2 - sway, R * 2.4);
      ctx.quadraticCurveTo(-R * 0.9 - sway, R * 1.2, -R * 0.4, R * 0.3);
    }
    ctx.closePath();
    ctx.fillStyle = col(L.hair); ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.restore();
  }
  // outline pass then fill pass, so overlapping parts read as one silhouette
  ctx.lineWidth = 2.6; ctx.strokeStyle = OUT;
  parts();
  ctx.beginPath(); ellipse(ctx, 0, 0, R, R * 1.06); ctx.stroke();
  ellipse(ctx, R * 0.3, R * 0.5, R * 0.74, R * 0.58); ctx.stroke();
  ellipse(ctx, R * 0.98, R * 0.1, R * 0.33 * L.nose, R * 0.27 * L.nose); ctx.stroke();
  ellipse(ctx, -R * 0.18, R * 0.08, R * 0.24, R * 0.32); ctx.stroke();
  const g = ctx.createRadialGradient(R * 0.35, -R * 0.45, R * 0.1, 0, 0, R * 1.5);
  g.addColorStop(0, shade(skin, 0.22)); g.addColorStop(0.55, skin); g.addColorStop(1, shade(skin, -0.32));
  ctx.fillStyle = g;
  ellipse(ctx, 0, 0, R, R * 1.06); ctx.fill();
  ellipse(ctx, R * 0.3, R * 0.5, R * 0.74, R * 0.58); ctx.fill();
  ellipse(ctx, -R * 0.18, R * 0.08, R * 0.24, R * 0.32); ctx.fill();
  const gn = ctx.createRadialGradient(R * 1.05, R * 0.0, 0, R * 0.98, R * 0.1, R * 0.4 * L.nose);
  gn.addColorStop(0, shade(skin, 0.15)); gn.addColorStop(1, shade(mix(skin, '#d0503a', 0.25), -0.1));
  ctx.fillStyle = gn;
  ellipse(ctx, R * 0.98, R * 0.1, R * 0.33 * L.nose, R * 0.27 * L.nose); ctx.fill();
  // ear detail
  ctx.strokeStyle = rgba('#5a2a15', 0.6); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(-R * 0.16, R * 0.08, R * 0.12, -1.2, 1.6); ctx.stroke();
  // cheek blush
  const bl = ctx.createRadialGradient(R * 0.5, R * 0.35, 0, R * 0.5, R * 0.35, R * 0.35);
  bl.addColorStop(0, rgba('#e0604a', L.female ? 0.4 : 0.22)); bl.addColorStop(1, rgba('#e0604a', 0));
  ctx.fillStyle = bl; ellipse(ctx, R * 0.5, R * 0.35, R * 0.35, R * 0.35); ctx.fill();
  // stubble
  if (L.stubble) {
    ctx.fillStyle = rgba('#2b1d14', 0.18);
    ellipse(ctx, R * 0.32, R * 0.62, R * 0.66, R * 0.42); ctx.fill();
    ctx.fillStyle = rgba('#2b1d14', 0.35);
    for (let i = 0; i < 26; i++) {
      const a = (i * 2.399) % 6.28, r = ((i * 7) % 10) / 10;
      ctx.fillRect(R * 0.3 + C(a) * R * 0.55 * r, R * 0.65 + S(a) * R * 0.3 * r, 0.7, 0.7);
    }
  }
  // hair on top / back of the head
  if (L.hairStyle !== 'bald' && L.hairStyle !== 'none') {
    ctx.beginPath();
    ctx.moveTo(R * 0.55, -R * 0.82);
    ctx.quadraticCurveTo(R * 0.1, -R * 1.25, -R * 0.6, -R * 0.85);
    ctx.quadraticCurveTo(-R * 1.15, -R * 0.3, -R * 0.85, R * 0.55);
    ctx.lineTo(-R * 0.45, R * 0.35);
    ctx.quadraticCurveTo(-R * 0.4, -R * 0.2, -R * 0.05, -R * 0.45);
    ctx.quadraticCurveTo(R * 0.3, -R * 0.55, R * 0.55, -R * 0.82);
    ctx.closePath();
    const hg = ctx.createLinearGradient(0, -R, 0, R * 0.5);
    hg.addColorStop(0, shade(col(L.hair), 0.25)); hg.addColorStop(1, shade(col(L.hair), -0.25));
    ctx.fillStyle = hg; ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
    // sideburn
    ctx.fillStyle = col(L.hair);
    ctx.beginPath(); ctx.moveTo(R * 0.02, -R * 0.2); ctx.lineTo(R * 0.12, R * 0.4); ctx.lineTo(-R * 0.02, R * 0.42); ctx.closePath(); ctx.fill();
    if (L.hairStyle === 'curly') {
      for (let i = 0; i < 6; i++) { ellipse(ctx, -R * 0.9 + i * 0.05 * R, -R * 0.6 + i * R * 0.22, R * 0.22, R * 0.2); ctx.fill(); ctx.stroke(); }
    }
    if (L.hairStyle === 'bun') { ellipse(ctx, -R * 0.75, -R * 0.75, R * 0.35, R * 0.35); ctx.fill(); ctx.stroke(); }
  } else if (L.hairStyle === 'bald') {
    ctx.fillStyle = rgba('#ffffff', 0.35); ellipse(ctx, R * 0.05, -R * 0.65, R * 0.4, R * 0.18, -0.3); ctx.fill();
    ctx.fillStyle = col(L.hair); ellipse(ctx, -R * 0.55, R * 0.05, R * 0.25, R * 0.4); ctx.fill();
  }
  // eyes
  const ex = R * 0.42, ey = -R * 0.12;
  const ko = p.expr === 'ko';
  const drawEye = (x, y, rx, ry, far) => {
    if (ko) {
      ctx.strokeStyle = OUT; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x - rx, y - ry * 0.7); ctx.lineTo(x + rx, y + ry * 0.7); ctx.moveTo(x + rx, y - ry * 0.7); ctx.lineTo(x - rx, y + ry * 0.7); ctx.stroke();
      return;
    }
    ellipse(ctx, x, y, rx, ry); ctx.fillStyle = '#fffdf5'; ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 0.9; ctx.stroke();
    const shock = p.expr === 'shock';
    const pr = shock ? rx * 0.35 : rx * 0.52;
    ellipse(ctx, x + rx * 0.35, y + ry * 0.05, pr, pr * 1.1); ctx.fillStyle = col(L.eyes); ctx.fill();
    ellipse(ctx, x + rx * 0.45, y + ry * 0.05, pr * 0.5, pr * 0.55); ctx.fillStyle = '#0d0805'; ctx.fill();
    ellipse(ctx, x + rx * 0.2, y - ry * 0.3, pr * 0.32, pr * 0.32); ctx.fillStyle = '#ffffff'; ctx.fill();
    // lids: blink, angry squint, sleepy
    let lid = p.blink ? 1 : p.expr === 'angry' ? 0.35 : p.expr === 'hurt' ? 0.55 : 0;
    if (lid > 0) {
      ctx.save(); ellipse(ctx, x, y, rx + 0.3, ry + 0.3); ctx.clip();
      ctx.fillStyle = shade(skin, -0.08);
      ctx.fillRect(x - rx - 1, y - ry - 1, rx * 2 + 2, (ry * 2 + 2) * lid);
      ctx.strokeStyle = OUT; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x - rx, y - ry + (ry * 2) * lid); ctx.lineTo(x + rx, y - ry + (ry * 2) * lid); ctx.stroke();
      ctx.restore();
    }
    if (L.female && !far) {
      ctx.strokeStyle = OUT; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x - rx * 0.6, y - ry * 0.9); ctx.lineTo(x - rx * 1.2, y - ry * 1.4);
      ctx.moveTo(x - rx * 0.1, y - ry * 1.0); ctx.lineTo(x - rx * 0.3, y - ry * 1.6); ctx.stroke();
    }
  };
  drawEye(R * 0.86, ey - R * 0.02, R * 0.12, R * 0.2, true);
  if (L.eyepatch) {
    ctx.fillStyle = '#121212'; ellipse(ctx, ex, ey, R * 0.24, R * 0.24); ctx.fill();
    ctx.strokeStyle = '#121212'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(ex - R * 0.2, ey - R * 0.1); ctx.lineTo(-R * 0.8, -R * 0.55); ctx.moveTo(ex + R * 0.2, ey - R * 0.15); ctx.lineTo(R * 0.75, -R * 0.75); ctx.stroke();
  } else drawEye(ex, ey, R * 0.2, R * 0.25, false);
  if (L.monocle) {
    ctx.strokeStyle = col('#e2b945'); ctx.lineWidth = 1.2; ellipse(ctx, ex, ey, R * 0.3, R * 0.3); ctx.stroke();
    ctx.fillStyle = rgba('#bfe6ff', 0.25); ctx.fill();
    ctx.beginPath(); ctx.moveTo(ex - R * 0.2, ey + R * 0.25); ctx.quadraticCurveTo(-R * 0.2, R * 1.3, -R * 0.4, R * 1.6); ctx.stroke();
  }
  if (L.specs) {
    ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 1.1;
    ellipse(ctx, ex, ey, R * 0.27, R * 0.24); ctx.stroke(); ellipse(ctx, R * 0.88, ey, R * 0.14, R * 0.22); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ex - R * 0.27, ey); ctx.lineTo(-R * 0.15, -R * 0.05); ctx.stroke();
  }
  // brows
  ctx.strokeStyle = col(L.facialColor || L.hair); ctx.lineCap = 'round'; ctx.lineWidth = R * 0.13;
  const brow = (x, w, far) => {
    ctx.beginPath();
    switch (p.expr) {
      case 'angry': ctx.moveTo(x - w, ey - R * 0.42); ctx.lineTo(x + w, ey - R * 0.22); break;
      case 'shock': ctx.moveTo(x - w, ey - R * 0.45); ctx.quadraticCurveTo(x, ey - R * 0.62, x + w, ey - R * 0.45); break;
      case 'hurt': case 'ko': ctx.moveTo(x - w, ey - R * 0.25); ctx.lineTo(x + w, ey - R * 0.43); break;
      default: ctx.moveTo(x - w, ey - R * 0.33); ctx.quadraticCurveTo(x, ey - R * 0.45, x + w, ey - R * (far ? 0.36 : 0.36));
    }
    ctx.stroke();
  };
  brow(ex, R * 0.24, false); brow(R * 0.86, R * 0.1, true);
  ctx.lineCap = 'butt';
  // mouth
  const mx = R * 0.62, my = R * 0.62;
  ctx.strokeStyle = OUT; ctx.lineWidth = 1.2;
  const open = p.mouth || 0;
  ctx.beginPath();
  switch (p.expr) {
    case 'grin':
      ctx.moveTo(mx - R * 0.35, my - R * 0.1); ctx.quadraticCurveTo(mx, my + R * 0.35 + open * 3, mx + R * 0.3, my - R * 0.12); ctx.closePath();
      ctx.fillStyle = '#5c1d17'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.moveTo(mx - R * 0.3, my - R * 0.08); ctx.lineTo(mx + R * 0.26, my - R * 0.1); ctx.lineTo(mx + R * 0.2, my + R * 0.05); ctx.lineTo(mx - R * 0.25, my + R * 0.05); ctx.fill();
      if (L.goldTooth) { ctx.fillStyle = '#f2c94c'; ctx.fillRect(mx, my - R * 0.08, R * 0.12, R * 0.12); }
      break;
    case 'angry':
      ctx.moveTo(mx - R * 0.3, my); ctx.lineTo(mx + R * 0.25, my - R * 0.04); ctx.lineTo(mx + R * 0.22, my + R * 0.12); ctx.lineTo(mx - R * 0.28, my + R * 0.14); ctx.closePath();
      ctx.fillStyle = '#fffaf0'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(mx - R * 0.29, my + R * 0.07); ctx.lineTo(mx + R * 0.23, my + R * 0.04); ctx.stroke();
      break;
    case 'shock':
      ellipse(ctx, mx, my + R * 0.05, R * 0.14, R * 0.2); ctx.fillStyle = '#3a0f0c'; ctx.fill(); ctx.stroke();
      break;
    case 'hurt':
      ctx.moveTo(mx - R * 0.3, my + R * 0.1); ctx.quadraticCurveTo(mx - R * 0.15, my - R * 0.05, mx, my + R * 0.08); ctx.quadraticCurveTo(mx + R * 0.15, my + R * 0.2, mx + R * 0.28, my + R * 0.02); ctx.stroke();
      break;
    case 'ko':
      ctx.moveTo(mx - R * 0.3, my + R * 0.05); ctx.lineTo(mx + R * 0.25, my + R * 0.05); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(mx, my + R * 0.18, R * 0.1, R * 0.16, 0, 0, Math.PI); ctx.fillStyle = '#e46b7a'; ctx.fill(); ctx.stroke();
      break;
    default:
      if (open > 0.05) { ellipse(ctx, mx, my + R * 0.03, R * 0.2, R * 0.04 + open * R * 0.16); ctx.fillStyle = '#4a1510'; ctx.fill(); ctx.stroke(); }
      else { ctx.moveTo(mx - R * 0.25, my); ctx.quadraticCurveTo(mx, my + R * 0.08, mx + R * 0.22, my - R * 0.03); ctx.stroke(); }
  }
  if (L.lips) { ctx.strokeStyle = col(L.lips); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(mx - R * 0.22, my); ctx.quadraticCurveTo(mx, my + R * 0.06, mx + R * 0.2, my - R * 0.02); ctx.stroke(); }
  // facial hair
  const fc = col(L.facialColor || L.hair);
  ctx.fillStyle = fc; ctx.strokeStyle = OUT; ctx.lineWidth = 1;
  if (L.facial === 'beard' || L.facial === 'bigbeard') {
    const big = L.facial === 'bigbeard' ? 1.6 : 1;
    ctx.beginPath();
    ctx.moveTo(-R * 0.05, R * 0.35);
    ctx.quadraticCurveTo(R * 0.05, R * (1.1 + 0.6 * big), R * 0.6, R * (1.0 + 0.5 * big));
    ctx.quadraticCurveTo(R * 1.05, R * 0.95, R * 0.95, R * 0.45);
    ctx.quadraticCurveTo(R * 0.6, R * 0.82, R * 0.25, R * 0.55);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  if (L.facial === 'mustache' || L.facial === 'handlebar' || L.facial === 'beard' || L.facial === 'bigbeard' || L.facial === 'walrus') {
    ctx.beginPath();
    const y = R * 0.42;
    if (L.facial === 'handlebar') {
      ctx.moveTo(R * 0.95, y - R * 0.05);
      ctx.quadraticCurveTo(R * 0.6, y + R * 0.25, R * 0.2, y + R * 0.05);
      ctx.quadraticCurveTo(R * 0.0, y - R * 0.05, R * 0.05, y - R * 0.35);
      ctx.quadraticCurveTo(R * 0.25, y - R * 0.05, R * 0.55, y - R * 0.1);
      ctx.quadraticCurveTo(R * 0.85, y - R * 0.22, R * 0.95, y - R * 0.05);
    } else if (L.facial === 'walrus') {
      ctx.moveTo(R * 1.05, y - R * 0.1);
      ctx.quadraticCurveTo(R * 1.1, y + R * 0.45, R * 0.6, y + R * 0.4);
      ctx.quadraticCurveTo(R * 0.25, y + R * 0.45, R * 0.15, y + R * 0.1);
      ctx.quadraticCurveTo(R * 0.5, y - R * 0.18, R * 1.05, y - R * 0.1);
    } else {
      ctx.moveTo(R * 1.0, y - R * 0.08);
      ctx.quadraticCurveTo(R * 0.85, y + R * 0.2, R * 0.35, y + R * 0.12);
      ctx.quadraticCurveTo(R * 0.4, y - R * 0.12, R * 1.0, y - R * 0.08);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  if (L.facial === 'muttonchops') {
    ctx.beginPath(); ctx.moveTo(R * 0.0, R * 0.0); ctx.quadraticCurveTo(R * 0.1, R * 0.9, R * 0.55, R * 0.8); ctx.lineTo(R * 0.35, R * 0.35); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  // bandana mask over the lower face
  if (L.mask && L.bandana) {
    ctx.beginPath();
    ctx.moveTo(-R * 0.35, R * 0.15);
    ctx.quadraticCurveTo(R * 0.4, R * 0.0, R * 1.32, R * 0.05);
    ctx.lineTo(R * 1.2, R * 0.55);
    ctx.quadraticCurveTo(R * 1.0, R * 1.0, R * 0.55, R * 1.45);
    ctx.quadraticCurveTo(R * 0.2, R * 1.05, -R * 0.25, R * 0.75);
    ctx.closePath();
    const bg = ctx.createLinearGradient(0, 0, 0, R * 1.4);
    bg.addColorStop(0, shade(col(L.bandana), 0.15)); bg.addColorStop(1, shade(col(L.bandana), -0.3));
    ctx.fillStyle = bg; ctx.fill(); ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = rgba('#ffffff', 0.7);
    for (let i = 0; i < 7; i++) { ellipse(ctx, R * (0.0 + (i % 4) * 0.3), R * (0.4 + Math.floor(i / 4) * 0.35 + (i % 2) * 0.1), 0.8, 0.8); ctx.fill(); }
    ctx.strokeStyle = rgba('#000000', 0.25); ctx.beginPath(); ctx.moveTo(R * 0.55, R * 0.3); ctx.quadraticCurveTo(R * 0.7, R * 0.8, R * 0.55, R * 1.3); ctx.stroke();
  }
  // hat
  ctx.save();
  if (p.hatOff) {
    ctx.translate(-p.hatOff * 10, -p.hatOff * 38);
    ctx.rotate(-p.hatOff * 1.2 + (p.hatSpin || 0));
  }
  ctx.rotate(-0.08);
  drawHat(ctx, L, R, col);
  ctx.restore();
  if (opts && opts.dizzy) {
    const t = performance.now() / 300;
    for (let i = 0; i < 3; i++) {
      const a = t + (i * Math.PI * 2) / 3;
      star(ctx, C(a) * R * 1.2, -R * 1.5 + S(a) * R * 0.3, 3.2, 1.3, 5, a);
      ctx.fillStyle = '#ffe14d'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.6; ctx.stroke();
    }
  }
}

// --- body -------------------------------------------------------------------

/**
 * Paint a character.
 * opts: { x, y, scale, facing (1|-1), flash (0..1), alpha, muzzle (0..1),
 *         lift (pixels above ground, before scale), shadow (bool), dizzy, outline }
 */
export function drawCharacter(ctx, look, p, opts) {
  const L = look;
  const sc = opts.scale || 1;
  const flash = opts.flash || 0;
  const col = flash > 0 ? (c) => mix(c, '#ffffff', flash) : (c) => c;
  const H = L.height;
  const W = L.girth;
  const thigh = 21 * H, shin = 20 * H, foot = 5;
  const T = 29 * H, upper = 16 * H, fore = 15 * H;
  const R = 12.5 * L.headSize;
  const lw = 1.5;

  ctx.save();
  if (opts.alpha !== undefined) ctx.globalAlpha *= opts.alpha;
  ctx.translate(opts.x, opts.y);
  if (opts.shadow !== false) {
    const lift = (opts.lift || 0);
    const sh = Math.max(0.3, 1 - lift / 140);
    ctx.fillStyle = `rgba(0,0,0,${0.28 * sh})`;
    ellipse(ctx, 0, 0, 24 * sc * W * sh, 6 * sc * sh); ctx.fill();
  }
  ctx.translate(0, -(opts.lift || 0) * sc);
  ctx.scale(sc * (opts.facing || 1), sc * (p.squash || 1));
  if (p.rot) {
    // rotate about the hips for rolls, about the feet for falls
    const pivotY = p.anim === 'roll' || Math.abs(p.rot) > 3.2 ? -30 : 0;
    ctx.translate(0, pivotY); ctx.rotate(p.rot); ctx.translate(0, -pivotY);
  }
  ctx.lineJoin = 'round';

  const hipY = -(foot + shin + thigh) + (p.bob || 0);
  const hx = 0;
  const lean = p.lean || 0;
  const ux = S(lean), uy = -C(lean);      // up the spine
  const nx = C(lean), ny = S(lean);       // forward normal
  const neckX = hx + ux * T, neckY = hipY + uy * T;
  const shX = hx + ux * (T - 4), shY = hipY + uy * (T - 4);

  const pants = col(L.pants);
  const bootC = col(L.boots);

  const drawLeg = (ang, near) => {
    const dim = near ? 0 : -0.18;
    const [kx, ky] = at(hx + (near ? 1.5 : -1.5), hipY + 2, ang[0], thigh);
    const sa = ang[0] + ang[1];
    const [ax, ay] = at(kx, ky, sa, shin);
    const pc = shade(pants, dim);
    limb(ctx, pc, hx + (near ? 1.5 : -1.5), hipY + 2, kx, ky, 6.2 * W, 5.2, lw);
    if (L.chaps) {
      capsulePath(ctx, hx + (near ? 3 : -1), hipY + 4, kx + 0.8, ky, 6.8 * W, 5.6);
      shadedFill(ctx, shade(col(L.chaps), dim), hx, hipY, kx, ky, 6, 1); ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke();
      ctx.strokeStyle = rgba('#000000', 0.3); ctx.lineWidth = 0.8;
      for (let i = 0; i < 4; i++) { const k = 0.2 + i * 0.2; ctx.beginPath(); ctx.moveTo(hx + (kx - hx) * k - 6, hipY + (ky - hipY) * k); ctx.lineTo(hx + (kx - hx) * k - 9, hipY + (ky - hipY) * k + 2); ctx.stroke(); }
    }
    // shin: pants then boot shaft
    const [mx, my] = at(kx, ky, sa, shin * 0.42);
    limb(ctx, pc, kx, ky, mx, my, 5.2, 4.6, lw);
    limb(ctx, shade(bootC, dim), mx, my, ax, ay, 5.0, 4.4, lw);
    // boot foot
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(-sa * 0.35);
    ctx.beginPath();
    ctx.moveTo(-5, -3); ctx.lineTo(4, -3.5); ctx.quadraticCurveTo(11, -2.5, 12, 2.6); ctx.lineTo(-4, 3.2); ctx.lineTo(-5.6, 5.4); ctx.lineTo(-7.2, 5.4); ctx.closePath();
    const bg = ctx.createLinearGradient(0, -4, 0, 5);
    bg.addColorStop(0, shade(shade(bootC, dim), 0.3)); bg.addColorStop(1, shade(shade(bootC, dim), -0.35));
    ctx.fillStyle = bg; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.fillStyle = rgba('#000000', 0.45); ctx.fillRect(-4, 2.6, 16, 1.4);
    // spur
    ctx.strokeStyle = col('#c9cfd6'); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-6.5, 1); ctx.lineTo(-10, 1.2); ctx.stroke();
    star(ctx, -11.2, 1.2, 2.4, 0.9, 6, (opts.time || 0) * 4); ctx.fillStyle = col('#dfe4ea'); ctx.fill();
    ctx.restore();
    return [kx, ky];
  };

  const drawArm = (ang, near, holdWeapon) => {
    const dim = near ? 0 : -0.2;
    const sx = shX + (near ? 1 : -2), sy = shY + 1;
    const [ex, ey] = at(sx, sy, ang[0], upper);
    const fa = ang[0] + ang[1];
    const [wx, wy] = at(ex, ey, fa, fore);
    const sleeve = shade(col(L.coat || (L.poncho ? L.shirt : L.shirt)), dim);
    limb(ctx, sleeve, sx, sy, ex, ey, 5.0 * W, 4.4, lw);
    limb(ctx, sleeve, ex, ey, wx, wy, 4.4, 3.8, lw);
    if (L.military) {
      // cuffs
      limb(ctx, shade(col('#f4efe0'), dim), ...at(ex, ey, fa, fore * 0.7), wx, wy, 4.4, 4.0, lw);
    }
    if (L.epaulettes && near) {
      ellipse(ctx, sx, sy - 1, 6, 3, ang[0] * 0.2); ctx.fillStyle = col('#e9c55a'); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
      ctx.strokeStyle = col('#e9c55a'); ctx.lineWidth = 1;
      for (let i = -4; i <= 4; i += 2) { ctx.beginPath(); ctx.moveTo(sx + i, sy + 1); ctx.lineTo(sx + i * 1.1, sy + 5); ctx.stroke(); }
    }
    // weapon
    let muzzlePt = null;
    if (holdWeapon) {
      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate(Math.atan2(C(fa), S(fa)));
      const w = p.prop || L.weapon;
      const m = drawWeapon(ctx, w, col, near ? (opts.muzzle || 0) : 0, p.gunSpin || 0);
      if (m && near) muzzlePt = ctx.getTransform().transformPoint(new DOMPoint(m[0], m[1]));
      ctx.restore();
    }
    // hand
    ellipse(ctx, wx, wy, 3.6, 3.4);
    const hc = shade(col(L.glove || L.skin), dim);
    ctx.fillStyle = hc; ctx.fill(); ctx.lineWidth = lw * 0.8; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.fillStyle = shade(hc, -0.25); ctx.fillRect(wx - 0.5, wy - 1, 2.6, 1);
    if (p.lassoSpin !== undefined && near) {
      const a = p.lassoSpin;
      ctx.strokeStyle = col('#c9a26b'); ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.ellipse(wx + C(a) * 4, wy - 18, 18, 6 + S(a) * 2, S(a) * 0.3, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx + C(a) * 4 + 12, wy - 16); ctx.stroke();
    }
    return muzzlePt;
  };

  const weaponOut = p.gunOut || !['revolver', 'dual', 'gold'].includes(L.weapon) || p.prop;
  const twoHanded = ['shotgun', 'rifle', 'musket'].includes(L.weapon);

  // long coat tails behind the body
  const coatC = L.coat ? col(L.coat) : null;
  if (coatC && L.coatLen > 0.3) {
    const sway = (p.coat || 0) * 10;
    const len = 30 * L.coatLen * H;
    ctx.beginPath();
    ctx.moveTo(hx - 7 * W, hipY - 8);
    ctx.quadraticCurveTo(hx - 12 * W - sway, hipY + len * 0.5, hx - 11 * W - sway * 1.6, hipY + len);
    ctx.lineTo(hx + 2 - sway * 0.8, hipY + len + 2);
    ctx.quadraticCurveTo(hx + 2, hipY + len * 0.5, hx + 4, hipY - 2);
    ctx.closePath();
    const g = ctx.createLinearGradient(hx - 10, 0, hx + 4, 0);
    g.addColorStop(0, shade(coatC, -0.45)); g.addColorStop(1, shade(coatC, -0.15));
    ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke();
  }
  // poncho back
  // back arm, back leg
  const muzzleB = drawArm(p.armB, false, twoHanded ? false : (L.weapon === 'dual' && p.gunOut));
  drawLeg(p.legB, false);
  drawLeg(p.legF, true);

  // skirt / dress
  if (L.skirt) {
    const sw = (p.coat || 0) * 6;
    ctx.beginPath();
    ctx.moveTo(hx - 8 * W, hipY - 6);
    ctx.quadraticCurveTo(hx - 15 - sw, hipY + 18, hx - 14 - sw, hipY + 30 * H);
    ctx.quadraticCurveTo(hx, hipY + 34 * H, hx + 15 - sw * 0.4, hipY + 29 * H);
    ctx.quadraticCurveTo(hx + 14, hipY + 14, hx + 8 * W, hipY - 6);
    ctx.closePath();
    const g = ctx.createLinearGradient(hx - 14, 0, hx + 14, 0);
    g.addColorStop(0, shade(col(L.skirt), -0.35)); g.addColorStop(0.6, col(L.skirt)); g.addColorStop(1, shade(col(L.skirt), 0.15));
    ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.strokeStyle = col('#ffffff'); ctx.setLineDash([2, 2]); ctx.beginPath();
    ctx.moveTo(hx - 14 - sw, hipY + 29 * H); ctx.quadraticCurveTo(hx, hipY + 33 * H, hx + 15 - sw * 0.4, hipY + 28 * H); ctx.stroke(); ctx.setLineDash([]);
  }

  // torso
  const belly = L.belly * 12;
  const wF = 9.5 * W + belly, wB = 9 * W, cF = 10.5 * W + belly * 0.7, cB = 10 * W, sF = 8.5 * W, sB = 9 * W;
  const midX = hx + ux * T * 0.55, midY = hipY + uy * T * 0.55;
  const torsoPath = () => {
    ctx.beginPath();
    ctx.moveTo(hx - nx * wB, hipY - ny * wB + 3);
    ctx.quadraticCurveTo(midX - nx * cB * 1.2, midY - ny * cB * 1.2, neckX - nx * sB, neckY - ny * sB);
    ctx.quadraticCurveTo(neckX, neckY - 3, neckX + nx * sF, neckY + ny * sF);
    ctx.quadraticCurveTo(midX + nx * cF * 1.25, midY + ny * cF * 1.25, hx + nx * wF, hipY + ny * wF + 3);
    ctx.quadraticCurveTo(hx, hipY + 7, hx - nx * wB, hipY - ny * wB + 3);
    ctx.closePath();
  };
  torsoPath();
  const torsoCol = col(L.coat ? L.coat : L.shirt);
  const tg = ctx.createLinearGradient(hx - nx * 10, hipY - ny * 10, hx + nx * 12, hipY + ny * 12);
  tg.addColorStop(0, shade(torsoCol, -0.4)); tg.addColorStop(0.6, torsoCol); tg.addColorStop(1, shade(torsoCol, 0.18));
  ctx.fillStyle = tg; ctx.fill();
  ctx.save();
  torsoPath(); ctx.clip();
  if (L.shirtPattern === 'plaid' && !(L.coat && L.coatLen > 0)) {
    ctx.strokeStyle = rgba('#000000', 0.18); ctx.lineWidth = 1.6;
    for (let i = -30; i < 30; i += 5) { ctx.beginPath(); ctx.moveTo(i, hipY - 40); ctx.lineTo(i + 10, hipY + 10); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-20, hipY - 40 + i + 30); ctx.lineTo(20, hipY - 40 + i + 35); ctx.stroke(); }
  }
  if (L.shirtPattern === 'stripes' && !(L.coat && L.coatLen > 0)) {
    ctx.strokeStyle = rgba('#000000', 0.2); ctx.lineWidth = 1.2;
    for (let i = -20; i < 20; i += 3.5) { ctx.beginPath(); ctx.moveTo(i, hipY - 40); ctx.lineTo(i + lean * 30, hipY + 10); ctx.stroke(); }
  }
  // open coat shows the shirt at the front
  if (L.coat && L.coatLen > 0 && !L.military) {
    ctx.fillStyle = col(L.vest || L.shirt);
    ctx.beginPath();
    ctx.moveTo(neckX + nx * 2, neckY + ny * 2);
    ctx.lineTo(neckX + nx * 9, neckY + ny * 9 + 1);
    ctx.lineTo(hx + nx * (wF + 2), hipY + ny * (wF + 2));
    ctx.lineTo(hx + nx * 2, hipY + ny * 2);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
  } else if (L.vest) {
    ctx.fillStyle = col(L.vest);
    ctx.beginPath();
    ctx.moveTo(neckX - nx * 9, neckY - ny * 9);
    ctx.lineTo(neckX + nx * 1, neckY + ny * 1);
    ctx.lineTo(midX + nx * (cF - 2), midY + ny * (cF - 2));
    ctx.lineTo(hx + nx * (wF + 2), hipY + ny * (wF + 2) + 2);
    ctx.lineTo(hx - nx * 9, hipY - ny * 9 + 4);
    ctx.closePath();
    const vg = ctx.createLinearGradient(hx - nx * 9, hipY, hx + nx * 9, hipY);
    vg.addColorStop(0, shade(col(L.vest), -0.4)); vg.addColorStop(1, shade(col(L.vest), 0.15));
    ctx.fillStyle = vg; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = col('#e8c15a');
    for (let i = 0; i < 3; i++) { const k = 0.25 + i * 0.2; ellipse(ctx, hx + ux * T * k + nx * (cF - 3), hipY + uy * T * k + ny * (cF - 3), 1, 1); ctx.fill(); }
    // watch chain
    ctx.strokeStyle = col('#e8c15a'); ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(hx + ux * 9 + nx * 6, hipY + uy * 9 + ny * 6); ctx.quadraticCurveTo(hx + ux * 5, hipY + uy * 5 + 3, hx + ux * 10 - nx * 3, hipY + uy * 10 - ny * 3); ctx.stroke();
  }
  if (L.military) {
    // white cross belt and gold buttons
    ctx.strokeStyle = col('#f5f1e6'); ctx.lineWidth = 3.6;
    ctx.beginPath(); ctx.moveTo(neckX - nx * 8, neckY - ny * 8 + 2); ctx.lineTo(hx + nx * 8, hipY + ny * 8 - 2); ctx.stroke();
    ctx.strokeStyle = rgba('#000000', 0.25); ctx.lineWidth = 0.8; ctx.stroke();
    ctx.fillStyle = col('#ecc75a');
    for (let i = 0; i < 4; i++) { const k = 0.15 + i * 0.2; ellipse(ctx, hx + ux * T * k + nx * (cF - 1.5), hipY + uy * T * k + ny * (cF - 1.5), 1.1, 1.1); ctx.fill(); }
    ctx.fillStyle = col('#f5f1e6');
    ctx.beginPath(); ctx.moveTo(neckX + nx * 1, neckY + ny * 1); ctx.lineTo(neckX + nx * 8, neckY + ny * 8); ctx.lineTo(midX + nx * 6, midY + ny * 6); ctx.closePath(); ctx.fill();
  }
  if (L.suspenders) {
    ctx.strokeStyle = col(L.suspenders); ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(neckX + nx * 3, neckY + ny * 3); ctx.lineTo(hx + nx * 4, hipY + ny * 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(neckX - nx * 4, neckY - ny * 4); ctx.lineTo(hx - nx * 3, hipY - ny * 3); ctx.stroke();
  }
  if (L.poncho) {
    ctx.fillStyle = col(L.poncho);
    ctx.beginPath();
    ctx.moveTo(neckX - nx * 10, neckY - ny * 10);
    ctx.lineTo(neckX + nx * 10, neckY + ny * 10);
    ctx.lineTo(hx + nx * 13 + ux * 6, hipY + ny * 13 + uy * 6);
    ctx.lineTo(hx - nx * 12 + ux * 6, hipY - ny * 12 + uy * 6);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = rgba('#ffffff', 0.7); ctx.lineWidth = 1.6;
    for (let k = 0.3; k < 0.9; k += 0.25) {
      ctx.beginPath();
      for (let i = -12; i <= 12; i += 3) { const x = hx + ux * T * k + nx * i, y = hipY + uy * T * k + ny * i + ((i / 3) % 2 ? 1.5 : -1.5); if (i === -12) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke();
    }
  }
  // shading over the torso
  const sgrad = ctx.createLinearGradient(neckX, neckY, hx, hipY);
  sgrad.addColorStop(0, rgba('#ffffff', 0.08)); sgrad.addColorStop(1, rgba('#000000', 0.2));
  ctx.fillStyle = sgrad; ctx.fillRect(-40, hipY - 60, 80, 80);
  ctx.restore();
  torsoPath(); ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke();

  // apron
  if (L.apron) {
    ctx.beginPath();
    ctx.moveTo(midX + nx * (cF - 3), midY + ny * (cF - 3));
    ctx.lineTo(midX + nx * (cF + 1), midY + ny * (cF + 1));
    ctx.lineTo(hx + nx * (wF + 4) + 1, hipY + 26 * H);
    ctx.lineTo(hx + nx * 1, hipY + 27 * H);
    ctx.lineTo(hx + nx * 2, hipY);
    ctx.closePath();
    ctx.fillStyle = col(L.apron); ctx.fill(); ctx.lineWidth = 1.1; ctx.strokeStyle = OUT; ctx.stroke();
  }
  // belt, buckle, holster
  ctx.save();
  ctx.translate(hx, hipY + 1);
  ctx.rotate(lean);
  ctx.fillStyle = col(L.belt);
  ctx.fillRect(-wB - 0.5, -3, wB + wF + 1, 4.4);
  ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.strokeRect(-wB - 0.5, -3, wB + wF + 1, 4.4);
  if (L.dynabelt) {
    for (let i = 0; i < 4; i++) { ctx.fillStyle = col('#c62f22'); ctx.fillRect(-wB + 1 + i * 3.6, -5.5, 2.8, 8.5); ctx.strokeRect(-wB + 1 + i * 3.6, -5.5, 2.8, 8.5); }
  } else {
    ctx.fillStyle = rgba('#e8d59a', 0.9);
    for (let i = -wB + 2; i < wF - 3; i += 2.4) { ctx.fillRect(i, -2.4, 1.2, 3); }
  }
  ctx.fillStyle = col(L.buckle); ctx.fillRect(wF - 4, -3.6, 5, 5.6); ctx.strokeRect(wF - 4, -3.6, 5, 5.6);
  if (L.holster) {
    ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(4, 0); ctx.lineTo(3, 14); ctx.lineTo(-1, 15); ctx.closePath();
    ctx.fillStyle = col('#6a3c1d'); ctx.fill(); ctx.stroke();
    if (!weaponOut || twoHanded) {
      ctx.beginPath(); ctx.moveTo(-2, 0); ctx.quadraticCurveTo(-5, -5, -3, -8); ctx.lineTo(1, -8); ctx.lineTo(2, 0); ctx.closePath();
      ctx.fillStyle = col(L.weapon === 'gold' ? '#f3e2b3' : WOOD); ctx.fill(); ctx.stroke();
    }
  }
  ctx.restore();

  // neck + bandana
  limb(ctx, col(L.skin), neckX, neckY + 2, neckX + ux * 5, neckY + uy * 5, 4.5, 4.2, lw);
  if (L.bandana || L.scarf) {
    const bc = col(L.scarf || L.bandana);
    ctx.beginPath();
    ctx.moveTo(neckX - nx * 6, neckY - ny * 6 + 1);
    ctx.lineTo(neckX + nx * 7, neckY + ny * 7);
    ctx.lineTo(neckX + nx * 6 - ux * 9, neckY + ny * 6 - uy * 9);
    ctx.closePath();
    ctx.fillStyle = bc; ctx.fill(); ctx.lineWidth = 1.1; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(neckX, neckY + 1, 7, 2.6, lean, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  if (L.badge) {
    star(ctx, midX + nx * (cF - 1) + ux * 4, midY + ny * (cF - 1) + uy * 4, 4.2, 1.9, 5, lean);
    ctx.fillStyle = col('#f2cf5a'); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.9; ctx.stroke();
  }

  // head
  const hR = p.head || 0;
  ctx.save();
  const headX = neckX + ux * (3 + R * 0.95), headY = neckY + uy * (3 + R * 0.95);
  ctx.translate(headX, headY);
  ctx.rotate(lean + hR);
  drawHead(ctx, L, p, R, col, opts);
  ctx.restore();

  // coat front flap over the near thigh
  if (coatC && L.coatLen > 0.3 && !L.military) {
    const sway = (p.coat || 0) * 5;
    const len = 28 * L.coatLen * H;
    ctx.beginPath();
    ctx.moveTo(hx + nx * 2, hipY - 4);
    ctx.lineTo(hx + nx * (wF + 1), hipY + ny * wF - 2);
    ctx.quadraticCurveTo(hx + 10 - sway, hipY + len * 0.6, hx + 7 - sway * 1.5, hipY + len);
    ctx.lineTo(hx - 2 - sway, hipY + len - 1);
    ctx.closePath();
    const g = ctx.createLinearGradient(hx, 0, hx + 10, 0);
    g.addColorStop(0, shade(coatC, -0.2)); g.addColorStop(1, shade(coatC, 0.12));
    ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke();
  }
  if (L.military && coatC) {
    ctx.beginPath();
    ctx.moveTo(hx - nx * 7, hipY); ctx.lineTo(hx - nx * 9 - 3, hipY + 18 * H); ctx.lineTo(hx - 1, hipY + 16 * H); ctx.lineTo(hx + 2, hipY);
    ctx.closePath(); ctx.fillStyle = shade(coatC, -0.15); ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.fillStyle = col('#f5f1e6'); ctx.fillRect(hx - nx * 8 - 2, hipY + 14 * H, 6, 3);
  }

  // near arm with weapon
  const muzzleF = drawArm(p.armF, true, weaponOut);
  ctx.restore();
  return { muzzle: muzzleF || muzzleB };
}
