// Settings and saved progress, kept in localStorage. The arcade launcher
// writes its language into robberbarons.settings.v1 / lang, so that key
// and field must stay as they are.

export const SETTINGS_KEY = 'robberbarons.settings.v1';
const SAVE_KEY = 'robberbarons.save.v1';

export const ACTIONS = ['left', 'right', 'up', 'down', 'jump', 'shoot', 'dodge', 'dynamite', 'action', 'rally', 'reload', 'view', 'pause', 'help'];

export const DEFAULT_KEYS = {
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
  jump: ['Space'], shoot: ['KeyJ', 'KeyX'], dodge: ['KeyK', 'ShiftLeft'], dynamite: ['KeyL', 'KeyC'], action: ['KeyE', 'KeyZ'],
  rally: ['KeyQ'], reload: ['KeyR'], view: ['KeyV'], pause: ['KeyP', 'Escape'], help: ['F1', 'KeyH'],
};

export const THEMES = ['desert', 'saloon', 'wanted', 'midnight', 'neon', 'contrast'];

export const DEFAULTS = {
  lang: '', difficulty: 'normal', view: '2d', quality: 'high', shake: true, theme: 'desert', accent: '', hudScale: 1,
  volMaster: 0.8, volMusic: 0.5, volSfx: 0.85, keys: DEFAULT_KEYS, touch: 'auto', showFps: false, reducedMotion: false,
  leader: 'jack', playerName: '', subtitles: true, cutscenes: true,
};

function read(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } }
function write(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* storage blocked */ } }

export function loadSettings(serverCfg = {}) {
  const s = Object.assign({}, DEFAULTS, read(SETTINGS_KEY) || {});
  if (!read(SETTINGS_KEY)) {
    if (serverCfg.defaultDifficulty) s.difficulty = serverCfg.defaultDifficulty;
    if (serverCfg.defaultView) s.view = serverCfg.defaultView;
  }
  s.keys = Object.assign({}, DEFAULT_KEYS, s.keys || {});
  for (const a of ACTIONS) if (!Array.isArray(s.keys[a])) s.keys[a] = DEFAULT_KEYS[a].slice();
  return s;
}
export function saveSettings(s) { write(SETTINGS_KEY, s); }

export function loadSave() {
  const s = read(SAVE_KEY) || {};
  s.byDiff = s.byDiff || {};
  return s;
}
export function saveSave(s) { write(SAVE_KEY, s); }

export function progressFor(save, diff) {
  const p = save.byDiff[diff] || { unlocked: 1, stats: { strength: 10, stamina: 100, xp: 0 }, best: 0 };
  save.byDiff[diff] = p;
  return p;
}

export function keyLabel(code) {
  if (!code) return '—';
  const m = /^Key([A-Z])$/.exec(code); if (m) return m[1];
  const d = /^Digit(\d)$/.exec(code); if (d) return d[1];
  const map = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: 'Space', ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'Alt', Escape: 'Esc', Enter: 'Enter', Tab: 'Tab', Backspace: '⌫' };
  return map[code] || code;
}
