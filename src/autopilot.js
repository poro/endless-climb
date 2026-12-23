// Demo climber: reads the same options as the player, presses the same buttons and obeys the same rules.
import { TYPES } from './wall.js';

export class Autopilot {
  constructor(c) { this.c = c; this.wait = 0.8; this.heelAt = 0; this.chalkAt = -9; this.fork = null; this.bold = false; }
  /** The hold after h on the line we chose; at a fork, roughly every other time the bold one. */
  after(h) {
    const c = this.c, W = c.wall;
    for (const f of W.forks) {
      if (h === f.base) { if (this.fork !== f) { this.fork = f; this.bold = c.pump < 0.55 && (f.kind === 'dyno' || W.forks.indexOf(f) % 2 === 0); } return this.bold ? f.bold[0] : f.easy[0]; }
      const i = f.bold.indexOf(h); if (i >= 0) return f.bold[i + 1] || f.end;
    }
    return h.path >= 0 ? W.path[h.path + 1] : W.path.find((q) => q.y > h.y + 0.1);
  }
  update(dt) {
    const c = this.c;
    if (c.state === 'air') { if (c.catchOpen && c.t >= c.fly.T - 0.02) c.command({ k: 'coil' }); return; }
    if (c.coiling && !c.auto && c.charge > 0.86) { c.release(); return; }
    // Sidepull: hips across until it locks, after a human-sized pause.
    if (c.barn && c.barn.t > 0.16) c.leanIn = [c.leanDir(c.barn.hold), 0]; else if (!c.barn) c.leanIn = [0, 0];
    if (c.busy || c.barn || c.stun > 0 || c.act?.kind === 'chalk' || c.act?.kind === 'mantle' || c.cut > 0) { this.wait = Math.max(this.wait, 0.10); return; }
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.20 + Math.random() * 0.20;
    const t = c.time, held = c.hands.map((h) => h.hold), top = c.hands[c.top].hold, rest = Math.min(...held.map((h) => TYPES[h.type].pump)) < 0;
    if (c.gate) { c.command({ k: 'step' }); this.wait = c.gate ? 0.5 : 0.8; return; }
    if (c.stretch > 0.62) {
      if (t - this.heelAt > 11 && c.heelHold()) { this.heelAt = t; c.command({ k: 'heel' }); this.wait = 0.5; return; }
      c.command({ k: 'step' }); return;
    }
    if ((c.pump > 0.5 && rest || c.pump > 0.72 || (rest && c.pump > 0.16 && t - this.chalkAt > 17)) && t - this.chalkAt > 1.5) { this.chalkAt = t; c.command({ k: 'chalk' }); return; }
    const next = this.after(top); if (!next) return;
    if (next.type === 'crack' && c.bestHand(next) >= 0) { c.command({ k: 'grab', hold: next }); this.wait = 0.12; return; }
    if (c.bestHand(next) >= 0) { c.command({ k: 'grab', hold: next }); return; }
    if (next.type === 'dyno' && c.canDyno(next)) { c.target = next; c.command({ k: 'coil' }); return; }
    // Out of reach: bring the low hand up, then feet, then whatever is useful.
    if (c.bestHand(top) >= 0 && held[0] !== held[1]) { c.command({ k: 'grab', hold: top }); return; }
    if (c.stretch >= 0.28) { c.command({ k: 'step' }); return; }
    const step = c.pick(); if (step && c.bestHand(step) >= 0) c.command({ k: 'grab', hold: step }); else if (c.canDyno(next)) { c.target = next; c.command({ k: 'coil' }); }
  }
}
