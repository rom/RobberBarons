// World props: loot targets (safes, registers, strongboxes, coffins, gold),
// vehicles (stagecoach, locomotive and cars), cannons, barrels and the like.
// All painted facing right with the origin on the ground.

import { shade, mix, rgba } from '../util.js';
import { SIGN_FONT } from './scenery.js';

const OUT = '#1d130c';
const S = Math.sin;
function ell(ctx, x, y, rx, ry, r = 0) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(rx, 0.01), Math.max(ry, 0.01), r, 0, Math.PI * 2); }
function vgrad(ctx, c, y0, y1) { const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, shade(c, 0.25)); g.addColorStop(0.5, c); g.addColorStop(1, shade(c, -0.35)); return g; }
function box(ctx, x, y, w, h, c, lw = 1.4) { ctx.beginPath(); ctx.rect(x, y, w, h); ctx.fillStyle = vgrad(ctx, c, y, y + h); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = lw; ctx.stroke(); }

function wheel(ctx, x, y, r, rot, c = '#7a4a24', rim = '#3a2a1a') {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ell(ctx, 0, 0, r, r); ctx.strokeStyle = OUT; ctx.lineWidth = r * 0.22 + 2; ctx.stroke();
  ctx.strokeStyle = rim; ctx.lineWidth = r * 0.22; ctx.stroke();
  ctx.strokeStyle = c; ctx.lineWidth = Math.max(1.4, r * 0.08);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9); ctx.stroke(); }
  ell(ctx, 0, 0, r * 0.18, r * 0.18); ctx.fillStyle = '#5a5a5a'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
  ctx.restore();
}

export function drawProp(ctx, kind, st, x, y, sc, facing = 1, flash = 0) {
  ctx.save();
  ctx.translate(x, y);
  // ground shadow
  const shw = { stagecoach: 70, locomotive: 110, car: 100, express: 100, caboose: 80, cannon: 34, vault: 60, minecart: 30, corral: 80 }[kind] || 22;
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ell(ctx, 0, 0, shw * sc, 6 * sc); ctx.fill();
  ctx.scale(sc * facing, sc);
  ctx.lineJoin = 'round';
  const t = st.t || 0;
  const open = st.open || 0;
  switch (kind) {
    case 'barrel': {
      ctx.beginPath(); ctx.moveTo(-13, 0); ctx.quadraticCurveTo(-17, -17, -13, -34); ctx.lineTo(13, -34); ctx.quadraticCurveTo(17, -17, 13, 0); ctx.closePath();
      const g = ctx.createLinearGradient(-16, 0, 16, 0); g.addColorStop(0, '#5a3418'); g.addColorStop(0.4, '#b0773e'); g.addColorStop(1, '#4a2a12');
      ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = '#4a4a4a'; ctx.fillRect(-15.5, -9, 31, 3); ctx.fillRect(-15.5, -27, 31, 3);
      ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 0.8; for (let i = -9; i <= 9; i += 6) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i * 1.1, -34); ctx.stroke(); }
      if (st.label) { ctx.fillStyle = '#efe2c0'; ctx.font = `bold 7px ${SIGN_FONT}`; ctx.textAlign = 'center'; ctx.fillText(st.label, 0, -15); }
      break;
    }
    case 'crate': {
      box(ctx, -15, -28, 30, 28, '#b08a52');
      ctx.strokeStyle = '#6a4a24'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(-13, -26); ctx.lineTo(13, -2); ctx.moveTo(13, -26); ctx.lineTo(-13, -2); ctx.stroke();
      ctx.strokeRect(-13, -26, 26, 24);
      break;
    }
    case 'trough': {
      box(ctx, -26, -14, 52, 14, '#8a5a32');
      ctx.fillStyle = '#4f86a8'; ctx.fillRect(-24, -13, 48, 3);
      break;
    }
    case 'hitch': {
      ctx.fillStyle = '#6a4226'; ctx.fillRect(-24, -26, 4, 26); ctx.fillRect(20, -26, 4, 26); ctx.fillRect(-26, -28, 52, 4);
      ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.strokeRect(-26, -28, 52, 4);
      break;
    }
    case 'cactus': {
      const c = '#4f8a3c';
      const arm = (x0, y0, w, h, dir) => { ctx.beginPath(); ctx.roundRect(x0, y0, w, h, w / 2); ctx.fillStyle = vgrad(ctx, c, y0, y0 + h); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.stroke(); };
      arm(-24, -52, 10, 26); arm(-24, -32, 22, 9); arm(14, -64, 10, 30); arm(4, -40, 20, 9);
      arm(-7, -80, 14, 80);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-2, -76); ctx.lineTo(-2, -2); ctx.moveTo(3, -76); ctx.lineTo(3, -2); ctx.stroke();
      ctx.fillStyle = '#f4efd8'; for (let i = 0; i < 14; i++) ctx.fillRect(-8 + (i % 2) * 15, -74 + i * 5, 2, 0.8);
      if (st.flower) { ctx.fillStyle = '#ff5f8a'; ell(ctx, 0, -82, 4, 3); ctx.fill(); }
      break;
    }
    case 'rock': {
      ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(-18, -14); ctx.lineTo(-6, -22); ctx.lineTo(10, -18); ctx.lineTo(22, -6); ctx.lineTo(20, 0); ctx.closePath();
      ctx.fillStyle = vgrad(ctx, '#8a7a6a', -22, 0); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.moveTo(-14, -14); ctx.lineTo(-4, -20); ctx.stroke();
      break;
    }
    case 'pine': {
      ctx.fillStyle = '#4a2e1b'; ctx.fillRect(-4, -20, 8, 20);
      for (let i = 0; i < 5; i++) { const w = 34 - i * 6, top = -24 - i * 22; ctx.beginPath(); ctx.moveTo(-w, top + 14); ctx.lineTo(0, top - 22); ctx.lineTo(w, top + 14); ctx.closePath(); ctx.fillStyle = vgrad(ctx, i % 2 ? '#2f5f34' : '#3a6f3c', top - 22, top + 14); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.stroke(); }
      break;
    }
    case 'tumbleweed': {
      ctx.rotate(t * 4);
      ctx.strokeStyle = '#a07a44'; ctx.lineWidth = 1;
      for (let i = 0; i < 18; i++) { const a = i * 0.7; ctx.beginPath(); ctx.ellipse(0, 0, 12, 7, a, 0, Math.PI * 2); ctx.stroke(); }
      break;
    }
    case 'lamp': {
      ctx.fillStyle = '#2a2a2a'; ctx.fillRect(-2, -80, 4, 80); ctx.fillRect(-8, -84, 16, 4);
      ctx.fillStyle = '#ffe39a'; ctx.fillRect(-5, -98, 10, 14); ctx.strokeStyle = OUT; ctx.strokeRect(-5, -98, 10, 14);
      break;
    }
    case 'safe':
    case 'vault': {
      const big = kind === 'vault' ? 1.8 : 1;
      ctx.scale(big, big);
      box(ctx, -22, -50, 44, 46, flash ? mix('#2c3a33', '#ffffff', flash) : '#2c3a33', 1.8);
      ctx.fillStyle = '#1a1a1a'; ctx.fillRect(-20, -4, 6, 4); ctx.fillRect(14, -4, 6, 4);
      ctx.strokeStyle = '#d9b44a'; ctx.lineWidth = 1.2; ctx.strokeRect(-18, -46, 36, 38);
      ctx.fillStyle = '#d9b44a'; ctx.font = `bold 6px ${SIGN_FONT}`; ctx.textAlign = 'center'; ctx.fillText('IRONCLAD', 0, -40);
      if (open > 0) {
        // door swings open to reveal gold
        ctx.fillStyle = '#0d0d0d'; ctx.fillRect(-17, -45, 34, 36);
        ctx.fillStyle = '#f2c94c'; for (let i = 0; i < 9; i++) { ctx.fillRect(-14 + (i % 3) * 10, -18 - Math.floor(i / 3) * 7, 8, 5); }
        ctx.fillStyle = 'rgba(255,240,180,0.5)'; ctx.fillRect(-14, -36, 28, 3);
        ctx.save(); ctx.translate(18, -46); ctx.scale(1 - open * 0.8, 1);
        box(ctx, 0, 0, 30, 38, '#33433b'); ctx.restore();
      } else {
        ell(ctx, 0, -26, 9, 9); ctx.fillStyle = vgrad(ctx, '#c0c6cc', -35, -17); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.save(); ctx.translate(0, -26); ctx.rotate(t * 3 * (st.cracking ? 1 : 0));
        for (let i = 0; i < 12; i++) { ctx.rotate(Math.PI / 6); ctx.fillStyle = '#333'; ctx.fillRect(0, -8, 0.8, 2); }
        ctx.fillStyle = '#7a7f85'; ell(ctx, 0, 0, 3, 3); ctx.fill(); ctx.restore();
        ctx.fillStyle = '#c0c6cc'; ctx.fillRect(11, -30, 3, 10);
      }
      break;
    }
    case 'register': {
      // brass cash register on a little counter
      box(ctx, -24, -30, 48, 30, '#6a3a1e');
      ctx.beginPath(); ctx.moveTo(-16, -30); ctx.lineTo(-14, -52); ctx.lineTo(14, -52); ctx.lineTo(16, -30); ctx.closePath();
      ctx.fillStyle = vgrad(ctx, '#d8ad49', -52, -30); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = '#efe7c8'; ctx.fillRect(-9, -62, 18, 9); ctx.strokeRect(-9, -62, 18, 9);
      ctx.fillStyle = '#2a2016'; ctx.font = 'bold 7px monospace'; ctx.textAlign = 'center'; ctx.fillText(open ? '$$$' : '0.00', 0, -55);
      ctx.fillStyle = '#efe7c8'; for (let i = 0; i < 8; i++) { ell(ctx, -10 + (i % 4) * 6.5, -45 + Math.floor(i / 4) * 6, 2, 2); ctx.fill(); }
      if (open) { box(ctx, -14, -32 + open * 2, 28, 6 + open * 4, '#8a6a3a'); ctx.fillStyle = '#3f8a3a'; ctx.fillRect(-12, -30 + open * 2, 24, 3); }
      break;
    }
    case 'strongbox': {
      box(ctx, -16, -20, 32, 20, '#3f6a3a');
      ctx.beginPath(); ctx.moveTo(-16, -20); ctx.quadraticCurveTo(0, -32 - open * 10, 16, -20); ctx.fillStyle = vgrad(ctx, '#3f6a3a', -32, -20); ctx.fill(); ctx.strokeStyle = OUT; ctx.stroke();
      ctx.fillStyle = '#d9b44a'; ctx.fillRect(-16, -12, 32, 2); ctx.fillRect(-2, -22, 4, 8);
      if (open) { ctx.fillStyle = '#f2c94c'; ell(ctx, 0, -22, 12, 4); ctx.fill(); }
      break;
    }
    case 'coffin': {
      ctx.rotate(open * -0.15);
      ctx.beginPath(); ctx.moveTo(-34, -4); ctx.lineTo(-30, -16); ctx.lineTo(22, -18); ctx.lineTo(34, -10); ctx.lineTo(22, -2); ctx.lineTo(-30, 0); ctx.closePath();
      ctx.fillStyle = vgrad(ctx, '#6a4426', -18, 0); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.3; ctx.stroke();
      if (open) {
        ctx.fillStyle = '#f2c94c'; ell(ctx, 0, -18, 24, 5); ctx.fill();
        ctx.save(); ctx.translate(-20, -22 - open * 12); ctx.rotate(-0.4 * open);
        ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(42, -2); ctx.lineTo(52, 6); ctx.lineTo(42, 10); ctx.lineTo(-12, 8); ctx.closePath(); ctx.fillStyle = '#7a5030'; ctx.fill(); ctx.strokeStyle = OUT; ctx.stroke();
        ctx.restore();
      } else { ctx.fillStyle = '#d9b44a'; ctx.fillRect(-6, -14, 12, 2); ctx.fillRect(-1, -18, 2, 10); }
      break;
    }
    case 'gold':
    case 'goldpile': {
      const n = kind === 'goldpile' ? 9 : 3;
      for (let i = 0; i < n; i++) {
        const gx = (i % 4) * 9 - 13, gy = -Math.floor(i / 4) * 6 - 3;
        ctx.beginPath(); ctx.moveTo(gx - 5, gy + 2); ctx.lineTo(gx - 3, gy - 4); ctx.lineTo(gx + 3, gy - 5); ctx.lineTo(gx + 6, gy); ctx.lineTo(gx + 2, gy + 3); ctx.closePath();
        ctx.fillStyle = vgrad(ctx, '#f2c94c', gy - 5, gy + 3); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = '#fff6c9'; ctx.fillRect(gx - 1, gy - 3, 2, 1);
      }
      if (S(t * 6) > 0.7) { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(2, -14); ctx.lineTo(0, -10); ctx.lineTo(-2, -14); ctx.fill(); }
      break;
    }
    case 'moneybag': {
      ctx.beginPath(); ctx.moveTo(-4, -22); ctx.quadraticCurveTo(-16, -16, -12, -4); ctx.quadraticCurveTo(0, 2, 12, -4); ctx.quadraticCurveTo(16, -16, 4, -22); ctx.closePath();
      ctx.fillStyle = vgrad(ctx, '#c9b48a', -22, 0); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = '#7a5a2a'; ctx.fillRect(-5, -24, 10, 3);
      ctx.fillStyle = '#3f6a3a'; ctx.font = `bold 11px ${SIGN_FONT}`; ctx.textAlign = 'center'; ctx.fillText('$', 0, -6);
      break;
    }
    case 'minecart': {
      wheel(ctx, -14, -6, 6, t * 4, '#555', '#333'); wheel(ctx, 14, -6, 6, t * 4, '#555', '#333');
      ctx.beginPath(); ctx.moveTo(-24, -32); ctx.lineTo(24, -32); ctx.lineTo(20, -8); ctx.lineTo(-20, -8); ctx.closePath();
      ctx.fillStyle = vgrad(ctx, '#6f6a64', -32, -8); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = '#f2c94c'; for (let i = 0; i < 6; i++) { ell(ctx, -16 + i * 6.5, -33 - (i % 2) * 3, 4, 3); ctx.fill(); }
      break;
    }
    case 'cannon': {
      wheel(ctx, -4, -12, 12, 0, '#6a3a1e', '#2a1a0e');
      ctx.save(); ctx.translate(0, -18); ctx.rotate(-0.12 - (st.recoil || 0) * 0.15);
      ctx.beginPath(); ctx.moveTo(-20, -7); ctx.lineTo(28, -5); ctx.lineTo(28, 5); ctx.lineTo(-20, 7); ctx.quadraticCurveTo(-26, 0, -20, -7); ctx.closePath();
      ctx.fillStyle = vgrad(ctx, '#3a3d42', -7, 7); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = '#d9b44a'; ctx.fillRect(22, -6, 3, 12); ctx.fillRect(-6, -7, 3, 14);
      if (st.recoil > 0.5) { ctx.fillStyle = 'rgba(255,200,80,0.9)'; ell(ctx, 36, 0, 10, 7); ctx.fill(); }
      ctx.restore();
      ctx.fillStyle = '#5a3a22'; ctx.beginPath(); ctx.moveTo(-6, -14); ctx.lineTo(-30, -2); ctx.lineTo(-26, 0); ctx.lineTo(-2, -10); ctx.fill();
      break;
    }
    case 'stagecoach': drawStagecoach(ctx, st); break;
    case 'locomotive': drawLocomotive(ctx, st); break;
    case 'car': case 'express': case 'caboose': drawCar(ctx, kind, st); break;
    case 'corral': {
      ctx.strokeStyle = OUT; ctx.lineWidth = 1;
      for (let i = -3; i <= 3; i++) { ctx.fillStyle = '#7a4a2a'; ctx.fillRect(i * 26 - 2, -40, 5, 40); ctx.strokeRect(i * 26 - 2, -40, 5, 40); }
      ctx.fillStyle = '#9a6a3a'; ctx.fillRect(-80, -34, 160, 4); ctx.fillRect(-80, -20, 160, 4);
      ctx.fillStyle = '#efe2c0'; ctx.fillRect(-26, -58, 52, 14); ctx.strokeRect(-26, -58, 52, 14);
      ctx.fillStyle = '#5a2a1a'; ctx.font = `bold 9px ${SIGN_FONT}`; ctx.textAlign = 'center'; ctx.fillText(st.label || 'CORRAL', 0, -48);
      break;
    }
    case 'dynamite': {
      ctx.rotate(t * 10);
      box(ctx, -6, -2.4, 12, 4.8, '#c62f22', 1);
      ctx.fillStyle = '#ffd34d'; ell(ctx, 8, -3, 2.4 + S(t * 40), 2.4); ctx.fill();
      break;
    }
    case 'bottle': {
      ctx.rotate(t * 12);
      ctx.fillStyle = '#2f7a3a'; ctx.fillRect(-6, -2.5, 9, 5); ctx.fillRect(3, -1.2, 5, 2.4);
      ctx.strokeStyle = OUT; ctx.lineWidth = 0.8; ctx.strokeRect(-6, -2.5, 9, 5);
      break;
    }
    case 'cannonball': {
      ell(ctx, 0, 0, 6, 6); ctx.fillStyle = vgrad(ctx, '#3a3d42', -6, 6); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
      break;
    }
    case 'hat': {
      ctx.rotate(t * 6);
      ell(ctx, 0, 0, 12, 3); ctx.fillStyle = st.color || '#6b4527'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, -2, 7, 7, 0, Math.PI, 0); ctx.fill(); ctx.stroke();
      break;
    }
    case 'skull': {
      ell(ctx, 0, -6, 10, 6); ctx.fillStyle = '#efe7d6'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
      ctx.strokeStyle = '#efe7d6'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-8, -8); ctx.quadraticCurveTo(-18, -14, -20, -6); ctx.moveTo(8, -8); ctx.quadraticCurveTo(18, -14, 20, -6); ctx.stroke();
      ctx.fillStyle = '#2a2016'; ell(ctx, -3, -7, 2, 1.6); ctx.fill(); ell(ctx, 3, -7, 2, 1.6); ctx.fill();
      break;
    }
    case 'piano': {
      box(ctx, -30, -50, 60, 50, '#3a2214');
      ctx.fillStyle = '#f7f1e1'; ctx.fillRect(-28, -30, 56, 6);
      ctx.fillStyle = '#111'; for (let i = -26; i < 26; i += 4) ctx.fillRect(i, -30, 2, 3.5);
      ctx.fillStyle = '#d9b44a'; ctx.fillRect(-10, -46, 20, 8);
      break;
    }
    case 'table': {
      ctx.fillStyle = '#5a3820'; ctx.fillRect(-3, -22, 6, 22);
      ell(ctx, 0, -24, 26, 6); ctx.fillStyle = '#2f6a3a'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillRect(-10, -27, 5, 3); ctx.fillRect(4, -26, 5, 3);
      ctx.fillStyle = '#c0392b'; ell(ctx, -2, -25, 3, 1.2); ctx.fill();
      break;
    }
    case 'signpost': {
      ctx.fillStyle = '#6a4226'; ctx.fillRect(-2, -60, 4, 60);
      ctx.save(); ctx.translate(0, -54); ctx.rotate(-0.08);
      ctx.fillStyle = '#c9a26b'; ctx.beginPath(); ctx.moveTo(-4, -7); ctx.lineTo(40, -7); ctx.lineTo(48, 0); ctx.lineTo(40, 7); ctx.lineTo(-4, 7); ctx.closePath(); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = '#2a1a0e'; ctx.font = `bold 7px ${SIGN_FONT}`; ctx.textAlign = 'center'; ctx.fillText(st.label || '', 20, 2.5);
      ctx.restore();
      break;
    }
    default: break;
  }
  ctx.restore();
}

function drawStagecoach(ctx, st) {
  const t = st.t || 0, spd = st.speed || 0;
  const rot = t * spd * 0.1;
  // body hung on leather braces
  const bob = Math.sin(t * 9) * spd * 0.015;
  wheel(ctx, -38, -16, 16, rot, '#b8322a', '#3a2414');
  ctx.save(); ctx.translate(0, bob);
  ctx.beginPath(); ctx.moveTo(-52, -26); ctx.quadraticCurveTo(-56, -58, -46, -78); ctx.lineTo(34, -78); ctx.quadraticCurveTo(44, -58, 40, -26); ctx.closePath();
  ctx.fillStyle = vgrad(ctx, '#9a2a24', -78, -26); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.strokeStyle = '#e9c55a'; ctx.lineWidth = 1.4; ctx.strokeRect(-44, -72, 74, 40);
  // window + door
  ctx.fillStyle = '#1b2430'; ctx.fillRect(-26, -70, 34, 20);
  ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(-24, -68, 10, 16);
  ctx.fillStyle = '#c9a26b'; ctx.fillRect(-26, -70, 34, 4);
  ctx.fillStyle = '#e9c55a'; ctx.font = `bold 6px ${SIGN_FONT}`; ctx.textAlign = 'center'; ctx.fillText('OVERLAND EXPRESS', -6, -38);
  // roof with luggage
  ctx.fillStyle = '#3a2414'; ctx.fillRect(-50, -82, 88, 5);
  box(ctx, -40, -94, 22, 12, '#7a5a3a'); box(ctx, -16, -92, 16, 10, '#4a5a7a'); box(ctx, 2, -96, 14, 14, '#3f6a3a');
  if (!st.robbed) { ctx.fillStyle = '#d9b44a'; ctx.fillRect(6, -91, 6, 2); }
  // driver's box
  ctx.fillStyle = '#5a3820'; ctx.fillRect(34, -66, 18, 6); ctx.fillRect(48, -60, 4, 30);
  ctx.restore();
  wheel(ctx, 30, -13, 13, rot, '#b8322a', '#3a2414');
  // shaft to the horses
  ctx.strokeStyle = '#3a2414'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(40, -20); ctx.lineTo(80, -32); ctx.stroke();
}

function drawLocomotive(ctx, st) {
  const t = st.t || 0, spd = st.speed || 0;
  const rot = t * spd * 0.08;
  // cab
  box(ctx, -96, -108, 44, 78, '#2a3a5a', 1.8);
  ctx.fillStyle = '#d9b44a'; ctx.fillRect(-98, -114, 48, 7);
  ctx.fillStyle = '#ffe9a8'; ctx.fillRect(-88, -98, 22, 20);
  ctx.fillStyle = '#9a2a24'; ctx.fillRect(-100, -40, 52, 10);
  // boiler
  const g = ctx.createLinearGradient(0, -92, 0, -42);
  g.addColorStop(0, '#5a6a7a'); g.addColorStop(0.3, '#1f2833'); g.addColorStop(1, '#0d1218');
  ctx.beginPath(); ctx.roundRect(-54, -92, 110, 50, 20); ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.fillStyle = '#d9b44a'; for (const bx of [-30, 0, 30]) ctx.fillRect(bx, -92, 4, 50);
  // smokestack (funnel)
  ctx.beginPath(); ctx.moveTo(26, -92); ctx.lineTo(20, -126); ctx.lineTo(50, -126); ctx.lineTo(44, -92); ctx.closePath();
  ctx.fillStyle = vgrad(ctx, '#2a2a2a', -126, -92); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#d9b44a'; ctx.fillRect(18, -130, 34, 5);
  // dome + bell + headlamp
  ell(ctx, -6, -94, 10, 9); ctx.fillStyle = '#d9b44a'; ctx.fill(); ctx.stroke();
  box(ctx, 50, -86, 14, 14, '#d9b44a'); ctx.fillStyle = '#fff6c9'; ell(ctx, 64, -79, 4, 6); ctx.fill();
  // cowcatcher
  ctx.beginPath(); ctx.moveTo(56, -40); ctx.lineTo(88, -6); ctx.lineTo(56, -6); ctx.closePath(); ctx.fillStyle = '#9a2a24'; ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#3a1a14'; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(58 + i * 6, -38 + i * 6); ctx.lineTo(58 + i * 6, -6); ctx.stroke(); }
  ctx.fillStyle = '#1a1a1a'; ctx.fillRect(-100, -44, 156, 8);
  wheel(ctx, -70, -20, 14, rot, '#9a2a24', '#222'); wheel(ctx, -24, -26, 22, rot, '#9a2a24', '#222'); wheel(ctx, 22, -26, 22, rot, '#9a2a24', '#222'); wheel(ctx, 52, -12, 10, rot, '#9a2a24', '#222');
  ctx.strokeStyle = '#c0c6cc'; ctx.lineWidth = 3; ctx.beginPath();
  ctx.moveTo(-24 + Math.cos(rot) * 12, -26 + Math.sin(rot) * 12); ctx.lineTo(22 + Math.cos(rot) * 12, -26 + Math.sin(rot) * 12); ctx.stroke();
  // smoke puffs
  for (let i = 0; i < 5; i++) {
    const k = ((t * 0.8 + i * 0.2) % 1);
    const a = (1 - k) * 0.55;
    ctx.fillStyle = `rgba(235,235,235,${a})`; ell(ctx, 35 - k * 60 - spd * k * 0.5, -134 - k * 70, 10 + k * 26, 8 + k * 18); ctx.fill();
  }
  ctx.fillStyle = '#efe2c0'; ctx.font = `bold 8px ${SIGN_FONT}`; ctx.textAlign = 'center'; ctx.fillText('No. 9', -74, -50);
}

function drawCar(ctx, kind, st) {
  const t = st.t || 0, spd = st.speed || 0;
  const rot = t * spd * 0.08;
  const c = kind === 'express' ? '#3f5a3a' : kind === 'caboose' ? '#9a2a24' : '#7a3a24';
  ctx.beginPath(); ctx.moveTo(-96, -30); ctx.lineTo(-96, -100); ctx.lineTo(96, -100); ctx.lineTo(96, -30); ctx.closePath();
  ctx.fillStyle = vgrad(ctx, c, -100, -30); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; for (let x = -92; x < 96; x += 8) { ctx.beginPath(); ctx.moveTo(x, -98); ctx.lineTo(x, -32); ctx.stroke(); }
  ctx.fillStyle = '#2a1a14'; ctx.beginPath(); ctx.moveTo(-100, -100); ctx.quadraticCurveTo(0, -116, 100, -100); ctx.closePath(); ctx.fill();
  if (kind === 'car') {
    for (let i = 0; i < 6; i++) { ctx.fillStyle = '#ffe9a8'; ctx.fillRect(-84 + i * 29, -88, 18, 22); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-84 + i * 29, -88, 18, 6); ctx.strokeStyle = OUT; ctx.strokeRect(-84 + i * 29, -88, 18, 22); }
  } else if (kind === 'express') {
    ctx.fillStyle = shade(c, -0.25); ctx.fillRect(-26, -92, 52, 60); ctx.strokeStyle = OUT; ctx.strokeRect(-26, -92, 52, 60);
    if (st.open) { ctx.fillStyle = '#100c08'; ctx.fillRect(-24, -90, 48, 56); ctx.fillStyle = '#f2c94c'; ctx.fillRect(-14, -46, 28, 10); }
    ctx.fillStyle = '#efe2c0'; ctx.font = `bold 9px ${SIGN_FONT}`; ctx.textAlign = 'center'; ctx.fillText('U.S. MAIL & GOLD', 0, -64 + (st.open ? -30 : 0));
  } else {
    ctx.fillStyle = '#ffe9a8'; ctx.fillRect(-60, -86, 20, 20); ctx.fillRect(40, -86, 20, 20);
    box(ctx, -24, -126, 48, 26, c);
    ctx.fillStyle = '#ffe9a8'; ctx.fillRect(-16, -120, 12, 12); ctx.fillRect(4, -120, 12, 12);
  }
  ctx.fillStyle = '#1a1a1a'; ctx.fillRect(-98, -34, 196, 6);
  wheel(ctx, -66, -14, 12, rot, '#3a3a3a', '#222'); wheel(ctx, -40, -14, 12, rot, '#3a3a3a', '#222');
  wheel(ctx, 40, -14, 12, rot, '#3a3a3a', '#222'); wheel(ctx, 66, -14, 12, rot, '#3a3a3a', '#222');
}
