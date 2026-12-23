// Three ways in, one set of commands: click or tap a hold, keyboard flow, thumb buttons.
import { clamp } from './math.js';
const DIR = { KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0], KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1] };

export class Input {
  /** game: { climber, cam, active(), act(name), size() } */
  constructor(canvas, game) {
    this.g = game; this.keys = new Set(); this.drag = null; this.rep = 0; this.hover = null;
    const pos = (e) => [e.clientX, e.clientY];
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); game.act('wake'); if (!game.active()) return; try { canvas.setPointerCapture(e.pointerId); } catch {} this.down(e, ...pos(e)); });
    canvas.addEventListener('pointermove', (e) => { if (!game.active()) return; if (this.drag && this.drag.id === e.pointerId) this.move(...pos(e)); else if (e.pointerType === 'mouse') { const h = this.pick(...pos(e)); this.hover = h; canvas.style.cursor = h ? 'pointer' : ''; if (h && !game.climber().coiling) game.climber().target = h; } });
    const up = (e) => { if (this.drag && this.drag.id === e.pointerId) this.up(); };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    addEventListener('blur', () => { this.keys.clear(); this.up(); });
    addEventListener('keydown', (e) => this.key(e)); addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'Space' && game.active()) game.climber().release(); });
    for (const b of document.querySelectorAll('#pads button')) {
      const k = b.dataset.act;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); game.act('wake'); if (!game.active()) return; try { b.setPointerCapture(e.pointerId); } catch {} game.climber().command({ k: k === 'dyno' ? 'coil' : k }); });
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
  down(e, x, y) {
    const c = this.g.climber(), hip = this.screen(c.pel), touch = e.pointerType !== 'mouse', near = Math.hypot(hip[0] - x, hip[1] - 26 - y) < (touch ? 58 : 50), h = this.pick(x, y, near ? 24 : touch ? 54 : 46);
    this.drag = { id: e.pointerId, x, y, sx: x, sy: y, kind: 'lean' };
    if (h) {
      if (c.range(h) === 1) { c.target = h; this.drag.kind = 'dyno'; c.command({ k: 'coil' }); return; }
      c.command({ k: 'grab', hold: h, hand: e.button === 2 ? 1 : e.shiftKey ? 0 : null }); this.drag.kind = 'done'; return;
    }
    if (near) this.drag.kind = 'sling';
  }
  move(x, y) {
    const d = this.drag, c = this.g.climber(), dx = x - d.x, dy = y - d.y;
    if (d.kind === 'sling') {                                                  // pull back like a slingshot, let go to fly
      const L = Math.hypot(dx, dy); if (L < 18) { if (d.on) { c.cancelCoil(); d.on = false; } return; }
      let best = null, q = 0.35; const o = this.screen(c.centre());
      for (const { h } of c.options()) { if (!c.canDyno(h)) continue; const s = this.screen(h.p), vx = s[0] - o[0], vy = s[1] - o[1], l = Math.hypot(vx, vy), k = (-dx * vx - dy * vy) / (l * L) + (h.type === 'dyno' ? 0.12 : 0) + l * 0.0004; if (k > q) { q = k; best = h; } }
      if (best) { c.target = best; if (!d.on) { d.on = true; c.command({ k: 'coil' }); } }
    } else if (d.kind === 'lean') {
      c.leanIn = [clamp(dx / 90, -1, 1), clamp(-dy / 90, -1, 1)]; const L = Math.hypot(x - d.sx, y - d.sy);
      if (L > 46) { c.steer((x - d.sx) / L, -(y - d.sy) / L); d.sx = x; d.sy = y; d.steered = true; }
    }
  }
  up() { const d = this.drag, c = this.g.climber(); this.drag = null; if (!d) return; if (d.kind === 'dyno' || d.on) c.release(); if (d.kind === 'lean') c.leanIn = [0, 0]; }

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
  aim() { const d = this.dir(), l = Math.hypot(...d); if (l) this.g.climber().steer(d[0] / l, d[1] / l); }
  update(dt) {
    if (this.drag?.kind === 'lean') return;
    const d = this.dir(); this.g.climber().leanIn = d; if ((d[0] || d[1]) && (this.rep -= dt) <= 0) { this.rep = 0.19; this.aim(); }
  }
}
