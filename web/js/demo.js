// The autopilot behind demo mode: it reads the world and produces the same
// input a player would, so the attract mode plays the real game.

export class Autopilot {
  constructor() { this.t = 0; this.shotT = 0; this.actT = 0; this.dynT = 3; this.jitter = 0; this.drawSeen = -1; }

  input(w, dt) {
    this.t += dt;
    const p = w.player;
    const inp = { mx: 0, mz: 0, shoot: false, shootPressed: false, jumpPressed: false, dodgePressed: false, dynamitePressed: false, action: false, actionPressed: false, rallyPressed: false, reloadPressed: false };
    if (w.state === 'duel') {
      const d = w.duel;
      if (d.phase === 'draw') { if (this.drawSeen < 0) this.drawSeen = this.t; if (this.t - this.drawSeen > 0.18 + Math.random() * 0.1) inp.shootPressed = true; }
      else this.drawSeen = -1;
      return inp;
    }
    if (p.dead || w.state !== 'play') return inp;
    this.shotT -= dt; this.actT -= dt; this.dynT -= dt;
    // nearest threat
    let tgt = null, bd = 1e9, crowd = 0;
    for (const a of w.actors) {
      if (a.team !== 'bad' || a.dead) continue;
      const d = Math.abs(a.x - p.x) + Math.abs(a.z - p.z) * 1.5;
      if (d < 300) crowd++;
      if (d < bd) { bd = d; tgt = a; }
    }
    for (const pr of w.props) if (pr.enemy && !pr.done) { const d = Math.abs(pr.x - p.x); if (d < bd) { bd = d; tgt = pr; } }
    const go = (x, z, slack = 10) => {
      const dx = x - p.x, dz = z - p.z;
      inp.mx = Math.abs(dx) > slack ? Math.sign(dx) : 0;
      inp.mz = Math.abs(dz) > 6 ? Math.max(-1, Math.min(1, dz / 30)) : 0;
    };
    if (tgt && bd < 900) {
      const side = tgt.x > p.x ? 1 : -1;
      const want = tgt.animal ? 230 : 240;
      const tx = tgt.x - side * want;
      go(tx, tgt.z, 40);
      // face the target when lined up
      if (Math.abs(tgt.x - p.x) < want + 60 && inp.mx === 0) inp.mx = side * 0.2;
      if (p.facing === side && Math.abs(tgt.z - p.z) < 12 && Math.abs(tgt.x - p.x) < 520 && this.shotT <= 0) { inp.shootPressed = true; inp.shoot = true; this.shotT = 0.24 + Math.random() * 0.15; }
      if (Math.abs(tgt.x - p.x) < 70 && Math.abs(tgt.z - p.z) < 20 && this.actT <= 0) { if (Math.random() < 0.5) inp.dodgePressed = true; else inp.actionPressed = true; this.actT = 0.6; }
      if (crowd >= 3 && this.dynT <= 0 && p.dynamite > 0) { inp.dynamitePressed = true; this.dynT = 6; }
      if (crowd >= 2 && p.rallyCool <= 0 && Math.random() < 0.01) inp.rallyPressed = true;
      if (w.throws.some((th) => th.team === 'bad' && Math.abs(th.x - p.x) < 90 && Math.abs(th.z - p.z) < 60)) { inp.mz = p.z > 100 ? -1 : 1; }
      if (Math.random() < 0.004) inp.jumpPressed = true;
      return inp;
    }
    const o = w.objective;
    // objective props
    if (!o.done) {
      if (o.type === 'herd') {
        const led = w.actors.filter((a) => a.led).length;
        const free = w.actors.filter((a) => a.kind === 'herd' && !a.led && !a.delivered).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
        if (free && led < 2 && Math.abs(free.x - p.x) < 1200) {
          go(free.x - 60, free.z);
          if (Math.abs(free.x - p.x) < 110 && Math.abs(free.z - p.z) < 50 && this.actT <= 0) { inp.actionPressed = true; this.actT = 1; }
          return inp;
        }
        go(o.corral.x, 60);
        return inp;
      }
      if (o.type === 'stagecoach' && o.target) {
        const c = o.target;
        if (!c.stopped) {
          go(c.x - 260, c.z, 60);
          if (Math.abs(c.z - p.z) < 14 && this.shotT <= 0 && c.x > p.x) { inp.shootPressed = true; this.shotT = 0.25; if (inp.mx === 0) inp.mx = 0.2; }
          return inp;
        }
        go(c.x - 50, c.z);
        if (Math.abs(c.x - p.x) < 100 && this.actT <= 0) { inp.actionPressed = true; this.actT = 1; }
        return inp;
      }
      let best = null;
      for (const pr of w.props) if (!pr.done && !pr.gone && (pr.interact > 0 || pr.dynamite) && pr.x < (w.lock ? w.lock.x1 : 1e9)) if (!best || Math.abs(pr.x - p.x) < Math.abs(best.x - p.x)) best = pr;
      if (best && Math.abs(best.x - p.x) < 1400) {
        if (!(best.interact > 0)) {
          // the vault needs dynamite
          go(best.x - 230, best.z + 10);
          if (Math.abs(best.x - 230 - p.x) < 30 && this.dynT <= 0) { p.facing = 1; inp.dynamitePressed = true; this.dynT = 2.5; if (p.dynamite <= 0) p.dynamite = 1; }
          return inp;
        }
        go(best.x - 50, best.z + 10, 20);
        if (Math.abs(best.x - p.x) < 100 && Math.abs(best.z - p.z) < 50) { inp.action = true; if (p.state !== 'interact') inp.actionPressed = true; inp.mx = 0; inp.mz = 0; }
        return inp;
      }
    }
    // rob a passer-by now and then
    const civ = w.actors.find((a) => a.kind === 'civ' && !a.robbed && Math.abs(a.x - p.x) < 300);
    if (civ && !civ.sitting) { go(civ.x - 50, civ.z); if (Math.abs(civ.x - p.x) < 80 && this.actT <= 0) { inp.actionPressed = true; this.actT = 1; } return inp; }
    inp.mx = 1;
    inp.mz = Math.sin(this.t * 0.7) * 0.4;
    return inp;
  }
}
