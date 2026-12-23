// Three ways in, one set of commands: tap and drag on the wall, keyboard flow, thumb pills.
import { clamp } from './math.js';
const DIR = { KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0], KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1] };

export class Input {
  /** game: { climber, cam, active(), act(name), size() } */
  constructor(canvas, game) {
    this.g = game; this.keys = new Set(); this.drag = null; this.rep = 0; this.hover = null;
    const pos = (e) => [e.clientX, e.clientY];
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); game.act('wake'); if (!game.active()) return; try { canvas.setPointerCapture(e.pointerId); } catch {} this.down(e, ...pos(e)); });
    canvas.addEventListener('pointermove', (e) => { if (!game.active()) return; if (this.drag && this.drag.id === e.pointerId) this.move(...pos(e)); else if (e.pointerType === 'mouse') { const h = this.pick(...pos(e)); this.hover = h; canvas.style.cursor = h || this.stepAt(...pos(e), 34) ? 'pointer' : ''; if (h && !game.climber().coiling) game.climber().target = h; } });
    const up = (e) => { if (this.drag && this.drag.id === e.pointerId) this.up(); };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    addEventListener('blur', () => { this.keys.clear(); this.up(); });
    addEventListener('keydown', (e) => this.key(e)); addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'Space' && game.active()) game.climber().release(); });
    for (const b of document.querySelectorAll('#pads button')) {
      const k = b.dataset.act;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); game.act('wake'); if (!game.active()) return; try { b.setPointerCapture(e.pointerId); } catch {} game.climber().command({ k: k === 'dyno' ? 'coil' : k }); b.blur(); });
      if (k === 'dyno') for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => game.active() && game.climber().release());
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }
  screen(p) { const [w, h] = this.g.size(), q = this.g.cam.project(p); return [q[0] * w, q[1] * h]; }
  /** Nearest usable hold to a screen point, with a generous thumb-sized radius. */
  pick(x, y, R = 46) {
    let best = null, q = R;
    for (const { h, r } of this.g.climber().options()) { const s = this.screen(h.p), d = Math.hypot(s[0] - x, s[1] - y) * (r === 1 ? 1.25 : 1); if (d < q) { q = d; best = h; } }
    return best;
  }
  stepAt(x, y, R = 40) { let q = R, best = null; for (const s of this.g.climber().steps()) { const p = this.screen(s.p), d = Math.hypot(p[0] - x, p[1] - y); if (d < q) { q = d; best = { ...s, d }; } } return best; }
  down(e, x, y) {
    const c = this.g.climber(), touch = e.pointerType !== 'mouse'; this.drag = { id: e.pointerId, x, y, sx: x, sy: y, kind: 'done' };
    if (c.state === 'air') { c.command({ k: 'coil' }); return; }               // anywhere on the screen catches
    if (c.state !== 'climb') return;
    const hip = this.screen(c.pel), near = Math.hypot(hip[0] - x, hip[1] - 26 - y) < (touch ? 58 : 50), h = this.pick(x, y, near ? 24 : touch ? 54 : 46), st = this.stepAt(x, y, touch ? 46 : 34);
    if (st) { const s = h && this.screen(h.p); if (!s || h.y < c.handY || st.d < Math.hypot(s[0] - x, s[1] - y)) { c.command({ k: 'step', foot: st.foot }); return; } }
    if (h) {
      c.target = h;
      if (c.range(h) === 1) { this.drag.kind = 'far'; this.drag.hold = h; this.drag.wait = h.type === 'dyno' ? 0 : 0.16; if (!this.drag.wait) this.jump(); return; }
      c.command({ k: 'grab', hold: h, hand: e.button === 2 ? 1 : e.shiftKey ? 0 : null }); this.drag.kind = 'lean'; this.drag.held = true; return;
    }
    const f = [0, 1].map((i) => this.screen(c.feet[i].p)); this.drag.feet = f.some((p) => Math.hypot(p[0] - x, p[1] - y) < 80);
    this.drag.kind = near ? 'sling' : 'lean';
  }
  jump() { const d = this.drag; d.kind = 'dyno'; this.g.climber().target = d.hold; this.g.climber().command({ k: 'coil' }); }
  move(x, y) {
    const d = this.drag, c = this.g.climber(), dx = x - d.x, dy = y - d.y; d.cx = x; d.cy = y;
    const up = (d.feet || (d.kind === 'sling' && !d.on)) && dy < -34 && -dy > Math.abs(dx) * 1.3;
    if (up && this.crack() && c.stretch < 0.55) { d.kind = 'lean'; d.feet = false; }  // on a crack the same stroke pulls
    else if (up && (c.stretch > 0.28 || c.gate)) { d.kind = 'done'; d.feet = false; c.leanIn = [0, 0]; c.command({ k: 'step' }); return; }   // swipe the feet up
    if (d.kind === 'sling') {                                                  // pull back like a slingshot, let go to fly
      const L = Math.hypot(dx, dy); if (L < 18) { if (d.on) { c.cancelCoil(); d.on = false; } return; }
      let best = null, q = 0.35; const o = this.screen(c.centre());
      for (const { h } of c.options()) { if (!c.canDyno(h)) continue; const s = this.screen(h.p), vx = s[0] - o[0], vy = s[1] - o[1], l = Math.hypot(vx, vy), k = (-dx * vx - dy * vy) / (l * L) + (h.type === 'dyno' ? 0.12 : 0) + l * 0.0004; if (k > q) { q = k; best = h; } }
      if (best) { c.target = best; if (!d.on) { d.on = true; c.command({ k: 'coil' }); } }
    } else if (d.kind === 'lean') {
      if (d.held && Math.hypot(dx, dy) < 14) return;                           // a tap is a tap; tap and pull also leans
      c.leanIn = [clamp(dx / 70, -1, 1), clamp(-dy / 90, -1, 1)]; const L = Math.hypot(x - d.sx, y - d.sy);
      if (!this.crack() && !d.held && !c.barn && L > 46) { c.steer((x - d.sx) / L, -(y - d.sy) / L); d.sx = x; d.sy = y; }
    }
  }
  up() { const d = this.drag, c = this.g.climber(); this.drag = null; if (!d) return; if (d.kind === 'dyno' || d.on) c.release(); if (d.kind === 'far') c.command({ k: 'grab', hold: d.hold }); if (d.kind === 'lean') c.leanIn = [0, 0]; }
  crack() { const c = this.g.climber(); return c.hands[c.top].hold.type === 'crack'; }

  key(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.code, g = this.g, c = g.climber(), first = !e.repeat;
    if (k === 'Space' || k.startsWith('Arrow')) { if (g.active() || k === 'Space') e.preventDefault(); }
    if (!first) return; g.act('wake');
    const sys = { KeyR: 'restart', KeyP: 'pause', Escape: 'pause', KeyN: 'mute', KeyH: 'hide', Slash: 'help', KeyM: 'menu' }[k]; if (sys) { g.act(sys); return; }
    if (!g.active()) { if ((k === 'Enter' || k === 'Space') && document.activeElement?.tagName !== 'BUTTON') { e.preventDefault(); g.act('go'); } return; }
    this.keys.add(k);
    if (DIR[k]) { this.aim(); this.rep = 0.30; return; }
    const cmd = { KeyQ: { k: 'grab', hand: 0 }, KeyE: { k: 'grab', hand: 1 }, Enter: { k: 'grab' }, NumpadEnter: { k: 'grab' }, KeyZ: { k: 'step', foot: 0 }, KeyX: { k: 'step', foot: 1 }, KeyF: { k: 'step' }, Space: { k: 'coil' }, KeyJ: { k: 'gaston' }, KeyK: { k: 'leche' }, KeyL: { k: 'heel' }, KeyC: { k: 'chalk' } }[k];
    if (cmd) { e.preventDefault(); c.command(cmd); }
  }
  dir() { const d = [0, 0]; for (const k of this.keys) if (DIR[k]) { d[0] += DIR[k][0]; d[1] += DIR[k][1]; } return d; }
  aim() { if (this.g.climber().barn) return; const d = this.dir(), l = Math.hypot(...d); if (l) this.g.climber().steer(d[0] / l, d[1] / l); }
  update(dt) {
    const g = this.drag, c = this.g.climber();
    if (g?.kind === 'far' && (g.wait -= dt) <= 0) this.jump();
    if (g?.kind === 'lean') {                                                  // drag up a crack: one pull per stroke, never faster than the beat
      if (g.cy !== undefined && g.sy - g.cy > 40 && this.crack() && !c.busy && c.time - c.crackAt > 0.36) { g.sy = Math.max(g.sy - 40, g.cy + 50); c.command({ k: 'leche' }); }
      return;
    }
    const d = this.dir(); this.g.climber().leanIn = d; if ((d[0] || d[1]) && (this.rep -= dt) <= 0) { this.rep = 0.19; this.aim(); }
  }
}
