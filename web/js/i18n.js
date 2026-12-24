// Internationalisation: English and Swedish. t(key, vars) looks a key up in
// the current language, falls back to English and fills {placeholders}.

import { EN } from './lang/en.js';
import { SV } from './lang/sv.js';

const DICTS = { en: EN, sv: SV };
export const LANGS = [
  { code: 'en', name: 'English', flag: 'gb' },
  { code: 'sv', name: 'Svenska', flag: 'se' },
];
let lang = 'en';
const listeners = new Set();

export function setLang(code) {
  if (!DICTS[code] || code === lang) { lang = DICTS[code] ? code : lang; return; }
  lang = code;
  document.documentElement.lang = code;
  for (const fn of listeners) fn(code);
}
export function getLang() { return lang; }
export function onLang(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function t(key, vars) {
  let s = DICTS[lang][key];
  if (s === undefined) s = EN[key];
  if (s === undefined) return key;
  if (Array.isArray(s)) s = s[Math.floor(Math.random() * s.length)];
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
  return s;
}

// Same as t() but never picks at random from a list (for stable labels).
export function tFirst(key, vars) {
  let s = DICTS[lang][key] ?? EN[key] ?? key;
  if (Array.isArray(s)) s = s[0];
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
  return s;
}

/** Apply translations to [data-i18n] (text) and [data-i18n-title] / [data-i18n-aria] attributes. */
export function translateDom(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = tFirst(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = tFirst(el.dataset.i18nTitle); });
  root.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', tFirst(el.dataset.i18nAria)); });
}

/** Pick the initial language: saved choice, then the browser (the arcade sets navigator.language). */
export function detectLang(saved) {
  if (saved && DICTS[saved]) return saved;
  const langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en'];
  for (const l of langs) { const c = String(l).slice(0, 2).toLowerCase(); if (DICTS[c]) return c; }
  return 'en';
}
