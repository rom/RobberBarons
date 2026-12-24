// Film sequences: short scripted scenes played with the same renderers as
// the game (intro, one before each boss and the ending). Each scene is a
// timeline of actor paths, camera moves and subtitles.

import { RNG, lerp, clamp, easeInOut } from './util.js';
import { World } from './world.js';
import { withDefaults } from './art/chars.js';
import { ANIMAL_LOOKS } from './art/animals.js';
import { LEADERS, GANG, BOSSES, ENEMIES } from './data.js';

export function makeSceneWorld(theme, tod, seed, length = 2400) {
  const w = {
    level: { n: seed, tod, theme, town: '', objective: 'scene' },
    rng: new RNG(seed), length, backdrop: [], props: [], actors: [], shots: [], throws: [], pickups: [], fx: [], texts: [],
    camX: 0, viewW: 960, shake: 0, state: 'scene', time: 0, zoom: 1, letterbox: 1, goArrow: 0, player: null, lock: null,
  };
  w.addProp = World.prototype.addProp;
  World.prototype.buildBackdrop.call(w);
  return w;
}

const HORSES = ['horse', 'horseBlack', 'horseWhite', 'horsePalomino'];

function gangActors(leader, level) {
  const out = [{ id: 'leader', look: withDefaults(LEADERS[leader].look), weapon: LEADERS[leader].weapon }];
  for (const g of GANG) if (level >= g.joins) out.push({ id: g.id, look: withDefaults(g.look), weapon: g.weapon });
  return out;
}

/** Scene definitions. Paths: [t, x, z, anim, facing]. Lines: [t, duration, speaker|null, key]. Cam: [t, x, zoom]. */
export function sceneDef(name, ctx) {
  const gang = gangActors(ctx.leader, ctx.level || 1);
  const actors = [];
  const lines = [];
  let cam = [], theme = 'desert', tod = 'sunset', dur = 14, music = 'title', extras = [];
  switch (name) {
    case 'intro': {
      theme = 'desert'; tod = 'sunset'; dur = 19; music = 'title';
      gang.forEach((g, i) => actors.push({ ...g, mounted: true, horseLook: Object.assign({}, ANIMAL_LOOKS[HORSES[i % 4]]),
        path: [[0, -300 - i * 110, 70 + i * 35, 'ride', 1], [6.5, 520 - i * 90, 70 + i * 35, 'ride', 1], [19, 520 - i * 90, 70 + i * 35, 'ride', 1]] }));
      const lead = actors[0];
      lead.path.push([11.6, 520, 70, 'ride', 1]);
      lead.events = [[12.2, 'shootUp']];
      actors.push({ id: 'sheriff', look: withDefaults(ENEMIES.deputy.look), path: [[0, 980, 30, 'idle', -1], [15.5, 980, 30, 'idle', -1], [16, 980, 30, 'cower', -1], [17.5, 1100, 30, 'run', 1]] });
      cam = [[0, -500, 1], [6.5, 120, 1], [11, 200, 1.12], [15.5, 300, 1], [19, 320, 1]];
      lines.push([0.5, 3.6, null, 'cut.intro.1'], [4.3, 3.4, null, 'cut.intro.2'], [8, 3.8, 'leader', 'cut.intro.3'], [12.4, 2.8, null, 'cut.title'], [15.6, 2.4, 'sheriff', 'cut.intro.4']);
      break;
    }
    case 'buford': case 'fussbottom': case 'moneybags': case 'grizzelda': {
      const B = BOSSES[name];
      theme = { buford: 'town', fussbottom: 'fort', grizzelda: 'mountains', moneybags: 'town' }[name];
      tod = { buford: 'day', fussbottom: 'sunset', grizzelda: 'day', moneybags: 'night' }[name];
      dur = 13; music = 'boss';
      gang.forEach((g, i) => actors.push({ ...g, path: [[0, 150 - i * 70, 90 + i * 30, 'walk', 1], [3, 420 - i * 70, 90 + i * 30, 'idle', 1], [13, 420 - i * 70, 90 + i * 30, 'idle', 1]] }));
      const boss = { id: 'boss', scale: B.scale, path: [[0, 1250, 100, 'walk', -1], [3.5, 860, 100, 'idle', -1], [13, 860, 100, 'idle', -1]] };
      if (B.animal) { boss.animal = B.animal; boss.look = ANIMAL_LOOKS[B.animal]; boss.path[1][3] = 'idle'; boss.events = [[6.5, 'roar']]; }
      else { boss.look = withDefaults(B.look); boss.weapon = B.weapon; }
      if (name === 'moneybags') { boss.mounted = true; boss.horseLook = { kind: 'horse', coat: '#8f969e', mane: '#d9b44a', socks: '#d9b44a', saddle: '#d9b44a', blanket: '#5a1a6a', scale: 1.5 }; }
      actors.push(boss);
      if (name === 'fussbottom') for (let i = 0; i < 4; i++) actors.push({ id: 's' + i, look: withDefaults(ENEMIES.soldier.look), weapon: 'musket', path: [[0, 1400 + i * 40, 30 + i * 45, 'walk', -1], [4, 980 + i * 25, 30 + i * 45, 'aim', -1], [13, 980 + i * 25, 30 + i * 45, 'aim', -1]] });
      if (name === 'buford') for (let i = 0; i < 2; i++) actors.push({ id: 'd' + i, look: withDefaults(ENEMIES.deputy.look), weapon: 'revolver', path: [[0, 1350 + i * 50, 40 + i * 120, 'walk', -1], [4, 960 + i * 40, 40 + i * 120, 'idle', -1], [13, 960 + i * 40, 40 + i * 120, 'idle', -1]] });
      cam = [[0, 100, 1], [3.5, 260, 1], [5, 420, 1.15], [8.5, 120, 1.12], [11, 260, 1], [13, 260, 1]];
      lines.push([3.6, 3.4, 'boss', `cut.${name}.1`], [7.2, 3.0, 'leader', `cut.${name}.2`], [10.3, 2.6, 'boss', `cut.${name}.3`]);
      break;
    }
    case 'ending': {
      theme = 'town'; tod = 'sunset'; dur = 20; music = 'victory';
      gang.forEach((g, i) => actors.push({ ...g, path: [[0, 360 - i * 80, 90 + i * 30, 'dance', 1], [20, 360 - i * 80, 90 + i * 30, 'dance', 1]] }));
      actors[0].path = [[0, 470, 100, 'victory', 1], [8, 470, 100, 'victory', 1], [8.1, 470, 100, 'talk', 1], [20, 470, 100, 'dance', 1]];
      actors[0].events = [[6, 'crown']];
      actors.push({ id: 'baron', look: withDefaults(BOSSES.moneybags.look), scale: 1.3, path: [[0, 760, 70, 'ko', -1], [20, 760, 70, 'ko', -1]] });
      for (let i = 0; i < 4; i++) actors.push({ id: 'c' + i, look: withDefaults(ENEMIES[i % 2 ? 'lady' : 'townsfolk'].look), path: [[0, 880 + i * 60, 20 + i * 40, 'cower', -1], [9, 880 + i * 60, 20 + i * 40, 'cower', -1], [9.2, 880 + i * 60, 20 + i * 40, 'dance', -1], [20, 880 + i * 60, 20 + i * 40, 'dance', -1]] });
      extras.push('goldrain');
      cam = [[0, 120, 1], [6, 200, 1.2], [12, 220, 1], [20, 260, 1]];
      lines.push([0.6, 4, null, 'cut.end.1'], [5, 3, null, 'cut.end.2'], [8.4, 3.4, 'leader', 'cut.end.3'], [12.2, 3.6, null, 'cut.end.4'], [16.2, 3.6, null, 'cut.end.5']);
      break;
    }
  }
  return { name, theme, tod, dur, music, actors, lines, cam, extras };
}

function samplePath(path, t) {
  if (t <= path[0][0]) return { x: path[0][1], z: path[0][2], anim: path[0][3], facing: path[0][4], moving: false };
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    if (t >= a[0] && t <= b[0]) {
      const k = (t - a[0]) / Math.max(0.0001, b[0] - a[0]);
      const moving = Math.abs(b[1] - a[1]) > 2 || Math.abs(b[2] - a[2]) > 2;
      return { x: lerp(a[1], b[1], k), z: lerp(a[2], b[2], k), anim: a[3], facing: a[4], moving, vx: (b[1] - a[1]) / Math.max(0.0001, b[0] - a[0]) };
    }
  }
  const l = path[path.length - 1];
  return { x: l[1], z: l[2], anim: l[3], facing: l[4], moving: false };
}

export class Cutscene {
  constructor(def, hooks) {
    this.def = def;
    this.hooks = hooks; // { subtitle(speaker, text|null), sfx(name), card(text|null) }
    this.t = 0;
    this.done = false;
    this.world = makeSceneWorld(def.theme, def.tod, 900 + def.name.length * 13);
    this.world.letterbox = 1;
    this.actors = def.actors.map((d) => {
      const a = { id: d.id, look: d.look, animal: d.animal, weapon: d.weapon || 'revolver', scale: d.scale || 1, mounted: d.mounted, horseLook: d.horseLook,
        x: 0, z: 0, y: 0, facing: 1, anim: 'idle', animT: 0, flash: 0, muzzle: 0, seed: Math.random() * 10, team: 'neutral', hp: 1, maxHp: 1, kind: 'scene', def: d };
      this.world.actors.push(a);
      return a;
    });
    this.lineIdx = -1;
    this.fired = new Set();
  }

  speaker(id) { return this.actors.find((a) => a.id === id); }

  update(dt) {
    if (this.done) return;
    const w = this.world;
    this.t += dt; w.time += dt;
    const t = this.t;
    // actors
    for (const a of this.actors) {
      const s = samplePath(a.def.path, t);
      a.x = s.x; a.z = s.z; a.facing = s.facing; a.moving = s.moving; a.vx = s.vx || 0;
      let anim = s.anim;
      if (a.animal) anim = s.moving ? 'walk' : anim === 'idle' ? 'idle' : anim;
      else if (!a.mounted && s.moving && anim !== 'run') anim = 'walk';
      const ln = this.currentLine();
      if (ln && ln[2] === a.id && !a.animal && !a.mounted && !s.moving) anim = 'talk';
      if (a.anim !== anim) { a.anim = anim; a.animT = 0; }
      a.animT += dt;
      a.muzzle = Math.max(0, a.muzzle - dt * 10);
      for (const [et, ev] of a.def.events || []) {
        const key = a.id + et;
        if (t >= et && !this.fired.has(key)) { this.fired.add(key); this.event(a, ev); }
      }
    }
    // camera
    const c = this.def.cam;
    let cx = c[0][1], cz = c[0][2];
    for (let i = 0; i < c.length - 1; i++) if (t >= c[i][0] && t <= c[i + 1][0]) { const k = easeInOut((t - c[i][0]) / (c[i + 1][0] - c[i][0])); cx = lerp(c[i][1], c[i + 1][1], k); cz = lerp(c[i][2], c[i + 1][2], k); }
    if (t > c[c.length - 1][0]) { cx = c[c.length - 1][1]; cz = c[c.length - 1][2]; }
    w.camX = cx; w.zoom = cz; w.zoomFx = 0.5; w.zoomFy = 0.62;
    w.letterbox = clamp(1 - Math.max(0, t - (this.def.dur - 0.6)) / 0.6, 0, 1);
    // subtitles
    const ln = this.currentLine();
    const idx = ln ? this.def.lines.indexOf(ln) : -1;
    if (idx !== this.lineIdx) {
      this.lineIdx = idx;
      if (ln) {
        const who = ln[2] ? this.speaker(ln[2]) : null;
        const name = who ? (who.id === 'leader' ? LEADERS[this.hooks.leader].name : who.id === 'boss' ? BOSSES[this.def.name].name : who.id === 'baron' ? BOSSES.moneybags.name : who.id === 'sheriff' ? 'deputy' : '') : '';
        this.hooks.subtitle(name, ln[3], ln[3] === 'cut.title' || ln[3] === 'cut.end.5');
        if (ln[3] === 'cut.title') this.hooks.sfx('boom', { big: true });
      } else this.hooks.subtitle(null, null);
    }
    // extras
    if (this.def.extras.includes('goldrain') && Math.random() < dt * 30) {
      w.fx.push({ kind: 'star', x: w.camX + Math.random() * w.viewW, z: Math.random() * 200, y: 420, vx: 0, vy: -50, t: 0, life: 1.6, size: 4, color: '#ffd34d' });
    }
    for (const f of w.fx) { f.t += dt; if (f.vx !== undefined) { f.x += f.vx * dt; f.vy -= (f.kind === 'smoke' ? -10 : 300) * dt; f.y = Math.max(0, f.y + f.vy * dt); } }
    w.fx = w.fx.filter((f) => f.t < f.life);
    for (const tx of w.texts) tx.t += dt;
    w.texts = w.texts.filter((tx) => tx.t < tx.life);
    if (t >= this.def.dur) this.finish();
  }

  currentLine() { return this.def.lines.find((l) => this.t >= l[0] && this.t < l[0] + l[1]) || null; }

  event(a, ev) {
    const w = this.world;
    if (ev === 'shootUp') {
      for (let i = 0; i < 3; i++) setTimeout(() => { a.muzzle = 1; a.anim = 'shoot'; a.animT = 0; this.hooks.sfx('shot', { who: 'player' }); w.fx.push({ kind: 'smoke', x: a.x + 20, z: a.z, y: 160, vx: 0, vy: 30, t: 0, life: 1, size: 8 }); }, i * 220);
    } else if (ev === 'roar') { this.hooks.sfx('roar'); w.shake = 0.6; }
    else if (ev === 'crown') { a.look = Object.assign({}, a.look, { hat: 'crown' }); this.hooks.sfx('objective'); for (let i = 0; i < 12; i++) w.fx.push({ kind: 'star', x: a.x, z: a.z, y: 120, vx: (Math.random() - 0.5) * 200, vy: 200, t: 0, life: 1.2, size: 4, color: '#ffd34d' }); }
  }

  finish() { if (this.done) return; this.done = true; this.hooks.subtitle(null, null); this.hooks.end(); }
}
