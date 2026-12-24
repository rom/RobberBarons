// Menus, screens and the HUD. Everything is built with DOM calls and
// textContent (never innerHTML with data), so names from the score list
// cannot inject markup.

import { t, tFirst, LANGS, getLang, translateDom } from './i18n.js';
import { DIFFICULTY_ORDER, LEADERS, GANG, BOSSES, RIVALS } from './data.js';
import { LEVELS, levelInfo } from './levels.js';
import { ACTIONS, THEMES, DEFAULT_KEYS, keyLabel, progressFor } from './settings.js';
import { drawCharacter, withDefaults } from './art/chars.js';
import { drawAnimal, ANIMAL_LOOKS } from './art/animals.js';
import { poseFor } from './art/pose.js';
import { fmtMoney, clamp } from './util.js';

/** Tiny element helper: h('div.cls#id', {attr}, children...) */
export function h(spec, attrs, ...kids) {
  const m = /^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i.exec(spec);
  const el = document.createElement(m[1] || 'div');
  for (const part of (m[2] || '').match(/[.#][\w-]+/g) || []) {
    if (part[0] === '.') el.classList.add(part.slice(1)); else el.id = part.slice(1);
  }
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'text') el.textContent = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k in el && k !== 'list' && k !== 'type') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const c of kids.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const PORTRAIT_CACHE = new Map();
/** A small canvas with a character drawn on it (menus, HUD, cards). */
export function portrait(look, w, h2, opts = {}) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const c = document.createElement('canvas');
  c.width = w * dpr; c.height = h2 * dpr;
  c.style.width = w + 'px'; c.style.height = h2 + 'px';
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  if (opts.animal) {
    drawAnimal(ctx, opts.animal, { anim: opts.anim || 'idle', t: opts.t || 0.3 }, { x: w * 0.45, y: h2 - 4, scale: opts.scale || 0.6, facing: 1, shadow: false });
  } else {
    const pose = poseFor({ anim: opts.anim || 'idle', t: opts.t || 0.4, seed: 1, weapon: opts.weapon || 'revolver' });
    drawCharacter(ctx, withDefaults(look), pose, { x: w * (opts.fx || 0.5), y: h2 * (opts.fy || 0.97), scale: opts.scale || h2 / 125, facing: 1, time: 0 });
  }
  return c;
}

export function headCanvas(key, look, size) {
  if (PORTRAIT_CACHE.has(key + size)) { const src = PORTRAIT_CACHE.get(key + size); const c = src.cloneNode(); c.getContext('2d').drawImage(src, 0, 0); return c; }
  // draw a full body big and crop to the head
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const c = document.createElement('canvas');
  c.width = size * dpr; c.height = size * dpr; c.style.width = c.style.height = size + 'px';
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  const sc = size / 40;
  const pose = poseFor({ anim: 'idle', t: 0.2, seed: 1 });
  if (look && look.kind) drawAnimal(ctx, look, { anim: 'idle', t: 0 }, { x: size * 0.05, y: size * 1.45, scale: sc * 0.35, facing: 1 });
  else { const L = withDefaults(look); drawCharacter(ctx, L, pose, { x: size * 0.44, y: size * 0.64 + 92 * sc * L.height, scale: sc, facing: 1, time: 0, shadow: false }); }
  PORTRAIT_CACHE.set(key + size, c);
  const out = c.cloneNode(); out.getContext('2d').drawImage(c, 0, 0);
  return out;
}

export class UI {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('screens');
    this.hud = document.getElementById('hud');
    this.stack = [];
    this.focusIdx = 0;
    this.toastTimer = 0;
    this.bannerTimer = 0;
    this.els = {};
    for (const id of ['hud-portrait', 'hud-name', 'hud-hp', 'hud-hptext', 'hud-xp', 'hud-ammo', 'hud-dyn', 'hud-lives', 'hud-level', 'hud-obj', 'hud-loot', 'hud-gang', 'bossbar', 'bossname', 'bosshp', 'banner', 'fps', 'toast', 'langbar', 'demo-banner', 'cutscene', 'subs', 'skip']) {
      this.els[id] = document.getElementById(id);
    }
    document.getElementById('hud-pause').addEventListener('click', () => app.togglePause());
    this.buildLangbar();
  }

  // --- language flags --------------------------------------------------------------------
  buildLangbar() {
    const bar = this.els.langbar;
    bar.textContent = '';
    for (const L of LANGS) {
      const b = h('button.flag.flag-' + L.flag, { title: L.name, 'aria-label': L.name, 'aria-pressed': String(getLang() === L.code), onclick: () => this.app.setLanguage(L.code) });
      if (getLang() === L.code) b.classList.add('on');
      bar.append(b);
    }
  }

  // --- screens -----------------------------------------------------------------------------
  clear() { this.root.textContent = ''; this.current = null; }

  show(name, build, opts = {}) {
    this.clear();
    const scr = h('div.screen' + (opts.clear ? '.clear' : ''), { id: name, role: 'dialog' });
    build(scr);
    this.root.append(scr);
    this.current = { name, el: scr, rebuild: () => this.show(name, build, opts), back: opts.back };
    translateDom(scr);
    requestAnimationFrame(() => {
      const first = scr.querySelector('[data-af]') || scr.querySelector('.btn.sel, .btn:not([disabled]), button:not([disabled]), input, select');
      if (first && !this.app.touchMode) first.focus({ preventScroll: true });
    });
    return scr;
  }

  refresh() { if (this.current) this.current.rebuild(); this.buildLangbar(); }

  goBack() { if (this.current && this.current.back) { this.current.back(); return true; } return false; }

  btn(key, onclick, cls = '', vars) {
    return h('button.btn' + cls, { onclick, text: tFirst(key, vars) });
  }

  // title -----------------------------------------------------------------------------------
  title() {
    const app = this.app;
    this.show('title', (s) => {
      const save = app.save;
      const prog = progressFor(save, app.settings.difficulty);
      const menu = h('div.title-menu');
      if (save.run) menu.append(this.btn('menu.continue', () => app.continueRun(), '.sel', { n: save.run.level }));
      menu.append(
        this.btn('menu.newgame', () => this.newGame(), save.run ? '' : '.sel'),
        this.btn('menu.levels', () => this.newGame(true)),
        this.btn('menu.top10', () => this.top()),
        this.btn('menu.settings', () => this.settings()),
        this.btn('menu.help', () => this.help()),
        this.btn('menu.demo', () => app.startDemo()),
      );
      if (app.arcade) menu.append(this.btn('menu.exit', () => app.exitToArcade(), '.alt'));
      s.append(
        h('div.logo', h('div.l1', tFirst('title.l1')), h('div.l2', tFirst('title.l2')), h('p', tFirst('title.tag'))),
        menu,
        h('div.title-foot', tFirst('title.foot', { version: app.cfg.version || 'dev', lang: LANGS.find((l) => l.code === getLang()).name })),
      );
      void prog;
    }, { clear: true });
  }

  // new game / level select ------------------------------------------------------------------
  newGame(levelSelect = false) {
    const app = this.app;
    const st = { diff: app.settings.difficulty, leader: app.settings.leader || 'jack', level: 1, gang: app.save.gangName || '' };
    const build = (s) => {
      const prog = progressFor(app.save, st.diff);
      st.level = Math.min(st.level, prog.unlocked);
      const panel = h('div.panel.wide');
      panel.append(h('h2', tFirst(levelSelect ? 'menu.levels' : 'ng.title')));
      // difficulty chips
      const chips = h('div.chips', { role: 'radiogroup' });
      for (const d of DIFFICULTY_ORDER) {
        chips.append(h('button.chip' + (d === st.diff ? '.on' : ''), { role: 'radio', 'aria-checked': String(d === st.diff), title: tFirst('diff.' + d + '.d'),
          onclick: () => { st.diff = d; app.settings.difficulty = d; app.saveSettings(); this.current.rebuild(); }, text: tFirst('diff.' + d) }));
      }
      panel.append(h('h3', tFirst('ng.difficulty')), chips, h('p.muted', tFirst('diff.' + st.diff + '.d')));
      // leaders
      const leaders = h('div.leaders');
      for (const [id, L] of Object.entries(LEADERS)) {
        const card = h('button.leader' + (id === st.leader ? '.on' : ''), { 'aria-pressed': String(id === st.leader),
          onclick: () => { st.leader = id; app.settings.leader = id; app.saveSettings(); this.current.rebuild(); } },
        portrait(L.look, 120, 150, { anim: id === st.leader ? 'victory' : 'idle', t: id === st.leader ? 0.35 : 0.4 }),
        h('b', L.name), h('small', tFirst('perk.' + L.perk)));
        card.title = tFirst('leader.' + id);
        leaders.append(card);
      }
      panel.append(h('h3', tFirst('ng.leader')), leaders, h('p.muted', tFirst('leader.' + st.leader)));
      // levels
      const grid = h('div.levelgrid');
      for (const L of LEVELS) {
        const locked = L.n > prog.unlocked;
        const b = h('button.lvl' + (L.boss ? '.boss' : '') + (L.n === st.level ? '.on.sel' : ''), { disabled: locked,
          title: locked ? tFirst('ng.locked', { n: L.n - 1 }) : `${tFirst('mission.' + L.mission)} — ${L.town}`,
          onclick: () => { st.level = L.n; this.current.rebuild(); } }, String(L.n), h('small', tFirst('mission.' + L.mission)));
        grid.append(b);
      }
      panel.append(h('h3', tFirst('ng.level') + ': ' + st.level + ' — ' + tFirst('mission.' + levelInfo(st.level).mission) + ', ' + levelInfo(st.level).town), grid);
      panel.append(h('p.muted', tFirst('ng.stats', { str: prog.stats.strength, sta: prog.stats.stamina, xp: prog.stats.xp })));
      // gang name
      const inp = h('input', { type: 'text', maxLength: 24, value: st.gang, placeholder: tFirst('ng.gangname.ph'), oninput: (e) => { st.gang = e.target.value; } });
      panel.append(h('div.field', h('label', tFirst('ng.gangname')), inp));
      panel.append(h('div.row',
        this.btn('menu.back', () => this.title(), '.alt'),
        h('button.btn.sel', { 'data-af': true, text: tFirst('menu.start'), onclick: () => { app.save.gangName = st.gang.trim(); app.newRun(st.diff, st.leader, st.level, levelSelect); } })));
      s.append(panel);
    };
    this.show('newgame', build, { back: () => this.title() });
  }

  // top 10 ---------------------------------------------------------------------------------
  top(diff) {
    const app = this.app;
    diff = diff || app.settings.difficulty;
    this.show('top', (s) => {
      const panel = h('div.panel.wide.wantedpaper');
      panel.append(h('h2', tFirst('top.title')));
      const tabs = h('div.tabs');
      for (const d of DIFFICULTY_ORDER) tabs.append(h('button.tab' + (d === diff ? '.on' : ''), { text: tFirst('diff.' + d), onclick: () => this.top(d) }));
      panel.append(tabs);
      const body = h('div', h('p.muted', tFirst('top.loading')));
      panel.append(body);
      panel.append(h('div.row', this.btn('menu.back', () => this.title(), '.sel')));
      s.append(panel);
      app.fetchScores(diff).then((entries) => {
        body.textContent = '';
        if (!entries) { body.append(h('p.muted', tFirst(app.offline ? 'top.offline' : 'top.error'))); return; }
        if (!entries.length) { body.append(h('p.muted', tFirst('top.empty'))); return; }
        const tbl = h('table.top');
        tbl.append(h('tr', ['top.rank', 'top.name', 'top.score', 'top.level', 'top.gang', 'top.date'].map((k) => h('th', tFirst(k)))));
        entries.forEach((e, i) => {
          const tr = h('tr' + (app.lastRank && app.lastRank.diff === diff && app.lastRank.rank === i + 1 ? '.me' : ''),
            h('td.n', String(i + 1)), h('td', e.name), h('td.n', fmtMoney(e.score)), h('td.n', String(e.level)), h('td', e.gang || '—'),
            h('td', e.date ? new Date(e.date).toLocaleDateString(getLang() === 'sv' ? 'sv-SE' : 'en-GB') : ''));
          tbl.append(tr);
        });
        body.append(tbl);
      });
    }, { back: () => this.title() });
  }

  // settings -------------------------------------------------------------------------------
  settings(tab = 'general', from) {
    const app = this.app, S = app.settings;
    const back = from || (() => this.title());
    const field = (key, control) => h('div.field', h('label', tFirst(key)), control);
    const select = (key, opts, val, on) => {
      const sel = h('select', { 'aria-label': tFirst(key), onchange: (e) => on(e.target.value) });
      for (const [v, label] of opts) sel.append(h('option', { value: v, selected: v === val, text: label }));
      return field(key, sel);
    };
    const check = (key, prop, after) => field(key, h('input', { type: 'checkbox', checked: !!S[prop], onchange: (e) => { S[prop] = e.target.checked; app.saveSettings(); after && after(); } }));
    const range = (key, prop, min, max, step, after) => field(key, h('input', { type: 'range', min, max, step, value: S[prop], oninput: (e) => { S[prop] = parseFloat(e.target.value); app.saveSettings(true); after && after(); } }));
    this.show('settings', (s) => {
      const panel = h('div.panel.wide');
      panel.append(h('h2', tFirst('set.title')));
      const tabs = h('div.tabs');
      for (const tb of ['general', 'audio', 'controls', 'look']) tabs.append(h('button.tab' + (tb === tab ? '.on' : ''), { text: tFirst('set.tab.' + tb), onclick: () => this.settings(tb, from) }));
      panel.append(tabs);
      const body = h('div.grid2');
      if (tab === 'general') {
        const langs = h('div.chips');
        for (const L of LANGS) langs.append(h('button.chip' + (getLang() === L.code ? '.on' : ''), { onclick: () => app.setLanguage(L.code) }, h('span.flag.flag-' + L.flag, { style: 'width:1.6em;height:1.1em;display:inline-block;vertical-align:middle;margin-right:.4em' }), L.name));
        body.append(field('set.lang', langs));
        body.append(select('set.difficulty', DIFFICULTY_ORDER.map((d) => [d, tFirst('diff.' + d)]), S.difficulty, (v) => { S.difficulty = v; app.saveSettings(); }));
        body.append(select('set.view', [['2d', tFirst('set.view.2d')], ['3d', tFirst('set.view.3d')]], S.view, (v) => app.setView(v)));
        body.append(select('set.quality', ['low', 'medium', 'high', 'ultra'].map((q) => [q, tFirst('set.quality.' + q)]), S.quality, (v) => { S.quality = v; app.saveSettings(); app.resize(); }));
        body.append(select('set.touch', ['auto', 'on', 'off'].map((q) => [q, tFirst('set.touch.' + q)]), S.touch, (v) => { S.touch = v; app.saveSettings(); app.updateTouch(); }));
        body.append(check('set.shake', 'shake'), check('set.cutscenes', 'cutscenes'), check('set.subtitles', 'subtitles'), check('set.fps', 'showFps'), check('set.reduced', 'reducedMotion', () => app.applyLook()));
        let armed = false;
        const wipe = h('button.btn.small.alt', { text: tFirst('set.wipe'), onclick: () => {
          if (!armed) { armed = true; wipe.textContent = tFirst('set.wipe.confirm'); return; }
          app.wipeProgress(); wipe.textContent = tFirst('set.wiped'); wipe.disabled = true;
        } });
        body.append(h('div.field', wipe));
      } else if (tab === 'audio') {
        const vol = () => app.applyVolumes();
        body.append(range('set.master', 'volMaster', 0, 1, 0.05, vol), range('set.music', 'volMusic', 0, 1, 0.05, vol), range('set.sfx', 'volSfx', 0, 1, 0.05, vol));
        body.append(h('div.field', h('button.btn.small', { text: tFirst('set.test'), onclick: () => app.testSound() })));
      } else if (tab === 'controls') {
        panel.append(h('p.muted', tFirst('set.controls.hint')));
        for (const a of ACTIONS) {
          const keys = S.keys[a] || [];
          const caps = [0, 1].map((i) => {
            const b = h('button.keycap', { text: keyLabel(keys[i]), 'aria-label': tFirst('act.' + a) + ' ' + (i + 1) });
            b.addEventListener('click', () => {
              b.classList.add('wait'); b.textContent = '…';
              app.input.capture = (code) => {
                app.input.capture = null;
                if (code !== 'Escape') {
                  const list = (S.keys[a] || []).slice();
                  if (code === 'Backspace') list.splice(i, 1);
                  else {
                    // a key belongs to one action only
                    for (const other of ACTIONS) S.keys[other] = (S.keys[other] || []).filter((k) => k !== code);
                    list[i] = code;
                  }
                  S.keys[a] = list.filter(Boolean);
                  app.saveSettings(); app.input.rebuild();
                }
                this.current.rebuild();
              };
            });
            return b;
          });
          body.append(h('div.field', h('label', tFirst('act.' + a)), h('div.row', caps)));
        }
        body.append(h('div.field', h('button.btn.small.alt', { text: tFirst('set.reset'), onclick: () => {
          S.keys = JSON.parse(JSON.stringify(DEFAULT_KEYS)); app.saveSettings(); app.input.rebuild(); this.current.rebuild();
        } })));
        panel.append(h('p.muted', tFirst('set.gamepad')));
      } else if (tab === 'look') {
        const chips = h('div.chips');
        for (const th of THEMES) chips.append(h('button.chip' + (S.theme === th ? '.on' : ''), { text: tFirst('theme.' + th), onclick: () => { S.theme = th; S.accent = ''; app.saveSettings(); app.applyLook(); this.current.rebuild(); } }));
        body.append(field('set.theme', chips));
        body.append(field('set.accent', h('input', { type: 'color', value: S.accent || getComputedStyle(document.getElementById('app')).getPropertyValue('--accent').trim() || '#e8a23a', oninput: (e) => { S.accent = e.target.value; app.saveSettings(true); app.applyLook(); } })));
        body.append(range('set.hudScale', 'hudScale', 0.7, 1.6, 0.05, () => app.applyLook()));
      }
      panel.append(body);
      panel.append(h('div.row', h('button.btn.sel', { text: tFirst('menu.back'), onclick: back })));
      s.append(panel);
    }, { back });
  }

  // help -----------------------------------------------------------------------------------
  help(tab = 'rules', from) {
    const back = from || (() => this.title());
    this.show('help', (s) => {
      const panel = h('div.panel.wide');
      panel.append(h('h2', tFirst('help.title')));
      const tabs = h('div.tabs');
      for (const tb of ['rules', 'controls', 'missions', 'foes', 'bosses', 'levels', 'variants']) tabs.append(h('button.tab' + (tb === tab ? '.on' : ''), { text: tFirst('help.tab.' + tb), onclick: () => this.help(tb, from) }));
      panel.append(tabs);
      const body = h('div.help-body');
      const sec = h('section');
      if (tab === 'bosses') {
        const row = h('div.leaders');
        for (const [id, B] of Object.entries(BOSSES)) {
          const pic = B.animal ? portrait(null, 120, 150, { animal: ANIMAL_LOOKS[B.animal], scale: 0.5, anim: 'stand' }) : portrait(B.look, 120, 150, { weapon: B.weapon, scale: B.scale > 1.2 ? 1.0 : 1.2 });
          row.append(h('div.leader', pic, h('b', B.name), h('small', tFirst('banner.level', { n: LEVELS.find((L) => L.boss === id).n }))));
        }
        sec.append(row);
      }
      if (tab === 'foes') {
        const row = h('div.leaders');
        for (const rv of RIVALS) row.append(h('div.leader', portrait(rv.look, 100, 130, { weapon: rv.weapon }), h('b', rv.name)));
        sec.append(row);
      }
      if (tab === 'levels') {
        const row = h('div.leaders');
        for (const g of GANG) row.append(h('div.leader', portrait(g.look, 100, 130, { weapon: g.weapon }), h('b', g.name), h('small', tFirst('banner.level', { n: g.joins }))));
        sec.append(row);
      }
      const ul = h('ul');
      for (const line of tFirst('help.' + tab).split('\n')) ul.append(h('li', line));
      sec.append(ul);
      if (tab === 'controls') {
        const tbl = h('table.top');
        for (const a of ACTIONS) tbl.append(h('tr', h('td', tFirst('act.' + a)), h('td', (this.app.settings.keys[a] || []).map((k) => h('kbd', keyLabel(k))))));
        sec.append(tbl, h('p.muted', tFirst('set.gamepad')));
      }
      body.append(sec);
      panel.append(body);
      panel.append(h('div.row', h('button.btn.sel', { text: tFirst('menu.back'), onclick: back })));
      s.append(panel);
    }, { back });
  }

  // pause ---------------------------------------------------------------------------------
  pause() {
    const app = this.app;
    const build = (s) => {
      const panel = h('div.panel');
      panel.append(h('h2', tFirst('pause.title')), h('p.muted', t('pause.tip')));
      const L = app.world && app.world.level;
      if (L) panel.append(h('p', tFirst('banner.level', { n: L.n }) + ' — ' + tFirst('mission.' + L.mission) + ', ' + L.town));
      panel.append(h('div.title-menu',
        h('button.btn.sel', { text: tFirst('menu.resume'), onclick: () => app.togglePause(false) }),
        this.btn('menu.restart', () => app.restartLevel()),
        this.btn('menu.settings', () => this.settings('general', () => this.pause())),
        this.btn('menu.help', () => this.help('controls', () => this.pause())),
        this.btn('menu.quit', () => app.quitToTitle(), '.alt'),
        app.arcade ? this.btn('menu.exit', () => app.exitToArcade(), '.alt') : null));
      s.append(panel);
    };
    this.show('pause', build, { back: () => app.togglePause(false) });
  }

  // level result ----------------------------------------------------------------------------
  result(r) {
    const app = this.app;
    this.show('result', (s) => {
      const panel = h('div.panel');
      panel.append(h('h2', r.title));
      panel.append(h('p.muted', tFirst('mission.' + r.level.mission) + ' — ' + r.level.town));
      const g = h('div.result-grid');
      const row = (k, v, up) => g.append(h('span', tFirst(k)), h('span.n' + (up ? '.up' : ''), v));
      row('res.loot', fmtMoney(r.loot));
      row('res.kills', String(r.kills));
      row('res.accuracy', r.accuracy + '%');
      row('res.quickdraws', String(r.quickdraws));
      row('res.time', fmtTime(r.time));
      row('res.score', fmtMoney(r.levelScore));
      row('res.total', fmtMoney(r.total));
      panel.append(g);
      if (r.bossBonus) panel.append(h('p', tFirst('res.boss', { n: fmtMoney(r.bossBonus) })));
      panel.append(h('h3', tFirst('res.gains')));
      const g2 = h('div.result-grid');
      g2.append(h('span', tFirst('res.strength', { n: r.gains.strength })), h('span.n.up', String(r.stats.strength)));
      g2.append(h('span', tFirst('res.stamina', { n: r.gains.stamina })), h('span.n.up', String(r.stats.stamina)));
      g2.append(h('span', tFirst('res.xp', { n: r.gains.xp })), h('span.n.up', String(r.stats.xp)));
      panel.append(g2);
      if (r.unlocked) panel.append(h('p.muted', tFirst('res.unlocked', { n: r.unlocked })));
      if (r.newGang) panel.append(h('p', tFirst('banner.newgang', { name: r.newGang })));
      panel.append(h('div.row',
        this.btn('menu.quit', () => app.quitToTitle(), '.alt'),
        h('button.btn.sel', { 'data-af': true, text: tFirst('menu.next'), onclick: () => app.nextLevel() })));
      s.append(panel);
    }, { clear: true, back: () => app.quitToTitle() });
  }

  // game over / the end + name entry ---------------------------------------------------------
  gameOver(r) {
    const app = this.app;
    this.show('gameover', (s) => {
      const panel = h('div.panel.wantedpaper');
      panel.append(h('h2', tFirst(r.ending ? 'end.title' : 'go.title')));
      if (app.run) panel.append(portrait(LEADERS[app.run.leader].look, 150, 180, { anim: r.ending ? 'victory' : 'hurt', t: 0.2 }));
      panel.append(h('p', r.ending ? tFirst('end.sub') : t('go.sub')));
      panel.append(h('h3', tFirst('go.reward', { score: fmtMoney(r.score) })));
      panel.append(h('p.muted', tFirst('go.reached', { n: r.level, diff: tFirst('diff.' + r.difficulty) })));
      const status = h('p');
      const name = h('input', { type: 'text', maxLength: 16, value: app.settings.playerName || '', 'aria-label': tFirst('go.name'), 'data-af': true });
      const submit = h('button.btn.sel', { text: tFirst('go.submit') });
      const done = h('div.row', this.btn('menu.top10', () => this.top(r.difficulty)), this.btn('menu.quit', () => app.quitToTitle(), '.alt'));
      const form = h('form', { onsubmit: async (e) => {
        e.preventDefault();
        const nm = name.value.trim();
        if (!nm) { name.focus(); return; }
        app.settings.playerName = nm; app.saveSettings(true);
        submit.disabled = true; status.textContent = tFirst('go.sending');
        const res = await app.postScore({ ...r, name: nm });
        if (res && res.accepted && res.rank) status.textContent = tFirst('go.rank', { rank: res.rank, diff: tFirst('diff.' + r.difficulty) });
        else if (res && res.accepted === false) status.textContent = tFirst('go.notop');
        else if (res && res.rank === 0) status.textContent = tFirst('go.notop');
        else status.textContent = tFirst('go.error');
        form.replaceWith(done);
        done.querySelector('button').focus();
      } },
      h('div.field', h('label', tFirst('go.name')), name),
      h('div.row', h('button.btn.alt', { type: 'button', text: tFirst('go.skip'), onclick: () => app.quitToTitle() }), submit));
      if (!r.score) form.replaceWith(done);
      panel.append(r.score ? form : done, status);
      s.append(panel);
    }, { clear: true, back: () => app.quitToTitle() });
  }

  // HUD --------------------------------------------------------------------------------------
  showHud(on) { this.hud.hidden = !on; }

  setupHud(world, run) {
    const E = this.els;
    E['hud-portrait'].textContent = '';
    E['hud-portrait'].append(headCanvas('L' + run.leader, LEADERS[run.leader].look, 64));
    E['hud-name'].textContent = LEADERS[run.leader].name;
    E['hud-gang'].textContent = '';
    this.gangEls = [];
    for (const a of world.actors) if (a.kind === 'gang') {
      const g = GANG.find((x) => x.name === a.name);
      const el = h('div.gm', { title: a.name }, headCanvas('G' + (g ? g.id : a.name), a.look, 34), h('i'));
      E['hud-gang'].append(el);
      this.gangEls.push([a, el]);
    }
    E['hud-level'].textContent = tFirst('hud.level', { n: world.level.n, town: world.level.town });
    this.ammoN = -1; this.lastLoot = -1; this.lastObj = '';
    E.bossbar.hidden = true;
  }

  updateHud(world, run, fps) {
    const E = this.els, p = world.player;
    if (!p) return;
    this.hud.classList.toggle('duel', world.state === 'duel');
    const k = clamp(p.hp / p.maxHp, 0, 1);
    E['hud-hp'].style.width = (k * 100).toFixed(1) + '%';
    E['hud-hp'].parentElement.classList.toggle('low', k < 0.3);
    E['hud-hptext'].textContent = Math.ceil(Math.max(0, p.hp)) + '/' + Math.round(p.maxHp);
    E['hud-xp'].style.width = ((run.stats.xp % 1000) / 10).toFixed(1) + '%';
    const ammoKey = p.ammo + (p.reloading > 0 ? 'r' : '');
    if (ammoKey !== this.ammoN) {
      this.ammoN = ammoKey;
      const cyl = E['hud-ammo'];
      cyl.textContent = '';
      for (let i = 0; i < p.maxAmmo; i++) cyl.append(h('b' + (i >= p.ammo ? '.e' : '')));
      cyl.classList.toggle('reload', p.reloading > 0);
      cyl.title = p.reloading > 0 ? tFirst('hud.reload') : '';
    }
    E['hud-dyn'].textContent = '🧨×' + p.dynamite;
    E['hud-lives'].textContent = '🤠' + tFirst('hud.lives', { n: p.lives });
    const loot = Math.round(run.score + world.stats.loot + world.stats.score);
    if (loot !== this.lastLoot) {
      E['hud-loot'].textContent = fmtMoney(loot);
      if (this.lastLoot >= 0 && loot > this.lastLoot) { E['hud-loot'].classList.remove('bump'); void E['hud-loot'].offsetWidth; E['hud-loot'].classList.add('bump'); }
      this.lastLoot = loot;
    }
    const obj = objectiveText(world);
    if (obj !== this.lastObj) { E['hud-obj'].textContent = obj; E['hud-obj'].classList.toggle('done', world.objective.done); this.lastObj = obj; }
    for (const [a, el] of this.gangEls || []) {
      el.classList.toggle('down', !!a.dead);
      el.querySelector('i').style.width = (clamp(a.hp / a.maxHp, 0, 1) * 100).toFixed(0) + '%';
    }
    const b = world.bossActor || (world.rivalActor && !world.rivalActor.dead ? world.rivalActor : null);
    if (b && !b.dead && world.state !== 'duel') {
      E.bossbar.hidden = false;
      E.bossname.textContent = b.name;
      E.bosshp.style.width = (clamp(b.hp / b.maxHp, 0, 1) * 100).toFixed(1) + '%';
    } else E.bossbar.hidden = true;
    E.fps.hidden = !this.app.settings.showFps;
    if (!E.fps.hidden) E.fps.textContent = fps.toFixed(0) + ' fps';
  }

  banner(title, sub, secs = 2.2) {
    const el = this.els.banner;
    el.textContent = '';
    el.append(h('h1', title));
    if (sub) el.append(h('p', sub));
    el.hidden = false;
    el.classList.remove('in'); void el.offsetWidth; el.classList.add('in');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => { el.hidden = true; }, secs * 1000);
  }

  toast(text, secs = 2.2) {
    const el = this.els.toast;
    el.textContent = text;
    el.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { el.hidden = true; }, secs * 1000);
  }

  subtitle(name, key, isCard) {
    const el = this.els.subs;
    el.textContent = '';
    el.classList.toggle('card', !!isCard);
    if (!key || (!isCard && !this.app.settings.subtitles)) { el.hidden = true; return; }
    el.hidden = false;
    if (name && name !== 'deputy') el.append(h('b', name + ': '));
    el.append(document.createTextNode(t(key)));
  }

  /** Arrow keys / gamepad move focus between the buttons on a screen. */
  navigate(dir) {
    if (!this.current) return false;
    const items = [...this.current.el.querySelectorAll('button:not([disabled]), input, select')].filter((e) => e.offsetParent !== null);
    if (!items.length) return false;
    const cur = items.indexOf(document.activeElement);
    if (cur < 0) { items[0].focus(); return true; }
    const a = items[cur].getBoundingClientRect();
    let best = null, bd = 1e9;
    for (const el of items) {
      if (el === items[cur]) continue;
      const b = el.getBoundingClientRect();
      const dx = (b.left + b.width / 2) - (a.left + a.width / 2), dy = (b.top + b.height / 2) - (a.top + a.height / 2);
      const ok = dir === 'up' ? dy < -4 : dir === 'down' ? dy > 4 : dir === 'left' ? dx < -4 : dx > 4;
      if (!ok) continue;
      const d = dir === 'up' || dir === 'down' ? Math.abs(dy) + Math.abs(dx) * 0.6 : Math.abs(dx) + Math.abs(dy) * 2;
      if (d < bd) { bd = d; best = el; }
    }
    if (!best) best = items[(cur + (dir === 'up' || dir === 'left' ? -1 : 1) + items.length) % items.length];
    best.focus();
    best.scrollIntoView({ block: 'nearest' });
    return true;
  }
}

export function objectiveText(world) {
  const o = world.objective, L = world.level;
  if (o.done && o.type !== 'boss') return tFirst('obj.exit');
  const vars = { have: o.have, need: o.need };
  if (o.type === 'rival') vars.name = RIVALS[L.rival ?? 0].name;
  if (o.type === 'boss') vars.name = BOSSES[L.boss].name;
  return tFirst('obj.' + o.type, vars);
}

export function fmtTime(s) {
  s = Math.round(s);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
