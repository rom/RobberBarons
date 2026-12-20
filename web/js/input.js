// Keyboard, gamepad and touch input folded into one action state.

import { ACTIONS } from './settings.js';

export class Input {
  constructor(settings) {
    this.settings = settings;
    this.down = new Set();
    this.pressed = new Set();
    this.codeToAction = new Map();
    this.handlers = {};
    this.touch = { mx: 0, mz: 0, buttons: new Set(), pressed: new Set() };
    this.padPrev = [];
    this.lastDevice = 'keyboard';
    this.capture = null; // key rebinding callback
    this.rebuild();
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => { this.down.clear(); });
  }

  rebuild() {
    this.codeToAction.clear();
    for (const a of ACTIONS) for (const c of this.settings.keys[a] || []) {
      if (!this.codeToAction.has(c)) this.codeToAction.set(c, []);
      this.codeToAction.get(c).push(a);
    }
  }

  on(action, fn) { this.handlers[action] = fn; }

  onKey(e, isDown) {
    if (this.capture && isDown) { e.preventDefault(); const cb = this.capture; this.capture = null; cb(e.code); return; }
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const acts = this.codeToAction.get(e.code);
    this.lastDevice = 'keyboard';
    if (!acts) return;
    if (!e.ctrlKey && !e.metaKey) e.preventDefault();
    for (const a of acts) {
      if (isDown) {
        if (!this.down.has(a)) { this.pressed.add(a); if (this.handlers[a]) this.handlers[a](); }
        this.down.add(a);
      } else this.down.delete(a);
    }
  }

  pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let st = null;
    for (const p of pads) if (p && p.connected) { st = p; break; }
    if (!st) return null;
    const b = (i) => !!(st.buttons[i] && st.buttons[i].pressed);
    const now = [];
    for (let i = 0; i < 17; i++) now[i] = b(i);
    const edge = (i) => now[i] && !this.padPrev[i];
    let mx = Math.abs(st.axes[0]) > 0.25 ? st.axes[0] : 0;
    let mz = Math.abs(st.axes[1]) > 0.25 ? st.axes[1] : 0;
    if (now[14]) mx = -1; if (now[15]) mx = 1; if (now[12]) mz = -1; if (now[13]) mz = 1;
    const out = {
      mx, mz, shoot: now[2] || now[7], shootPressed: edge(2) || edge(7), jumpPressed: edge(0), dodgePressed: edge(1) || edge(6),
      dynamitePressed: edge(4), action: now[3], actionPressed: edge(3), rallyPressed: edge(5), reloadPressed: edge(10),
    };
    if (edge(9) && this.handlers.pause) this.handlers.pause();
    if (edge(8) && this.handlers.view) this.handlers.view();
    if (now.some(Boolean) || mx || mz) this.lastDevice = 'gamepad';
    this.padUi = { up: edge(12), down: edge(13), left: edge(14), right: edge(15), ok: edge(0), back: edge(1) };
    this.padPrev = now;
    return out;
  }

  /** Read the frame's state and clear edge triggers. */
  read() {
    const d = this.down, p = this.pressed, tb = this.touch;
    let mx = (d.has('right') ? 1 : 0) - (d.has('left') ? 1 : 0);
    let mz = (d.has('down') ? 1 : 0) - (d.has('up') ? 1 : 0);
    if (tb.mx || tb.mz) { mx = tb.mx; mz = tb.mz; }
    const st = {
      mx, mz,
      shoot: d.has('shoot') || tb.buttons.has('shoot'),
      shootPressed: p.has('shoot') || tb.pressed.has('shoot'),
      jumpPressed: p.has('jump') || tb.pressed.has('jump'),
      dodgePressed: p.has('dodge') || tb.pressed.has('dodge'),
      dynamitePressed: p.has('dynamite') || tb.pressed.has('dynamite'),
      action: d.has('action') || tb.buttons.has('action'),
      actionPressed: p.has('action') || tb.pressed.has('action'),
      rallyPressed: p.has('rally') || tb.pressed.has('rally'),
      reloadPressed: p.has('reload') || tb.pressed.has('reload'),
    };
    const pad = this.pollPad();
    if (pad) {
      if (pad.mx || pad.mz) { st.mx = pad.mx; st.mz = pad.mz; }
      for (const k of ['shoot', 'shootPressed', 'jumpPressed', 'dodgePressed', 'dynamitePressed', 'action', 'actionPressed', 'rallyPressed', 'reloadPressed']) st[k] = st[k] || pad[k];
    }
    p.clear(); tb.pressed.clear();
    return st;
  }

  clear() { this.down.clear(); this.pressed.clear(); this.touch.buttons.clear(); this.touch.pressed.clear(); this.touch.mx = 0; this.touch.mz = 0; }
}

/** On-screen joystick and buttons for phones and tablets. */
export function setupTouch(root, input) {
  const stick = root.querySelector('.stick');
  const knob = root.querySelector('.knob');
  let sid = null, cx = 0, cy = 0;
  const R = () => stick.getBoundingClientRect().width / 2;
  stick.addEventListener('pointerdown', (e) => {
    sid = e.pointerId; stick.setPointerCapture(sid);
    const r = stick.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2;
    move(e);
  });
  const move = (e) => {
    if (e.pointerId !== sid) return;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const rr = R(); const len = Math.hypot(dx, dy);
    if (len > rr) { dx = (dx / len) * rr; dy = (dy / len) * rr; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    input.touch.mx = Math.abs(dx) > rr * 0.2 ? dx / rr : 0;
    input.touch.mz = Math.abs(dy) > rr * 0.2 ? dy / rr : 0;
  };
  const end = (e) => { if (e.pointerId !== sid) return; sid = null; knob.style.transform = ''; input.touch.mx = 0; input.touch.mz = 0; };
  stick.addEventListener('pointermove', move);
  stick.addEventListener('pointerup', end);
  stick.addEventListener('pointercancel', end);
  root.querySelectorAll('[data-btn]').forEach((b) => {
    const name = b.dataset.btn;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('on');
      input.touch.buttons.add(name); input.touch.pressed.add(name);
      if (input.handlers[name] && (name === 'pause' || name === 'view')) input.handlers[name]();
      if (navigator.vibrate) try { navigator.vibrate(8); } catch (err) { /* ignore */ }
    });
    const up = () => { b.classList.remove('on'); input.touch.buttons.delete(name); };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
  });
}
