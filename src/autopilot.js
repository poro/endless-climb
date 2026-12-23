// Demo climber: reads the same options as the player and presses the same buttons.
import { TYPES } from './wall.js';

export class Autopilot {
  constructor(c) { this.c = c; this.wait = 0.8; this.heelAt = 0; this.chalkAt = -9; }
  update(dt) {
    const c = this.c;
    if (c.coiling && !c.auto && c.charge > 0.86) { c.release(); return; }
    if (c.busy || c.act?.kind === 'chalk' || c.act?.kind === 'mantle' || c.cut > 0) { this.wait = Math.max(this.wait, 0.10); return; }
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.24 + Math.random() * 0.22;
    const t = c.time, held = c.hands.map((h) => h.hold), top = c.hands[c.top].hold, rest = Math.min(...held.map((h) => TYPES[h.type].pump)) < 0;
    if (held.some((h) => h.lip && c.mantled !== h && !c.locked.has('m' + h.id))) { c.command({ k: 'heel' }); this.wait = 0.9; return; }
    if ((c.pump > 0.5 && rest || c.pump > 0.72 || (rest && c.pump > 0.16 && t - this.chalkAt > 17)) && t - this.chalkAt > 1.5) { this.chalkAt = t; c.command({ k: 'chalk' }); return; }
    if (held.some((h) => h.type === 'sidepull' && !c.locked.has('g' + h.id))) { c.command({ k: 'gaston' }); this.wait = 0.55; return; }
    // Next hold of the line above the higher hand.
    const P = c.wall.path, idx = Math.max(...held.map((h) => h.path)), next = idx >= 0 ? P[idx + 1] : P.find((h) => h.y > top.y + 0.1), here = P.findLast?.((h) => h.y < top.y - 0.05 && c.bestHand(h) >= 0);
    if (!next) return;
    if (next.type === 'crack' && c.bestHand(next) >= 0) { c.command({ k: 'leche' }); this.wait = 0.32; return; }
    if (next.type === 'sidepull' && c.bestHand(next) >= 0) { c.command({ k: 'gaston' }); this.wait = 0.5; return; }
    if (t - this.heelAt > 11 && top.type !== 'dyno' && next.type !== 'dyno' && c.heelHold()) { this.heelAt = t; c.command({ k: 'heel' }); this.wait = 0.8; return; }
    if (c.bestHand(next) >= 0) { c.command({ k: 'grab', hold: next }); return; }
    if (c.canDyno(next)) {
      if (idx > 0 && top !== P[idx] && c.bestHand(P[idx]) >= 0) { c.command({ k: 'grab', hold: P[idx] }); return; }
      c.target = next; c.command({ k: 'coil' }); return;
    }
    const step = here && here !== top ? here : c.pick();
    if (step) c.command({ k: 'grab', hold: step });
  }
}
