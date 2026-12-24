// The game simulation. Pure logic, no drawing: actors, shots, pickups,
// arenas, objectives, bosses and the high-noon duel. Renderers read the
// world; the game loop feeds it input and drains world.events for sound,
// screen shake and messages.

import { RNG, clamp, lerp, sign } from './util.js';
import { DIFFICULTIES, ENEMIES, LEADERS, GANG, RIVALS, BOSSES } from './data.js';
import { withDefaults } from './art/chars.js';
import { ANIMAL_LOOKS } from './art/animals.js';

export const ZMAX = 200;
const GRAV = 1500;
const CHEST = 52;

let NEXT_ID = 1;

export class World {
  /**
   * opts: { level (from levels.js), difficulty, leader, stats {strength, stamina, xp}, lives, score, seed, demo }
   */
  constructor(opts) {
    this.opts = opts;
    this.level = opts.level;
    this.diff = DIFFICULTIES[opts.difficulty] || DIFFICULTIES.normal;
    this.rng = new RNG(opts.seed || (opts.level.n * 7919 + 17));
    this.time = 0;
    this.actors = [];
    this.shots = [];
    this.throws = [];
    this.pickups = [];
    this.fx = [];
    this.texts = [];
    this.props = [];
    this.events = [];
    this.backdrop = [];
    this.viewW = 960;
    this.camX = 0;
    this.lock = null;
    this.shake = 0;
    this.state = 'play';
    this.stats = { loot: 0, kills: 0, shots: 0, hits: 0, quickdraws: 0, score: 0 };
    this.message = null;
    this.bossActor = null;
    this.duel = null;
    this.winTimer = 0;
    this.goArrow = 0;
    this.build();
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }

  // --- level construction -------------------------------------------------------------
  build() {
    const L = this.level;
    const r = this.rng;
    const boss = L.objective === 'boss';
    this.length = boss ? 2600 : 2600 + L.arenas * 650 + L.tier * 300;
    if (L.objective === 'herd') this.length += 600;
    this.buildBackdrop();
    // the player
    const leader = LEADERS[this.opts.leader] || LEADERS.jack;
    const st = this.opts.stats || { strength: 10, stamina: 100, xp: 0 };
    const p = this.addActor({
      kind: 'player', team: 'good', x: 120, z: 110, look: withDefaults(leader.look), weapon: leader.weapon,
      hp: st.stamina, maxHp: st.stamina, name: leader.name, speed: leader.perk === 'speed' ? 185 : 165,
    });
    p.ammo = 6; p.maxAmmo = 6; p.dynamite = 3 + (leader.perk === 'loot' ? 1 : 0); p.lives = this.opts.lives ?? this.diff.lives;
    p.strength = st.strength; p.perk = leader.perk; p.lastShot = -9; p.rallyCool = 0; p.holdJ = 0;
    this.player = p;
    // gang members
    let gi = 0;
    for (const g of GANG) {
      if (L.n < g.joins) continue;
      gi++;
      const a = this.addActor({ kind: 'gang', team: 'good', x: 120 - gi * 50, z: 60 + gi * 40, look: withDefaults(g.look), weapon: g.weapon,
        hp: 60 + st.stamina * 0.35, maxHp: 60 + st.stamina * 0.35, name: g.name, speed: 160 });
      a.slot = gi; a.cool = 1 + gi * 0.3;
    }
    // arenas
    this.arenas = [];
    const n = L.arenas;
    for (let i = 0; i < n; i++) {
      const x = boss ? (i === 0 ? 900 : 1900) : 700 + (i * (this.length - 1300)) / Math.max(1, n - 1);
      const waves = [];
      const isLast = i === n - 1;
      const nw = boss ? 1 : 2 + (L.tier >= 2 ? 1 : 0) + (isLast ? 1 : 0);
      for (let w = 0; w < nw && !boss; w++) {
        const size = Math.max(1, Math.round((L.waveSize + (w === nw - 1 ? 1 : 0)) * this.diff.count));
        const list = [];
        for (let k = 0; k < size; k++) list.push(this.pickEnemy());
        waves.push(list);
      }
      if (boss) waves.push([]);
      this.arenas.push({ x, waves, wave: -1, started: false, done: false, boss: boss && i === n - 1 });
    }
    if (boss && this.arenas[0]) this.arenas[0].waves = [[this.pickBossMinion(), this.pickBossMinion()], [this.pickBossMinion(), this.pickBossMinion(), this.pickBossMinion()]];
    // objective
    this.objective = { type: L.objective, done: false, have: 0, need: 1, progress: 0 };
    this.exitX = this.length - 140;
    this.placeObjective();
    this.decorate();
    // civilians
    for (let i = 0; i < 3 + L.tier && L.civ.length; i++) {
      const t = r.pick(L.civ);
      const def = ENEMIES[t];
      const a = this.addActor({ kind: 'civ', team: 'neutral', type: t, def, x: 400 + r.next() * (this.length - 800), z: 20 + r.next() * 60,
        look: withDefaults(def.look), weapon: 'none', hp: 999, maxHp: 999, speed: def.speed });
      a.robbed = false; a.home = a.x;
      if (def.sits) { a.sitting = true; this.addProp('piano', a.x + 34, a.z - 4, { solid: false }); }
    }
    this.emit('levelStart');
  }

  pickEnemy() {
    const L = this.level, r = this.rng;
    let pool = L.pool.slice();
    if (L.objective === 'rival' && L.allRivals) pool = ['thug', 'thugBrute', 'deputy', 'posseShotgun'];
    // heavier enemies appear later in the game
    let t = r.pick(pool);
    if ((t === 'bear' || t === 'bearBlack' || t === 'cannon') && r.chance(0.5)) t = r.pick(pool);
    return t;
  }
  pickBossMinion() {
    const b = this.level.boss;
    return { buford: 'deputy', fussbottom: 'soldier', grizzelda: 'wolf', moneybags: 'thug' }[b] || 'thug';
  }

  buildBackdrop() {
    const L = this.level, r = this.rng;
    const interiors = ['saloon', 'bank', 'store', 'undertaker'];
    let x = -200;
    if (interiors.includes(L.theme)) {
      while (x < this.length + 400) {
        const w = 320 + r.int(0, 3) * 40;
        this.backdrop.push({ kind: 'interior', sub: L.theme, x, w, h: 300, seed: r.int(1, 1e6) });
        x += w;
      }
      return;
    }
    if (L.theme === 'town' || L.theme === 'station') {
      const kinds = L.theme === 'station'
        ? ['station', 'watertower', 'hotel', 'station', 'store', 'house']
        : ['saloon', 'store', 'bank', 'sheriff', 'undertaker', 'hotel', 'barber', 'smith', 'house', 'church'];
      while (x < this.length + 400) {
        const kind = L.theme === 'station' ? kinds[(this.backdrop.length) % kinds.length] : r.pick(kinds);
        const w = { station: 260, watertower: 110, hotel: 190, bank: 200, saloon: 200, church: 130, house: 130, barber: 120, smith: 140 }[kind] || 160;
        const h = { hotel: 250, bank: 230, church: 250, watertower: 240, house: 170, station: 220 }[kind] || 210;
        this.backdrop.push({ kind: 'building', sub: kind, x, w, h, seed: r.int(1, 1e6) });
        x += w + r.int(10, 60);
      }
    }
    if (L.theme === 'train') {
      // the train stands on the track: locomotive at the far end, express car in the middle
      const cars = Math.ceil(this.length / 210) + 2;
      for (let i = 0; i < cars; i++) {
        const cx = this.length + 100 - i * 210;
        const kind = i === 0 ? 'locomotive' : i === cars - 1 ? 'caboose' : 'car';
        this.addProp(kind, cx, -12, { solid: false, back: true });
      }
    }
  }

  placeObjective() {
    const L = this.level, r = this.rng, o = this.objective;
    const last = this.arenas[this.arenas.length - 1];
    switch (o.type) {
      case 'register': o.target = this.addProp('register', last.x + 120, 30, { interact: 2.2, loot: 600 + L.n * 60 }); break;
      case 'safe': o.target = this.addProp('safe', last.x + 140, 28, { interact: 3.5, dynamite: true, loot: 900 + L.n * 70 }); break;
      case 'vault': o.target = this.addProp('vault', last.x + 160, 10, { interact: 0, dynamite: true, loot: 1600 + L.n * 90, hp: 0 }); break;
      case 'express': {
        // replace the car nearest the last arena with the express car holding the safe
        let best = null;
        for (const pr of this.props) if (pr.kind === 'car' && (!best || Math.abs(pr.x - last.x) < Math.abs(best.x - last.x))) best = pr;
        if (best) best.kind = 'express';
        o.target = this.addProp('safe', (best ? best.x : last.x), 22, { interact: 3.5, dynamite: true, loot: 1400 + L.n * 80 });
        o.car = best;
        break;
      }
      case 'coffins': {
        o.need = this.arenas.length;
        for (const a of this.arenas) this.addProp('coffin', a.x + 60 + r.next() * 60, 20 + r.next() * 120, { interact: 1.6, loot: 250 + L.n * 25, coffin: true });
        break;
      }
      case 'gold': {
        o.need = 5 + L.tier;
        for (let i = 0; i < o.need + 2; i++) this.addProp('goldpile', 500 + (i * (this.length - 900)) / (o.need + 2) + r.next() * 120, 20 + r.next() * 160, { interact: 1.0, loot: 150 + L.n * 15, gold: true });
        this.addProp('minecart', 300, 10, { solid: false });
        break;
      }
      case 'stagecoach': {
        const c = this.addProp('stagecoach', 260, 30, { hp: 260 * this.diff.hp * (1 + L.tier * 0.4), moving: true, loot: 1500 + L.n * 80 });
        c.speed = 0; c.horses = true; c.messengerTimer = 6;
        o.target = c;
        // the coach runs the whole level: fewer arenas get in its way
        break;
      }
      case 'herd': {
        o.need = 4 + L.tier;
        const kinds = L.herd === 'cow' ? ['cow', 'cowBrown'] : L.herd === 'horse' ? ['horse', 'horseBlack', 'horseWhite', 'horsePalomino'] : ['cow', 'horse', 'cowBrown', 'horsePalomino'];
        for (let i = 0; i < o.need + 2; i++) {
          const kind = r.pick(kinds);
          const a = this.addActor({ kind: 'herd', team: 'neutral', x: 600 + (i * (this.length - 1200)) / (o.need + 2), z: 20 + r.next() * 160, animal: kind,
            look: Object.assign({}, ANIMAL_LOOKS[kind], { saddle: null }), hp: 999, maxHp: 999, speed: 95 });
          a.wander = r.next() * 6;
        }
        o.corral = this.addProp('corral', this.length - 220, 0, { label: 'CORRAL', solid: false });
        this.exitX = this.length - 160;
        break;
      }
      case 'rival': {
        last.rival = true;
        break;
      }
      default: break;
    }
  }

  decorate() {
    const L = this.level, r = this.rng;
    const interiors = ['saloon', 'bank', 'store', 'undertaker'];
    const pool = interiors.includes(L.theme)
      ? { saloon: ['table', 'barrel', 'table'], bank: ['crate', 'moneybag'], store: ['barrel', 'crate', 'barrel'], undertaker: ['coffin', 'crate'] }[L.theme]
      : L.theme === 'mountains' || L.theme === 'fort' ? ['rock', 'pine', 'rock'] : L.theme === 'desert' ? ['cactus', 'rock', 'skull', 'cactus'] : ['barrel', 'crate', 'trough', 'hitch', 'lamp'];
    for (let x = 200; x < this.length; x += 140 + r.next() * 220) {
      const kind = r.pick(pool);
      const front = r.chance(0.35);
      this.addProp(kind, x, front ? ZMAX + 30 : -4 + r.next() * 8, { decor: true, front, flower: r.chance(0.3) });
    }
    // getaway horses at the exit
    if (L.objective !== 'boss') {
      this.addProp('hitch', this.exitX + 40, 4, { decor: true });
      for (let i = 0; i < 2; i++) {
        const h = this.addActor({ kind: 'mount', team: 'neutral', x: this.exitX + 10 + i * 60, z: 20 + i * 20, animal: i ? 'horseBlack' : 'horse',
          look: ANIMAL_LOOKS[i ? 'horseBlack' : 'horse'], hp: 999, maxHp: 999, speed: 0 });
        h.idle = true;
      }
      if (L.theme !== 'train' && !interiors.includes(L.theme)) this.addProp('signpost', 60, -2, { decor: true, label: L.town.toUpperCase() });
    }
    // tumbleweeds for the outdoors
    if (['desert', 'town', 'station', 'train'].includes(L.theme)) {
      for (let i = 0; i < 3; i++) { const tw = this.addProp('tumbleweed', r.next() * this.length, 40 + r.next() * 140, { decor: true }); tw.vx = -40 - r.next() * 50; }
    }
  }

  addActor(o) {
    const a = Object.assign({
      id: NEXT_ID++, y: 0, vx: 0, vz: 0, vy: 0, facing: 1, anim: 'idle', animT: 0, state: 'idle', stateT: 0, cool: 0, flash: 0,
      invul: 0, dead: false, deadT: 0, scale: 1, seed: Math.random() * 10, speed: 120, stun: 0, hitT: 0,
    }, o);
    this.actors.push(a);
    return a;
  }

  addProp(kind, x, z, o = {}) {
    const p = Object.assign({ id: NEXT_ID++, kind, x, z, t: 0, open: 0, done: false, progress: 0 }, o);
    this.props.push(p);
    return p;
  }

  spawnEnemy(type, x, z, extra = {}) {
    const def = ENEMIES[type];
    const L = this.level;
    const hp = def.hp * this.diff.hp * L.hpScale * (extra.hpMul || 1);
    if (def.ai === 'cannon') {
      const c = this.addProp('cannon', x, Math.max(0, Math.min(25, z)), { hp, maxHp: hp, enemy: true, cool: 3, def, recoil: 0 });
      c.facing = -1;
      return c;
    }
    const a = this.addActor({
      kind: def.ai === 'animal' ? 'animal' : 'enemy', team: 'bad', type, def, x, z,
      look: def.ai === 'animal' ? ANIMAL_LOOKS[def.animal] : withDefaults(Object.assign({}, def.look, extra.look || {})),
      animal: def.ai === 'animal' ? def.animal : null,
      weapon: def.weapon, hp, maxHp: hp, speed: def.speed * (0.9 + this.rng.next() * 0.2), cool: 1 + this.rng.next() * 1.5,
      name: extra.name, scale: extra.scale || 1,
    });
    a.facing = x > this.player.x ? -1 : 1;
    a.zOff = (this.rng.next() - 0.5) * 30;
    a.pref = (def.range || 200) * (0.45 + this.rng.next() * 0.3);
    if (extra.rival) a.rival = true;
    return a;
  }

  spawnRival() {
    const L = this.level;
    const rv = RIVALS[L.rival ?? 0];
    const a = this.spawnEnemy('thug', this.lock ? this.lock.x1 - 60 : this.player.x + 400, 100, {
      look: rv.look, name: rv.name, hpMul: 6, rival: true, scale: 1.12,
    });
    a.weapon = rv.weapon; a.def = Object.assign({}, ENEMIES.thug, { weapon: rv.weapon, dmg: 13, rate: 1.0, range: 380, score: 1500 });
    a.kind = 'rival';
    this.rivalActor = a;
    // gang colours for the rival's thugs
    for (const e of this.actors) if (e.team === 'bad' && e.look && e.look.bandana && e !== a) e.look.bandana = rv.color;
    if (L.allRivals) {
      for (let i = 0; i < 3; i++) {
        const o = RIVALS[i];
        const b = this.spawnEnemy('thug', a.x - 80 - i * 50, 40 + i * 50, { look: o.look, name: o.name, hpMul: 3, scale: 1.05 });
        b.weapon = o.weapon; b.def = Object.assign({}, ENEMIES.thug, { weapon: o.weapon, dmg: 11, rate: 1.2, score: 800 });
      }
    }
    return a;
  }

  spawnBoss() {
    const id = this.level.boss;
    const B = BOSSES[id];
    const hp = B.hp * this.diff.hp;
    const x = this.lock ? this.lock.x1 - 120 : this.player.x + 500;
    let a;
    if (B.animal) {
      a = this.addActor({ kind: 'boss', team: 'bad', x, z: 100, animal: B.animal, look: ANIMAL_LOOKS[B.animal], hp, maxHp: hp, speed: B.speed, name: B.name, scale: 1 });
    } else {
      a = this.addActor({ kind: 'boss', team: 'bad', x, z: 100, look: withDefaults(B.look), weapon: B.weapon, hp, maxHp: hp, speed: B.speed, name: B.name, scale: B.scale });
    }
    a.bossId = id; a.def = { ai: B.ai, dmg: B.dmg, score: B.score, cash: [200, 400] };
    a.phase = 1; a.cool = 2; a.pattern = 0;
    if (id === 'moneybags') { a.mounted = true; a.horseLook = { kind: 'horse', coat: '#8f969e', mane: '#d9b44a', socks: '#d9b44a', blaze: false, saddle: '#d9b44a', blanket: '#5a1a6a', scale: 1.5 }; }
    a.facing = -1;
    this.bossActor = a;
    this.emit('boss', { name: B.name, id });
    return a;
  }

  // --- the main update ------------------------------------------------------------------
  update(dt, input) {
    this.time += dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.5);
    if (this.state === 'duel') { this.updateDuel(dt, input); this.updateFx(dt); return; }
    if (this.state === 'won' || this.state === 'lost') { this.winTimer += dt; this.updateActorsAnim(dt); this.updateFx(dt); return; }
    this.updatePlayer(dt, input);
    for (const a of this.actors) {
      if (a.kind === 'gang') this.updateGang(a, dt);
      else if (a.kind === 'enemy' || a.kind === 'rival') this.updateEnemy(a, dt);
      else if (a.kind === 'animal') this.updateAnimal(a, dt);
      else if (a.kind === 'boss') this.updateBoss(a, dt);
      else if (a.kind === 'civ') this.updateCiv(a, dt);
      else if (a.kind === 'herd') this.updateHerd(a, dt);
    }
    this.updateActorsAnim(dt);
    this.updateProps(dt);
    this.updateShots(dt);
    this.updateThrows(dt);
    this.updatePickups(dt);
    this.updateFx(dt);
    this.updateArenas(dt);
    this.updateObjective(dt);
    this.updateCamera(dt);
    this.actors = this.actors.filter((a) => !(a.dead && a.deadT > 2.2 && a.kind !== 'player' && a.kind !== 'gang'));
  }

  // --- player -----------------------------------------------------------------------------
  updatePlayer(dt, inp) {
    const p = this.player;
    p.invul = Math.max(0, p.invul - dt);
    p.rallyCool = Math.max(0, p.rallyCool - dt);
    p.cool = Math.max(0, p.cool - dt);
    if (p.dead) {
      p.deadT += dt;
      if (p.deadT > 1.8) {
        if (p.lives > 0) {
          p.lives--; p.dead = false; p.hp = p.maxHp; p.invul = 2.5; p.deadT = 0; p.anim = 'idle'; p.ammo = p.maxAmmo;
          this.emit('respawn'); this.say(p, 'txt.flesh', '#ffe14d');
        } else if (this.state === 'play') { this.state = 'lost'; this.winTimer = 0; this.emit('gameover'); }
      }
      return;
    }
    if (p.reloading > 0) { p.reloading -= dt; if (p.reloading <= 0) { p.ammo = p.maxAmmo; this.emit('reloaded'); } }
    // rolling
    if (p.state === 'roll') {
      p.stateT += dt;
      p.x += p.rollDir * 340 * dt;
      p.z = clamp(p.z + p.vz * dt, 0, ZMAX);
      if (p.stateT > 0.42) { p.state = 'idle'; p.anim = 'idle'; }
      this.clampToBounds(p);
      return;
    }
    if (p.state === 'interact') {
      const pr = p.interacting;
      if (!inp.action || !pr || pr.done || Math.abs(pr.x - p.x) > 90 || Math.abs(pr.z - p.z) > 60) { p.state = 'idle'; p.interacting = null; }
      else {
        pr.progress += dt / pr.interact;
        p.anim = 'interact';
        if (Math.floor(pr.progress * 8) !== Math.floor((pr.progress - dt / pr.interact) * 8)) this.emit('tick');
        if (pr.progress >= 1) { this.openProp(pr); p.state = 'idle'; p.interacting = null; }
        return;
      }
    }
    if (p.stun > 0) { p.stun -= dt; return; }
    // movement
    let mx = inp.mx, mz = inp.mz;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const spd = p.speed * (p.y > 0 ? 0.9 : 1);
    p.vx = mx * spd;
    p.vz = mz * spd * 0.72;
    if (Math.abs(mx) > 0.15 && !(inp.shoot && p.holdJ > 0.28)) p.facing = mx > 0 ? 1 : -1;
    p.x += p.vx * dt;
    p.z = clamp(p.z + p.vz * dt, 0, ZMAX);
    this.clampToBounds(p);
    // jump
    if (inp.jumpPressed && p.y <= 0) { p.vy = 560; this.emit('jump'); }
    if (p.y > 0 || p.vy > 0) { p.vy -= GRAV * dt; p.y = Math.max(0, p.y + p.vy * dt); if (p.y === 0) { p.vy = 0; this.dust(p.x, p.z, 4); } }
    // dodge roll
    if (inp.dodgePressed && p.y <= 0) {
      p.state = 'roll'; p.stateT = 0; p.anim = 'roll'; p.animT = 0; p.invul = Math.max(p.invul, 0.42);
      p.rollDir = Math.abs(mx) > 0.2 ? sign(mx) : p.facing; p.facing = p.rollDir;
      this.emit('roll'); this.dust(p.x, p.z, 6);
      return;
    }
    // shooting
    if (inp.shoot) p.holdJ += dt; else p.holdJ = 0;
    if (inp.shootPressed) this.playerShoot(p, false);
    else if (inp.shoot && p.holdJ > 0.28 && p.cool <= 0 && p.ammo > 0) this.playerShoot(p, true);
    if (p.ammo <= 0 && !(p.reloading > 0)) { p.reloading = 1.1 * (this.diff.react < 0.7 ? 1.2 : 1); this.emit('reload'); }
    if (inp.reloadPressed && p.ammo < p.maxAmmo && !(p.reloading > 0)) { p.reloading = 1.0; this.emit('reload'); }
    // dynamite
    if (inp.dynamitePressed && p.dynamite > 0) {
      p.dynamite--;
      p.anim = 'throw'; p.animT = 0; p.animLock = 0.4;
      this.throwThing('dynamite', p, p.x + p.facing * 260, p.z + mz * 60, 'good', 60 * (p.strength / 10));
    }
    // action: interact / lasso / stick up / punch
    if (inp.actionPressed) this.playerAction(p);
    // rally the gang
    if (inp.rallyPressed && p.rallyCool <= 0) {
      p.rallyCool = 12;
      this.emit('rally');
      this.say(p, 'txt.rally', '#ffd34d');
      for (const g of this.actors) if (g.kind === 'gang' && !g.dead) { g.volley = 4; g.cool = 0; g.hp = Math.min(g.maxHp, g.hp + g.maxHp * 0.25); }
    }
    // animation
    if (p.animLock > 0) p.animLock -= dt;
    else if (p.y > 0) p.anim = 'jump';
    else if (p.shotT !== undefined && this.time - p.shotT < 0.2) p.anim = p.fanning ? 'fan' : (p.quick ? 'draw' : 'shoot');
    else if (len > 0.1) p.anim = 'run';
    else p.anim = 'idle';
    // walk into the getaway horses
    if (this.objective.done && p.x > this.exitX - 30 && this.level.objective !== 'boss') this.win();
  }

  playerShoot(p, fan) {
    if (p.reloading > 0) return;
    if (p.ammo <= 0) { this.emit('dryfire'); return; }
    if (p.cool > 0 && !fan) return;
    const quick = !fan && this.time - p.lastShot > 1.3;
    p.ammo--;
    p.cool = fan ? 0.075 : 0.2;
    p.lastShot = this.time;
    p.shotT = this.time;
    p.fanning = fan; p.quick = quick;
    p.muzzle = 1;
    const dmg = 14 * (p.strength / 10) * (quick ? 2 : 1) * (fan ? 0.8 : 1) * (p.perk === 'aim' ? 1.1 : 1);
    this.fire(p, p.facing, dmg, fan ? (this.rng.next() - 0.5) * 18 : 0, 'good', 'bullet');
    this.stats.shots++;
    if (quick) { this.stats.quickdraws++; this.text(p.x, p.z, CHEST + 60, 'txt.quickdraw', '#ffe14d', 0.9); }
    this.emit('shot', { who: 'player', fan });
    if (p.ammo === 0) { p.reloading = 1.1; this.emit('reload'); }
  }

  playerAction(p) {
    // 1. objective props
    let best = null, bd = 1e9;
    for (const pr of this.props) {
      if (pr.done || !(pr.interact > 0)) continue;
      const d = Math.abs(pr.x - p.x) + Math.abs(pr.z - p.z) * 0.8;
      if (d < 110 && d < bd) { best = pr; bd = d; }
    }
    if (best) { p.state = 'interact'; p.interacting = best; this.emit('interact'); return; }
    // 2. the stagecoach
    const o = this.objective;
    if (o.type === 'stagecoach' && o.target && o.target.stopped && !o.target.done && Math.abs(o.target.x - p.x) < 120) { this.openProp(o.target); return; }
    // 3. herd animals: lasso and lead them
    for (const a of this.actors) {
      if (a.kind !== 'herd' || a.delivered) continue;
      if (Math.abs(a.x - p.x) < 130 && Math.abs(a.z - p.z) < 70) {
        if (a.led) { a.led = false; this.say(p, 'txt.whoa', '#ffffff'); }
        else { a.led = true; a.ledSlot = this.actors.filter((b) => b.led).length; this.emit('lasso'); this.say(p, 'txt.yeehaw', '#ffd34d'); }
        p.anim = 'lasso'; p.animT = 0; p.animLock = 0.5;
        return;
      }
    }
    // 4. stick up a civilian
    for (const a of this.actors) {
      if (a.kind !== 'civ' || a.robbed) continue;
      if (Math.abs(a.x - p.x) < 90 && Math.abs(a.z - p.z) < 50) {
        a.robbed = true; a.state = 'handsup'; a.stateT = 0;
        this.say(p, 'txt.handsup', '#ffffff');
        const [lo, hi] = a.def.cash;
        this.dropCash(a.x, a.z, (lo + this.rng.next() * (hi - lo)) * 2, 5);
        this.emit('stickup');
        return;
      }
    }
    // 5. punch or lasso an enemy
    let target = null; bd = 1e9;
    for (const a of this.actors) {
      if (a.team !== 'bad' || a.dead) continue;
      const dx = (a.x - p.x) * p.facing;
      if (dx < -10 || dx > 150 || Math.abs(a.z - p.z) > 26) continue;
      if (dx < bd) { bd = dx; target = a; }
    }
    if (target && bd < 52) {
      p.anim = 'punch'; p.animT = 0; p.animLock = 0.3;
      this.damage(target, 16 * (p.strength / 10), p, { knock: 220, kind: 'punch' });
      this.emit('punch');
    } else {
      p.anim = 'lasso'; p.animT = 0; p.animLock = 0.5;
      this.emit('lasso');
      if (target && target.kind !== 'boss') { target.stun = 2.4; target.lassoed = 2.4; this.text(target.x, target.z, 110, 'txt.tied', '#ffffff', 0.8); }
    }
  }

  clampToBounds(a) {
    const lo = this.lock ? this.lock.x0 + 30 : 30;
    const hi = this.lock ? this.lock.x1 - 30 : this.length - 30;
    a.x = clamp(a.x, lo, hi);
  }

  // --- gang members ------------------------------------------------------------------------
  updateGang(g, dt) {
    const p = this.player;
    g.cool -= dt;
    g.invul = Math.max(0, g.invul - dt);
    if (g.dead) {
      g.deadT += dt;
      if (g.deadT > 8) { g.dead = false; g.hp = g.maxHp * 0.4; g.deadT = 0; g.invul = 1.5; this.say(g, 'txt.flesh', '#ffe14d'); }
      return;
    }
    if (g.stun > 0) { g.stun -= dt; return; }
    // nearest enemy
    let tgt = null, bd = 1e9;
    for (const a of this.actors) {
      if (a.team !== 'bad' || a.dead) continue;
      const d = Math.abs(a.x - g.x) + Math.abs(a.z - g.z) * 2;
      if (d < bd) { bd = d; tgt = a; }
    }
    for (const pr of this.props) if (pr.enemy && !pr.done) { const d = Math.abs(pr.x - g.x) + Math.abs(pr.z - g.z) * 2; if (d < bd) { bd = d; tgt = pr; } }
    let tx, tz;
    if (tgt && bd < 650) {
      tx = tgt.x - sign(tgt.x - g.x) * (140 + g.slot * 20);
      tz = tgt.z + (g.slot - 1.5) * 6;
      g.facing = tgt.x > g.x ? 1 : -1;
      if (Math.abs(tz - g.z) < 16 && g.cool <= 0 && Math.abs(tgt.x - g.x) < 520) {
        const dmg = (7 + this.level.n * 0.35) * (g.volley > 0 ? 1.4 : 1);
        if (g.weapon === 'shotgun') for (let i = -1; i <= 1; i++) this.fire(g, g.facing, dmg * 0.6, i * 9, 'good', 'pellet');
        else this.fire(g, g.facing, dmg, 0, 'good', 'bullet');
        g.shotT = this.time; g.muzzle = 1;
        this.emit('shot', { who: 'gang' });
        if (g.volley > 0) { g.volley--; g.cool = 0.18; } else g.cool = 1.1 + this.rng.next() * 0.8;
      }
    } else {
      tx = p.x - p.facing * (70 + g.slot * 45);
      tz = clamp(p.z + (g.slot % 2 ? 50 : -50), 0, ZMAX);
      if (Math.abs(tx - g.x) > 6) g.facing = tx > g.x ? 1 : -1;
    }
    this.moveToward(g, tx, tz, g.speed, dt);
    // keep up when far behind
    if (Math.abs(p.x - g.x) > 700) { g.x = p.x - p.facing * 200; }
  }

  moveToward(a, tx, tz, spd, dt) {
    const dx = tx - a.x, dz = tz - a.z;
    const d = Math.hypot(dx, dz * 1.4);
    if (d > 8) {
      a.vx = (dx / d) * spd; a.vz = (dz / d) * spd * 0.7;
      a.x += a.vx * dt; a.z = clamp(a.z + a.vz * dt, 0, ZMAX);
      a.moving = true;
    } else { a.vx = 0; a.vz = 0; a.moving = false; }
    if (this.lock && a.team === 'good') this.clampToBounds(a);
  }

  // --- enemies --------------------------------------------------------------------------
  nearestGood(a) {
    let tgt = null, bd = 1e9;
    for (const b of this.actors) {
      if (b.team !== 'good' || b.dead) continue;
      const d = Math.abs(b.x - a.x) + Math.abs(b.z - a.z) * 1.5 + (b.kind === 'player' ? -120 : 0);
      if (d < bd) { bd = d; tgt = b; }
    }
    return tgt;
  }

  updateEnemy(a, dt) {
    a.invul = Math.max(0, a.invul - dt);
    if (a.dead) { a.deadT += dt; return; }
    if (a.stun > 0) { a.stun -= dt; a.anim = a.lassoed > 0 ? 'hurt' : a.anim; a.lassoed = Math.max(0, (a.lassoed || 0) - dt); return; }
    if (a.hitT > 0) { a.hitT -= dt; a.x += a.vx * dt; a.vx *= 0.9; this.clampEnemy(a); return; }
    const def = a.def;
    const tgt = this.nearestGood(a);
    if (!tgt) { a.anim = 'idle'; return; }
    a.cool -= dt * (this.drumBuff && def.weapon === 'musket' ? 1.5 : 1);
    const dx = tgt.x - a.x, dz = tgt.z - a.z;
    if (a.state === 'aim') {
      a.stateT += dt;
      a.facing = dx > 0 ? 1 : -1;
      a.anim = 'aim';
      if (a.stateT > 0.55 * this.diff.aimTime) {
        a.state = 'idle';
        a.cool = def.rate * (0.8 + this.rng.next() * 0.5) / Math.max(0.6, this.diff.acc);
        if (def.ai === 'thrower') {
          a.anim = 'throw'; a.animT = 0; a.animLock = 0.4;
          this.throwThing(def.throws || 'bottle', a, tgt.x, tgt.z, 'bad', def.dmg * this.diff.dmg);
        } else {
          const miss = this.rng.next() > this.diff.acc * 0.75 ? (this.rng.next() < 0.5 ? -1 : 1) * (18 + this.rng.next() * 16) : 0;
          const pellets = def.pellets || 1;
          for (let i = 0; i < pellets; i++) this.fire(a, a.facing, def.dmg * this.diff.dmg, miss + (pellets > 1 ? (i - (pellets - 1) / 2) * 11 : 0), 'bad', pellets > 1 ? 'pellet' : def.weapon === 'musket' ? 'ball' : 'bullet');
          a.shotT = this.time; a.muzzle = 1;
          this.emit('shot', { who: 'enemy', weapon: def.weapon });
        }
      }
      return;
    }
    if (a.state === 'swing') {
      a.stateT += dt;
      a.anim = def.weapon === 'none' ? 'punch' : 'swing';
      if (a.stateT > 0.3 * this.diff.react && !a.swung) {
        a.swung = true;
        if (Math.abs(tgt.x - a.x) < def.range + 14 && Math.abs(tgt.z - a.z) < 26 && Math.abs(tgt.y) < 40) this.damage(tgt, def.dmg * this.diff.dmg, a, { knock: 160, kind: 'melee' });
        this.emit('swing');
      }
      if (a.stateT > 0.55) { a.state = 'idle'; a.swung = false; a.cool = def.rate * (0.8 + this.rng.next() * 0.4) * this.diff.react; }
      return;
    }
    if (def.ai === 'civilian') { // drummers buff the soldiers and keep away
      this.drumBuff = true;
      const away = a.x + (dx > 0 ? -1 : 1) * 200;
      this.moveToward(a, away, clamp(a.z + Math.sin(this.time + a.seed) * 30, 0, ZMAX), a.speed * 0.6, dt);
      a.facing = dx > 0 ? 1 : -1; a.anim = 'play';
      this.clampEnemy(a);
      if (this.rng.next() < dt * 0.8) this.emit('drum');
      return;
    }
    if (def.ai === 'melee') {
      const tx = tgt.x - sign(dx || 1) * (def.range * 0.7);
      const tz = tgt.z;
      this.moveToward(a, tx, tz, a.speed * (def.charge && Math.abs(dx) > 200 ? 1.6 : 1), dt);
      a.facing = dx > 0 ? 1 : -1;
      if (Math.abs(dx) < def.range + 10 && Math.abs(dz) < 20 && a.cool <= 0) { a.state = 'swing'; a.stateT = 0; a.animT = 0; }
    } else {
      // gunners and throwers keep their distance and line up
      const side = a.x < tgt.x ? -1 : 1;
      const tx = tgt.x + side * a.pref;
      const aligned = Math.abs(dz) < 14;
      const tz = a.cool < 0.8 ? tgt.z : clamp(tgt.z + a.zOff * 2, 0, ZMAX);
      this.moveToward(a, tx, tz, a.speed, dt);
      a.facing = dx > 0 ? 1 : -1;
      if ((aligned || def.ai === 'thrower') && Math.abs(dx) < def.range && a.cool <= 0 && this.onScreen(a)) { a.state = 'aim'; a.stateT = 0; }
    }
    this.clampEnemy(a);
    a.anim = a.moving ? 'walk' : 'idle';
  }

  onScreen(a) { return a.x > this.camX - 20 && a.x < this.camX + this.viewW + 20; }

  clampEnemy(a) {
    if (this.lock) a.x = clamp(a.x, this.lock.x0 + 20, this.lock.x1 - 20);
    else a.x = clamp(a.x, 20, this.length - 20);
  }

  updateAnimal(a, dt) {
    a.invul = Math.max(0, a.invul - dt);
    if (a.dead) { a.deadT += dt; return; }
    if (a.stun > 0) { a.stun -= dt; a.anim = 'hurt'; return; }
    if (a.hitT > 0) { a.hitT -= dt; a.x += a.vx * dt; a.vx *= 0.9; this.clampEnemy(a); return; }
    const def = a.def;
    const tgt = this.nearestGood(a);
    if (!tgt) return;
    a.cool -= dt;
    const dx = tgt.x - a.x, dz = tgt.z - a.z;
    a.facing = dx > 0 ? 1 : -1;
    if (a.state === 'attack') {
      a.stateT += dt;
      a.anim = 'attack';
      if (def.big) { if (a.stateT < 0.5) return; }
      else { a.x += a.facing * 220 * dt; }
      if (!a.swung && a.stateT > (def.big ? 0.6 : 0.15)) {
        a.swung = true;
        if (Math.abs(tgt.x - a.x) < def.range + 30 && Math.abs(tgt.z - a.z) < 30) this.damage(tgt, def.dmg * this.diff.dmg, a, { knock: def.big ? 300 : 120, kind: 'claw' });
        this.emit(def.big ? 'roar' : 'bark');
      }
      if (a.stateT > (def.big ? 1.0 : 0.45)) { a.state = 'idle'; a.swung = false; a.cool = def.rate * this.diff.react * (0.8 + this.rng.next() * 0.5); }
      this.clampEnemy(a);
      return;
    }
    const close = Math.abs(dx) < def.range + 25 && Math.abs(dz) < 20;
    if (close && a.cool <= 0) { a.state = 'attack'; a.stateT = 0; a.animT = 0; if (def.big) this.emit('roar'); return; }
    const spd = a.speed * (a.cool > 0 && Math.abs(dx) < 120 ? 0.5 : 1);
    this.moveToward(a, tgt.x - sign(dx || 1) * def.range * 0.8, tgt.z + (a.cool > 0 ? a.zOff : 0), spd, dt);
    this.clampEnemy(a);
    a.anim = a.moving ? (spd > 100 ? 'run' : 'walk') : 'idle';
    if (a.animal.startsWith('wolf') && this.rng.next() < dt * 0.06) { a.anim = 'howl'; this.emit('howl'); }
  }

  updateCiv(a, dt) {
    if (a.sitting) { a.anim = 'play'; return; }
    a.stateT += dt;
    if (a.state === 'handsup') {
      a.anim = 'cower';
      if (a.stateT > 1.4) { a.state = 'flee'; a.stateT = 0; }
      return;
    }
    const p = this.player;
    const danger = this.actors.some((b) => b.team === 'bad' && !b.dead && Math.abs(b.x - a.x) < 500);
    if (a.state === 'flee' || (a.robbed && a.stateT > 0)) {
      const dir = a.x < p.x ? -1 : 1;
      a.facing = dir;
      a.x += dir * a.speed * dt;
      a.anim = 'run';
      return;
    }
    if (danger || Math.abs(p.x - a.x) < 160) { a.anim = 'cower'; a.facing = p.x > a.x ? 1 : -1; return; }
    const tx = a.home + Math.sin(this.time * 0.3 + a.seed) * 80;
    this.moveToward(a, tx, a.z, 40, dt);
    a.facing = a.vx >= 0 ? 1 : -1;
    a.anim = a.moving ? 'walk' : 'idle';
  }

  updateHerd(a, dt) {
    if (a.delivered) { a.anim = 'eat'; return; }
    const p = this.player;
    if (a.led) {
      const tx = p.x - p.facing * (80 + a.ledSlot * 46);
      const tz = clamp(p.z + ((a.ledSlot % 2) ? 40 : -40), 0, ZMAX);
      this.moveToward(a, tx, tz, Math.max(150, Math.abs(p.vx) + 20), dt);
      a.facing = a.vx >= 0 ? 1 : -1;
      a.anim = a.moving ? (Math.abs(a.vx) > 120 ? 'run' : 'walk') : 'idle';
      const o = this.objective;
      if (o.corral && a.x > o.corral.x - 90) {
        a.led = false; a.delivered = true; a.x = o.corral.x - 60 + this.rng.next() * 120; a.z = 10 + this.rng.next() * 30;
        o.have++;
        this.text(a.x, a.z, 90, 'txt.rustled', '#ffd34d', 1);
        this.stats.loot += 300 + this.level.n * 20; this.emit('cash', { big: true });
        this.emit(a.animal.startsWith('cow') ? 'moo' : 'neigh');
      }
      return;
    }
    // graze and wander; bolt from gunfire
    a.wander -= dt;
    if (a.scared > 0) { a.scared -= dt; a.x += a.facing * 160 * dt; a.anim = 'run'; this.clampEnemy(a); return; }
    if (a.wander < 0) { a.wander = 2 + this.rng.next() * 4; a.goal = clamp(a.x + (this.rng.next() - 0.5) * 200, 100, this.length - 300); a.goalZ = 20 + this.rng.next() * 160; }
    this.moveToward(a, a.goal ?? a.x, a.goalZ ?? a.z, 30, dt);
    if (a.moving) a.facing = a.vx >= 0 ? 1 : -1;
    a.anim = a.moving ? 'walk' : 'eat';
    if (this.rng.next() < dt * 0.04) this.emit(a.animal.startsWith('cow') ? 'moo' : 'neigh');
  }

  // --- bosses ----------------------------------------------------------------------------
  updateBoss(a, dt) {
    a.invul = Math.max(0, a.invul - dt);
    if (a.dead) { a.deadT += dt; return; }
    if (a.hitT > 0) { a.hitT -= dt; }
    const tgt = this.player.dead ? this.nearestGood(a) : this.player;
    if (!tgt) return;
    a.cool -= dt;
    a.stateT += dt;
    const dx = tgt.x - a.x, dz = tgt.z - a.z;
    const hpk = a.hp / a.maxHp;
    const dmg = a.def.dmg * this.diff.dmg;
    const id = a.bossId;
    if (a.state === 'charge') {
      a.x += a.chargeDir * (id === 'grizzelda' ? 420 : 380) * dt;
      a.anim = 'run';
      if (Math.abs(tgt.x - a.x) < 60 && Math.abs(tgt.z - a.z) < 34 && !a.hitDone) { a.hitDone = true; this.damage(tgt, dmg * 1.4, a, { knock: 420, kind: 'charge' }); }
      if (this.rng.next() < dt * 10) this.dust(a.x, a.z, 3);
      const lo = this.lock ? this.lock.x0 + 60 : 0, hi = this.lock ? this.lock.x1 - 60 : this.length;
      if (a.x < lo || a.x > hi || a.stateT > 2.2) { a.x = clamp(a.x, lo, hi); a.state = 'idle'; a.stateT = 0; a.cool = 1.2 * this.diff.react; this.shake = 0.5; this.emit('thud'); }
      return;
    }
    if (a.state === 'windup') {
      a.anim = id === 'grizzelda' ? 'stand' : 'aim';
      a.facing = dx > 0 ? 1 : -1;
      if (a.stateT > 0.6 * this.diff.aimTime) { a.state = a.next; a.stateT = 0; a.hitDone = false; a.chargeDir = a.facing; if (a.next === 'charge') this.emit(id === 'grizzelda' ? 'roar' : 'yell'); }
      return;
    }
    if (a.state === 'swipe') {
      a.anim = 'attack';
      if (a.stateT > 0.35 && !a.hitDone) {
        a.hitDone = true;
        this.emit(id === 'grizzelda' ? 'roar' : 'swing');
        if (Math.abs(dx) < 120 && Math.abs(dz) < 40) this.damage(tgt, dmg * 1.2, a, { knock: 380, kind: 'claw' });
      }
      if (a.stateT > 0.8) { a.state = 'idle'; a.stateT = 0; a.cool = 0.9 * this.diff.react; }
      return;
    }
    if (a.state === 'burst') {
      a.anim = 'shoot'; a.facing = dx > 0 ? 1 : -1;
      a.burstT = (a.burstT || 0) - dt;
      if (a.burstT <= 0 && a.burstN > 0) {
        a.burstN--; a.burstT = id === 'moneybags' && a.mounted ? 0.09 : 0.16;
        const spread = a.weapon === 'shotgun' ? [-14, 0, 14] : [(this.rng.next() - 0.5) * 24];
        for (const s of spread) this.fire(a, a.facing, dmg * (a.weapon === 'shotgun' ? 0.6 : 0.5), dz * 0 + s, 'bad', a.weapon === 'shotgun' ? 'pellet' : 'bullet', a.mounted ? 95 : undefined);
        a.shotT = this.time; a.muzzle = 1; this.emit('shot', { who: 'boss', weapon: a.weapon });
      }
      if (a.burstN <= 0) { a.state = 'idle'; a.stateT = 0; a.cool = 1.0 * this.diff.react; }
      return;
    }
    // idle: pick the next move
    const pref = id === 'grizzelda' ? 0 : 280;
    const tx = tgt.x + (a.x < tgt.x ? -pref : pref);
    this.moveToward(a, tx, tgt.z + Math.sin(this.time * 1.3) * 30, a.speed, dt);
    a.facing = dx > 0 ? 1 : -1;
    this.clampEnemy(a);
    a.anim = a.moving ? 'walk' : 'idle';
    if (a.cool > 0) return;
    a.pattern++;
    const r = this.rng.next();
    switch (id) {
      case 'buford':
        if (r < 0.35) { a.state = 'windup'; a.next = 'charge'; a.stateT = 0; this.say(a, 'boss.buford.belly', '#ffd34d'); }
        else if (r < 0.85) { a.state = 'burst'; a.burstN = hpk < 0.5 ? 3 : 2; a.stateT = 0; }
        else { this.summon('deputy', 2); this.say(a, 'boss.buford.call', '#ffd34d'); a.cool = 2; }
        break;
      case 'fussbottom':
        if (r < 0.3) { a.state = 'windup'; a.next = 'charge'; a.stateT = 0; this.say(a, 'boss.colonel.charge', '#ffd34d'); }
        else if (r < 0.55) { this.summon('soldier', hpk < 0.5 ? 3 : 2, true); this.say(a, 'boss.colonel.volley', '#ffd34d'); a.cool = 2.5; }
        else if (r < 0.8) { for (let i = 0; i < 3; i++) this.throwThing('cannonball', a, tgt.x + (i - 1) * 90, clamp(tgt.z + (this.rng.next() - 0.5) * 80, 0, ZMAX), 'bad', dmg * 1.6, i * 0.25); this.emit('cannon'); a.cool = 2.2; }
        else { a.state = 'swipe'; a.stateT = 0; a.anim = 'swing'; }
        break;
      case 'grizzelda':
        if (r < 0.35) { a.state = 'windup'; a.next = 'charge'; a.stateT = 0; }
        else if (r < 0.65 && Math.abs(dx) < 220) { a.state = 'swipe'; a.stateT = 0; }
        else if (r < 0.82) { for (let i = 0; i < 3; i++) this.throwThing('basket', a, tgt.x + (i - 1) * 70, tgt.z, 'bad', dmg, i * 0.2); this.say(a, 'boss.griz.picnic', '#ffd34d'); a.cool = 2; }
        else { this.summon('wolf', 2); this.emit('roar'); this.say(a, 'boss.griz.roar', '#ffd34d'); a.cool = 2.5; }
        break;
      case 'moneybags':
        if (a.mounted) {
          if (r < 0.4) { a.state = 'burst'; a.burstN = 10; a.stateT = 0; this.say(a, 'boss.baron.gatling', '#ffd34d'); }
          else if (r < 0.7) { for (let i = 0; i < 5; i++) this.throwThing('dynamite', a, tgt.x + (i - 2) * 70, clamp(tgt.z + (this.rng.next() - 0.5) * 120, 0, ZMAX), 'bad', dmg * 1.4, i * 0.15); a.cool = 2.4; }
          else { a.state = 'windup'; a.next = 'charge'; a.stateT = 0; }
          if (hpk < 0.55) {
            a.mounted = false; a.phase = 2; this.shake = 1; this.explode(a.x, a.z, 'bad', 0, 140, true);
            this.say(a, 'boss.baron.phase2', '#ffd34d'); this.emit('phase2'); a.speed = 120; a.state = 'idle'; a.cool = 1.5;
          }
        } else {
          if (r < 0.45) { a.state = 'burst'; a.burstN = 6; a.stateT = 0; }
          else if (r < 0.7) { for (let i = 0; i < 3; i++) this.throwThing('moneybomb', a, tgt.x + (i - 1) * 80, tgt.z, 'bad', dmg * 1.4, i * 0.2); a.cool = 1.8; }
          else if (r < 0.85) { this.summon('thug', 2); this.say(a, 'boss.baron.minions', '#ffd34d'); a.cool = 2; }
          else { a.state = 'windup'; a.next = 'charge'; a.stateT = 0; }
        }
        break;
    }
  }

  summon(type, n, volley) {
    const living = this.actors.filter((b) => b.team === 'bad' && !b.dead && b.kind !== 'boss').length;
    if (living > 6) return;
    for (let i = 0; i < n; i++) {
      const left = i % 2 === 0;
      const x = this.lock ? (left ? this.lock.x0 + 30 : this.lock.x1 - 30) : this.player.x + (left ? -500 : 500);
      const e = this.spawnEnemy(type, x, 30 + this.rng.next() * 140);
      if (volley) e.cool = 2.5;
    }
  }

  // --- combat helpers -----------------------------------------------------------------------
  fire(a, dir, dmg, zOff, team, kind, height) {
    const y = height ?? (CHEST * (a.scale || 1) + (a.y || 0));
    this.shots.push({ x: a.x + dir * 34 * (a.scale || 1), z: a.z, z0: a.z + zOff, y, vx: dir * (kind === 'ball' ? 900 : 1150), team, dmg, kind, life: 1.4, owner: a.id, zv: zOff });
    this.fx.push({ kind: 'smoke', x: a.x + dir * 40, z: a.z, y: y + 4, vx: dir * 20, vy: 25, t: 0, life: 0.7, size: 7 });
  }

  throwThing(kind, a, tx, tz, team, dmg, delay = 0) {
    const dist = tx - a.x;
    const flight = kind === 'cannonball' ? 1.4 : 0.9 + Math.min(0.5, Math.abs(dist) / 900);
    const sx = kind === 'cannonball' ? a.x + (this.lock ? 0 : 0) : a.x;
    this.throws.push({
      kind, x: sx, z: a.z, y: kind === 'cannonball' ? 260 : 70, tx, tz, vx: (tx - sx) / flight, vz: (tz - a.z) / flight,
      vy: kind === 'cannonball' ? -50 : (GRAV * flight) / 2 - 70 / flight, team, dmg, fuse: kind === 'dynamite' ? flight + 0.35 : 99, t: -delay, flight, owner: a.id,
    });
    if (delay <= 0) this.emit('throw', { kind });
  }

  damage(t, amount, src, o = {}) {
    if (!t || t.dead || t.invul > 0) return false;
    if (t.kind === 'civ' || t.kind === 'herd' || t.kind === 'mount') { if (t.kind === 'herd') { t.scared = 1.5; t.facing = src && src.x < t.x ? 1 : -1; } return false; }
    if (t.prop) return false;
    t.hp -= amount;
    t.flash = 1;
    if (src && src.team === 'good' && t.team === 'bad') this.stats.hits++;
    const dir = src ? (t.x >= src.x ? 1 : -1) : 1;
    if (t.kind !== 'boss') {
      t.hitT = 0.22; t.vx = dir * (o.knock || 90); t.anim = 'hurt'; t.animT = 0;
      if (t.state === 'aim' || t.state === 'swing') { t.state = 'idle'; t.cool = Math.max(t.cool, 0.4); }
    }
    this.text(t.x + (Math.random() - 0.5) * 20, t.z, 100 * (t.scale || 1), Math.round(amount).toString(), t.team === 'good' ? '#ff6a5a' : '#ffffff', 0.7, true);
    for (let i = 0; i < 4; i++) this.fx.push({ kind: 'star', x: t.x, z: t.z, y: 60, vx: (Math.random() - 0.5) * 200, vy: 150 + Math.random() * 150, t: 0, life: 0.5, size: 3, color: '#ffe14d' });
    if (t.team === 'good') { this.shake = Math.min(1, this.shake + 0.3); this.emit('hurt', { who: t.kind }); }
    else this.emit('hit', { kind: o.kind });
    if (t.hp <= 0) this.kill(t, src);
    return true;
  }

  kill(t, src) {
    t.dead = true; t.deadT = 0; t.hp = 0; t.anim = t.animal ? 'dead' : 'ko'; t.animT = 0;
    if (t.kind === 'player') { this.emit('playerDown'); this.shake = 1; return; }
    if (t.kind === 'gang') { this.emit('gangDown'); this.say(t, 'txt.ouch', '#ffffff'); return; }
    this.stats.kills++;
    const def = t.def || {};
    const sc = (def.score || 100) * this.diff.score;
    this.stats.score += sc;
    this.emit('ko', { animal: !!t.animal, kind: t.kind });
    // hats fly off and cash pops out
    if (!t.animal) this.fx.push({ kind: 'hat', x: t.x, z: t.z, y: 100, vx: (Math.random() - 0.5) * 120, vy: 380, t: 0, life: 1.6, size: 1, color: t.look.hatColor });
    if (def.cash) { const [lo, hi] = def.cash; if (hi > 0) this.dropCash(t.x, t.z, (lo + this.rng.next() * (hi - lo)) * this.diff.loot, 3); }
    if (def.gold && this.rng.chance(0.5)) this.pickups.push({ kind: 'gold', x: t.x, z: t.z, y: 40, vy: 300, vx: (this.rng.next() - 0.5) * 100, value: 80 + this.level.n * 8, t: 0 });
    if (this.rng.chance(0.12 * (this.diff.loot))) this.pickups.push({ kind: this.rng.chance(0.6) ? 'beans' : 'dynamite', x: t.x, z: t.z, y: 40, vy: 320, vx: 0, t: 0 });
    if (t.kind === 'rival') { this.say(t, 'txt.surrender', '#ffffff'); this.dropCash(t.x, t.z, 800 + this.level.n * 40, 10); }
    if (t.kind === 'boss') { this.emit('bossDown'); this.shake = 1.2; this.dropCash(t.x, t.z, 2500 + this.level.n * 100, 16); this.win(true); }
  }

  explode(x, z, team, dmg, radius, big) {
    this.fx.push({ kind: 'boom', x, z, y: 20, t: 0, life: 0.6, size: radius });
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * Math.PI * 2;
      this.fx.push({ kind: i % 3 ? 'smoke' : 'debris', x, z, y: 20, vx: Math.cos(a) * (100 + Math.random() * 200), vy: 150 + Math.random() * 350, vz: Math.sin(a) * 60, t: 0, life: 0.8 + Math.random() * 0.8, size: 6 + Math.random() * 10, color: '#7a5a3a' });
    }
    this.shake = Math.min(1.4, this.shake + (big ? 1 : 0.6));
    this.emit('boom', { big });
    for (const a of this.actors) {
      if (a.dead) continue;
      const d = Math.hypot(a.x - x, (a.z - z) * 1.3);
      if (d > radius) continue;
      if (a.team === team) { if (a.kind === 'player' && dmg > 0) this.damage(a, dmg * 0.25, null, { knock: 200 }); continue; }
      if (dmg > 0) this.damage(a, dmg * (1 - d / (radius * 1.5)), { x, team }, { knock: 320, kind: 'boom' });
      if (a.kind === 'herd') { a.scared = 2; a.facing = a.x > x ? 1 : -1; }
    }
    for (const pr of this.props) {
      if (pr.done) continue;
      const d = Math.hypot(pr.x - x, (pr.z - z) * 1.3);
      if (d > radius + 40) continue;
      if (pr.dynamite && team === 'good') this.openProp(pr);
      if (pr.enemy && team === 'good') { pr.hp -= dmg; if (pr.hp <= 0) this.destroyProp(pr); }
    }
  }

  openProp(pr) {
    if (pr.done) return;
    pr.done = true; pr.open = 0.01;
    const loot = pr.loot * this.diff.loot * (this.player.perk === 'loot' ? 1.2 : 1);
    if (pr.kind === 'register') this.emit('kaching');
    else this.emit('vault');
    const bags = pr.kind === 'vault' ? 8 : pr.kind === 'safe' ? 5 : 3;
    for (let i = 0; i < bags; i++) this.pickups.push({ kind: 'bag', x: pr.x + (this.rng.next() - 0.5) * 40, z: clamp(pr.z + 30 + this.rng.next() * 40, 0, ZMAX), y: 40, vy: 300 + this.rng.next() * 200, vx: (this.rng.next() - 0.3) * 220, value: loot / bags, t: 0 });
    this.text(pr.x, pr.z, 120, pr.kind === 'register' ? 'txt.kaching' : 'txt.jackpot', '#ffd34d', 1.3);
    const o = this.objective;
    if (pr.coffin || pr.gold) { o.have++; if (pr.gold) pr.gone = true; }
    else if (o.target === pr || pr.kind === 'stagecoach') { o.done = true; this.emit('objective'); this.goArrow = 4; }
    if (o.car && o.target === pr) o.car.open = 1;
  }

  destroyProp(pr) {
    pr.done = true; pr.gone = true;
    this.explode(pr.x, pr.z, 'none', 0, 90, true);
    this.stats.kills++; this.stats.score += 300 * this.diff.score;
  }

  dropCash(x, z, value, n) {
    for (let i = 0; i < n; i++) this.pickups.push({ kind: value / n > 120 ? 'bag' : 'cash', x, z: clamp(z + (this.rng.next() - 0.5) * 30, 0, ZMAX), y: 50, vy: 260 + this.rng.next() * 200, vx: (this.rng.next() - 0.5) * 220, value: value / n, t: 0 });
  }

  say(a, key, color) { this.texts.push({ key, x: a.x, z: a.z, y: 135 * (a.scale || 1), t: 0, life: 1.6, color, size: 1, bubble: true, follow: a }); }
  text(x, z, y, key, color, size = 1, raw = false) { this.texts.push({ key, raw, x, z, y, t: 0, life: 1.1, color, size }); }
  dust(x, z, n) { for (let i = 0; i < n; i++) this.fx.push({ kind: 'dust', x: x + (Math.random() - 0.5) * 20, z, y: 2, vx: (Math.random() - 0.5) * 80, vy: 30 + Math.random() * 40, t: 0, life: 0.6, size: 6 + Math.random() * 6 }); }

  // --- per-frame systems ----------------------------------------------------------------
  updateActorsAnim(dt) {
    for (const a of this.actors) {
      if (a.prevAnim !== a.anim) { a.prevAnim = a.anim; a.animT = 0; }
      a.animT += dt;
      a.flash = Math.max(0, a.flash - dt * 6);
      a.muzzle = Math.max(0, (a.muzzle || 0) - dt * 14);
    }
  }

  updateProps(dt) {
    for (const pr of this.props) {
      pr.t += dt;
      if (pr.open > 0 && pr.open < 1) pr.open = Math.min(1, pr.open + dt * 3);
      pr.cracking = !pr.done && this.player.interacting === pr;
      if (pr.kind === 'tumbleweed') { pr.x += pr.vx * dt; if (pr.x < -100) pr.x = this.length + 100; }
      if (pr.kind === 'cannon' && !pr.done) {
        pr.recoil = Math.max(0, pr.recoil - dt * 2);
        pr.cool -= dt;
        const p = this.player;
        if (pr.cool <= 0 && Math.abs(p.x - pr.x) < 800 && this.onScreen(pr)) {
          pr.cool = pr.def.rate * this.diff.react * (0.8 + this.rng.next() * 0.4);
          pr.recoil = 1; pr.facing = p.x > pr.x ? 1 : -1;
          this.throwThing('cannonball', pr, p.x, p.z, 'bad', pr.def.dmg * this.diff.dmg);
          this.emit('cannon'); this.shake = Math.min(1, this.shake + 0.3);
        }
      }
      if (pr.kind === 'stagecoach' && !pr.done) this.updateCoach(pr, dt);
    }
  }

  updateCoach(c, dt) {
    const p = this.player;
    c.t += 0;
    if (c.stopped) { c.speed = 0; return; }
    const ahead = c.x - p.x;
    // keep a teasing distance ahead of the player; stop at arenas
    let target = ahead > 520 ? 0 : ahead < 220 ? 170 : 120;
    if (this.lock && c.x > this.lock.x1 - 120) target = 0;
    if (c.x > this.length - 300) target = 0;
    c.speed = lerp(c.speed, target, dt * 2);
    c.x += c.speed * dt;
    c.messengerTimer -= dt;
    if (c.messengerTimer <= 0 && c.speed > 40) {
      c.messengerTimer = 7 * this.diff.react + 3;
      const e = this.spawnEnemy('messenger', c.x + 30, clamp(c.z + 40, 0, ZMAX));
      e.facing = -1;
      this.emit('yell');
    }
    if (this.rng.next() < dt * 8 && c.speed > 30) this.dust(c.x - 40, c.z, 1);
  }

  updateShots(dt) {
    for (const s of this.shots) {
      s.life -= dt;
      s.x += s.vx * dt;
      s.z += (s.z0 - s.z) * Math.min(1, dt * 8);
      if (s.x < this.camX - 200 || s.x > this.camX + this.viewW + 200) s.life = 0;
      if (s.life <= 0) continue;
      // props: stagecoach, cannons
      for (const pr of this.props) {
        if (s.team !== 'good' || pr.done) continue;
        if ((pr.kind === 'stagecoach' || pr.enemy) && Math.abs(pr.x - s.x) < (pr.kind === 'stagecoach' ? 60 : 30) && Math.abs(pr.z - s.z) < 40) {
          pr.hp -= s.dmg; pr.flash = 1; s.life = 0;
          this.fx.push({ kind: 'spark', x: s.x, z: s.z, y: s.y, t: 0, life: 0.2, size: 6 });
          this.emit('ricochet');
          if (pr.kind === 'stagecoach' && pr.hp <= 0 && !pr.stopped) { pr.stopped = true; this.say(pr, 'txt.whoa', '#ffffff'); this.emit('neigh'); this.text(pr.x, pr.z, 140, 'txt.robit', '#ffd34d', 1.1); }
          else if (pr.enemy && pr.hp <= 0) this.destroyProp(pr);
          break;
        }
      }
      if (s.life <= 0) continue;
      for (const a of this.actors) {
        if (a.dead || a.team === s.team || a.id === s.owner) continue;
        if (a.team === 'neutral' && a.kind !== 'herd') continue;
        const w = a.animal ? (a.def && a.def.big ? 40 : 30) * (a.scale || 1) : 16 * (a.scale || 1);
        if (Math.abs(a.x - s.x) > w + 10 || Math.abs(a.z - s.z) > 14 * (a.scale || 1) + 2) continue;
        const top = (a.animal ? 70 : 100) * (a.scale || 1) * (a.look && a.look.scale ? a.look.scale : 1) + a.y;
        if (s.y < a.y - 5 || s.y > top) continue;
        if (a.kind === 'herd') { a.scared = 1.5; continue; }
        if (a.invul > 0) continue;
        s.life = 0;
        this.damage(a, s.dmg, this.actors.find((b) => b.id === s.owner) || { x: s.x - s.vx, team: s.team }, { knock: s.kind === 'pellet' ? 140 : 80, kind: 'shot' });
        break;
      }
    }
    this.shots = this.shots.filter((s) => s.life > 0);
  }

  updateThrows(dt) {
    for (const th of this.throws) {
      th.t += dt;
      if (th.t < 0) continue;
      if (!th.emitted) { th.emitted = true; if (th.t > 0.01) this.emit('throw', { kind: th.kind }); }
      th.x += th.vx * dt; th.z = clamp(th.z + th.vz * dt, -10, ZMAX + 10);
      th.vy -= (th.kind === 'cannonball' ? GRAV * 0.25 : GRAV) * dt;
      th.y += th.vy * dt;
      if (th.y <= 0) {
        th.y = 0;
        if (th.kind === 'dynamite') { th.vx *= 0.5; th.vz *= 0.5; th.vy = Math.abs(th.vy) * 0.3; if (th.vy < 40) { th.vx = 0; th.vz = 0; th.vy = 0; } }
        else {
          th.done = true;
          if (th.kind === 'bottle') { this.emit('glass'); this.splash(th.x, th.z); this.areaHit(th, 40); }
          else if (th.kind === 'basket') { this.emit('thud'); this.areaHit(th, 60); for (let i = 0; i < 6; i++) this.fx.push({ kind: 'debris', x: th.x, z: th.z, y: 10, vx: (Math.random() - 0.5) * 200, vy: 200 + Math.random() * 200, t: 0, life: 0.9, size: 5, color: i % 2 ? '#d8243b' : '#f2c94c' }); }
          else this.explode(th.x, th.z, th.team, th.dmg, th.kind === 'cannonball' ? 85 : 75, false);
        }
      }
      if (th.kind === 'dynamite') { th.fuse -= dt; if (th.fuse <= 0) { th.done = true; this.explode(th.x, th.z, th.team, th.dmg, 95, true); } }
      else if (th.kind === 'bottle' && th.team === 'bad') {
        for (const a of this.actors) if (a.team === 'good' && !a.dead && Math.abs(a.x - th.x) < 20 && Math.abs(a.z - th.z) < 18 && th.y > a.y && th.y < a.y + 100) { th.done = true; this.emit('glass'); this.splash(th.x, th.z); this.damage(a, th.dmg, { x: th.x - th.vx, team: 'bad' }, { knock: 100 }); break; }
      }
    }
    this.throws = this.throws.filter((t) => !t.done);
  }

  areaHit(th, r) {
    for (const a of this.actors) if (a.team !== th.team && a.team !== 'neutral' && !a.dead && Math.hypot(a.x - th.x, (a.z - th.z) * 1.3) < r) this.damage(a, th.dmg, { x: th.x, team: th.team }, { knock: 120 });
  }

  splash(x, z) { for (let i = 0; i < 8; i++) this.fx.push({ kind: 'glass', x, z, y: 6, vx: (Math.random() - 0.5) * 220, vy: 120 + Math.random() * 200, t: 0, life: 0.6, size: 3, color: '#7fd07f' }); }

  updatePickups(dt) {
    const p = this.player;
    for (const k of this.pickups) {
      k.t += dt;
      if (k.y > 0 || k.vy > 0) { k.vy -= GRAV * dt; k.y = Math.max(0, k.y + k.vy * dt); k.x += k.vx * dt; if (k.y === 0) { k.vy = k.vy < -150 ? -k.vy * 0.35 : 0; k.vx *= 0.5; } }
      if (p.dead || k.t < 0.35) continue;
      const dx = p.x - k.x, dz = p.z - k.z;
      const d = Math.hypot(dx, dz);
      if (d < 140 && (k.kind === 'cash' || k.kind === 'bag' || k.kind === 'gold')) { k.x += (dx / d) * 300 * dt; k.z += (dz / d) * 300 * dt; }
      if (d < 32) {
        k.taken = true;
        switch (k.kind) {
          case 'cash': case 'bag': case 'gold':
            this.stats.loot += k.value; this.emit('cash', { big: k.kind !== 'cash' });
            this.text(p.x, p.z, 120, '+$' + Math.round(k.value), '#ffe14d', 0.8, true);
            break;
          case 'beans': p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.35); this.emit('heal'); this.text(p.x, p.z, 120, 'txt.beans', '#7fe07f', 0.9); break;
          case 'dynamite': p.dynamite = Math.min(9, p.dynamite + 2); this.emit('pickup'); this.text(p.x, p.z, 120, 'txt.dynamite', '#ff8a5a', 0.9); break;
        }
      }
    }
    this.pickups = this.pickups.filter((k) => !k.taken && k.t < 30);
  }

  updateFx(dt) {
    for (const f of this.fx) {
      f.t += dt;
      if (f.vx !== undefined) { f.x += f.vx * dt; f.vy -= (f.kind === 'smoke' || f.kind === 'dust' ? -10 : 900) * dt; f.y = Math.max(0, f.y + f.vy * dt); if (f.vz) f.z += f.vz * dt; if (f.kind === 'smoke' || f.kind === 'dust') { f.vx *= 0.96; } }
    }
    this.fx = this.fx.filter((f) => f.t < f.life);
    for (const t of this.texts) { t.t += dt; if (t.follow) { t.x = t.follow.x; t.z = t.follow.z; } }
    this.texts = this.texts.filter((t) => t.t < t.life);
    if (this.goArrow > 0) this.goArrow -= dt;
  }

  updateArenas() {
    const p = this.player;
    this.drumBuff = false;
    for (const ar of this.arenas) {
      if (ar.done) continue;
      if (!ar.started) {
        if (p.x > ar.x - this.viewW * 0.35) {
          ar.started = true;
          const half = Math.max(this.viewW / 2, 480);
          this.lock = { x0: Math.max(0, ar.x - half), x1: Math.min(this.length, ar.x + half) };
          this.emit('arena');
          if (ar.boss || ar.rival) this.startDuel(ar);
        } else break;
      }
      // wave management
      const alive = this.actors.filter((a) => a.team === 'bad' && !a.dead).length + this.props.filter((pr) => pr.enemy && !pr.done).length;
      if (ar.wave < ar.waves.length - 1 && alive <= (ar.wave < 0 ? 99 : 1)) {
        if (ar.wave >= 0 || !this.duel || this.duel.finished) {
          ar.wave++;
          const list = ar.waves[ar.wave];
          list.forEach((type, i) => {
            const left = (i % 3 === 2) && this.lock.x0 > 40;
            const x = left ? this.lock.x0 + 10 : this.lock.x1 - 10 - i * 30;
            const e = this.spawnEnemy(type, x, 20 + this.rng.next() * (ZMAX - 40));
            if (e && e.facing !== undefined) e.facing = left ? 1 : -1;
          });
          if (ar.wave === 0 && ar.rival && !this.rivalActor) this.spawnRival();
          if (this.rivalActor) { const rv = RIVALS[this.level.rival ?? 0]; for (const e of this.actors) if (e.team === 'bad' && e.look && e.look.bandana && !e.name) e.look.bandana = rv.color; }
          this.emit('wave');
        }
      } else if (ar.wave >= ar.waves.length - 1 && alive === 0 && !(ar.boss && this.bossActor && !this.bossActor.dead)) {
        ar.done = true;
        this.lock = null;
        this.goArrow = 3;
        this.emit('arenaClear');
        if (ar.rival) { this.objective.done = true; this.emit('objective'); }
      }
      break;
    }
  }

  updateObjective() {
    const o = this.objective;
    if (o.done) return;
    if ((o.type === 'coffins' || o.type === 'gold' || o.type === 'herd') && o.have >= o.need) { o.done = true; this.emit('objective'); this.goArrow = 4; }
    if (o.type === 'survive' && this.arenas.every((a) => a.done)) { o.done = true; this.emit('objective'); this.goArrow = 4; }
  }

  updateCamera(dt) {
    const p = this.player;
    let target = p.x - this.viewW * 0.42;
    let lo = 0, hi = Math.max(0, this.length - this.viewW);
    if (this.lock) { lo = Math.max(lo, this.lock.x0); hi = Math.min(hi, this.lock.x1 - this.viewW); if (hi < lo) { const c = (this.lock.x0 + this.lock.x1) / 2 - this.viewW / 2; lo = hi = c; } }
    target = clamp(target, lo, hi);
    this.camX = lerp(this.camX, target, Math.min(1, dt * 5));
  }

  win(boss) {
    if (this.state !== 'play') return;
    this.state = 'won'; this.winTimer = 0;
    for (const a of this.actors) if (a.team === 'good' && !a.dead) { a.anim = 'victory'; a.animT = 0; }
    this.emit('win', { boss: !!boss });
  }

  // --- high-noon duel --------------------------------------------------------------------
  startDuel(ar) {
    // the duel starts once the opponent stands in the arena
    const opp = ar.boss ? this.spawnBoss() : this.spawnRival();
    const p = this.player;
    this.state = 'duel';
    const mid = (this.lock.x0 + this.lock.x1) / 2;
    p.x = mid - 200; p.z = 100; p.facing = 1; p.y = 0;
    opp.x = mid + 200; opp.z = 100; opp.facing = -1;
    for (const g of this.actors) if (g.kind === 'gang') { g.x = mid - 300 - g.slot * 40; g.z = 40 + g.slot * 40; g.facing = 1; }
    const delay = 2.2 + this.rng.next() * 2.5;
    this.duel = { opp, t: 0, drawAt: delay, phase: 'ready', result: null, reaction: 0, foeTime: (0.32 + this.rng.next() * 0.12) * this.diff.react + 0.05 };
    this.camX = mid - this.viewW / 2;
    this.emit('duel');
  }

  updateDuel(dt, inp) {
    const d = this.duel;
    d.t += dt;
    const p = this.player, opp = d.opp;
    p.anim = 'duel'; if (!opp.animal) opp.anim = 'duel'; else opp.anim = 'idle';
    for (const a of this.actors) { a.animT += dt; }
    if (d.phase === 'ready' || d.phase === 'steady') {
      if (d.t > d.drawAt * 0.45 && d.phase === 'ready') { d.phase = 'steady'; this.emit('duelTick'); }
      if (inp.shootPressed) {
        // too early!
        d.phase = 'done'; d.result = 'early'; d.endT = d.t;
        this.emit('shot', { who: 'boss' }); opp.anim = 'shoot'; opp.muzzle = 1;
        this.damage(p, p.maxHp * 0.2, opp, { knock: 50 });
      } else if (d.t >= d.drawAt) { d.phase = 'draw'; this.emit('draw'); }
      return;
    }
    if (d.phase === 'draw') {
      const since = d.t - d.drawAt;
      if (inp.shootPressed) {
        d.reaction = since;
        d.phase = 'done'; d.endT = d.t;
        p.anim = 'shoot'; p.muzzle = 1; p.shotT = this.time;
        this.emit('shot', { who: 'player' });
        if (since < d.foeTime) {
          d.result = 'win';
          const dmg = opp.maxHp * (opp.kind === 'boss' ? 0.25 : 0.5);
          this.damage(opp, dmg, p, { knock: 40 }); this.stats.quickdraws++;
          this.stats.score += 500 * this.diff.score;
        } else {
          d.result = 'slow';
          opp.anim = 'shoot'; opp.muzzle = 1; this.damage(p, p.maxHp * 0.2, opp, { knock: 50 });
        }
      } else if (since > d.foeTime + 0.15) {
        d.result = 'slow'; d.phase = 'done'; d.endT = d.t; d.reaction = 0;
        opp.anim = 'shoot'; opp.muzzle = 1; this.emit('shot', { who: 'boss' }); this.damage(p, p.maxHp * 0.25, opp, { knock: 50 });
      }
      return;
    }
    if (d.phase === 'done') {
      this.updateFx(0);
      if (d.t - d.endT > 1.6) {
        this.state = 'play';
        this.emit('duelEnd', { result: d.result });
        this.duel.finished = true;
        // first wave of the arena comes in now
      }
    }
  }
}
