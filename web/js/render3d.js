// The 3D renderer (Three.js). It shows the very same simulation as the 2D
// view: characters are toon-shaded rigs whose joints follow the pose code
// in art/pose.js, buildings use the painted facades as textures, and the
// camera hangs behind and above the gang.

import * as THREE from '../vendor/three.module.min.js';
import { makeCanvas } from './util.js';
import { PALETTES } from './art/palette.js';
import { paintSky, paintFar, paintBuilding, paintInterior, paintGround } from './art/scenery.js';
import { poseFor } from './art/pose.js';
import { drawProp } from './art/props.js';
import { t } from './i18n.js';
import { ZMAX } from './world.js';

const INTERIORS = ['saloon', 'bank', 'store', 'undertaker'];
const SIGN_KEYS = { saloon: 'sign.saloon', bank: 'sign.bank', store: 'sign.store', undertaker: 'sign.undertaker', sheriff: 'sign.sheriff', hotel: 'sign.hotel', barber: 'sign.barber', smith: 'sign.smith', station: 'sign.station' };
const S = Math.sin;

let gradientMap = null;
function toonGrad() {
  if (gradientMap) return gradientMap;
  const data = new Uint8Array([70, 70, 70, 255, 150, 150, 150, 255, 230, 230, 230, 255, 255, 255, 255, 255]);
  gradientMap = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  gradientMap.minFilter = gradientMap.magFilter = THREE.NearestFilter;
  gradientMap.needsUpdate = true;
  return gradientMap;
}

const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  let m = matCache.get(key);
  if (!m) {
    m = opts.basic ? new THREE.MeshBasicMaterial({ color, transparent: !!opts.transparent, opacity: opts.opacity ?? 1 })
      : new THREE.MeshToonMaterial({ color, gradientMap: toonGrad(), emissive: opts.emissive || 0x000000 });
    matCache.set(key, m);
  }
  return m;
}

const G = {
  sphere: new THREE.SphereGeometry(1, 18, 14),
  hemi: new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2),
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 18),
  cone: new THREE.ConeGeometry(1, 1, 18),
  cone3: new THREE.ConeGeometry(1, 1, 3),
  cap: new THREE.CapsuleGeometry(1, 1, 6, 12),
  torus: new THREE.TorusGeometry(1, 0.08, 6, 24),
  ico: new THREE.IcosahedronGeometry(1, 0),
  dodec: new THREE.DodecahedronGeometry(1, 0),
};

function mesh(geo, color, sx = 1, sy = 1, sz = 1, opts) {
  const m = new THREE.Mesh(G[geo], mat(color, opts));
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  return m;
}

// limb: a group pivoting at its top, with a capsule hanging down
function limbGroup(color, len, r0, r1) {
  const g = new THREE.Group();
  const c = mesh('cap', color, (r0 + r1) / 2, len / 2 / 1.5, (r0 + r1) / 2);
  c.position.y = -len / 2;
  g.add(c);
  g.userData.len = len;
  return g;
}

function buildHat(L, R) {
  const g = new THREE.Group();
  const c = L.hatColor, band = L.hatBand;
  const add = (m) => { g.add(m); return m; };
  switch (L.hat) {
    case 'stetson': case 'sheriff': {
      add(mesh('cyl', c, R * 1.65, R * 0.08, R * 1.45)).position.y = 0;
      const cr = add(mesh('cyl', c, R * 0.85, R * 0.75, R * 0.8)); cr.position.y = R * 0.38;
      add(mesh('cyl', band, R * 0.87, R * 0.18, R * 0.82)).position.y = R * 0.1;
      const dent = add(mesh('box', c, R * 0.3, R * 0.1, R * 1.4)); dent.position.y = R * 0.76;
      if (L.hat === 'sheriff') { const st = add(mesh('cone3', '#f2cf5a', R * 0.2, R * 0.05, R * 0.2)); st.position.set(R * 0.86, R * 0.4, 0); st.rotation.z = Math.PI / 2; }
      break;
    }
    case 'sombrero': {
      add(mesh('cyl', c, R * 2.6, R * 0.08, R * 2.6));
      add(mesh('cone', c, R * 0.85, R * 1.6, R * 0.85)).position.y = R * 0.8;
      add(mesh('torus', band, R * 2.55, R * 2.55, R * 2)).rotation.x = Math.PI / 2;
      break;
    }
    case 'bowler': case 'derby': {
      add(mesh('cyl', c, R * 1.15, R * 0.06, R * 1.15));
      add(mesh('hemi', c, R * 0.86, R * 0.9, R * 0.86));
      add(mesh('cyl', band, R * 0.88, R * 0.15, R * 0.88)).position.y = R * 0.08;
      break;
    }
    case 'tophat': {
      add(mesh('cyl', c, R * 1.2, R * 0.06, R * 1.2));
      add(mesh('cyl', c, R * 0.8, R * 1.9, R * 0.8)).position.y = R * 0.95;
      add(mesh('cyl', band, R * 0.82, R * 0.3, R * 0.82)).position.y = R * 0.2;
      break;
    }
    case 'tricorne': case 'bicorne': {
      const m = add(mesh('cone3', c, R * (L.hat === 'bicorne' ? 1.6 : 1.3), R * 0.9, R * 1.2)); m.position.y = R * 0.35; m.rotation.y = Math.PI / 6;
      add(mesh('cyl', '#e9c55a', R * 0.25, R * 0.05, R * 0.25)).position.set(R * 0.4, R * 0.5, R * 0.6);
      if (L.plume) { const p = add(mesh('sphere', L.plume, R * 0.25, R * 0.8, R * 0.25)); p.position.set(-R * 0.2, R * 1.1, 0); p.rotation.z = 0.6; }
      break;
    }
    case 'kepi': case 'cap': {
      add(mesh('cyl', c, R * 0.85, R * 0.75, R * 0.85)).position.y = R * 0.35;
      const v = add(mesh('box', '#1a1a1a', R * 0.7, R * 0.06, R * 1.0)); v.position.set(R * 0.8, 0.05, 0);
      add(mesh('cyl', band, R * 0.87, R * 0.15, R * 0.87)).position.y = R * 0.1;
      break;
    }
    case 'miner': {
      add(mesh('cyl', c, R * 1.1, R * 0.06, R * 1.1));
      add(mesh('hemi', c, R * 0.9, R * 0.9, R * 0.9));
      add(mesh('sphere', '#fff6c0', R * 0.2, R * 0.2, R * 0.2, { emissive: 0xffe08a })).position.set(R * 0.88, R * 0.45, 0);
      break;
    }
    case 'bonnet': { const b = add(mesh('hemi', c, R * 1.1, R * 1.1, R * 1.1)); b.rotation.z = 0.5; b.position.x = -R * 0.2; break; }
    case 'coonskin': { add(mesh('hemi', c, R * 0.95, R * 0.8, R * 0.95)); const tl = add(mesh('cap', c, R * 0.22, R * 0.8, R * 0.22)); tl.position.set(-R * 1.1, -R * 0.6, 0); tl.rotation.z = -0.5; break; }
    case 'headband': add(mesh('cyl', c, R * 1.02, R * 0.25, R * 1.02)).position.y = -R * 0.3; break;
    case 'crown': {
      const cr = add(mesh('cyl', '#f4c93b', R * 0.8, R * 0.6, R * 0.8, { emissive: 0x332200 })); cr.position.y = R * 0.3;
      for (let i = 0; i < 5; i++) { const sp = add(mesh('cone', '#f4c93b', R * 0.16, R * 0.5, R * 0.16)); const a = (i / 5) * Math.PI * 2; sp.position.set(Math.cos(a) * R * 0.72, R * 0.8, Math.sin(a) * R * 0.72); }
      break;
    }
    default: break;
  }
  return g;
}

function buildWeapon(type) {
  const g = new THREE.Group();
  const metal = '#9aa3ad', wood = '#7a4a24';
  const add = (m, x, y, z = 0) => { m.position.set(x, y, z); g.add(m); return m; };
  switch (type) {
    case 'revolver': case 'dual': case 'gold':
      add(mesh('box', type === 'gold' ? '#e2b64a' : metal, 12, 2.4, 2), 8, -2.6);
      add(mesh('cyl', type === 'gold' ? '#f0c75a' : '#6c737b', 2.4, 4, 2.4), 3.5, -2.6).rotation.z = Math.PI / 2;
      add(mesh('box', type === 'gold' ? '#f3e2b3' : wood, 3, 7, 2.2), 0, 1.5).rotation.z = -0.3;
      break;
    case 'shotgun': case 'rifle': case 'musket': {
      const L = type === 'musket' ? 34 : 27;
      add(mesh('box', metal, L, 2.2, 2), L / 2 + 2, -2);
      add(mesh('box', wood, 16, 4, 2.4), -6, 1).rotation.z = -0.15;
      if (type === 'musket') add(mesh('cone', '#dfe6ee', 0.8, 10, 0.8), L + 7, -2).rotation.z = -Math.PI / 2;
      break;
    }
    case 'pickaxe': add(mesh('cyl', '#a0703f', 1.2, 26, 1.2), 7, 0).rotation.z = Math.PI / 2; add(mesh('box', metal, 2.5, 22, 2), 19, 0); break;
    case 'shovel': add(mesh('cyl', '#a0703f', 1.2, 26, 1.2), 7, 0).rotation.z = Math.PI / 2; add(mesh('box', metal, 12, 9, 1), 24, 0); break;
    case 'broom': add(mesh('cyl', '#a0703f', 1.2, 30, 1.2), 9, 0).rotation.z = Math.PI / 2; add(mesh('cone', '#d9b862', 5, 14, 3), 28, 0).rotation.z = Math.PI / 2; break;
    case 'cane': add(mesh('cyl', '#1d1a22', 1.2, 22, 1.2), 5, 0).rotation.z = Math.PI / 2; break;
    case 'sabre': add(mesh('box', '#e6edf3', 28, 1.6, 0.6), 15, 0); add(mesh('box', '#d8ad49', 2, 6, 2), 1, 0); break;
    case 'bottle': add(mesh('cyl', '#2f7a3a', 3, 12, 3), 6, 0).rotation.z = Math.PI / 2; break;
    case 'measure': add(mesh('box', '#e6c13a', 7, 7, 3), 1, 0); add(mesh('box', '#f7efc9', 14, 2, 0.4), 12, 0); break;
    default: break;
  }
  return g;
}

class HumanRig {
  constructor(L) {
    this.L = L;
    const root = new THREE.Group();
    this.root = root;
    const H = L.height, W = L.girth;
    this.H = H;
    const thigh = 21 * H, shin = 20 * H, upper = 16 * H, fore = 15 * H, T = 29 * H, R = 12.5 * L.headSize;
    this.hipY = 5 + shin + thigh;
    this.body = new THREE.Group(); root.add(this.body);
    this.hips = new THREE.Group(); this.hips.position.y = this.hipY; this.body.add(this.hips);
    const torsoC = L.vest || L.coat || L.shirt;
    // torso
    this.spine = new THREE.Group(); this.hips.add(this.spine);
    const torso = mesh('cap', torsoC, 10 * W, T * 0.35, 8 * W); torso.position.y = T * 0.5; this.spine.add(torso);
    if (L.belly > 0) { const b = mesh('sphere', torsoC, 8 * W + L.belly * 6, 10 + L.belly * 4, 8 * W + L.belly * 4); b.position.set(3 + L.belly * 4, T * 0.3, 0); this.spine.add(b); }
    if (L.vest || L.coat) { const sh = mesh('box', L.shirt, 3, T * 0.5, 6); sh.position.set(9 * W, T * 0.62, 0); this.spine.add(sh); }
    if (L.military) { const cb = mesh('box', '#f5f1e6', 2.5, T * 1.1, 18 * W); cb.position.set(0, T * 0.5, 0); cb.rotation.x = 0.7; this.spine.add(cb); }
    if (L.apron) { const ap = mesh('box', L.apron, 2, T * 1.2, 14 * W); ap.position.set(9 * W + L.belly * 6, T * 0.15, 0); this.spine.add(ap); }
    if (L.poncho) { const po = mesh('cone', L.poncho, 15 * W, T * 0.8, 13 * W); po.position.y = T * 0.62; this.spine.add(po); }
    if (L.badge) { const bd = mesh('cone3', '#f2cf5a', 3, 1, 3); bd.position.set(9 * W + L.belly * 5, T * 0.65, 4); bd.rotation.x = Math.PI / 2; this.spine.add(bd); }
    // belt
    const belt = mesh('cyl', L.belt, 10.3 * W + L.belly * 2, 4, 8.6 * W); belt.position.y = 2; this.hips.add(belt);
    const buckle = mesh('box', L.buckle, 1.5, 4.5, 4); buckle.position.set(10.5 * W + L.belly * 2, 2, 0); this.hips.add(buckle);
    if (L.holster) { const hs = mesh('box', '#6a3c1d', 4, 12, 3); hs.position.set(0, -5, 9 * W); this.hips.add(hs); }
    // coat tail
    if (L.coat && L.coatLen > 0.3) { this.tail = new THREE.Group(); this.tail.position.set(-6 * W, 0, 0); const ct = mesh('box', L.coat, 3, 30 * L.coatLen * H, 17 * W); ct.position.y = -15 * L.coatLen * H; this.tail.add(ct); this.hips.add(this.tail); }
    if (L.skirt) { const sk = mesh('cone', L.skirt, 15, 32 * H, 13); sk.position.y = -10 * H; this.hips.add(sk); }
    // neck + head
    this.neck = new THREE.Group(); this.neck.position.y = T; this.spine.add(this.neck);
    const nk = mesh('cyl', L.skin, 4.5, 6, 4.5); nk.position.y = 2; this.neck.add(nk);
    if (L.bandana || L.scarf) { const bn = mesh('cone', L.scarf || L.bandana, 7, 8, 7); bn.position.set(2, 0, 0); bn.rotation.z = Math.PI; this.neck.add(bn); }
    this.head = new THREE.Group(); this.head.position.y = 4 + R; this.neck.add(this.head);
    const skull = mesh('sphere', L.skin, R, R * 1.05, R * 0.95); this.head.add(skull);
    const jaw = mesh('sphere', L.skin, R * 0.75, R * 0.55, R * 0.8); jaw.position.set(R * 0.3, -R * 0.5, 0); this.head.add(jaw);
    const nose = mesh('sphere', '#e8a07a', R * 0.3 * L.nose, R * 0.26 * L.nose, R * 0.26 * L.nose); nose.position.set(R * 1.0, -R * 0.1, 0); this.head.add(nose);
    for (const zz of [-1, 1]) {
      const ew = mesh('sphere', '#fffdf5', R * 0.18, R * 0.24, R * 0.18); ew.position.set(R * 0.82, R * 0.12, zz * R * 0.38); this.head.add(ew);
      const pu = mesh('sphere', '#1a120c', R * 0.09, R * 0.12, R * 0.09); pu.position.set(R * 0.97, R * 0.12, zz * R * 0.38); this.head.add(pu);
      const br = mesh('box', L.facialColor || L.hair, R * 0.12, R * 0.1, R * 0.36); br.position.set(R * 0.88, R * 0.42, zz * R * 0.38); this.head.add(br);
      const ear = mesh('sphere', L.skin, R * 0.12, R * 0.26, R * 0.2); ear.position.set(-R * 0.1, 0, zz * R * 0.95); this.head.add(ear);
      if (zz > 0) this.browR = br; else this.browL = br;
      if (L.eyepatch && zz > 0) { const pt = mesh('sphere', '#111', R * 0.25, R * 0.25, R * 0.12); pt.position.set(R * 0.88, R * 0.12, R * 0.4); this.head.add(pt); }
    }
    if (L.hairStyle !== 'bald' && L.hairStyle !== 'none') { const hr = mesh('sphere', L.hair, R * 1.04, R * 0.9, R * 1.0); hr.position.set(-R * 0.18, R * 0.25, 0); this.head.add(hr); }
    if (L.hairStyle === 'long' || L.hairStyle === 'ponytail' || L.hairStyle === 'braid') { const pt = mesh('cap', L.hair, R * 0.3, R * 1.1, R * 0.3); pt.position.set(-R * 1.0, -R * 0.6, 0); pt.rotation.z = -0.4; this.head.add(pt); }
    if (['mustache', 'handlebar', 'walrus', 'beard', 'bigbeard'].includes(L.facial)) { const mu = mesh('cap', L.facialColor || L.hair, R * 0.16, R * 0.5, R * 0.16); mu.position.set(R * 0.95, -R * 0.38, 0); mu.rotation.x = Math.PI / 2; this.head.add(mu); }
    if (L.facial === 'beard' || L.facial === 'bigbeard') { const bd = mesh('sphere', L.facialColor || L.hair, R * 0.7, R * (L.facial === 'bigbeard' ? 0.95 : 0.6), R * 0.85); bd.position.set(R * 0.35, -R * 0.75, 0); this.head.add(bd); }
    if (L.mask && L.bandana) { const mk = mesh('sphere', L.bandana, R * 0.8, R * 0.55, R * 0.95); mk.position.set(R * 0.45, -R * 0.45, 0); this.head.add(mk); }
    if (L.monocle) { const mo = mesh('torus', '#e2b945', R * 0.28, R * 0.28, R * 0.28); mo.position.set(R * 1.0, R * 0.12, R * 0.38); mo.rotation.y = Math.PI / 2; this.head.add(mo); }
    this.hat = buildHat(L, R); this.hat.position.y = R * 0.62; this.hat.rotation.z = 0.08; this.head.add(this.hat);
    // limbs
    const pantsC = L.pants;
    const mkLeg = (z, near) => {
      const th = limbGroup(L.chaps || pantsC, thigh, 6.2 * W, 5.2); th.position.set(0, 0, z); this.hips.add(th);
      const sh = limbGroup(L.boots, shin, 5.2, 4.6); sh.position.y = -thigh; th.add(sh);
      const ft = mesh('box', L.boots, 15, 6, 8); ft.position.set(3.5, -shin - 1, 0); sh.add(ft);
      return [th, sh];
    };
    [this.thighF, this.shinF] = mkLeg(5.5 * W, true);
    [this.thighB, this.shinB] = mkLeg(-5.5 * W, false);
    const sleeve = L.coat || L.shirt;
    const mkArm = (z) => {
      const up = limbGroup(sleeve, upper, 5 * W, 4.4); up.position.set(0, T - 4, z); this.spine.add(up);
      const fo = limbGroup(sleeve, fore, 4.4, 3.8); fo.position.y = -upper; up.add(fo);
      const hand = mesh('sphere', L.glove || L.skin, 3.6, 3.6, 3.6); hand.position.y = -fore; fo.add(hand);
      return [up, fo];
    };
    [this.upF, this.foF] = mkArm(10 * W);
    [this.upB, this.foB] = mkArm(-10 * W);
    this.weapon = buildWeapon(L.weapon);
    this.weapon.position.y = -fore; this.weapon.rotation.z = -Math.PI / 2;
    this.foF.add(this.weapon);
    this.flash = new THREE.Mesh(G.sphere, new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9 }));
    this.flash.scale.setScalar(7); this.flash.visible = false;
    this.weapon.add(this.flash);
    this.flash.position.set(['shotgun', 'rifle', 'musket'].includes(L.weapon) ? 34 : 16, -2.5, 0);
    this.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }

  apply(p, a) {
    const rot = (g, ang) => { g.rotation.z = ang; };
    this.hips.position.y = this.hipY - (p.bob || 0);
    this.spine.rotation.z = -(p.lean || 0);
    this.head.rotation.z = -(p.head || 0) + (p.expr === 'ko' ? 0.3 : 0);
    rot(this.thighF, p.legF[0]); rot(this.shinF, p.legF[1]);
    rot(this.thighB, p.legB[0]); rot(this.shinB, p.legB[1]);
    rot(this.upF, p.armF[0] + (p.lean || 0)); rot(this.foF, p.armF[1]);
    rot(this.upB, p.armB[0] + (p.lean || 0)); rot(this.foB, p.armB[1]);
    this.body.rotation.z = -(p.rot || 0);
    this.body.position.y = p.rot ? Math.abs(S(p.rot)) * 10 : 0;
    if (this.tail) this.tail.rotation.z = -0.15 - (p.coat || 0) * 0.5;
    const weaponOut = p.gunOut || !['revolver', 'dual', 'gold'].includes(this.L.weapon);
    this.weapon.visible = weaponOut;
    this.flash.visible = (a.muzzle || 0) > 0.3;
    this.hat.position.y = 12.5 * this.L.headSize * 0.62 + (p.hatOff || 0) * 40;
    this.hat.rotation.y = (p.hatSpin || 0);
    const brow = p.expr === 'angry' ? -0.4 : p.expr === 'shock' ? 0.3 : 0;
    this.browL.rotation.x = brow; this.browR.rotation.x = -brow;
  }
}

class AnimalRig {
  constructor(L) {
    this.L = L;
    this.root = new THREE.Group();
    const s = L.scale || 1;
    const k = L.kind;
    const dims = { horse: [38, 16, 13, 42, 9], cow: [40, 18, 17, 30, 10], bear: [36, 22, 20, 26, 14], wolf: [26, 10, 9, 28, 6] }[k];
    const [len, h, wdt, legL, legR] = dims;
    this.legL = legL;
    this.body = new THREE.Group(); this.body.position.y = legL + h * 0.5; this.root.add(this.body);
    const b = mesh('cap', L.coat, h, len, wdt); b.rotation.z = Math.PI / 2; this.body.add(b);
    if (L.belly) { const bl = mesh('cap', L.belly, h * 0.7, len * 0.8, wdt * 0.8); bl.rotation.z = Math.PI / 2; bl.position.y = -h * 0.35; this.body.add(bl); }
    if (k === 'cow' && L.spots) for (let i = 0; i < 4; i++) { const sp = mesh('sphere', L.spots, 8, 7, 2); sp.position.set(-20 + i * 13, (i % 2) * 6, wdt + 0.5); this.body.add(sp); const sp2 = sp.clone(); sp2.position.z = -wdt - 0.5; this.body.add(sp2); }
    if (L.saddle) { const sd = mesh('box', L.saddle, 22, 6, wdt * 2.2); sd.position.y = h * 0.95; this.body.add(sd); }
    this.neck = new THREE.Group(); this.neck.position.set(len * 0.75, h * 0.3, 0); this.body.add(this.neck);
    const headC = L.coat;
    if (k === 'horse') {
      const nk = mesh('cap', headC, 9, 22, 8); nk.position.set(6, 14, 0); nk.rotation.z = -0.6; this.neck.add(nk);
      const mn = mesh('box', L.mane, 4, 30, 3); mn.position.set(1, 16, 0); mn.rotation.z = -0.6; this.neck.add(mn);
      const hd = mesh('cap', headC, 7, 18, 7); hd.position.set(20, 26, 0); hd.rotation.z = -1.9; this.neck.add(hd);
      for (const zz of [-1, 1]) { const e = mesh('cone', headC, 2.5, 7, 2.5); e.position.set(12, 36, zz * 4); this.neck.add(e); }
    } else if (k === 'cow') {
      const hd = mesh('sphere', headC, 13, 12, 11); hd.position.set(10, 2, 0); this.neck.add(hd);
      const mz = mesh('sphere', '#f0b4b9', 9, 7, 9); mz.position.set(20, -4, 0); this.neck.add(mz);
      for (const zz of [-1, 1]) { const hn = mesh('cone', L.horn || '#efe4c4', 2, L.longhorn ? 22 : 10, 2); hn.position.set(6, 12, zz * 12); hn.rotation.x = zz * -1.2; this.neck.add(hn); }
    } else if (k === 'bear') {
      const hd = mesh('sphere', headC, 16, 15, 15); hd.position.set(10, 4, 0); this.neck.add(hd);
      const mz = mesh('sphere', L.belly || headC, 9, 7, 8); mz.position.set(24, 0, 0); this.neck.add(mz);
      const ns = mesh('sphere', '#1a120d', 3, 2.5, 3); ns.position.set(32, 2, 0); this.neck.add(ns);
      for (const zz of [-1, 1]) { const e = mesh('sphere', headC, 5, 5, 3); e.position.set(4, 17, zz * 10); this.neck.add(e); const ey = mesh('sphere', '#111', 2, 2, 2); ey.position.set(20, 9, zz * 7); this.neck.add(ey); }
      if (L.bonnet) { const bo = mesh('hemi', L.bonnet, 18, 16, 18); bo.position.set(6, 10, 0); bo.rotation.z = 0.4; this.neck.add(bo); }
    } else {
      const hd = mesh('cap', headC, 7, 14, 7); hd.position.set(14, 4, 0); hd.rotation.z = -1.5; this.neck.add(hd);
      for (const zz of [-1, 1]) { const e = mesh('cone', headC, 3, 8, 3); e.position.set(8, 13, zz * 4); this.neck.add(e); const ey = mesh('sphere', '#f2d23a', 1.6, 1.6, 1.6); ey.position.set(17, 7, zz * 4); this.neck.add(ey); }
    }
    const tail = mesh('cap', k === 'horse' ? L.mane : L.coat, k === 'bear' ? 4 : 3, k === 'wolf' ? 16 : 18, 3); tail.position.set(-len * 0.8 - 6, 0, 0); tail.rotation.z = -0.9; this.body.add(tail); this.tail = tail;
    this.legs = [];
    const xs = [len * 0.55, len * 0.55, -len * 0.55, -len * 0.55], zs = [wdt * 0.6, -wdt * 0.6, wdt * 0.6, -wdt * 0.6];
    for (let i = 0; i < 4; i++) {
      const up = limbGroup(L.coat, legL * 0.5, legR, legR * 0.85); up.position.set(xs[i], -h * 0.3, zs[i]); this.body.add(up);
      const lo = limbGroup(L.coat, legL * 0.55, legR * 0.8, legR * 0.65); lo.position.y = -legL * 0.5; up.add(lo);
      const hoof = mesh('cyl', k === 'horse' || k === 'cow' ? '#2b2420' : L.coat, legR * 0.8, 4, legR * 0.8); hoof.position.y = -legL * 0.55; lo.add(hoof);
      this.legs.push([up, lo]);
    }
    this.root.scale.setScalar(s);
    this.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }

  apply(a) {
    const anim = a.anim, tt = a.animT || 0;
    const f = anim === 'run' || anim === 'attack' ? 13 : anim === 'walk' ? 6.5 : 0;
    const ph = tt * f;
    const amp = anim === 'run' || anim === 'attack' ? 0.7 : anim === 'walk' ? 0.38 : 0.02;
    const offs = [0, Math.PI, Math.PI / 2, Math.PI * 1.5];
    this.legs.forEach(([up, lo], i) => { up.rotation.z = S(ph + offs[i]) * amp; lo.rotation.z = -Math.max(0, S(ph + offs[i] + 1.4)) * amp * 1.5; });
    this.body.position.y = this.legL + 8 - Math.abs(S(ph)) * (f > 7 ? 3 : 1);
    this.body.rotation.z = anim === 'dead' ? 0 : (anim === 'stand' || (anim === 'attack' && this.L.kind === 'bear') ? 0.9 : 0);
    this.root.rotation.x = anim === 'dead' ? Math.min(1, tt / 0.5) * 1.4 : 0;
    this.neck.rotation.z = anim === 'eat' ? -0.8 : anim === 'howl' ? 0.7 : S(tt * 2) * 0.05;
    this.tail.rotation.x = S(tt * 5) * 0.3;
  }
}

function canvasTex(c, repeat) {
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 4;
  if (repeat) { tx.wrapS = tx.wrapT = THREE.RepeatWrapping; }
  return tx;
}

export class Renderer3D {
  constructor(container, settings) {
    this.container = container;
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = settings.quality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 5, 6000);
    this.rigs = new Map();
    this.levelKey = null;
    this.viewW = 960;
    this.textCache = new Map();
  }

  resize(w, h, dpr) {
    const q = { low: 0.6, medium: 0.85, high: 1, ultra: 1.25 }[this.settings.quality] || 1;
    this.renderer.setPixelRatio(Math.min(dpr * q, 2.5));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewW = 540 * (w / h);
  }

  invalidate() { this.levelKey = null; }

  setupLevel(world) {
    const L = world.level;
    const pal = PALETTES[L.tod] || PALETTES.day;
    const scene = new THREE.Scene();
    this.scene = scene;
    this.rigs.clear();
    this.propMeshes = new Map();
    const interior = INTERIORS.includes(L.theme);
    // sky
    const skyC = makeCanvas(1024, 512); const sctx = skyC.getContext('2d'); sctx.scale(1024 / 960, 512 / 320);
    paintSky(sctx, 960, 320, pal, L.n * 31 + 7);
    scene.background = interior ? new THREE.Color(pal.sky[0]) : canvasTex(skyC);
    scene.fog = new THREE.Fog(interior ? pal.sky[0] : pal.fog, 900, interior ? 2400 : 3800);
    // lights
    scene.add(new THREE.HemisphereLight(pal.sky[2], pal.groundDark, 0.85 * pal.light + 0.2));
    const sun = new THREE.DirectionalLight(pal.sun, 1.5 * pal.light);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -700; sc.right = 700; sc.top = 500; sc.bottom = -500; sc.near = 10; sc.far = 3000;
    scene.add(sun); scene.add(sun.target);
    this.sun = sun;
    // ground
    const gtheme = L.theme === 'fort' ? 'mountains' : L.theme;
    const gc = makeCanvas(512, 240); paintGround(gc.getContext('2d'), 512, 240, pal, gtheme, L.n);
    const gtx = canvasTex(gc, true); gtx.repeat.set((world.length + 4000) / 512, 2400 / 240 / 3);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(world.length + 4000, 2400), new THREE.MeshToonMaterial({ map: gtx, gradientMap: toonGrad() }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(world.length / 2, 0, 0); ground.receiveShadow = true;
    scene.add(ground);
    // far ranges as big painted cards
    if (!interior) {
      const farTheme = L.theme === 'train' || L.theme === 'station' ? 'desert' : L.theme;
      const fc = makeCanvas(2048, 400); const fctx = fc.getContext('2d'); fctx.scale(2, 2); paintFar(fctx, 1024, 200, pal, farTheme, L.n * 31 + 7);
      const ftx = canvasTex(fc, true); ftx.wrapT = THREE.ClampToEdgeWrapping; ftx.repeat.set(4, 1);
      const far = new THREE.Mesh(new THREE.PlaneGeometry(world.length + 8000, 900), new THREE.MeshBasicMaterial({ map: ftx, transparent: true, fog: false }));
      far.position.set(world.length / 2, 380, -1600); scene.add(far);
    }
    // buildings / interior walls
    const k = 2;
    for (const b of world.backdrop) {
      const label = t(SIGN_KEYS[b.sub] || 'sign.' + b.sub).toUpperCase();
      const c = makeCanvas((b.w + 20) * k, (b.kind === 'interior' ? 300 : b.h) * k);
      const cx = c.getContext('2d'); cx.scale(k, k);
      if (b.kind === 'interior') paintInterior(cx, b.sub, b.w, 300, pal, b.seed, label);
      else { cx.translate(10, 0); paintBuilding(cx, b.sub, b.w, b.h, pal, label, b.seed); }
      const tex = canvasTex(c);
      const hgt = b.kind === 'interior' ? 300 : b.h;
      const front = new THREE.Mesh(new THREE.PlaneGeometry(b.w + 20, hgt), new THREE.MeshToonMaterial({ map: tex, transparent: true, gradientMap: toonGrad(), alphaTest: 0.1 }));
      front.position.set(b.x + b.w / 2, hgt / 2, -30);
      front.receiveShadow = true;
      scene.add(front);
      if (b.kind !== 'interior' && b.sub !== 'watertower') {
        const box = new THREE.Mesh(G.box, mat('#5a3a24')); box.scale.set(b.w - 4, hgt * 0.75, 120); box.position.set(b.x + b.w / 2, hgt * 0.375, -91); box.castShadow = true; scene.add(box);
      }
    }
    if (L.theme === 'train' || L.theme === 'station') {
      for (const rz of [-36, -6]) { const rail = new THREE.Mesh(G.box, mat('#9aa3ad')); rail.scale.set(world.length + 4000, 4, 4); rail.position.set(world.length / 2, 2, rz); scene.add(rail); }
      for (let x = -1500; x < world.length + 1500; x += 40) { const tie = new THREE.Mesh(G.box, mat('#5a3a24')); tie.scale.set(14, 3, 56); tie.position.set(x, 0.5, -21); tie.receiveShadow = true; scene.add(tie); }
    }
    if (interior) {
      const ceil = new THREE.Mesh(new THREE.PlaneGeometry(world.length + 1000, 400), mat('#2a1a10'));
      ceil.rotation.x = Math.PI / 2; ceil.position.set(world.length / 2, 300, 170); scene.add(ceil);
      for (let x = 200; x < world.length; x += 500) { const l = new THREE.PointLight(0xffc070, 1.2, 700, 1.2); l.position.set(x, 260, 120); scene.add(l); }
    }
    if (pal.moon) { for (let x = 100; x < world.length; x += 400) { const l = new THREE.PointLight(0xffaa55, 1.5, 500, 1.4); l.position.set(x, 120, 0); scene.add(l); } }
    this.dynamic = new THREE.Group(); scene.add(this.dynamic);
    this.levelKey = world;
  }

  propObject(pr) {
    let o = this.propMeshes.get(pr.id);
    if (o) return o;
    o = new THREE.Group();
    const add = (m, x, y, z = 0) => { m.position.set(x, y, z); o.add(m); return m; };
    switch (pr.kind) {
      case 'barrel': add(mesh('cyl', '#9a6232', 14, 34, 14), 0, 17); add(mesh('torus', '#4a4a4a', 15, 15, 15), 0, 8).rotation.x = Math.PI / 2; break;
      case 'crate': add(mesh('box', '#b08a52', 30, 28, 30), 0, 14); break;
      case 'cactus': add(mesh('cap', '#4f8a3c', 7, 60, 7), 0, 40); add(mesh('cap', '#4f8a3c', 5, 18, 5), -14, 46); add(mesh('cap', '#4f8a3c', 5, 22, 5), 14, 54); break;
      case 'rock': add(mesh('dodec', '#8a7a6a', 20, 14, 18), 0, 8); break;
      case 'pine': add(mesh('cyl', '#4a2e1b', 4, 20, 4), 0, 10); for (let i = 0; i < 4; i++) add(mesh('cone', '#2f6a36', 32 - i * 6, 34, 32 - i * 6), 0, 34 + i * 22); break;
      case 'safe': case 'vault': { const s = pr.kind === 'vault' ? 1.8 : 1; add(mesh('box', '#2c3a33', 44 * s, 46 * s, 36 * s), 0, 25 * s); this.dial = add(mesh('cyl', '#c0c6cc', 8 * s, 3, 8 * s), 0, 28 * s, 19 * s); this.dial.rotation.x = Math.PI / 2; break; }
      case 'register': add(mesh('box', '#6a3a1e', 48, 30, 30), 0, 15); add(mesh('box', '#d8ad49', 30, 22, 20), 0, 41); break;
      case 'strongbox': add(mesh('box', '#3f6a3a', 32, 20, 20), 0, 10); break;
      case 'coffin': add(mesh('box', '#6a4426', 66, 16, 26), 0, 8); break;
      case 'goldpile': case 'gold': for (let i = 0; i < 7; i++) add(mesh('dodec', '#f2c94c', 6, 5, 6, { emissive: 0x332200 }), (i % 4) * 9 - 13, 4 + Math.floor(i / 4) * 7, (i % 3) * 5 - 5); break;
      case 'minecart': add(mesh('box', '#6f6a64', 48, 24, 30), 0, 20); add(mesh('dodec', '#f2c94c', 18, 8, 12), 0, 32); break;
      case 'cannon': add(mesh('cyl', '#3a3d42', 7, 48, 7), 0, 22).rotation.z = Math.PI / 2 - 0.15; for (const zz of [-1, 1]) add(mesh('cyl', '#6a3a1e', 12, 3, 12), -4, 12, zz * 10).rotation.x = Math.PI / 2; break;
      case 'stagecoach': {
        add(mesh('box', '#9a2a24', 90, 52, 46), 0, 52); add(mesh('box', '#3a2414', 96, 5, 50), 0, 80);
        add(mesh('box', '#1b2430', 34, 20, 47), -6, 60);
        for (const [x, r] of [[-38, 16], [30, 13]]) for (const zz of [-1, 1]) add(mesh('cyl', '#b8322a', r, 3, r), x, r, zz * 26).rotation.x = Math.PI / 2;
        this.coachHorses = this.coachHorses || new Map();
        break;
      }
      case 'locomotive': case 'car': case 'express': case 'caboose': {
        // painted rolling stock as a card standing on the rails, with a dark body behind it
        const c = makeCanvas(560, 320); const cx = c.getContext('2d');
        drawProp(cx, pr.kind, { t: 0 }, 280, 312, 2);
        const card = new THREE.Mesh(new THREE.PlaneGeometry(280, 160), new THREE.MeshToonMaterial({ map: canvasTex(c), transparent: true, alphaTest: 0.2, gradientMap: toonGrad(), side: THREE.DoubleSide }));
        card.position.set(0, 76, -6); card.castShadow = true; o.add(card);
        add(mesh('box', '#2a1a14', 190, 66, 40), 0, 66, -32);
        break;
      }
      case 'corral': for (let i = -3; i <= 3; i++) add(mesh('box', '#7a4a2a', 5, 40, 5), i * 26, 20); add(mesh('box', '#9a6a3a', 160, 4, 4), 0, 26); add(mesh('box', '#9a6a3a', 160, 4, 4), 0, 12); break;
      case 'trough': add(mesh('box', '#8a5a32', 52, 14, 20), 0, 7); break;
      case 'hitch': add(mesh('box', '#6a4226', 52, 4, 4), 0, 26); add(mesh('box', '#6a4226', 4, 26, 4), -24, 13); add(mesh('box', '#6a4226', 4, 26, 4), 24, 13); break;
      case 'lamp': add(mesh('cyl', '#2a2a2a', 2, 84, 2), 0, 42); add(mesh('box', '#ffe39a', 10, 14, 10, { emissive: 0x886622 }), 0, 92); break;
      case 'table': add(mesh('cyl', '#2f6a3a', 26, 3, 26), 0, 24); add(mesh('cyl', '#5a3820', 3, 22, 3), 0, 11); break;
      case 'piano': add(mesh('box', '#3a2214', 60, 50, 26), 0, 25); add(mesh('box', '#f7f1e1', 56, 4, 10), 0, 30, 16); break;
      case 'signpost': add(mesh('box', '#6a4226', 4, 60, 4), 0, 30); add(mesh('box', '#c9a26b', 48, 14, 3), 22, 54); break;
      case 'tumbleweed': add(new THREE.Mesh(G.ico, new THREE.MeshBasicMaterial({ color: '#a07a44', wireframe: true })), 0, 12).scale.setScalar(12); break;
      case 'skull': add(mesh('sphere', '#efe7d6', 10, 6, 8), 0, 6); break;
      case 'moneybag': add(mesh('sphere', '#c9b48a', 12, 12, 12), 0, 10); break;
      default: {
        // painted card for anything else
        const c = makeCanvas(128, 128); const cx = c.getContext('2d');
        drawProp(cx, pr.kind, pr, 64, 120, 1);
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(c) })); sp.scale.set(128, 128, 1); sp.position.y = 56; o.add(sp);
      }
    }
    o.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    this.scene.add(o);
    this.propMeshes.set(pr.id, o);
    return o;
  }

  rigFor(a) {
    let r = this.rigs.get(a.id || a);
    if (r && r.look !== a.look) { this.scene.remove(r.rig.root); if (r.horse) this.scene.remove(r.horse.root); r = null; }
    if (!r) {
      const rig = a.animal ? new AnimalRig(a.look) : new HumanRig(a.look);
      r = { rig, look: a.look };
      if (a.mounted && a.horseLook) r.horse = new AnimalRig(a.horseLook);
      this.scene.add(rig.root);
      if (r.horse) this.scene.add(r.horse.root);
      this.rigs.set(a.id || a, r);
    }
    r.seen = this.frame;
    return r;
  }

  sprite(key, w, h, paint) {
    let tx = this.textCache.get(key);
    if (!tx) {
      const c = makeCanvas(w, h); paint(c.getContext('2d'), w, h);
      tx = canvasTex(c); this.textCache.set(key, tx);
      if (this.textCache.size > 200) { const k0 = this.textCache.keys().next().value; this.textCache.get(k0).dispose(); this.textCache.delete(k0); }
    }
    return tx;
  }

  render(world) {
    if (this.levelKey !== world) this.setupLevel(world);
    world.viewW = this.viewW;
    this.frame = (this.frame || 0) + 1;
    const scene = this.scene;
    // actors
    for (const a of world.actors) {
      const r = this.rigFor(a);
      const root = r.rig.root;
      const alpha = a.dead && a.kind !== 'player' && a.kind !== 'gang' ? Math.max(0, 1 - ((a.deadT || 0) - 1.4) / 0.8) : 1;
      root.visible = alpha > 0.05;
      const sc = (a.scale || 1) * (a.animal ? 0.95 : 1);
      const yaw = a.facing >= 0 ? 0 : Math.PI;
      if (a.mounted && r.horse) {
        const h = r.horse;
        h.root.position.set(a.x, 0, a.z); h.root.rotation.y = yaw; h.root.scale.setScalar(sc * 0.9 * (h.L.scale || 1));
        h.apply({ anim: a.moving || a.state === 'charge' ? 'run' : 'idle', animT: a.animT });
        const pose = poseFor({ anim: 'ride', t: a.animT, seed: a.seed, weapon: a.weapon });
        if (a.anim === 'shoot') { pose.armF = [1.5, 0.05]; pose.gunOut = true; }
        r.rig.apply(pose, a);
        root.position.set(a.x, 50 * sc * (h.L.scale || 1) * 0.9 - 30 * sc, a.z); root.rotation.y = yaw; root.scale.setScalar(sc * 0.95);
        continue;
      }
      root.position.set(a.x, a.y || 0, a.z);
      root.rotation.y = yaw;
      root.scale.setScalar(sc);
      if (a.animal) r.rig.apply({ anim: a.anim === 'ko' ? 'dead' : a.anim, animT: a.animT });
      else {
        const pose = poseFor({ anim: a.anim, t: a.animT, seed: a.seed, weapon: a.weapon, vy: a.vy });
        r.rig.apply(pose, a);
      }
      // flash white when hit
      root.traverse((m) => { if (m.isMesh && m.material.emissive) { if (a.flash > 0.1) { if (!m.userData.ownMat) { m.material = m.material.clone(); m.userData.ownMat = true; } m.material.emissive.setRGB(a.flash * 0.8, a.flash * 0.8, a.flash * 0.8); } else if (m.userData.ownMat) m.material.emissive.setRGB(0, 0, 0); } });
    }
    for (const [id, r] of this.rigs) if (r.seen !== this.frame) { scene.remove(r.rig.root); if (r.horse) scene.remove(r.horse.root); this.rigs.delete(id); }
    // props
    for (const pr of world.props) {
      const o = this.propObject(pr);
      o.visible = !pr.gone;
      o.position.set(pr.x, 0, pr.front ? ZMAX + 120 : pr.back ? -15 : pr.z);
      o.rotation.y = (pr.facing || 1) > 0 ? 0 : Math.PI;
      if (pr.kind === 'tumbleweed') o.rotation.z = -pr.t * 4;
      if ((pr.kind === 'safe' || pr.kind === 'vault') && pr.open > 0) o.children[0].material = mat('#151515');
      if (pr.kind === 'stagecoach') {
        // horses pulling the coach
        for (let i = 0; i < 2; i++) {
          const key = 'coach' + pr.id + i;
          const r = this.rigFor({ id: key, look: { kind: 'horse', coat: i ? '#5a3a24' : '#8a4b23', mane: '#24150c' }, animal: 'horse' });
          r.look = r.rig.L;
          r.rig.root.position.set(pr.x + 115, 0, pr.z + (i ? -18 : 18)); r.rig.root.scale.setScalar(0.85);
          r.rig.apply({ anim: (pr.speed || 0) > 20 ? 'run' : 'idle', animT: pr.t + i * 0.2 });
        }
      }
    }
    // dynamic bits: shots, throws, pickups, fx, texts
    const dyn = this.dynamic;
    dyn.clear();
    for (const s of world.shots) { const m = new THREE.Mesh(G.cap, mat(s.team === 'good' ? '#fff6c0' : '#ffb070', { basic: true })); m.scale.set(1.4, 10, 1.4); m.rotation.z = Math.PI / 2; m.position.set(s.x, s.y, s.z); dyn.add(m); }
    for (const th of world.throws) { if (th.t < 0) continue; const col = { dynamite: '#c62f22', bottle: '#2f7a3a', cannonball: '#2a2a2a', basket: '#b8862a', moneybomb: '#c9b48a' }[th.kind] || '#888'; const m = mesh(th.kind === 'dynamite' ? 'cyl' : 'sphere', col, th.kind === 'dynamite' ? 2.4 : 6, th.kind === 'dynamite' ? 12 : 6, th.kind === 'dynamite' ? 2.4 : 6); m.position.set(th.x, th.y + 4, th.z); m.rotation.z = th.t * 10; dyn.add(m); }
    for (const k of world.pickups) {
      const col = k.kind === 'beans' ? '#c0392b' : k.kind === 'dynamite' ? '#c62f22' : k.kind === 'bag' ? '#c9b48a' : '#f2c94c';
      const m = k.kind === 'cash' ? mesh('cyl', col, 6, 1.5, 6, { emissive: 0x443300 }) : mesh(k.kind === 'bag' ? 'sphere' : 'box', col, 8, 8, 8, { emissive: 0x221100 });
      m.position.set(k.x, k.y + 8 + Math.sin(world.time * 5 + k.x) * 2, k.z); if (k.kind === 'cash') { m.rotation.x = Math.PI / 2; m.rotation.z = world.time * 5; } dyn.add(m);
    }
    for (const f of world.fx) {
      const kk = f.t / f.life;
      if (f.kind === 'boom') {
        const m = new THREE.Mesh(G.sphere, new THREE.MeshBasicMaterial({ color: kk < 0.3 ? 0xfff0a0 : 0xff7a20, transparent: true, opacity: 1 - kk }));
        m.scale.setScalar(f.size * (0.4 + kk)); m.position.set(f.x, 20 + f.size * 0.3, f.z); dyn.add(m);
        const l = new THREE.PointLight(0xffa040, 4 * (1 - kk), 600); l.position.set(f.x, 80, f.z); dyn.add(l);
      } else {
        const col = f.kind === 'smoke' ? '#e6e6e6' : f.kind === 'dust' ? '#c9a878' : f.color || '#ffe14d';
        const m = new THREE.Mesh(G.sphere, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: (f.kind === 'smoke' || f.kind === 'dust' ? 0.45 : 1) * (1 - kk) }));
        m.scale.setScalar((f.size || 4) * (f.kind === 'smoke' || f.kind === 'dust' ? 1 + kk * 2 : 0.6)); m.position.set(f.x, f.y, f.z || 0); dyn.add(m);
      }
    }
    for (const tx of world.texts) {
      const str = tx.raw ? tx.key : (tx.str || (tx.str = t(tx.key)));
      const key = (tx.bubble ? 'b:' : 't:') + str + (tx.color || '');
      const tex = this.sprite(key, 512, 128, (c, w, h) => {
        c.textAlign = 'center'; c.textBaseline = 'middle';
        if (tx.bubble) { c.font = "bold 46px 'Trebuchet MS', sans-serif"; const tw = Math.min(w - 8, c.measureText(str).width + 50); c.fillStyle = '#fffdf3'; c.strokeStyle = '#1d130c'; c.lineWidth = 5; c.beginPath(); c.roundRect((w - tw) / 2, 20, tw, 80, 30); c.fill(); c.stroke(); c.fillStyle = '#1d130c'; c.fillText(str, w / 2, 62); }
        else { c.font = "900 72px Impact, 'Arial Black', sans-serif"; c.lineWidth = 12; c.strokeStyle = '#1d130c'; c.strokeText(str, w / 2, h / 2); c.fillStyle = tx.color || '#fff'; c.fillText(str, w / 2, h / 2); }
      });
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: tx.t / tx.life > 0.8 ? (1 - tx.t / tx.life) * 5 : 1, depthTest: false }));
      const s = tx.bubble ? 0.32 : 0.22 * (tx.size || 1);
      sp.scale.set(512 * s, 128 * s, 1); sp.position.set(tx.x, tx.y + (tx.bubble ? 30 : (tx.t / tx.life) * 30), tx.z); dyn.add(sp);
    }
    // camera: behind and above the action
    const p = world.player;
    const focusX = world.camX + this.viewW / 2;
    const fz = p ? p.z * 0.3 + 70 : 100;
    const zoom = world.zoom || 1;
    const dist = 700 / zoom;
    const aspect = this.camera.aspect || 16 / 9;
    // narrow screens (phones in portrait) step back a little to keep the band in view
    const back = aspect < 1.2 ? 1.6 : aspect < 1.5 ? 1.2 : 1;
    this.camera.position.set(focusX - 50, (190 / zoom + 30) * back, fz + dist * back);
    this.camera.lookAt(focusX + 20, 85, fz - 70);
    if (world.shake > 0 && this.settings.shake !== false) { this.camera.position.x += (Math.random() - 0.5) * world.shake * 10; this.camera.position.y += (Math.random() - 0.5) * world.shake * 10; }
    this.sun.position.set(focusX - 500, 900, 700); this.sun.target.position.set(focusX, 0, 100);
    this.renderer.render(scene, this.camera);
  }

  dispose() { this.renderer.dispose(); this.renderer.domElement.remove(); }
}
