// Robber Barons — the browser client. Boots the game, owns the main loop,
// switches between title, play, cut-scenes and demo mode, and talks to the
// Go server for configuration and the Top 10.

import { t, tFirst, setLang, getLang, onLang, detectLang, translateDom } from './i18n.js';
import { loadSettings, saveSettings as storeSettings, loadSave, saveSave, progressFor, SETTINGS_KEY } from './settings.js';
import { Input, setupTouch } from './input.js';
import { initAudio, setVolumes, sfx, playMusic, stopMusic, suspendAudio } from './audio.js';
import { Renderer2D } from './render2d.js';
import { World } from './world.js';
import { levelInfo } from './levels.js';
import { LEADERS, GANG, DIFFICULTIES, DIFFICULTY_ORDER, BOSSES } from './data.js';
import { Autopilot } from './demo.js';
import { Cutscene, sceneDef } from './cutscene.js';
import { UI } from './ui.js';

const STEP = 1 / 60;
const OFFLINE_CFG = { version: 'offline', defaultLanguage: 'en', defaultDifficulty: 'normal', defaultView: '2d', demoIdleSeconds: 30, maxLevel: 40, topN: 10 };

class App {
  constructor() {
    this.appEl = document.getElementById('app');
    this.canvas = document.getElementById('game');
    this.glEl = document.getElementById('gl');
    this.mode = 'boot';
    this.world = null;
    this.run = null;
    this.paused = false;
    this.idle = 0;
    this.fps = 60;
    this.offline = false;
    this.arcade = window.parent !== window;
    this.params = new URLSearchParams(location.search);
  }

  async boot() {
    this.cfg = await this.fetchConfig();
    this.settings = loadSettings(this.cfg);
    // language: ?lang= / ?arcade-lang= first, then saved choice, browser, server default
    const urlLang = this.params.get('lang') || this.params.get('arcade-lang');
    const pick = (c) => (c && ['en', 'sv'].includes(String(c).slice(0, 2).toLowerCase()) ? String(c).slice(0, 2).toLowerCase() : null);
    const browser = (navigator.languages || [navigator.language]).map(pick).find(Boolean);
    setLang(pick(urlLang) || pick(this.settings.lang) || browser || pick(this.cfg.defaultLanguage) || detectLang(null));
    document.documentElement.lang = getLang();
    if (this.params.get('view') === '3d' || this.params.get('view') === '2d') this.settings.view = this.params.get('view');
    this.save = loadSave();
    this.r2d = new Renderer2D(this.canvas, this.settings);
    this.r3d = null;
    this.renderer = this.r2d;
    this.input = new Input(this.settings);
    this.ui = new UI(this);
    this.autopilot = null;
    setupTouch(document.getElementById('touch'), this.input);
    this.bindInput();
    this.applyLook();
    this.applyVolumes();
    onLang(() => {
      this.settings.lang = getLang(); this.saveSettings(true);
      translateDom(document); this.ui.refresh(); this.r2d.invalidate(); if (this.r3d) this.r3d.invalidate();
      document.title = tFirst('app.title');
      if (this.world && this.run) { this.ui.setupHud(this.world, this.run); this.ui.lastObj = null; }
    });
    translateDom(document);
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
    document.addEventListener('visibilitychange', () => this.onVisibility());
    window.addEventListener('gamepadconnected', () => this.ui.toast(tFirst('toast.gamepad')));
    // audio needs a user gesture; start it on the first one
    const unlock = () => {
      if (!initAudio()) return;
      this.applyVolumes();
      if (!this.audioReady) { this.audioReady = true; if (this.pendingMusic) playMusic(...this.pendingMusic); }
      this.pendingMusic = null;
    };
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, unlock, { capture: true, passive: true });
    for (const ev of ['pointerdown', 'keydown', 'pointermove', 'wheel', 'touchstart']) window.addEventListener(ev, (e) => this.onActivity(e), { capture: true, passive: true });
    window.addEventListener('storage', (e) => { if (e.key === SETTINGS_KEY) { const s = loadSettings(this.cfg); if (s.lang && s.lang !== getLang()) setLang(s.lang); } });
    this.resize();
    this.updateTouch();
    if (this.settings.view === '3d') await this.setView('3d', true);
    if (this.params.has('demo')) this.startDemo();
    else if (this.params.has('level')) this.newRun(this.params.get('difficulty') || this.settings.difficulty, this.params.get('leader') || this.settings.leader, Math.max(1, Math.min(40, +this.params.get('level') || 1)), true, this.params.has('test'));
    else this.toTitle();
    this.last = performance.now();
    this.acc = 0;
    requestAnimationFrame((ts) => this.frame(ts));
  }

  // --- server --------------------------------------------------------------------------------
  async fetchConfig() {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 2500);
      const r = await fetch('api/config', { signal: ctl.signal, cache: 'no-store' });
      clearTimeout(timer);
      if (!r.ok) throw new Error(r.status);
      return Object.assign({}, OFFLINE_CFG, await r.json());
    } catch (e) {
      this.offline = true;
      return Object.assign({}, OFFLINE_CFG);
    }
  }

  async fetchScores(diff) {
    if (this.offline) return this.localScores(diff);
    try {
      const r = await fetch('api/scores?difficulty=' + encodeURIComponent(diff) + '&limit=10', { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      const j = await r.json();
      return j.entries || [];
    } catch (e) { return null; }
  }

  localScores(diff) { return (this.save.localTop && this.save.localTop[diff]) || []; }

  async postScore(r) {
    const body = { name: r.name, score: Math.round(r.score), level: r.level, difficulty: r.difficulty, xp: Math.round(r.xp), gang: (this.save.gangName || '').slice(0, 24), duration: Math.max(Math.round(r.duration), r.level * 5) };
    // keep a local copy too, so the list works offline
    const local = this.save.localTop = this.save.localTop || {};
    const list = (local[r.difficulty] = local[r.difficulty] || []);
    list.push({ name: body.name, score: body.score, level: body.level, gang: body.gang, date: new Date().toISOString() });
    list.sort((a, b) => b.score - a.score); list.length = Math.min(list.length, 10);
    saveSave(this.save);
    const localRank = list.findIndex((e) => e.name === body.name && e.score === body.score) + 1;
    if (this.offline) { this.lastRank = { diff: r.difficulty, rank: localRank }; return { accepted: localRank > 0, rank: localRank }; }
    try {
      const res = await fetch('api/scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) return null;
      const j = await res.json();
      this.lastRank = { diff: r.difficulty, rank: j.rank };
      return j;
    } catch (e) { return null; }
  }

  // --- settings / look -----------------------------------------------------------------------
  saveSettings(quiet) { storeSettings(this.settings); if (!quiet) { /* settings apply immediately */ } }

  setLanguage(code) {
    setLang(code);
    this.settings.lang = code; this.saveSettings(true);
    this.ui.buildLangbar();
    this.ui.toast(tFirst('toast.lang'));
  }

  applyLook() {
    const S = this.settings;
    this.appEl.className = this.appEl.className.replace(/\btheme-\w+/g, '').trim() + ' theme-' + S.theme;
    this.appEl.classList.toggle('view3d', this.renderer === this.r3d && !!this.r3d);
    this.appEl.classList.toggle('reduced', !!S.reducedMotion);
    if (S.accent) this.appEl.style.setProperty('--accent', S.accent); else this.appEl.style.removeProperty('--accent');
    this.appEl.style.setProperty('--hud', S.hudScale);
  }

  applyVolumes() { const S = this.settings; setVolumes(S.volMaster, S.volMusic, S.volSfx); }

  testSound() { initAudio(); sfx('shot', { who: 'player' }); setTimeout(() => sfx('kaching'), 250); setTimeout(() => sfx('yell'), 600); }

  updateTouch() {
    const S = this.settings;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    this.touchMode = S.touch === 'on' || (S.touch === 'auto' && (coarse || 'ontouchstart' in window && navigator.maxTouchPoints > 0));
    document.getElementById('touch').hidden = !(this.touchMode && this.mode === 'play' && !this.paused);
  }

  wipeProgress() { this.save = { byDiff: {}, localTop: this.save.localTop }; saveSave(this.save); }

  resize() {
    const w = window.innerWidth, h = window.innerHeight, dpr = window.devicePixelRatio || 1;
    // portrait phones: keep a playable landscape strip (top part of the screen),
    // leaving the bottom for the thumbs and the touch controls
    const minAspect = 1.3;
    let ch = h, top = 0;
    if (w / h < minAspect) { ch = Math.round(w / minAspect); top = Math.round((h - ch) * 0.28); }
    for (const el of [this.canvas, this.glEl]) { el.style.height = ch + 'px'; el.style.top = top + 'px'; el.style.bottom = 'auto'; }
    this.appEl.classList.toggle('narrow', ch !== h);
    this.r2d.resize(w, ch, dpr);
    if (this.r3d) this.r3d.resize(w, ch, dpr);
  }

  async setView(v, quiet) {
    this.settings.view = v; this.saveSettings(true);
    if (v === '3d') {
      if (!this.r3d) {
        try {
          const mod = await import('./render3d.js');
          this.r3d = new mod.Renderer3D(this.glEl, this.settings);
          this.resize();
        } catch (e) {
          console.warn('3D unavailable', e);
          this.settings.view = '2d'; this.saveSettings(true);
          this.ui.toast(tFirst('toast.3dfail'));
          return;
        }
      }
      this.renderer = this.r3d;
    } else this.renderer = this.r2d;
    this.applyLook();
    if (!quiet) this.ui.toast(tFirst(v === '3d' ? 'toast.view3d' : 'toast.view2d'));
  }

  toggleView() {
    // cut-scenes are framed for the 2D camera; the toggle applies to play and demo
    this.setView(this.settings.view === '3d' ? '2d' : '3d');
  }

  // --- input -------------------------------------------------------------------------------
  bindInput() {
    const inp = this.input;
    inp.on('pause', () => {
      if (this.mode === 'play') this.togglePause();
      else if (this.mode === 'cutscene') this.skipCutscene();
      else if (this.mode === 'menu') this.ui.goBack();
    });
    inp.on('view', () => { if (this.mode === 'play' || this.mode === 'demo' || this.mode === 'menu') this.toggleView(); });
    inp.on('help', () => {
      if (this.mode === 'play' && !this.paused) { this.togglePause(true); this.ui.help('controls', () => this.ui.pause()); }
      else if (this.mode === 'menu' && (!this.ui.current || this.ui.current.name !== 'help')) this.ui.help('rules', () => this.toTitle());
    });
    document.getElementById('skip').addEventListener('click', () => this.skipCutscene());
    window.addEventListener('keydown', (e) => {
      if (this.input.capture) return;
      const tag = (e.target && e.target.tagName) || '';
      if (this.mode === 'menu' || (this.mode === 'play' && this.paused)) {
        const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.code];
        if (dir && tag !== 'INPUT' && tag !== 'SELECT') { if (this.ui.navigate(dir)) e.preventDefault(); }
        if (e.code === 'Escape' && tag === 'INPUT') { e.target.blur(); }
      }
      if (this.mode === 'cutscene' && (e.code === 'Enter' || e.code === 'Space')) this.skipCutscene();
    });
  }

  pollPadUi() {
    const pu = this.input.padUi;
    if (!pu) return;
    if (this.mode === 'menu' || (this.mode === 'play' && this.paused)) {
      for (const d of ['up', 'down', 'left', 'right']) if (pu[d]) this.ui.navigate(d);
      if (pu.ok && document.activeElement && document.activeElement.click) document.activeElement.click();
      if (pu.back) { if (this.paused) this.togglePause(false); else this.ui.goBack(); }
    } else if (this.mode === 'cutscene' && (pu.ok || pu.back)) this.skipCutscene();
    this.input.padUi = null;
  }

  onActivity(e) {
    this.idle = 0;
    if (this.mode === 'demo' && e.type !== 'pointermove' && !(e.target && e.target.closest && e.target.closest('#langbar'))) {
      if (e.type === 'keydown' || e.type === 'pointerdown' || e.type === 'touchstart') {
        if (e.preventDefault && e.cancelable && e.type === 'keydown') e.preventDefault();
        this.stopDemo();
      }
    }
  }

  onVisibility() {
    // the arcade launcher's boss mode hides the page: freeze everything
    if (document.hidden) {
      suspendAudio(true);
      if (this.mode === 'play' && !this.paused) this.togglePause(true);
    } else {
      suspendAudio(false);
      this.last = performance.now();
    }
  }

  exitToArcade() {
    stopMusic();
    try { window.parent.postMessage({ source: 'arcade-bridge', type: 'exit' }, '*'); } catch (e) { /* not framed */ }
  }

  // --- modes -------------------------------------------------------------------------------
  setMusic(style, seed) {
    if (this.musicKey === style + seed) return;
    this.musicKey = style + seed;
    if (this.audioReady) playMusic(style, seed);
    else this.pendingMusic = [style, seed];
  }

  toTitle() {
    this.mode = 'menu';
    this.paused = false;
    this.ui.showHud(false);
    document.getElementById('demo-banner').hidden = true;
    document.getElementById('langbar').classList.remove('ingame');
    this.updateTouch();
    // a live, gang-only backdrop world behind the menu
    if (!this.world || this.world.opts.demo !== 'backdrop') this.makeBackdropWorld();
    this.setMusic('title', 1);
    this.ui.title();
  }

  makeBackdropWorld() {
    const n = [1, 3, 11, 13, 6, 26][Math.floor(Math.random() * 6)];
    this.world = new World({ level: levelInfo(n), difficulty: 'normal', leader: this.settings.leader || 'jack', stats: { strength: 10, stamina: 100, xp: 0 }, seed: 1234 + n, demo: 'backdrop' });
    this.autopilot = new Autopilot();
    this.world.events.length = 0;
  }

  quitToTitle() {
    this.run = null;
    this.save.run = this.save.run || null;
    saveSave(this.save);
    this.world = null;
    this.toTitle();
  }

  startDemo() {
    this.mode = 'demo';
    this.ui.clear();
    this.ui.showHud(true);
    document.getElementById('demo-banner').hidden = false;
    document.getElementById('demo-banner').textContent = tFirst('demo.banner');
    const n = 1 + Math.floor(Math.random() * 40);
    const diff = 'easy';
    this.run = { diff, leader: Object.keys(LEADERS)[Math.floor(Math.random() * 4)], level: n, score: 0, stats: { strength: 10 + n, stamina: 100 + n * 8, xp: n * 400 }, lives: 3, time: 0, demo: true };
    this.startLevel(true);
    this.demoTimer = 75;
  }

  stopDemo() {
    this.run = null;
    this.world = null;
    document.getElementById('demo-banner').hidden = true;
    this.toTitle();
  }

  continueRun() {
    const r = this.save.run;
    if (!r) return this.ui.newGame();
    this.run = Object.assign({}, r, { stats: Object.assign({}, r.stats) });
    this.beginLevel();
  }

  newRun(diff, leader, level, fromSelect, test) {
    if (!DIFFICULTIES[diff]) diff = 'normal';
    if (!LEADERS[leader]) leader = 'jack';
    const prog = progressFor(this.save, diff);
    if (!test) level = Math.min(level, prog.unlocked);
    this.run = {
      diff, leader, level, score: 0, time: 0,
      stats: Object.assign({}, prog.stats),
      lives: DIFFICULTIES[diff].lives,
      startLevel: level,
    };
    this.save.run = this.snapshotRun();
    saveSave(this.save);
    if (level === 1 && !fromSelect && this.settings.cutscenes) this.playCutscene('intro', () => this.beginLevel());
    else this.beginLevel();
  }

  snapshotRun() { const r = this.run; return { diff: r.diff, leader: r.leader, level: r.level, score: r.score, time: r.time, stats: Object.assign({}, r.stats), lives: r.lives, startLevel: r.startLevel }; }

  beginLevel() {
    const L = levelInfo(this.run.level);
    if (L.boss && this.settings.cutscenes) this.playCutscene(L.boss, () => this.startLevel());
    else this.startLevel();
  }

  startLevel(demo) {
    const r = this.run;
    const L = levelInfo(r.level);
    this.world = new World({ level: L, difficulty: r.diff, leader: r.leader, stats: r.stats, lives: r.lives, score: r.score, seed: (L.n * 7919 + 17) ^ (demo ? Math.floor(Math.random() * 1e6) : 0), demo: !!demo });
    this.autopilot = demo || this.params.has('autoplay') ? new Autopilot() : null;
    this.mode = demo ? 'demo' : 'play';
    this.paused = false;
    this.endTimer = 0;
    this.ui.clear();
    this.ui.showHud(true);
    this.ui.setupHud(this.world, r);
    document.getElementById('langbar').classList.add('ingame');
    this.updateTouch();
    this.input.clear();
    this.setMusic(L.boss ? 'boss' : L.music, L.n);
    this.ui.banner(tFirst('banner.level', { n: L.n }) + ' — ' + tFirst('mission.' + L.mission), L.town + ' · ' + objectiveLine(this.world), 3);
    this.levelT = 0;
  }

  restartLevel() {
    if (!this.run) return;
    this.run.lives = Math.max(this.run.lives, 1);
    this.startLevel();
  }

  nextLevel() {
    if (!this.run) return this.toTitle();
    if (this.run.level > 40) return this.finishGame();
    this.beginLevel();
  }

  togglePause(force) {
    if (this.mode !== 'play') return;
    const p = force === undefined ? !this.paused : force;
    if (p === this.paused) { if (p && (!this.ui.current || this.ui.current.name !== 'pause')) this.ui.pause(); return; }
    this.paused = p;
    document.getElementById('langbar').classList.toggle('ingame', !p);
    if (p) { this.ui.pause(); suspendAudio(true); }
    else { this.ui.clear(); suspendAudio(false); this.input.clear(); this.last = performance.now(); }
    this.updateTouch();
  }

  playCutscene(name, done) {
    const r = this.run || { leader: this.settings.leader || 'jack', level: 1 };
    const def = sceneDef(name, { leader: r.leader, level: r.level });
    this.mode = 'cutscene';
    this.ui.clear();
    this.ui.showHud(false);
    this.updateTouch();
    document.getElementById('cutscene').hidden = false;
    document.getElementById('langbar').classList.add('ingame');
    this.setMusic(def.music || 'title', 7 + name.length);
    this.cut = new Cutscene(def, {
      leader: r.leader,
      subtitle: (who, key, card) => this.ui.subtitle(who, key, card),
      sfx: (n, o) => sfx(n, o),
      end: () => { this.cut = null; document.getElementById('cutscene').hidden = true; this.ui.subtitle(null, null); done(); },
    });
    this.cutWorld = this.cut.world;
  }

  skipCutscene() { if (this.cut) this.cut.finish(); }

  // --- level end ---------------------------------------------------------------------------
  levelWon() {
    const w = this.world, r = this.run, L = w.level, D = DIFFICULTIES[r.diff];
    const levelBase = Math.round(w.stats.loot + w.stats.score);
    const clear = Math.round(1000 * L.n * D.score);
    const bossBonus = L.boss ? Math.round(BOSSES[L.boss].score * D.score) : 0;
    const levelScore = levelBase + clear + bossBonus;
    r.score += levelScore;
    r.time += this.levelT;
    const gains = { strength: 1 + (L.boss ? 2 : 0), stamina: 8 + (L.boss ? 12 : 0), xp: Math.round(200 + L.n * 25 + w.stats.kills * 10 + (L.boss ? 1000 : 0)) };
    r.stats.strength += gains.strength; r.stats.stamina += gains.stamina; r.stats.xp += gains.xp;
    r.lives = Math.max(w.player.lives, r.lives > w.player.lives ? w.player.lives : r.lives);
    if (L.boss) r.lives++;
    const prog = progressFor(this.save, r.diff);
    let unlocked = 0;
    if (L.n + 1 > prog.unlocked && L.n < 40) { prog.unlocked = L.n + 1; unlocked = L.n + 1; }
    if (r.stats.xp > prog.stats.xp) prog.stats = Object.assign({}, r.stats);
    prog.best = Math.max(prog.best || 0, r.score);
    const newGang = GANG.find((g) => g.joins === L.n + 1);
    r.level = L.n + 1;
    this.save.run = r.level <= 40 ? this.snapshotRun() : null;
    saveSave(this.save);
    const res = {
      title: t('res.win'), level: L, loot: Math.round(w.stats.loot), kills: w.stats.kills, quickdraws: w.stats.quickdraws,
      accuracy: w.stats.shots ? Math.min(100, Math.round((100 * w.stats.hits) / w.stats.shots)) : 0, time: this.levelT,
      levelScore, total: r.score, bossBonus, gains, stats: r.stats, unlocked, newGang: newGang ? newGang.name : null,
    };
    if (L.n === 40) {
      if (this.settings.cutscenes) this.playCutscene('ending', () => this.finishGame());
      else this.finishGame();
      return;
    }
    this.mode = 'menu';
    this.ui.showHud(false);
    this.updateTouch();
    this.setMusic('victory', L.n);
    this.ui.result(res);
  }

  levelLost() {
    const w = this.world, r = this.run;
    r.score += Math.round(w.stats.loot + w.stats.score);
    r.time += this.levelT;
    this.save.run = null;
    saveSave(this.save);
    this.mode = 'menu';
    this.ui.showHud(false);
    this.updateTouch();
    stopMusic(); this.musicKey = null;
    sfx('gameover');
    this.ui.gameOver({ score: r.score, level: r.level, difficulty: r.diff, xp: r.stats.xp, duration: r.time });
  }

  finishGame() {
    const r = this.run;
    this.save.run = null; saveSave(this.save);
    this.mode = 'menu';
    this.ui.showHud(false);
    this.updateTouch();
    this.setMusic('victory', 99);
    this.ui.gameOver({ ending: true, score: r.score, level: 40, difficulty: r.diff, xp: r.stats.xp, duration: r.time });
  }

  // --- world events → sound, HUD, banners ---------------------------------------------------
  handleEvents(w, audible) {
    for (const ev of w.events) {
      if (audible) sfx(ev.type, ev);
      if (this.mode !== 'play' && this.mode !== 'demo') continue;
      switch (ev.type) {
        case 'wave': if (w.arenas.some((a) => a.wave > 0 && !a.done)) this.ui.banner(t('banner.wave'), null, 1.4); break;
        case 'arenaClear': this.ui.banner(t('banner.clear'), null, 1.4); break;
        case 'objective': this.ui.banner(t('banner.objective'), tFirst('obj.exit'), 2); break;
        case 'boss': if (w.state !== 'duel') this.ui.banner(tFirst('banner.boss'), ev.name, 2.2); break;
        case 'duelEnd': if (w.bossActor && !w.bossActor.dead) this.ui.banner(tFirst('banner.boss'), w.bossActor.name, 1.6); break;
        case 'phase2': this.ui.banner(tFirst('banner.phase2'), null, 2); break;
        default: break;
      }
    }
    w.events.length = 0;
  }

  // --- main loop ---------------------------------------------------------------------------
  frame(ts) {
    requestAnimationFrame((x) => this.frame(x));
    let dt = (ts - this.last) / 1000;
    this.last = ts;
    if (!(dt > 0)) dt = STEP;
    dt = Math.min(dt, 0.1);
    this.fps = this.fps * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05;
    this.pollPadUi();
    if (document.hidden) return;
    const mode = this.mode;
    if (mode === 'cutscene' && this.cut) {
      this.input.read();
      this.cut.update(dt);
      if (this.cut) { this.cutWorld.viewW = this.r2d.viewW; this.r2d.render(this.cutWorld); }
      if (this.renderer !== this.r2d) this.appEl.classList.remove('view3d');
      return;
    }
    this.applyLookView();
    const w = this.world;
    if (!w) { this.makeBackdropWorld(); return; }
    const running = mode === 'demo' || mode === 'menu' || (mode === 'play' && !this.paused);
    if (running) {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= STEP && steps < 5) {
        let inp;
        if (mode === 'play') { inp = this.input.read(); if (this.autopilot) inp = this.autopilot.input(w, STEP); }
        else { this.input.read(); inp = this.autopilot ? this.autopilot.input(w, STEP) : null; }
        w.update(STEP, inp || NO_INPUT);
        this.acc -= STEP; steps++;
      }
      if (steps === 5) this.acc = 0;
      this.handleEvents(w, mode === 'play' || mode === 'demo');
      if (mode === 'play' || mode === 'demo') this.levelT = (this.levelT || 0) + dt;
    }
    // end of level
    if (mode === 'play' && (w.state === 'won' || w.state === 'lost') && w.winTimer > 2.6 && !this.paused) {
      if (w.state === 'won') this.levelWon(); else this.levelLost();
    }
    if (mode === 'demo') {
      this.demoTimer -= dt;
      if (((w.state === 'won' || w.state === 'lost') && w.winTimer > 2.5) || this.demoTimer <= 0) this.startDemo();
    }
    if (mode === 'menu' && w.opts.demo === 'backdrop') {
      // the backdrop world loops forever behind the menu
      if (w.state !== 'play' || w.player.x > w.length - 300) this.makeBackdropWorld();
      this.idle += dt;
      const ids = this.ui.current && this.ui.current.name;
      if (ids === 'title' && this.idle > (this.cfg.demoIdleSeconds || 30)) { this.idle = 0; this.startDemo(); }
    }
    if (this.settings.shake === false) w.shake = 0;
    try { this.renderer.render(w); } catch (e) {
      if (this.renderer !== this.r2d) { console.warn('3D render failed', e); this.renderer = this.r2d; this.settings.view = '2d'; this.applyLook(); this.ui.toast(tFirst('toast.3dfail')); }
      else throw e;
    }
    if ((mode === 'play' || mode === 'demo') && this.run) this.ui.updateHud(w, this.run, this.fps);
  }

  applyLookView() { this.appEl.classList.toggle('view3d', this.renderer === this.r3d && !!this.r3d); }

}

const NO_INPUT = { mx: 0, mz: 0, shoot: false, shootPressed: false, jumpPressed: false, dodgePressed: false, dynamitePressed: false, action: false, actionPressed: false, rallyPressed: false, reloadPressed: false };

function objectiveLine(world) {
  const o = world.objective, L = world.level;
  const vars = { have: o.have, need: o.need, name: L.boss ? BOSSES[L.boss].name : '' };
  if (o.type === 'rival') return tFirst('mission.gang');
  return tFirst('obj.' + o.type, vars);
}

void DIFFICULTY_ORDER;

const app = new App();
window.robberBarons = app; // handy for debugging and for the screenshot scripts
app.boot().catch((e) => {
  console.error(e);
  const p = document.createElement('p');
  p.className = 'noscript';
  p.textContent = t('err.boot') + ' ' + (e && e.message ? e.message : '');
  document.getElementById('screens').append(p);
});
