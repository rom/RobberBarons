// The 2D renderer: a side-on "theatre" view. The walk band has depth: the
// further back (smaller z) the higher on screen and the smaller the actor.
// Background layers are painted once into off-screen canvases and scrolled
// with parallax.

import { makeCanvas, clamp, rgba, mix } from './util.js';
import { PALETTES } from './art/palette.js';
import { paintSky, paintFar, paintMid, paintBuilding, paintInterior, paintGround, paintTrack } from './art/scenery.js';
import { drawCharacter } from './art/chars.js';
import { poseFor } from './art/pose.js';
import { drawAnimal } from './art/animals.js';
import { drawProp } from './art/props.js';
import { t } from './i18n.js';
import { ZMAX } from './world.js';

export const VH = 540;          // logical view height
export const GROUND_Y = 300;    // screen y of the back edge of the walk band
const DEPTH = 0.95;
const TILE = 1024;

const INTERIORS = ['saloon', 'bank', 'store', 'undertaker'];
const SIGN_KEYS = { saloon: 'sign.saloon', bank: 'sign.bank', store: 'sign.store', undertaker: 'sign.undertaker', sheriff: 'sign.sheriff', hotel: 'sign.hotel', barber: 'sign.barber', smith: 'sign.smith', station: 'sign.station' };

export class Renderer2D {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.settings = settings;
    this.cache = new Map();
    this.k = 1;
    this.key = '';
  }

  resize(w, h, dpr) {
    const q = { low: 0.6, medium: 0.85, high: 1, ultra: 1.25 }[this.settings.quality] || 1;
    const ratio = Math.min(dpr * q, 3);
    this.canvas.width = Math.max(320, Math.round(w * ratio));
    this.canvas.height = Math.max(180, Math.round(h * ratio));
    this.k = this.canvas.height / VH;
    this.viewW = this.canvas.width / this.k;
    this.cache.clear();
  }

  invalidate() { this.cache.clear(); }

  depthScale(z) { return 0.8 + 0.3 * (z / ZMAX); }
  sy(z) { return GROUND_Y + 8 + z * DEPTH; }

  baked(key, w, h, paint) {
    let c = this.cache.get(key);
    if (!c) {
      const k = this.k;
      c = makeCanvas(w * k, h * k);
      const ctx = c.getContext('2d');
      ctx.scale(k, k);
      paint(ctx);
      this.cache.set(key, c);
      if (this.cache.size > 160) this.cache.delete(this.cache.keys().next().value);
    }
    return c;
  }

  render(world, alpha = 1) {
    const ctx = this.ctx;
    const k = this.k;
    world.viewW = this.viewW;
    const L = world.level;
    const pal = PALETTES[L.tod] || PALETTES.day;
    const theme = L.theme;
    const interior = INTERIORS.includes(theme);
    const zoom = world.zoom || 1;
    let shx = 0, shy = 0;
    if (world.shake > 0 && this.settings.shake !== false) {
      const m = world.shake * 7;
      shx = (Math.random() - 0.5) * m; shy = (Math.random() - 0.5) * m;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(k * zoom, 0, 0, k * zoom, shx * k - (zoom - 1) * this.canvas.width * (world.zoomFx ?? 0.5), shy * k - (zoom - 1) * this.canvas.height * (world.zoomFy ?? 0.6));
    const cam = world.camX;
    const vw = this.viewW;
    const seed = L.n * 31 + 7;

    // sky and parallax
    if (!interior) {
      const sky = this.baked(`sky:${L.tod}:${L.n}`, Math.ceil(vw), GROUND_Y + 20, (c) => paintSky(c, Math.ceil(vw), GROUND_Y + 20, pal, seed));
      ctx.drawImage(sky, 0, 0, sky.width / k, sky.height / k);
      const farTheme = theme === 'train' || theme === 'station' ? 'desert' : theme;
      this.parallax(ctx, `far:${farTheme}:${L.tod}:${seed}`, cam * 0.08, 0, GROUND_Y - 200, 200, (c) => paintFar(c, TILE, 200, pal, farTheme, seed));
      this.parallax(ctx, `mid:${farTheme}:${L.tod}:${seed}`, cam * (theme === 'train' && world.trainSpeed ? 0.6 : 0.3) + (world.scroll || 0), 0, GROUND_Y - 120, 130, (c) => paintMid(c, TILE, 130, pal, farTheme, seed + 1));
    }
    // backdrop: buildings or interior walls
    for (const b of world.backdrop) {
      const sx = b.x - cam;
      if (sx + b.w < -20 || sx > vw + 20) continue;
      const label = t(SIGN_KEYS[b.sub] || 'sign.' + b.sub).toUpperCase();
      if (b.kind === 'interior') {
        const img = this.baked(`int:${b.sub}:${b.seed}:${b.w}:${label}`, b.w, GROUND_Y, (c) => paintInterior(c, b.sub, b.w, GROUND_Y, pal, b.seed, label));
        ctx.drawImage(img, sx, 0, b.w, GROUND_Y);
      } else {
        const img = this.baked(`bld:${b.sub}:${b.seed}:${L.tod}:${label}`, b.w + 20, b.h, (c) => { c.translate(10, 0); paintBuilding(c, b.sub, b.w, b.h, pal, label, b.seed); });
        ctx.drawImage(img, sx - 10, GROUND_Y - b.h + 2, b.w + 20, b.h);
      }
    }
    // ground band
    const gtheme = theme === 'fort' ? 'mountains' : theme;
    const ground = this.baked(`ground:${gtheme}:${L.tod}:${seed}`, 512, VH - GROUND_Y, (c) => paintGround(c, 512, VH - GROUND_Y, pal, gtheme, seed));
    const gOff = ((cam % 512) + 512) % 512;
    for (let x = -gOff; x < vw; x += 512) this.tile(ctx, ground, x, GROUND_Y, 512, VH - GROUND_Y);
    if (theme === 'train' || theme === 'station') {
      const tr = this.baked('track', 512, 24, (c) => paintTrack(c, 512, pal));
      const tOff = ((cam % 512) + 512) % 512;
      for (let x = -tOff; x < vw; x += 512) this.tile(ctx, tr, x, GROUND_Y - 16, 512, 24);
    }
    if (theme === 'station') {
      // platform edge
      ctx.fillStyle = '#8a6a4a'; ctx.fillRect(0, GROUND_Y + 8, vw, 10);
      ctx.fillStyle = '#d9c28a'; ctx.fillRect(0, GROUND_Y + 8, vw, 2);
    }
    // depth shading of the band
    const bandG = ctx.createLinearGradient(0, GROUND_Y, 0, VH);
    bandG.addColorStop(0, 'rgba(0,0,0,0.18)'); bandG.addColorStop(0.25, 'rgba(0,0,0,0)'); bandG.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = bandG; ctx.fillRect(0, GROUND_Y, vw, VH - GROUND_Y);

    // back props (train cars) before actors
    for (const pr of world.props) if (pr.back) this.drawPropAt(ctx, pr, cam, world);

    // sortable list: actors, props in the band, pickups, throws
    const list = [];
    for (const a of world.actors) list.push({ z: a.z, a });
    for (const pr of world.props) if (!pr.back && !pr.front && !pr.gone) list.push({ z: pr.z, pr });
    for (const p of world.pickups) list.push({ z: p.z, pk: p });
    for (const th of world.throws) if (th.t >= 0) list.push({ z: th.z, th });
    list.sort((a, b) => a.z - b.z);
    // throw landing markers and shadows first
    for (const th of world.throws) {
      if (th.t < 0 || (th.kind !== 'cannonball' && th.kind !== 'dynamite' && th.kind !== 'moneybomb' && th.kind !== 'basket')) continue;
      const tx = (th.kind === 'cannonball' ? th.tx : th.x) - cam, tz = th.kind === 'cannonball' ? th.tz : th.z;
      const s = this.depthScale(tz);
      ctx.strokeStyle = th.team === 'bad' ? 'rgba(255,60,40,0.7)' : 'rgba(255,220,80,0.5)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(tx, this.sy(tz), 34 * s, 9 * s, 0, 0, Math.PI * 2); ctx.stroke();
    }
    for (const it of list) {
      if (it.a) this.drawActor(ctx, it.a, cam, world);
      else if (it.pr) this.drawPropAt(ctx, it.pr, cam, world);
      else if (it.pk) this.drawPickup(ctx, it.pk, cam, world);
      else if (it.th) this.drawThrow(ctx, it.th, cam);
    }
    // shots
    for (const s of world.shots) {
      const x = s.x - cam, y = this.sy(s.z) - s.y * this.depthScale(s.z);
      const len = s.kind === 'ball' ? 10 : 26;
      const g = ctx.createLinearGradient(x, y, x - Math.sign(s.vx) * len, y);
      g.addColorStop(0, s.team === 'good' ? 'rgba(255,250,200,1)' : 'rgba(255,190,120,1)'); g.addColorStop(1, 'rgba(255,200,80,0)');
      ctx.strokeStyle = g; ctx.lineWidth = s.kind === 'ball' ? 4 : 2.4;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.sign(s.vx) * len, y); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, s.kind === 'ball' ? 2.6 : 1.4, 0, Math.PI * 2); ctx.fill();
    }
    this.drawFx(ctx, world, cam);
    // foreground props (parallax faster, slightly blurred look)
    for (const pr of world.props) {
      if (!pr.front) continue;
      const x = pr.x - cam * 1.12 + cam * 0;
      const sx = pr.x - cam - (cam * 0.12) % 4000;
      if (sx < -150 || sx > vw + 150) continue;
      ctx.globalAlpha = 0.95;
      drawProp(ctx, pr.kind, pr, sx, VH - 8, 1.35, 1);
      ctx.globalAlpha = 1;
      void x;
    }
    // lighting
    if (pal.tint) { ctx.fillStyle = pal.tint; ctx.fillRect(0, 0, vw, VH); }
    if (pal.moon) this.nightLights(ctx, world, cam);
    const vg = ctx.createRadialGradient(vw / 2, VH * 0.55, VH * 0.35, vw / 2, VH * 0.55, vw * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(0,0,0,${pal.moon ? 0.55 : 0.3})`);
    ctx.fillStyle = vg; ctx.fillRect(0, 0, vw, VH);
    this.drawTexts(ctx, world, cam);
    if (world.goArrow > 0 && !world.lock && world.state === 'play') this.goArrow(ctx, world);
    if (world.state === 'duel') this.drawDuel(ctx, world);
    if (world.letterbox) this.letterbox(ctx, world.letterbox);
  }

  /** Draw a repeating tile without hairline seams: skip the source's soft
   *  edge pixels and overlap the next tile by a device pixel. */
  tile(ctx, img, x, y, w, h) {
    const e = 1, ov = 1.5 / this.k;
    ctx.drawImage(img, e, 0, img.width - 2 * e, img.height, x - ov / 2, y, w + ov, h);
  }

  parallax(ctx, key, off, y0, y, h, paint) {
    const img = this.baked(key, TILE, h, paint);
    const o = ((off % TILE) + TILE) % TILE;
    for (let x = -o; x < this.viewW; x += TILE) this.tile(ctx, img, x, y, TILE, h);
  }

  drawActor(ctx, a, cam, world) {
    const x = a.x - cam;
    if (x < -200 || x > this.viewW + 200) return;
    const s = this.depthScale(a.z) * (a.scale || 1);
    const y = this.sy(a.z);
    const alpha = a.dead && a.kind !== 'player' && a.kind !== 'gang' ? clamp(1 - (a.deadT - 1.4) / 0.8, 0, 1) : (a.invul > 0 && a.kind === 'player' && Math.floor(world.time * 20) % 2 ? 0.5 : 1);
    if (a.animal) {
      const st = { anim: a.anim === 'ko' ? 'dead' : a.anim, t: a.animT, speed: Math.abs(a.vx || 0) / 100 };
      drawAnimal(ctx, a.look, st, { x, y, scale: s * 0.95, facing: a.facing, flash: a.flash, alpha, lift: a.y });
      if (a.led) {
        const p = world.player;
        ctx.strokeStyle = '#c9a26b'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(x + a.facing * 40 * s, y - 60 * s); ctx.quadraticCurveTo((x + p.x - cam) / 2, y - 20, p.x - cam, this.sy(p.z) - 60 * this.depthScale(p.z)); ctx.stroke();
      }
    } else {
      const pose = poseFor({ anim: a.anim, t: a.animT, seed: a.seed, weapon: a.weapon, aim: 0, vy: a.vy, hatFly: a.hp < a.maxHp * 0.3 });
      pose.anim = a.anim;
      const draw = (c) => drawCharacter(c, a.look, pose, { x: 0, y: 0, scale: 1, facing: 1, flash: a.flash, muzzle: a.muzzle, time: world.time, shadow: false, dizzy: a.dead || a.stun > 0 || a.lassoed > 0 });
      if (a.mounted && a.horseLook) {
        drawAnimal(ctx, a.horseLook, { anim: a.moving || a.state === 'charge' ? 'run' : 'idle', t: a.animT, speed: 1.2 }, {
          x, y, scale: s * 0.9, facing: a.facing, flash: a.flash, rider: (c) => { c.save(); c.scale(0.95, 0.95); const rp = poseFor({ anim: a.anim === 'shoot' ? 'shoot' : 'ride', t: a.animT, seed: a.seed, weapon: a.weapon }); if (a.anim === 'shoot') { rp.legF = [1.2, -1.5]; rp.legB = [1.0, -1.5]; } drawCharacter(c, a.look, rp, { x: 0, y: 47, scale: 1, facing: 1, flash: a.flash, muzzle: a.muzzle, time: world.time, shadow: false }); c.restore(); },
        });
      } else {
        drawCharacter(ctx, a.look, pose, { x, y, scale: s, facing: a.facing, flash: a.flash, alpha, muzzle: a.muzzle, lift: a.y / s, time: world.time, dizzy: a.dead || a.stun > 0 || a.lassoed > 0 });
      }
      void draw;
      if (a.lassoed > 0) {
        ctx.strokeStyle = '#c9a26b'; ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(x, y - (40 + i * 10) * s, 16 * s, 4 * s, 0, 0, Math.PI * 2); ctx.stroke(); }
      }
    }
    // health bars for enemies that took damage
    if ((a.team === 'bad' && a.kind !== 'boss' && a.hp < a.maxHp && !a.dead) || (a.kind === 'gang' && !a.dead)) {
      const w = 34 * s, top = y - (a.animal ? 80 : 118) * s;
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(x - w / 2 - 1, top - 1, w + 2, 5);
      ctx.fillStyle = a.team === 'good' ? '#5fd35f' : '#ff4d3a'; ctx.fillRect(x - w / 2, top, w * clamp(a.hp / a.maxHp, 0, 1), 3);
    }
    if (a.kind === 'rival' && !a.dead) {
      ctx.font = `bold ${11}px sans-serif`; ctx.textAlign = 'center'; ctx.fillStyle = '#ffd34d';
      ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.strokeText(a.name, x, y - 128 * s); ctx.fillText(a.name, x, y - 128 * s);
    }
    if (a.kind === 'player' && world.state === 'play' && a.interacting) {
      const pr = a.interacting;
      const w = 60;
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x - w / 2, y - 140 * s, w, 8);
      ctx.fillStyle = '#ffd34d'; ctx.fillRect(x - w / 2 + 1, y - 140 * s + 1, (w - 2) * clamp(pr.progress, 0, 1), 6);
    }
  }

  drawPropAt(ctx, pr, cam, world) {
    if (pr.gone) return;
    const x = pr.x - cam;
    if (x < -260 || x > this.viewW + 260) return;
    const s = pr.back ? 1.05 : this.depthScale(pr.z);
    const y = pr.back ? GROUND_Y + 4 : this.sy(pr.z);
    const st = { t: pr.t, open: pr.open, cracking: pr.cracking, speed: pr.speed || (world.trainSpeed || 0), label: pr.label, recoil: pr.recoil, flower: pr.flower, robbed: pr.done, color: pr.color };
    if (pr.kind === 'stagecoach') {
      // two horses pull the coach
      const running = (pr.speed || 0) > 20;
      for (let i = 0; i < 2; i++) drawAnimal(ctx, { kind: 'horse', coat: i ? '#5a3a24' : '#8a4b23', mane: '#24150c', saddle: null, socks: '#f2ece0', blaze: !i }, { anim: running ? 'run' : 'idle', t: pr.t + i * 0.2, speed: 1.3 }, { x: x + (110 + i * 16) * s, y: y - i * 4, scale: s * 0.85, facing: 1, noSaddle: true });
    }
    drawProp(ctx, pr.kind, st, x, y, s, pr.facing || 1, pr.flash || 0);
    if (pr.flash) pr.flash = Math.max(0, pr.flash - 0.1);
    // hint sparkle on objective props
    if (!pr.done && (pr.interact > 0 || pr.dynamite)) {
      const tt = world.time * 3;
      ctx.fillStyle = `rgba(255,230,120,${0.4 + Math.sin(tt) * 0.3})`;
      ctx.beginPath(); ctx.moveTo(x, y - 90 * s - Math.sin(tt) * 4); ctx.lineTo(x + 7, y - 104 * s - Math.sin(tt) * 4); ctx.lineTo(x - 7, y - 104 * s - Math.sin(tt) * 4); ctx.closePath(); ctx.fill();
    }
    if (pr.enemy && !pr.done && pr.hp < pr.maxHp) {
      const w = 40 * s;
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(x - w / 2, y - 60 * s, w, 4);
      ctx.fillStyle = '#ff4d3a'; ctx.fillRect(x - w / 2, y - 60 * s, w * clamp(pr.hp / pr.maxHp, 0, 1), 4);
    }
  }

  drawPickup(ctx, k, cam, world) {
    const x = k.x - cam, s = this.depthScale(k.z), y = this.sy(k.z);
    const bob = k.y > 0 ? 0 : Math.sin(world.time * 5 + k.x) * 2;
    const yy = y - k.y * s - 4 + bob;
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(x, y, 9 * s, 3 * s, 0, 0, Math.PI * 2); ctx.fill();
    switch (k.kind) {
      case 'cash': {
        ctx.save(); ctx.translate(x, yy); ctx.scale(Math.cos(world.time * 6 + k.x), 1);
        ctx.fillStyle = '#f2c94c'; ctx.beginPath(); ctx.arc(0, -6 * s, 6 * s, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#a8801e'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#a8801e'; ctx.font = `bold ${8 * s}px serif`; ctx.textAlign = 'center'; ctx.fillText('$', 0, -3 * s);
        ctx.restore();
        break;
      }
      case 'bag': drawProp(ctx, 'moneybag', { t: world.time }, x, yy, s * 0.9); break;
      case 'gold': drawProp(ctx, 'gold', { t: world.time }, x, yy, s * 0.8); break;
      case 'beans': {
        ctx.fillStyle = '#b8c0c8'; ctx.fillRect(x - 6 * s, yy - 16 * s, 12 * s, 15 * s);
        ctx.fillStyle = '#c0392b'; ctx.fillRect(x - 6 * s, yy - 12 * s, 12 * s, 7 * s);
        ctx.fillStyle = '#fff'; ctx.font = `bold ${5 * s}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('BEANS', x, yy - 7 * s);
        break;
      }
      case 'dynamite': drawProp(ctx, 'dynamite', { t: 0 }, x, yy - 6, s); break;
    }
  }

  drawThrow(ctx, th, cam) {
    const s = this.depthScale(th.z);
    const x = th.x - cam, y = this.sy(th.z);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(x, y, 8 * s, 3 * s, 0, 0, Math.PI * 2); ctx.fill();
    const kind = th.kind === 'moneybomb' ? 'moneybag' : th.kind === 'basket' ? 'crate' : th.kind;
    drawProp(ctx, kind, { t: th.t }, x, y - th.y * s, s * (th.kind === 'basket' ? 0.6 : 1));
    if (th.kind === 'dynamite' || th.kind === 'moneybomb') {
      ctx.fillStyle = `rgba(255,220,90,${0.6 + Math.random() * 0.4})`;
      ctx.beginPath(); ctx.arc(x + 6, y - th.y * s - 8, 2 + Math.random() * 2, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawFx(ctx, world, cam) {
    for (const f of world.fx) {
      const s = this.depthScale(f.z);
      const x = f.x - cam, y = this.sy(f.z) - f.y * s;
      const k = f.t / f.life;
      switch (f.kind) {
        case 'smoke': case 'dust': {
          const r = f.size * (1 + k * 2) * s;
          ctx.fillStyle = f.kind === 'dust' ? `rgba(200,170,120,${0.45 * (1 - k)})` : `rgba(230,230,230,${0.5 * (1 - k)})`;
          ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
          break;
        }
        case 'spark': case 'star': {
          ctx.fillStyle = f.color || '#fff6a0';
          ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4 + f.t * 8, r = i % 2 ? f.size * 0.4 : f.size; ctx.lineTo(x + Math.cos(a) * r * s, y + Math.sin(a) * r * s); } ctx.closePath(); ctx.fill();
          break;
        }
        case 'debris': case 'glass': {
          ctx.fillStyle = f.color || '#7a5a3a';
          ctx.save(); ctx.translate(x, y); ctx.rotate(f.t * 12); ctx.fillRect(-f.size * s / 2, -f.size * s / 2, f.size * s, f.size * s * 0.6); ctx.restore();
          break;
        }
        case 'hat': drawProp(ctx, 'hat', { t: f.t, color: f.color }, x, y, s); break;
        case 'boom': {
          const r = f.size * s * (0.4 + k * 0.8);
          const g = ctx.createRadialGradient(x, y - 20, 0, x, y - 20, r);
          g.addColorStop(0, `rgba(255,255,220,${1 - k})`); g.addColorStop(0.35, `rgba(255,200,60,${0.9 * (1 - k)})`);
          g.addColorStop(0.7, `rgba(255,90,20,${0.7 * (1 - k)})`); g.addColorStop(1, 'rgba(120,40,10,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y - 20, r, 0, Math.PI * 2); ctx.fill();
          if (k < 0.6) {
            ctx.save(); ctx.translate(x, y - 60 * s); ctx.rotate(-0.12); ctx.scale(1 + k, 1 + k);
            ctx.font = `900 ${26 * s}px Impact, 'Arial Black', sans-serif`; ctx.textAlign = 'center';
            ctx.lineWidth = 5; ctx.strokeStyle = '#3a1406'; ctx.strokeText(t('fx.boom'), 0, 0);
            ctx.fillStyle = '#ffd34d'; ctx.fillText(t('fx.boom'), 0, 0);
            ctx.restore();
          }
          break;
        }
      }
    }
  }

  drawTexts(ctx, world, cam) {
    for (const tx of world.texts) {
      const s = this.depthScale(tx.z);
      const k = tx.t / tx.life;
      const x = tx.x - cam;
      const y = this.sy(tx.z) - tx.y * s - (tx.bubble ? 0 : k * 30);
      const str = tx.raw ? tx.key : (tx.str || (tx.str = t(tx.key)));
      ctx.globalAlpha = k > 0.8 ? (1 - k) / 0.2 : 1;
      if (tx.bubble) {
        ctx.font = `bold ${12}px 'Trebuchet MS', sans-serif`;
        const w = ctx.measureText(str).width + 14;
        ctx.fillStyle = '#fffdf3'; ctx.strokeStyle = '#1d130c'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.roundRect(x - w / 2, y - 22, w, 20, 8); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x - 4, y - 2.5); ctx.lineTo(x + 2, y + 6); ctx.lineTo(x + 5, y - 2.5); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fffdf3'; ctx.fillRect(x - 3, y - 4, 7, 3);
        ctx.fillStyle = '#1d130c'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(str, x, y - 11.5);
        ctx.textBaseline = 'alphabetic';
      } else {
        const size = 14 * tx.size * (k < 0.15 ? 0.6 + k * 2.7 : 1);
        ctx.font = `900 ${size}px Impact, 'Arial Black', sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 3.5; ctx.strokeStyle = '#1d130c'; ctx.strokeText(str, x, y);
        ctx.fillStyle = tx.color || '#fff'; ctx.fillText(str, x, y);
      }
      ctx.globalAlpha = 1;
    }
  }

  nightLights(ctx, world, cam) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of world.backdrop) {
      const sx = b.x - cam;
      if (sx + b.w < 0 || sx > this.viewW) continue;
      for (const lx of [sx + 6, sx + b.w - 6]) {
        const g = ctx.createRadialGradient(lx, GROUND_Y - 40, 0, lx, GROUND_Y - 40, 120);
        g.addColorStop(0, 'rgba(255,170,60,0.22)'); g.addColorStop(1, 'rgba(255,170,60,0)');
        ctx.fillStyle = g; ctx.fillRect(lx - 120, GROUND_Y - 160, 240, 260);
      }
    }
    for (const a of world.actors) {
      if (a.muzzle > 0.2) {
        const x = a.x - cam + a.facing * 30, y = this.sy(a.z) - 55;
        const g = ctx.createRadialGradient(x, y, 0, x, y, 90);
        g.addColorStop(0, `rgba(255,200,90,${0.5 * a.muzzle})`); g.addColorStop(1, 'rgba(255,200,90,0)');
        ctx.fillStyle = g; ctx.fillRect(x - 90, y - 90, 180, 180);
      }
    }
    for (const f of world.fx) {
      if (f.kind !== 'boom') continue;
      const x = f.x - cam, y = this.sy(f.z) - 20;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 260);
      g.addColorStop(0, `rgba(255,160,60,${0.6 * (1 - f.t / f.life)})`); g.addColorStop(1, 'rgba(255,160,60,0)');
      ctx.fillStyle = g; ctx.fillRect(x - 260, y - 260, 520, 520);
    }
    ctx.restore();
  }

  goArrow(ctx, world) {
    const x = this.viewW - 90, y = 150;
    const b = Math.sin(world.time * 8) * 8;
    ctx.save(); ctx.translate(x + b, y);
    ctx.font = "900 34px Impact, 'Arial Black', sans-serif"; ctx.textAlign = 'center';
    ctx.lineWidth = 6; ctx.strokeStyle = '#1d130c'; ctx.strokeText(t('hud.go'), 0, 0);
    ctx.fillStyle = '#ffd34d'; ctx.fillText(t('hud.go'), 0, 0);
    ctx.beginPath(); ctx.moveTo(-26, 14); ctx.lineTo(20, 14); ctx.lineTo(20, 6); ctx.lineTo(40, 22); ctx.lineTo(20, 38); ctx.lineTo(20, 30); ctx.lineTo(-26, 30); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  letterbox(ctx, amt) {
    const h = 60 * amt;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, this.viewW, h); ctx.fillRect(0, VH - h, this.viewW, h);
  }

  drawDuel(ctx, world) {
    const d = world.duel;
    this.letterbox(ctx, Math.min(1, d.t * 2));
    const vw = this.viewW;
    let key = null, col = '#ffffff', size = 48;
    if (d.phase === 'ready') key = 'duel.ready';
    else if (d.phase === 'steady') key = 'duel.steady';
    else if (d.phase === 'draw') { key = 'duel.draw'; col = '#ff4d3a'; size = 92; }
    else if (d.result === 'early') { key = 'duel.early'; col = '#ff8a5a'; }
    else if (d.result === 'win') { key = 'duel.win'; col = '#ffd34d'; }
    else if (d.result === 'slow') { key = 'duel.slow'; col = '#ff8a5a'; }
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = `900 18px 'Trebuchet MS', sans-serif`;
    ctx.fillStyle = '#efe2c0';
    ctx.fillText(t('duel.title', { name: d.opp.name || '' }), vw / 2, 40);
    if (key) {
      const pulse = d.phase === 'draw' ? 1 + Math.sin(d.t * 30) * 0.05 : 1;
      ctx.translate(vw / 2, 160); ctx.scale(pulse, pulse);
      ctx.font = `900 ${size}px Impact, 'Arial Black', sans-serif`;
      ctx.lineWidth = 8; ctx.strokeStyle = '#1d130c'; ctx.strokeText(t(key), 0, 0);
      ctx.fillStyle = col; ctx.fillText(t(key), 0, 0);
      if (d.phase === 'done' && d.reaction > 0) {
        ctx.font = "bold 20px 'Trebuchet MS', sans-serif"; ctx.fillStyle = '#ffffff';
        ctx.fillText(t('duel.time', { ms: Math.round(d.reaction * 1000) }), 0, 36);
      }
    }
    ctx.restore();
    if (d.phase !== 'done') {
      ctx.font = "bold 14px 'Trebuchet MS', sans-serif"; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillText(t('duel.hint'), vw / 2, VH - 24);
    }
    void mix; void rgba;
  }
}
