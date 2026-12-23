// The climber as a game object. The player picks the holds, the rhythm, when to step up, how to lean and when to catch;
// this file works out the rest: which hand, body position, slips, dynos, falls and pump. Drawing happens in body.js.
import { wallZ, dropBelow, SEC } from './routes.js';
import { TYPES, REACH_X, REACH_Y, DYNO } from './wall.js';
import { add, sub, mul, mad, len, norm, lerp3, mix, clamp, ss, ease, rand } from './math.js';

const ARM = 0.665, G = 9.8, STYLES = ['gaston', 'leche', 'heel', 'mantle', 'chalk', 'coil', 'air'];
export const MOVES = { dyno: 'Dyno', gaston: 'Gaston', leche: 'Lêche / Layback', heel: 'Heel hook', mantle: 'Mantle', chalk: 'Chalk up' };
/** All the feel in one place. Times in seconds, stretch 1 = legs fully out. */
export const TUNE = {
  strikes: 2.2, stun: 0.25, grace: 1.5,                                      // two slips inside `strikes` is a fall
  fast: 0.20, brisk: 0.28, haste: 2.2, calm: 1.5,                            // taps closer than `fast` add up until a hand skids
  rise: 2.0, cue: 0.55, over: 1.0,                                           // metres of climbing per full stretch
  barnRate: 0.5, barnLeave: 0.2, barnSlip: 0.75, barnAuto: 1.3, leanLock: 0.45,
  beat: [0.28, 1.0], offbeat: 0.24,                                          // crack cadence
  green: 0.64, window: 0.34, windowSweet: 0.40, hang: 0.5, early: 0.12,      // dyno; `hang` is the slow motion factor
  pumped: 0.88,
};
const SLIPS = {
  fast: ['Too fast!', 'Too hasty. Let each hand settle', 0.13], stretch: ['Stretched!', 'Legs are stretched out. Step up', 0.10], barn: ['Barn door!', 'Lean the way the blue arrow points', 0.10],
  beat: ['Off the beat!', 'Cracks like a steady rhythm', 0.08], pumped: ['Pumped!', 'Too pumped. Find a green jug and chalk up', 0.05], gate: ['Swung off!', 'Step up first, then reach past', 0.08],
};

export class Climber {
  constructor(route, wall) { this.route = route; this.wall = wall; this.reset(); }

  reset() {
    const [a, b] = this.wall.path;
    this.counts = { grab: 0, dyno: 0, gaston: 0, leche: 0, heel: 0, mantle: 0, chalk: 0, fall: 0, clip: 0, step: 0, slip: 0 };
    this.used = new Set(); this.locked = new Set(); this.cleared = new Set(); this.bold = 0; this.seen = 0; this.haste = 0; this.cmdAt = -9; this.slipAt = -9; this.w = Object.fromEntries(STYLES.map((s) => [s, 0]));
    this.events = []; this.score = 0; this.combo = 1; this.comboT = 0; this.lastMove = ''; this.pump = 0; this.time = 0; this.maxH = 0;
    this.lean = [0, 0]; this.leanIn = [0, 0]; this.check = 0; this.draws = []; this.queue = null; this.slow = 1; this.stance = 0;
    this.place(a.x <= b.x ? [a, b] : [b, a]);
    this.baseY = this.pel[1];
  }
  /** Put the body on two holds with no animation. */
  place(hs) {
    this.state = 'climb'; this.t = 0; this.act = null; this.charge = 0; this.coiling = false; this.auto = false; this.vel = [0, 0, 0]; this.swing = 0; this.swingV = 0; this.cut = 0; this.heelT = 0; this.mantled = null; this.target = null;
    this.hands = hs.map((h, i) => ({ hold: h, p: this.grip(h, i, hs[0] === hs[1]), mv: null }));
    this.stretch = this.stretchV = 0; this.pel = this.ideal(); this.feet = [0, 1].map((i) => ({ p: this.footSpot(i), mv: null, hold: null }));
    this.barn = null; this.barnE = 0; this.stun = 0; this.flow = 0; this.crackAt = -9; this.offbeat = false; this.gateTried = null; this.haste = 0; this.slipAt = -9; this.graceT = this.time + TUNE.grace; this.lastGrab = this.time;
    this.setFeet(0.15); this.stretchV = this.stretch; this.pick();
  }
  z(x, y) { return wallZ(this.route, x, y); }
  get height() { return Math.max(0, this.pel[1] - this.baseY); }
  get top() { return this.hands[0].hold.y >= this.hands[1].hold.y ? 0 : 1; }
  get busy() { return this.state !== 'climb' || this.hands.some((h) => h.mv) || this.coiling; }
  emit(type, o = {}) { this.events.push({ type, ...o }); }

  /** Where the palm sits on a hold. */
  grip(h, i, both = false) {
    const T = { jug: [0.045, 0.10], crimp: [0.03, 0.05], sloper: [0.04, 0.10], pinch: [0, 0.10], sidepull: [0, 0.09], crack: [0, 0.05], undercling: [-0.07, 0.10], dyno: [0.075, 0.14] }[h.type], s = i ? 1 : -1, w = both ? (h.type === 'dyno' ? 0.13 : h.lip ? 0.20 : h.type === 'crack' ? 0 : 0.09) : 0;
    let x = s * w, y = T[0];
    if (h.type === 'crack' && both) y += s * 0.12;
    if (h.type === 'sidepull') x -= h.side * 0.05;
    return [h.p[0] + x, h.p[1] + y, h.p[2] + T[1]];
  }

  // ---------------------------------------------------------------- choosing holds
  bonus() { return (1 + (this.heelT > 0 ? 0.16 : 0) + (this.mantled ? 0.2 : 0) + this.stance * 0.12) * (1 - 0.36 * clamp((this.stretch - 0.85) / 0.6)); }
  canReach(i, h) {
    const o = this.hands[1 - i].hold;
    if (h === this.hands[i].hold) return false;
    if (h === o) return (h.type === 'jug' || h.type === 'dyno' || h.type === 'crack');
    const k = this.bonus(), dx = (h.x - o.x) / (REACH_X * k), dy = (h.y - o.y) / (REACH_Y * k);
    return dx * dx + dy * dy <= 1;
  }
  // ---------------------------------------------------------------- footwork and balance
  get handY() { return (this.hands[0].hold.y + this.hands[1].hold.y) / 2; }
  get over() { return this.stretch >= TUNE.over; }
  /** Feet are planted so that the legs are stretched by s (0 fresh, 1 fully out). */
  setFeet(s) { this.footBase = this.handY - s * TUNE.rise; this.stretch = s; }
  /** A lip or an undercling in hand blocks the way up until a foot goes high. */
  get gate() { const h = this.hands.map((k) => k.hold).filter((k) => (k.lip || k.type === 'undercling') && !this.cleared.has(k.id)).sort((a, b) => b.y - a.y)[0]; return h && h.y >= this.hands[this.top].hold.y - 0.05 ? h : null; }
  /** Why grabbing this hold right now would skid, or null. Shown before it happens, never random. */
  risk(h) {
    const g = this.gate; if (g && h.y > g.y + 0.05) return 'gate';
    if (this.over && h.y > this.handY) return 'stretch';
    return this.pump > TUNE.pumped && TYPES[h.type].pump > 0 ? 'pumped' : null;
  }
  /** Which way the hips must go to load a sidepull: away from the edge, the way its arrow points. */
  leanDir(h) { return -h.side; }
  /** The next three holds up the line, so the camera can keep them in view. */
  get ahead() { const y = this.hands[this.top].hold.y, P = this.wall.path, out = []; for (let i = Math.max(0, this.seen - 8); i < P.length && out.length < 3; i++) if (P[i].y > y + 0.02) out.push(P[i]); return out; }
  /** The two high footholds a Step Up would use. */
  steps() { return this.state === 'climb' && (this.stretch > TUNE.cue || this.gate) ? [0, 1].map((i) => { const p = this.footSpot(i, 0.30); return { foot: i, p: [p[0] + (i ? 0.06 : -0.06), p[1], p[2]] }; }) : []; }
  get dynoPhase() { const f = this.fly; return this.coiling ? 'coil' : this.state !== 'air' ? 'none' : f.caught ? 'caught' : f.missed ? 'missed' : this.catchOpen ? 'window' : 'air'; }
  get catchOpen() { return this.state === 'air' && !this.fly.caught && !this.fly.missed && Math.abs(this.t - this.fly.T) <= this.fly.half; }

  bestHand(h) {
    const c = [0, 1].map((i) => {
      if (!this.canReach(i, h)) return 1e9;
      const me = this.hands[i].hold, o = this.hands[1 - i].hold, s = i ? 1 : -1;
      return Math.max(0, (o.x - h.x) * s) * 1.6 + me.y * 1.1 + (me === o ? -s * (h.x - o.x) : 0);   // avoid crossing, prefer the low hand
    });
    return c[0] >= 1e9 && c[1] >= 1e9 ? -1 : c[0] <= c[1] ? 0 : 1;
  }
  centre() { return mul(add(this.hands[0].hold.p, this.hands[1].hold.p), 0.5); }
  canDyno(h) {
    if (h === this.hands[0].hold || h === this.hands[1].hold) return false;
    const c = this.hands[this.top].hold, dy = h.y - c.y;
    return dy > 0.35 && Math.hypot(h.x - c.x, dy) <= DYNO;
  }
  /** 2: grab it, 1: jump to it, 0: out of range. */
  range(h) { return this.bestHand(h) >= 0 ? 2 : this.canDyno(h) ? 1 : 0; }
  options() { const y = this.centre()[1]; return this.wall.near(y - 1.4, y + 3.2).map((h) => ({ h, r: this.range(h) })).filter((o) => o.r); }

  /** Default target: the most useful hold above, so tapping Q / E just keeps climbing. */
  pick() {
    const top = this.hands[this.top].hold, low = this.hands[1 - this.top].hold; let best = null, q = -1e9;
    for (const { h, r } of this.options()) {
      if (h === top || h === low) continue;
      const up = h.y - top.y, k = r === 2 ? (up > 0.02 ? 6 + (h.path >= 0 ? 1.2 : 0) - Math.abs(up - 0.6) - Math.abs(h.x - top.x) * 0.5 : -3 + up) : (h.type === 'dyno' ? 3 : 0) - Math.abs(up - 1.9) * 0.4;
      if (k > q) { q = k; best = h; }
    }
    return (this.target = best);
  }
  /** Move the reticle to the nearest option in a direction. */
  steer(dx, dy) {
    const f = this.target ? this.target.p : this.centre(); let best = null, q = 1e9;
    for (const { h, r } of this.options()) {
      if (h === this.target) continue;
      const x = h.x - f[0], y = h.y - f[1], along = x * dx + y * dy, side = Math.abs(x * dy - y * dx);
      if (along < 0.06) continue;
      const k = along + side * 1.7 + (r === 1 ? 0.35 : 0);
      if (k < q) { q = k; best = h; }
    }
    if (best) { this.target = best; this.emit('tick'); }
  }

  // ---------------------------------------------------------------- actions
  /** Everything the player asks for goes through here; early presses are remembered for a moment. */
  command(c) {
    if (c.at === undefined) {                                                  // a fresh press, not a remembered one
      c = { ...c, at: this.time };
      if (this.state === 'air') return this.catchTry();
      if (c.k === 'grab' || c.k === 'leche') { const gap = c.at - this.cmdAt; this.haste += gap < TUNE.fast ? 1 : gap < TUNE.brisk ? 0.4 : 0; this.cmdAt = c.at; }
    }
    if (this.state === 'climb' && this.act?.kind === 'chalk' && c.k !== 'chalk') this.act = null;
    if (this.state !== 'climb' || this.stun > 0 || this.hands.some((h) => h.mv && h.mv.t < 0.72) || (this.coiling && c.k !== 'coil')) { this.queue = { ...c, ttl: 0.7 }; return false; }
    // A press late in a reach lands that hand first, with everything that landing brings.
    for (let i = 0; i < 2; i++) { const h = this.hands[i], m = h.mv; if (!m) continue; h.p = h.goal; h.mv = null; if (!m.back) this.latched(i, m); }
    if (this.state !== 'climb') return false;
    if (this.stun > 0) { this.queue = { ...c, ttl: 0.7 }; return false; }
    this.queue = null;
    return this[`do_${c.k}`](c);
  }
  do_grab({ hold = this.target, hand = null, style = null, at = this.time }) {
    if (!hold) return false;
    if (hold === this.hands[0].hold || hold === this.hands[1].hold) { if (hand === null || this.hands[hand].hold === hold) return false; }
    let i = hand !== null && this.canReach(hand, hold) ? hand : this.bestHand(hold);
    const gate = this.gate;
    if (i < 0) {
      if (hold.type === 'dyno' && this.canDyno(hold)) { this.target = hold; return this.do_coil() && (this.auto = true); }
      this.emit('hint', { text: this.stretch > 0.85 ? 'Too stretched to reach. Step up' : this.canDyno(hold) ? 'Too far. Press and hold to jump' : 'Too far. Get closer first' }); return false;
    }
    if (gate && this.gateTried === gate && hold.y > gate.y + 0.05) { this.emit('hint', { text: SLIPS.gate[1] }); return false; }
    let risk = this.time < this.graceT ? null : this.risk(hold), beat = 0;
    if (risk === 'gate') this.gateTried = gate;
    if (this.barn) {                                                           // walking away from an open barn door
      this.barnE += TUNE.barnLeave; this.pump = clamp(this.pump + 0.03);
      if (this.barnE > TUNE.barnSlip) { this.barnE = 0.1; risk = risk || 'barn'; }
    }
    if (hold.type === 'crack') {
      if (this.hands.some((k) => k.hold.type === 'crack')) { const gap = at - this.crackAt; beat = gap < TUNE.offbeat ? -1 : gap >= TUNE.beat[0] && gap <= TUNE.beat[1] ? 1 : 0; }
      this.crackAt = at;
    }
    this.finish();
    const h = this.hands[i], d = len(sub(this.grip(hold, i), h.p));
    h.from = h.p; h.old = h.hold; h.hold = hold; h.mv = { t: 0, dur: 0.23 + d * 0.12, style, risk, beat };
    this.regrip(i); this.pump = clamp(this.pump + 0.012); this.target = hold; this.mantled = null; this.stance = 0; this.last = i;
    if (this.heelT > 0) this.heelN = (this.heelN || 0) + 1, this.heelN > 2 && (this.heelT = 0);
    this.emit('reach', { p: h.p });
    return true;
  }
  regrip() { const both = this.hands[0].hold === this.hands[1].hold; for (let k = 0; k < 2; k++) this.hands[k].goal = this.grip(this.hands[k].hold, k, both); }
  finish() { for (const h of this.hands) if (h.mv) { h.mv = null; h.p = h.goal; } }

  do_coil() {
    if (this.over || this.gate) { this.emit('hint', { text: 'No push in those legs. Step up first' }); return false; }
    this.pickDyno(); if (!this.target) { this.emit('hint', { text: 'Nothing to jump to from here' }); return false; } this.coiling = true; this.auto = false; this.heelT = 0; this.act = null; return true;
  }
  pickDyno() {
    if (this.target && this.range(this.target) && this.target.y > this.hands[this.top].hold.y + 0.35) return;
    let best = null, q = -1e9;
    for (const { h } of this.options()) if (this.canDyno(h)) { const k = (h.type === 'dyno' ? 3 : 0) + h.y * 0.5 - Math.abs(h.x - this.pel[0]); if (k > q) { q = k; best = h; } }
    this.target = best;
  }
  /** Letting go early is fine: the coil finishes by itself, it just scores less. */
  release() { if (this.coiling) this.auto = true; else if (this.queue?.k === 'coil') this.queue.tap = true; }
  cancelCoil() { this.coiling = false; this.auto = false; this.charge = 0; }
  /** The green zone: a well loaded coil that has not started to shake. */
  get sweet() { return this.charge > TUNE.green && !this.shaky; }
  /** The path the hips will take, also used for the arc preview. */
  arc(h) { const p1 = [h.x, h.y - 0.98, this.z(h.x, h.y - 0.98) + 0.42], p0 = this.pel, dy = p1[1] - p0[1], T = 0.46 + 0.075 * Math.max(dy, 0); return { p0, p1, T, vy: dy / T + G * T / 2, out: 0.22 + 0.1 * dy }; }
  arcAt(f, t) { const k = t / f.T, b = lerp3(f.p0, f.p1, k); return [b[0], f.p0[1] + f.vy * t - G * t * t / 2, b[2] + f.out * Math.sin(k * Math.PI)]; }
  launch() {
    const h = this.target, sweet = this.sweet;
    this.coiling = false; this.auto = false; this.finish();
    if (!h) { this.charge = 0; return; }
    this.fly = { ...this.arc(h), sweet, hold: h, dist: len(sub(h.p, this.centre())), half: (sweet ? TUNE.windowSweet : TUNE.window) / 2 * TUNE.hang, caught: false, missed: false };
    this.barn = null; this.barnE = 0; this.flow = 0;
    this.state = 'air'; this.t = 0; this.pump = clamp(this.pump + (sweet ? 0.04 : 0.08), 0, 0.97); this.heelT = 0; this.mantled = null; this.charge = 0;
    this.emit('launch', { p: this.hands.map((k) => k.p) });
  }

  /** One press while airborne: the catch. */
  catchTry() {
    const f = this.fly, u = this.t / f.T, lead = (f.T - f.half - this.t) / TUNE.hang;
    if (f.caught || f.missed || u < 0.35) return false;                        // the tail of the launch press does not count
    if (lead > TUNE.early) { f.missed = true; this.emit('early', { p: f.hold.p }); return false; }
    f.caught = true; f.clean = lead <= 0; f.dead = Math.abs(this.t - f.T) < f.half * 0.55; return true;
  }

  do_gaston() {
    if (this.barn) return this.lockBarn();
    this.emit('hint', { text: this.hands.some((h) => h.hold.type === 'sidepull') ? 'That sidepull is already locked' : 'Grab a blue sidepull first' }); return false;
  }
  /** Hips over: the door shuts. Quick is clean, late still works. */
  lockBarn() {
    const b = this.barn, i = this.hands.findIndex((h) => h.hold === b.hold); this.barn = null; this.barnE = 0;
    if (i < 0) return false;
    this.pump = clamp(this.pump - (b.t < 0.8 ? 0.05 : 0.02)); return this.lock('gaston', i, b.t < 0.8 ? 120 : 60);
  }
  /** Next pull up a crack. The cadence between pulls decides what it is worth. */
  do_leche({ at = this.time }) {
    const top = this.hands[this.top].hold, near = this.options().filter((o) => o.r === 2 && o.h.type === 'crack' && o.h.y > top.y + 0.02).map((o) => o.h).sort((a, b) => a.y - b.y)[0];
    if (near) return this.do_grab({ hold: near, at });
    this.emit('hint', { text: top.type === 'crack' ? 'Top of the crack' : 'Lêche needs a crack (cyan)' }); return false;
  }
  heelHold() {
    let best = null, q = 1e9;
    for (const h of this.wall.near(this.pel[1] - 0.55, this.pel[1] + 0.52)) {
      if (h.type === 'crack' || h.type === 'undercling') continue;
      const dx = Math.abs(h.x - this.pel[0]), k = Math.abs(dx - 0.45) + Math.abs(h.y - this.pel[1] - 0.15);
      if (dx < 1.0 && dx > 0.08 && k < q) { q = k; best = h; }
    }
    return best;
  }
  do_heel() {
    const gate = this.gate, lip = this.hands.find((h) => h.hold.lip && h.hold === gate);
    if (lip) {                                    // both palms down, press, rock over
      this.finish(); this.hands.forEach((h) => { if (h.hold !== lip.hold) { h.from = h.p; h.hold = lip.hold; h.mv = { t: 0, dur: 0.3 }; } });
      this.regrip(); this.hands.forEach((h) => { if (!h.mv) h.p = h.goal; });
      this.mantled = lip.hold; this.cleared.add(lip.hold.id); this.setFeet(0); this.barn = null; this.counts.step++; this.emit('stepup', { p: this.feet[0].p, mantle: true });
      this.act = { kind: 'mantle', t: 0, dur: 1.0 }; this.award('mantle', 220, lip.hold); this.pump = clamp(this.pump - 0.12); return true;
    }
    if (!gate && this.stretch < 0.28) { this.emit('hint', { text: 'Feet are already high' }); return false; }
    const h = this.heelHold();
    if (!h) { if (gate) return this.stepUp(null); this.emit('hint', { text: 'No hold at hip height for a heel. Step up instead' }); return false; }
    const i = h.x > this.pel[0] ? 1 : 0;
    this.heelI = i; this.heelN = 0; this.heelT = 4.5; this.heelHoldRef = h;
    this.feet[i] = { p: this.feet[i].p, hold: h, mv: { t: 0, dur: 0.3, from: this.feet[i].p, to: add(h.p, [i ? 0.02 : -0.02, 0.06, 0.09]) } };
    if (gate) this.cleared.add(gate.id); this.setFeet(0); this.counts.step++; this.emit('stepup', { p: h.p }); this.award('heel', 140, h); return true;
  }
  do_chalk() {
    if (this.act?.kind === 'chalk') return false;
    this.finish();
    const v = this.hands.map((h) => TYPES[h.hold.type].pump), i = v[0] === v[1] ? 1 - this.top : v[0] > v[1] ? 0 : 1, rest = v[1 - i];
    this.act = { kind: 'chalk', t: 0, dur: 1.35, hand: i, rec: rest < -0.02 ? 0.42 : rest < 0.06 ? 0.20 : 0.10, puffs: 0 };
    this.counts.chalk++; this.emit('move', { move: 'chalk', label: 'Chalk up', pts: 0 });
    return true;
  }
  /** The one footwork button: presses out a lip, hooks a heel under a roof, otherwise walks the feet up. */
  do_step({ foot = null }) {
    if (this.gate) return this.do_heel();
    if (this.stretch < 0.28) { this.emit('hint', { text: 'Feet are already high' }); return false; }
    return this.stepUp(foot);
  }
  stepUp(foot) {
    const i = foot ?? (this.feet[0].p[1] < this.feet[1].p[1] ? 0 : 1), gate = this.gate, timely = this.stretch >= TUNE.cue; if (gate) this.cleared.add(gate.id);
    this.setFeet(0); this.stance = 1; this.counts.step++; if (timely) { this.pump = clamp(this.pump - 0.02); this.score += 20; if (this.comboT > 0) this.comboT = 9; }
    this.stepFoot(i, this.footSpot(i, 0.22)); this.emit('step', { p: this.feet[i].p }); this.emit('stepup', { p: this.feet[i].p }); return true;
  }
  /** The hand skids. One is a warning, two close together and you are off. */
  slip(i, why) {
    const h = this.hands[i], [label, tip, cost] = SLIPS[why], second = this.time - this.slipAt < TUNE.strikes;
    this.counts.slip++; this.slipAt = this.time; this.haste = 0; this.flow = 0; this.offbeat = false; this.combo = Math.max(1, this.combo - 1); this.stun = TUNE.stun; this.queue = null; this.act = null; this.skid = { i, t: 0 };
    this.pump = clamp(this.pump + cost); this.emit('slip', { p: h.p, why, label, tip, second });
    if (second) this.fall('Slipped off');
  }
  lock(kind, i, pts = 100) {
    const h = this.hands[i].hold;
    this.act = { kind, t: 0, dur: 1.5, hand: i }; this.swingV *= 0.2;
    this.award(kind, pts, h);
    return true;
  }

  // ---------------------------------------------------------------- scoring
  award(move, pts, hold, extra = '') {
    const key = move[0] + (hold?.id ?? ''), fresh = !this.locked.has(key);
    this.locked.add(key); this.counts[move]++;
    if (!fresh) { this.emit('move', { move, label: MOVES[move], pts: 0 }); return; }
    if (move !== this.lastMove) this.combo = Math.min(this.combo + 0.5, 8); else this.combo = Math.min(this.combo + 0.2, 8);
    this.lastMove = move; this.comboT = 9;
    const got = Math.round(pts * this.combo / 10) * 10;
    this.score += got;
    this.emit('move', { move, label: (extra ? extra + ' ' : '') + MOVES[move], pts: got });
  }

  // ---------------------------------------------------------------- body position
  ideal() {
    const [a, b] = this.hands, pa = a.mv ? lerp3(a.p, a.goal, 0.6) : a.p, pb = b.mv ? lerp3(b.p, b.goal, 0.6) : b.p, w = this.w;
    const hi = Math.max(pa[1], pb[1]), lo = Math.min(pa[1], pb[1]), cx = (pa[0] + pb[0]) / 2;
    let x = cx + this.lean[0] * (this.barn ? 0.30 : 0.16) + this.swing * 0.42, y = mix(lo, hi, 0.5) - 0.70 - 0.22 * clamp(1 - (hi - lo) / 0.35) + this.lean[1] * 0.06, out = 0.335;
    y -= 0.12 * clamp(this.stretchV, 0, 1.2); y = Math.max(y, hi - 1.14); y += this.stance * 0.10; if (this.gate?.lip) y = Math.max(y, hi - 0.80);
    const lh = this.act?.hand ?? this.top, held = this.hands[lh].hold;
    x += w.leche * -(held.side || 1) * 0.50; y += w.leche * 0.02; out += w.leche * 0.13;
    x += w.gaston * (held.side || 1) * -0.10; out -= w.gaston * 0.04;
    if (this.heelT > 0) { x += w.heel * (this.heelI ? 0.12 : -0.12); y += w.heel * 0.10; }
    y += w.mantle * 0.78; out += w.mantle * -0.02;
    y -= w.coil * 0.30 * this.charge; out += w.coil * 0.16 * this.charge;
    y -= w.chalk * 0.05; out += w.chalk * 0.05;
    x += Math.sin(this.time * 1.1) * 0.012; y += Math.sin(this.time * 1.9) * 0.008;
    const zz = Math.max(this.z(x, y), this.z(x, y + 0.35) - 0.05, this.z(x, y - 0.35) - 0.10);
    return [x, y, zz + out];
  }
  footSpot(i, up = 0) {
    const s = i ? 1 : -1, w = this.w, p = this.pel, held = this.hands[this.act?.hand ?? this.top].hold, side = held.side || 1;
    const stag = Math.sin(this.pel[1] * 3.1) * 0.15; let x = p[0] + s * 0.31, y = p[1] - 0.60 + s * stag * (1 - 0.6 * clamp(this.stretchV)) + up - 0.17 * clamp(this.stretchV, 0, 1.2) * (up ? 0 : 1);
    if (w.leche > 0.3) { x = mix(x, held.x + side * 0.05 + s * 0.10, w.leche); y = mix(y, p[1] - 0.40 + s * 0.11, w.leche); }
    if (w.gaston > 0.3) x += s * 0.08 * w.gaston;
    if (this.mantled && w.mantle > 0.4) { x = p[0] + s * 0.20; y = this.mantled.y + (i ? 0.02 : -0.52); }
    if (this.coiling) y += 0.05;
    let best = null, q = 0.24;
    if (w.leche < 0.3 && !this.mantled) for (const h of this.wall.near(y - 0.25, y + 0.2)) { const d = Math.hypot(h.x - x, h.y - y); if (d < q && h !== this.hands[0].hold && h !== this.hands[1].hold) { q = d; best = h; } }
    if (best) return [best.p[0], best.p[1] + 0.05, best.p[2] + 0.08];
    return [x, y, this.z(x, y) + 0.02];
  }
  stepFoot(i, to) { const f = this.feet[i]; f.hold = null; f.mv = { t: 0, dur: 0.20, from: f.p, to }; }

  updateFeet(dt) {
    if (this.cut > 0) { this.cut -= dt; for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, f = this.feet[i], g = add(this.pel, [s * 0.15 + this.vel[0] * 0.12, -0.80, 0.16 + 0.22 * Math.sin(this.cut * 7 + i)]); f.mv = null; f.hold = null; f.p = lerp3(f.p, g, ease(12, dt)); } if (this.cut <= 0) for (let i = 0; i < 2; i++) this.stepFoot(i, this.footSpot(i)); return; }
    let moving = false;
    for (const f of this.feet) if (f.mv) { moving = true; const m = f.mv; m.t += dt / m.dur; const k = ss(0, 1, m.t); f.p = add(lerp3(m.from, m.to, k), [0, 0.05 * Math.sin(k * Math.PI), 0.09 * Math.sin(k * Math.PI)]); if (m.t >= 1) { f.p = m.to; f.mv = null; this.emit('step', { p: f.p, quiet: true }); } }
    if (moving) return;
    let worst = -1, q = 0.27;
    for (let i = 0; i < 2; i++) {
      if (this.heelT > 0 && i === this.heelI) continue;
      const f = this.feet[i], g = this.footSpot(i), hip = add(this.pel, [i ? 0.1 : -0.1, 0, 0]), L = len(sub(f.p, hip)), d = Math.hypot(f.p[0] - g[0], f.p[1] - g[1]) + (L > 0.97 ? 1 : 0) + (L < 0.40 ? 0.5 : 0);
      if (d > q) { q = d; worst = i; }
    }
    if (worst >= 0) this.stepFoot(worst, this.footSpot(worst));
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    this.time += dt; this.t += dt; this.stun = Math.max(0, this.stun - dt); this.haste = Math.max(0, this.haste - TUNE.calm * dt); this.stretchV = mix(this.stretchV, this.stretch, ease(7, dt)); this.wall.ensure(this.pel[1]);
    if (this.queue && (this.queue.ttl -= dt) <= 0) this.queue = null;
    if (this.comboT > 0 && this.state === 'climb' && (this.comboT -= dt) <= 0) { this.combo = 1; this.lastMove = ''; }
    this.lean = [mix(this.lean[0], this.leanIn[0], ease(6, dt)), mix(this.lean[1], this.leanIn[1], ease(6, dt))];
    this.slow = 1;
    if (this.state === 'climb') this.climb(dt); else if (this.state === 'air') this.air(dt); else this.falling(dt);
    this.blend(dt);
    if (this.height > this.maxH) { this.score += (this.height - this.maxH) * 20; this.maxH = this.height; }
  }
  blend(dt) {
    const a = this.act?.kind, mvs = this.hands.map((h) => h.mv?.style), g = {
      gaston: a === 'gaston' || mvs.includes('gaston') ? 1 : this.hands.some((h) => h.hold.type === 'sidepull') && !this.barn ? 0.45 : 0,
      leche: a === 'leche' || mvs.includes('leche') ? 1 : 0, heel: this.heelT > 0 ? 1 : 0, mantle: this.mantled ? 1 : 0,
      chalk: a === 'chalk' ? 1 : 0, coil: this.coiling ? 1 : 0, air: this.state === 'air' ? 1 : 0,
    };
    for (const k of STYLES) this.w[k] = mix(this.w[k], g[k], ease(k === 'air' ? 20 : k === 'mantle' ? 5 : 9, dt));
  }
  climb(dt) {
    // Hands
    for (let i = 0; i < 2; i++) {
      const h = this.hands[i], m = h.mv;
      if (!m) { h.p = h.goal && len(sub(h.goal, h.p)) > 0.001 ? lerp3(h.p, h.goal, ease(18, dt)) : h.p; continue; }
      m.t += dt / m.dur; const k = ss(0, 1, m.t), arc = Math.sin(clamp(m.t) * Math.PI);
      h.p = add(lerp3(h.from, h.goal, k), [0, 0.04 * arc, 0.13 * arc]);
      if (m.t >= 1) { h.p = h.goal; h.mv = null; if (m.back) this.emit('step', { p: h.p, quiet: true }); else this.latched(i, m); if (this.state !== 'climb') return; }
    }
    if (this.skid) { const q = this.skid, h = this.hands[q.i]; q.t += dt / 0.34; if (q.t >= 1 || h.mv) this.skid = null; else h.p = add(h.p, [0, -1.6 * Math.sin(q.t * Math.PI) * dt, 0]); }
    // Barn door: an unloaded sidepull swings you open until the hips go the right way.
    const a = this.act, locked = a && (a.kind === 'gaston' || a.kind === 'leche'), bd = this.barn;
    if (bd) {
      const on = this.lean[0] * this.leanDir(bd.hold); bd.t += dt; this.barnE = Math.min(1, this.barnE + TUNE.barnRate * (on < -0.3 ? 2 : 1) * dt);
      if (!this.hands.some((h) => h.hold === bd.hold)) this.barn = null;
      else if (on > TUNE.leanLock) this.lockBarn();
      else if (bd.t > TUNE.barnAuto && !this.hands.some((h) => h.mv)) { this.barn = null; this.barnE = 0; this.pump = clamp(this.pump + 0.08); this.emit('save', { p: bd.hold.p }); }
    } else this.barnE = Math.max(0, this.barnE - 0.4 * dt);
    this.swingV += ((this.barn ? this.barn.hold.side * (0.22 + 0.5 * this.barnE) : 0) - this.swing) * 26 * dt - this.swingV * (locked ? 9 : 3.2) * dt; this.swing += this.swingV * dt;
    // Pump
    let rate = (TYPES[this.hands[0].hold.type].pump + TYPES[this.hands[1].hold.type].pump) / 2;
    if (rate > 0) rate *= (1 + Math.min(this.height / 400, 0.6)) * (this.barn ? 2 : locked ? 0.4 : 1) * (this.heelT > 0 ? 0.5 : 1) * (1 + 0.35 * clamp((this.stretch - 0.5) * 2, 0, 1.6)) * (1 + 0.7 * clamp((this.time - this.lastGrab - 1.2) / 1.5)); if (this.mantled) rate = -0.07;
    if (this.shaky) rate += 0.14; if (this.over) rate = Math.max(rate, 0) + 0.02;
    if (a?.kind === 'chalk') { rate = 0; this.pump -= a.rec * dt / a.dur * (a.t > 0.2 ? 1.15 : 0.2); if (a.t > 0.35 + a.puffs * 0.3 && a.puffs < 3) { a.puffs++; this.emit('chalk', { p: this.chalkP || this.pel, big: a.puffs === 1 }); } }
    this.pump = clamp(this.pump + rate * dt);
    if (a && (a.t += dt) > a.dur) { if (a.kind === 'chalk') this.regrip(); this.act = null; }
    if (this.heelT > 0) this.heelT -= dt;
    // Coil
    if (this.coiling) {
      this.charge = Math.min(1, this.charge + dt / 0.62); this.overT = this.charge >= 1 ? (this.overT || 0) + dt : 0; this.shaky = this.overT > 0.40;
      if (this.auto && this.charge >= 0.42) this.launch();
      if (this.state !== 'climb') return;
    } else { this.charge = Math.max(0, this.charge - dt * 4); this.shaky = false; }
    // Centre of gravity on a spring, then arms as hard limits.
    const g = this.ideal(), k = 95, c = 15;
    for (let i = 0; i < 3; i++) { this.vel[i] += ((g[i] - this.pel[i]) * k - this.vel[i] * c) * dt; this.pel[i] += this.vel[i] * dt; }
    for (let n = 0; n < 4; n++) for (let i = 0; i < 2; i++) {
      const h = this.hands[i]; if (h.mv || (a?.kind === 'chalk' && a.hand === i)) continue;
      const sh = add(this.pel, [(i ? 1 : -1) * 0.17, 0.47, -0.02]), d = sub(h.p, sh), L = len(d);
      if (L > ARM) this.pel = mad(this.pel, d, (L - ARM) / L * 0.6);
    }
    this.pel[2] = Math.max(this.pel[2], this.z(this.pel[0], this.pel[1]) + 0.24);
    this.updateFeet(dt);
    if (this.queue && !this.hands.some((h) => h.mv)) { const q = this.queue; this.queue = null; this.command(q); if (q.tap) this.release(); }
    if (this.pump >= 1) this.fall('Pumped out');
  }
  latched(i, m) {
    const k = this.hands[i], h = k.hold, was = this.stretch;
    if (m.risk === 'gate') {                                                   // no foot up, no reach: back to the old hold
      const p = k.p; k.from = p; k.hold = k.old; k.mv = { t: 0, dur: 0.26, back: true }; this.regrip(); this.slip(i, 'gate'); this.pick(); return;
    }
    this.counts.grab++; this.lastGrab = this.time; this.stretch = Math.max(0, (this.handY - this.footBase) / TUNE.rise);
    this.emit('grab', { p: k.p, hold: h });
    if (!this.used.has(h.id)) { this.used.add(h.id); this.score += h.bold ? 40 : 10; if (h.bold) this.pump = clamp(this.pump + 0.01); }
    this.barn = h.type === 'sidepull' && !this.locked.has('g' + h.id) ? { hold: h, t: 0 } : null; if (this.barn) this.emit('barn', { p: k.p });
    if (h.type === 'crack' && m.beat > 0) {                                    // in rhythm: feet walk along, forearms rest
      this.flow++; this.offbeat = false; this.pump = clamp(this.pump - 0.03); this.footBase += (this.stretch - was) * 0.6 * TUNE.rise; this.stretch = (this.handY - this.footBase) / TUNE.rise; this.lock('leche', i, 60 + 20 * Math.min(this.flow, 5));
    } else if (h.type !== 'crack') this.flow = 0;
    if (was < TUNE.cue && this.stretch >= TUNE.cue) this.emit('stretch', {});
    this.passed(h); this.pick();
    let why = m.risk;
    if (this.time > this.graceT) {
      if (this.haste >= TUNE.haste) why = 'fast';
      else if (h.type === 'crack' && m.beat < 0) { this.flow = 0; if (this.offbeat) why = why || 'beat'; else { this.offbeat = true; this.pump = clamp(this.pump + 0.05); this.emit('hint', { text: SLIPS.beat[1] }); } }
      if (why) this.slip(i, why);
    }
  }
  /** Clip protection and bank a checkpoint. */
  passed(h) {
    if (h.path < 0) return;
    if (this.route.fall === 'rope') for (const d of this.wall.draws) if (!d.clipped && d.path <= h.path) { d.clipped = true; this.draws.push(d); this.counts.clip++; if (d.path >= this.check) this.check = d.path; this.emit('clip', { p: d.p }); }
    for (let k = this.seen; k <= h.path; k++) { const q = this.wall.path[k]; if (q.lip && !q.done) { q.done = true; this.check = k; this.score += 300; this.emit('pitch', { n: q.sector + 1 }); } }
    this.seen = Math.max(this.seen, h.path + 1);
    const f = h.fork; if (f && !f.done) { f.done = true; if (f.bold.every((q) => this.used.has(q.id))) { this.bold++; const pts = Math.round(20 * this.combo) * 10; this.score += pts; this.combo = Math.min(this.combo + 0.5, 8); this.comboT = 9; this.emit('line', { pts }); } }
    if (this.route.fall !== 'rope' && h.path - this.check >= 9 && h.type === 'jug') this.check = h.path;
  }

  air(dt) {
    const f = this.fly, u = this.t / f.T;
    this.slow = u > 0.30 ? TUNE.hang : 0.85;                            // hang time
    const t = Math.min(this.t, f.T), k = t / f.T, base = lerp3(f.p0, f.p1, k);
    const p = [base[0], f.p0[1] + f.vy * t - G * t * t / 2, Math.max(base[2] + f.out * Math.sin(k * Math.PI), this.z(base[0], f.p0[1] + f.vy * t - G * t * t / 2) + 0.28)];
    this.vel = mul(sub(p, this.pel), 1 / Math.max(dt, 1e-4)); this.pel = p;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, g = this.grip(f.hold, i, true), up = add(p, [s * 0.17 + (f.hold.x - p[0]) * 0.25, 1.10, -0.10]);
      const q = lerp3(up, g, ss(0.62, 1, u)); this.hands[i].p = lerp3(this.hands[i].p, u < 0.14 ? this.hands[i].p : q, u > 0.98 ? 1 : ease(30, dt));
      const F = add(p, [s * 0.17 + (i ? 0.05 : 0), -0.76 + (i ? 0.40 : 0.06) * Math.sin(k * Math.PI), 0.10 + 0.24 * Math.sin(k * Math.PI)]); this.feet[i].mv = null; this.feet[i].hold = null; this.feet[i].p = lerp3(this.feet[i].p, F, ease(u < 0.12 ? 3 : 12, dt));
    }
    if (!f.rung && this.catchOpen) { f.rung = true; this.emit('window', { p: f.hold.p }); }
    if (!f.caught && (f.missed ? u >= 1 : this.t > f.T + f.half)) { this.slow = 1; this.fall(f.missed ? 'Too early' : 'Missed the catch'); return; }
    if (u >= 1 && f.caught) {
      this.state = 'climb'; this.t = 0; const h = f.hold;
      for (let i = 0; i < 2; i++) { this.hands[i].hold = h; this.hands[i].mv = null; this.hands[i].p = this.hands[i].goal = this.grip(h, i, true); }
      this.vel = [f.p1[0] - f.p0[0], -1.8, 1.7]; this.cut = 0.55; this.used.add(h.id); this.setFeet(0.45); this.lastGrab = this.time; if (!f.clean) this.pump = clamp(this.pump + 0.08, 0, 0.97);
      this.award('dyno', 250 * (f.sweet ? 1.3 : 1) * (f.dead ? 1.3 : f.clean ? 1 : 0.6) * clamp(f.dist / 1.9, 0.5, 1.5), h, f.sweet && f.dead ? 'Perfect' : f.clean ? 'Clean' : 'Scrappy');
      this.emit('stick', { p: [h.x, h.p[1], h.p[2] + 0.12], sweet: f.sweet && f.dead }); this.counts.grab++;
      this.passed(h); this.pick();
    }
  }

  // ---------------------------------------------------------------- falling
  fall(why = 'Fall') {
    if (this.state !== 'climb' && this.state !== 'air') return;
    this.finish(); this.barn = null; this.skid = null; this.slow = 1; this.cancelCoil(); this.act = null; this.queue = null; this.heelT = 0; this.mantled = null;
    this.state = 'fall'; this.t = 0; this.vel = [this.route.fall === 'sea' ? -1.3 : rand(-0.3, 0.3), this.route.fall === 'sea' ? 1.6 : 0.4, this.route.fall === 'sea' ? 5.2 : this.route.fall === 'pads' ? 1.7 : 2.2]; this.counts.fall++; this.combo = 1; this.comboT = 0; this.caught = false; this.from = this.pel[1];
    this.anchor = this.route.fall === 'rope' ? this.draws.at(-1) : null;
    if (this.anchor) this.ropeL = len(sub(this.pel, this.anchor.p)) + 0.7;
    this.emit('fall', { why, how: this.route.fall });
  }
  falling(dt) {
    const st = this.state, r = this.route, groundY = this.floorY ?? -1e9;
    const limbs = (flail) => { for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, t = this.time * 11 + i * 2.2; this.hands[i].p = lerp3(this.hands[i].p, add(this.pel, flail ? [s * (0.52 + 0.1 * Math.sin(t)), 0.75 + 0.16 * Math.cos(t), 0.12 + 0.16 * Math.sin(t * 0.8)] : [s * 0.05 + 0.02, 0.72 - i * 0.16, -0.24]), ease(11, dt)); this.feet[i].mv = null; this.feet[i].p = lerp3(this.feet[i].p, add(this.pel, flail ? [s * 0.24, -0.66 + 0.10 * Math.sin(t * 0.7), 0.05 + 0.24 * Math.sin(t * 0.8 + i * 3)] : [s * 0.20, -0.42, -0.42]), ease(9, dt)); } };
    if (st === 'fall' || st === 'hang') {
      this.vel[1] -= G * dt;
      if (this.anchor) {
        const A = add(this.anchor.p, [0, 0, 0.1]), d = sub(this.pel, A), L = len(d), n = mul(d, 1 / L);
        if (L > this.ropeL) {
          if (!this.caught) { this.caught = true; this.state = 'hang'; this.t = 0; this.emit('catch', { p: this.pel }); }
          const vn = this.vel[0] * n[0] + this.vel[1] * n[1] + this.vel[2] * n[2];
          this.vel = mad(this.vel, n, -((L - this.ropeL) * 34 + Math.max(vn, -2) * 5) * dt);
        }
        this.vel = mul(this.vel, Math.exp(-(this.caught ? 0.9 : 0) * dt));
      }
      if (r.fall === 'sea') { this.vel[2] *= Math.exp(-0.55 * dt); this.vel[0] *= Math.exp(-0.4 * dt); }
      this.pel = mad(this.pel, this.vel, dt);
      const wz = this.z(this.pel[0], this.pel[1]) + 0.44; if (this.pel[2] < wz) { this.pel[2] = wz; this.vel[2] = Math.abs(this.vel[2]) * 0.35; }
      limbs(st === 'fall');
      if (!this.anchor) { this.slow = this.t < 0.35 ? 0.55 : 1; const y = groundY + (r.fall === 'sea' ? 0.1 : 0.72); if (this.pel[1] < y) { this.pel[1] = y; this.state = 'down'; this.t = 0; this.emit(r.fall === 'sea' ? 'splash' : 'pads', { p: [this.pel[0], groundY, this.pel[2]] }); } }
      else if (st === 'hang' && this.t > 1.9) this.recover(true);
    } else if (st === 'down') {
      if (r.fall === 'sea') { const up = ss(1.3, 1.9, this.t), g = groundY + mix(-2.2, -0.42 + 0.05 * Math.sin(this.t * 4), up); this.pel = lerp3(this.pel, [this.pel[0], g, this.pel[2] + 0.4 * dt], ease(6, dt)); limbs(true); }
      else { const c = Math.sin(clamp(this.t / 0.9) * Math.PI); this.pel = [this.pel[0], groundY + 0.80 - 0.34 * c, this.pel[2]]; for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; this.feet[i].p = [this.pel[0] + s * 0.24, groundY + 0.34, this.pel[2] - 0.12]; this.hands[i].p = lerp3(this.hands[i].p, add(this.pel, [s * 0.46, 0.30, -0.22]), ease(8, dt)); } }
      if (this.t > (r.fall === 'sea' ? 2.9 : 1.35)) this.recover(false);
    }
  }
  /** Back on the last draw, ledge or start holds. */
  recover(smooth) {
    const P = this.wall.path, i = clamp(this.check, 1, P.length - 1), a = P[i], b = P[i - 1].type !== 'dyno' && a.type !== 'dyno' && a.y - P[i - 1].y < 1 ? P[i - 1] : a, hs = a === b ? [a, a] : a.x < b.x ? [a, b] : [b, a];
    const from = { pel: this.pel, h: this.hands.map((h) => h.p), f: this.feet.map((f) => f.p) };
    this.place(hs); this.pump = 0.30; this.vel = [0, 0, 0];
    if (smooth) { this.pel = from.pel; this.hands.forEach((h, k) => { h.from = from.h[k]; h.goal = h.p; h.p = from.h[k]; h.mv = { t: 0, dur: 0.9 }; }); this.feet.forEach((f, k) => { f.mv = { t: 0, dur: 0.9, from: from.f[k], to: f.p }; }); }
    this.emit('reset', { smooth });
  }
}
