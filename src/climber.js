// The climber as a game object. The player picks WHERE; this file works out HOW: which hand, footwork,
// body position, dynos, falls and pump. Drawing happens in body.js.
import { wallZ, dropBelow, SEC } from './routes.js';
import { TYPES, REACH_X, REACH_Y, DYNO } from './wall.js';
import { add, sub, mul, mad, len, norm, lerp3, mix, clamp, ss, ease, rand } from './math.js';

const ARM = 0.665, G = 9.8, STYLES = ['gaston', 'leche', 'heel', 'mantle', 'chalk', 'coil', 'air'];
export const MOVES = { dyno: 'Dyno', gaston: 'Gaston', leche: 'Lêche / Layback', heel: 'Heel hook', mantle: 'Mantle', chalk: 'Chalk up' };

export class Climber {
  constructor(route, wall) { this.route = route; this.wall = wall; this.reset(); }

  reset() {
    const [a, b] = this.wall.path;
    this.counts = { grab: 0, dyno: 0, gaston: 0, leche: 0, heel: 0, mantle: 0, chalk: 0, fall: 0, clip: 0 };
    this.used = new Set(); this.locked = new Set(); this.w = Object.fromEntries(STYLES.map((s) => [s, 0]));
    this.events = []; this.score = 0; this.combo = 1; this.comboT = 0; this.lastMove = ''; this.pump = 0; this.time = 0; this.maxH = 0;
    this.lean = [0, 0]; this.leanIn = [0, 0]; this.check = 0; this.draws = []; this.queue = null; this.slow = 1; this.stance = 0;
    this.place(a.x <= b.x ? [a, b] : [b, a]);
    this.baseY = this.pel[1];
  }
  /** Put the body on two holds with no animation. */
  place(hs) {
    this.state = 'climb'; this.t = 0; this.act = null; this.charge = 0; this.coiling = false; this.auto = false; this.vel = [0, 0, 0]; this.swing = 0; this.swingV = 0; this.cut = 0; this.heelT = 0; this.mantled = null; this.target = null;
    this.hands = hs.map((h, i) => ({ hold: h, p: this.grip(h, i, hs[0] === hs[1]), mv: null }));
    this.pel = this.ideal(); this.feet = [0, 1].map((i) => ({ p: this.footSpot(i), mv: null, hold: null }));
    this.pick();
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
  bonus() { return 1 + (this.heelT > 0 ? 0.16 : 0) + (this.mantled ? 0.2 : 0) + this.stance * 0.12; }
  canReach(i, h) {
    const o = this.hands[1 - i].hold;
    if (h === this.hands[i].hold) return false;
    if (h === o) return (h.type === 'jug' || h.type === 'dyno' || h.type === 'crack');
    const k = this.bonus(), dx = (h.x - o.x) / (REACH_X * k), dy = (h.y - o.y) / (REACH_Y * k);
    return dx * dx + dy * dy <= 1;
  }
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
    if (this.state === 'climb' && this.act?.kind === 'chalk' && c.k !== 'chalk') this.act = null;
    if (this.state !== 'climb' || this.hands.some((h) => h.mv && h.mv.t < 0.72) || (this.coiling && c.k !== 'coil')) { this.queue = { ...c, ttl: 0.7 }; return false; }
    this.queue = null;
    return this[`do_${c.k}`](c);
  }
  do_grab({ hold = this.target, hand = null, style = null }) {
    if (!hold) return false;
    if (hold === this.hands[0].hold || hold === this.hands[1].hold) { if (hand === null || this.hands[hand].hold === hold) return false; }
    let i = hand !== null && this.canReach(hand, hold) ? hand : this.bestHand(hold);
    if (i < 0) { if (this.canDyno(hold)) { this.target = hold; this.coiling = true; this.auto = true; return true; } this.emit('hint', { text: 'Too far. Get closer first' }); return false; }
    this.finish();
    const h = this.hands[i], d = len(sub(this.grip(hold, i), h.p));
    h.from = h.p; h.old = h.hold; h.hold = hold; h.mv = { t: 0, dur: 0.23 + d * 0.12, style };
    this.regrip(i); this.pump = clamp(this.pump + 0.012); this.target = hold; this.mantled = null; this.stance = 0; this.last = i;
    if (this.heelT > 0) this.heelN = (this.heelN || 0) + 1, this.heelN > 2 && (this.heelT = 0);
    this.emit('reach', { p: h.p });
    return true;
  }
  regrip() { const both = this.hands[0].hold === this.hands[1].hold; for (let k = 0; k < 2; k++) this.hands[k].goal = this.grip(this.hands[k].hold, k, both); }
  finish() { for (const h of this.hands) if (h.mv) { h.mv = null; h.p = h.goal; } }

  do_coil() { this.pickDyno(); if (!this.target) { this.emit('hint', { text: 'Nothing to jump to from here' }); return false; } this.coiling = true; this.auto = false; this.heelT = 0; this.act = null; return true; }
  pickDyno() {
    if (this.target && this.range(this.target) && this.target.y > this.hands[this.top].hold.y + 0.35) return;
    let best = null, q = -1e9;
    for (const { h } of this.options()) if (this.canDyno(h)) { const k = (h.type === 'dyno' ? 3 : 0) + h.y * 0.5 - Math.abs(h.x - this.pel[0]); if (k > q) { q = k; best = h; } }
    this.target = best;
  }
  /** Letting go early is fine: the coil finishes by itself, it just scores less. */
  release() { if (this.coiling) this.auto = true; else if (this.queue?.k === 'coil') this.queue.tap = true; }
  cancelCoil() { this.coiling = false; this.auto = false; this.charge = 0; }
  launch() {
    const h = this.target, sweet = this.charge > 0.72 && this.charge <= 1.0 && !this.over;
    this.coiling = false; this.auto = false; this.finish();
    if (!h) { this.charge = 0; return; }
    const p1 = [h.x, h.y - 0.98, this.z(h.x, h.y - 0.98) + 0.42], p0 = this.pel, dy = p1[1] - p0[1], T = 0.46 + 0.075 * Math.max(dy, 0);
    this.fly = { p0, p1, T, vy: dy / T + G * T / 2, sweet, hold: h, dist: len(sub(h.p, this.centre())), out: 0.22 + 0.1 * dy };
    this.state = 'air'; this.t = 0; this.pump = clamp(this.pump + 0.05); this.heelT = 0; this.mantled = null; this.charge = 0;
    this.emit('launch', { p: this.hands.map((k) => k.p) });
  }

  do_gaston() {
    const held = this.hands.findIndex((h) => (h.hold.type === 'sidepull') && !this.locked.has('g' + h.hold.id)), near = this.options().filter((o) => o.r === 2 && o.h.type === 'sidepull' && !this.used.has(o.h.id)).map((o) => o.h);
    if (held >= 0) return this.lock('gaston', held);
    const t = this.target && near.includes(this.target) ? this.target : near.sort((a, b) => a.y - b.y)[0];
    if (t) return this.do_grab({ hold: t, style: 'gaston' });
    const jam = this.hands.findIndex((h) => ['crack', 'pinch', 'sidepull'].includes(h.hold.type));
    if (jam >= 0) return this.lock('gaston', jam);
    this.emit('hint', { text: 'Gaston needs a sidepull (blue) or a crack' }); return false;
  }
  do_leche() {
    const top = this.hands[this.top].hold, ok = ['crack', 'undercling', 'sidepull'], near = this.options().filter((o) => o.r === 2 && o.h.type === 'crack' && o.h.y > top.y + 0.02).map((o) => o.h).sort((a, b) => a.y - b.y)[0];
    if (near) return this.do_grab({ hold: near, style: 'leche' });
    const held = this.hands.findIndex((h) => ok.includes(h.hold.type));
    if (held >= 0) return this.lock('leche', held);
    this.emit('hint', { text: 'Lêche needs a crack (teal), undercling or sidepull' }); return false;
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
    const lip = this.hands.find((h) => h.hold.lip);
    if (lip && this.mantled !== lip.hold) {                                    // both palms down, press, rock over
      this.finish(); this.hands.forEach((h) => { if (h.hold !== lip.hold) { h.from = h.p; h.hold = lip.hold; h.mv = { t: 0, dur: 0.3 }; } });
      this.regrip(); this.hands.forEach((h) => { if (!h.mv) h.p = h.goal; });
      this.mantled = lip.hold; this.act = { kind: 'mantle', t: 0, dur: 1.0 }; this.award('mantle', 220, lip.hold); this.pump = clamp(this.pump - 0.12); return true;
    }
    const h = this.heelHold();
    if (!h) { this.emit('hint', { text: 'No hold at hip height for a heel' }); return false; }
    const i = h.x > this.pel[0] ? 1 : 0;
    this.heelI = i; this.heelN = 0; this.heelT = 4.5; this.heelHoldRef = h;
    this.feet[i] = { p: this.feet[i].p, hold: h, mv: { t: 0, dur: 0.3, from: this.feet[i].p, to: add(h.p, [i ? 0.02 : -0.02, 0.06, 0.09]) } };
    this.award('heel', 140, h); return true;
  }
  do_chalk() {
    if (this.act?.kind === 'chalk') return false;
    this.finish();
    const v = this.hands.map((h) => TYPES[h.hold.type].pump), i = v[0] === v[1] ? 1 - this.top : v[0] > v[1] ? 0 : 1, rest = v[1 - i];
    this.act = { kind: 'chalk', t: 0, dur: 1.35, hand: i, rec: rest < -0.02 ? 0.42 : rest < 0.06 ? 0.20 : 0.10, puffs: 0 };
    this.counts.chalk++; this.emit('move', { move: 'chalk', label: 'Chalk up', pts: 0 });
    return true;
  }
  do_step({ foot = null }) {
    const i = foot ?? (this.feet[0].p[1] < this.feet[1].p[1] ? 0 : 1), f = this.feet[i];
    this.stance = Math.min(this.stance + 0.5, 1); this.pump = clamp(this.pump + 0.006); this.stepFoot(i, this.footSpot(i, 0.14)); this.emit('step', { p: f.p }); return true;
  }
  lock(kind, i) {
    const h = this.hands[i].hold;
    this.act = { kind, t: 0, dur: 1.5, hand: i }; this.swingV *= 0.2;
    this.award(kind, kind === 'gaston' ? 120 : 100, h);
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
    let x = cx + this.lean[0] * 0.16, y = mix(lo, hi, 0.5) - 0.70 - 0.22 * clamp(1 - (hi - lo) / 0.35) + this.lean[1] * 0.06, out = 0.335;
    y = Math.max(y, hi - 1.14); y += this.stance * 0.08;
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
    const stag = Math.sin(this.pel[1] * 3.1) * 0.15; let x = p[0] + s * 0.31, y = p[1] - 0.60 + s * stag + up;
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
      const f = this.feet[i], g = this.footSpot(i), hip = add(this.pel, [i ? 0.1 : -0.1, 0, 0]), L = len(sub(f.p, hip)), d = Math.hypot(f.p[0] - g[0], f.p[1] - g[1]) + (L > 0.90 ? 1 : 0) + (L < 0.40 ? 0.5 : 0);
      if (d > q) { q = d; worst = i; }
    }
    if (worst >= 0) this.stepFoot(worst, this.footSpot(worst));
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    this.time += dt; this.t += dt; this.wall.ensure(this.pel[1]);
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
      gaston: a === 'gaston' || mvs.includes('gaston') ? 1 : this.hands.some((h) => h.hold.type === 'sidepull') ? 0.45 : 0,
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
      if (m.t >= 1) { h.p = h.goal; h.mv = null; this.latched(i, m.style); }
    }
    // Barn door: sidepulls want to swing you open until a Gaston or Leche locks them.
    const sp = this.hands.find((h) => h.hold.type === 'sidepull' && !this.locked.has('g' + h.hold.id) && !this.locked.has('l' + h.hold.id));
    const a = this.act, locked = a && (a.kind === 'gaston' || a.kind === 'leche');
    this.swingV += ((sp && !locked ? -sp.hold.side * 0.42 : 0) - this.swing) * 26 * dt - this.swingV * (locked ? 9 : 3.2) * dt; this.swing += this.swingV * dt;
    // Pump
    let rate = (TYPES[this.hands[0].hold.type].pump + TYPES[this.hands[1].hold.type].pump) / 2;
    if (rate > 0) rate *= (1 + Math.min(this.height / 400, 0.6)) * (sp && !locked ? 1.7 : locked ? 0.4 : 1) * (this.heelT > 0 ? 0.5 : 1); if (this.mantled) rate = -0.07;
    if (this.over) rate += 0.10;
    if (a?.kind === 'chalk') { rate = 0; this.pump -= a.rec * dt / a.dur * (a.t > 0.2 ? 1.15 : 0.2); if (a.t > 0.35 + a.puffs * 0.3 && a.puffs < 3) { a.puffs++; this.emit('chalk', { p: this.chalkP || this.pel, big: a.puffs === 1 }); } }
    this.pump = clamp(this.pump + rate * dt);
    if (a && (a.t += dt) > a.dur) { if (a.kind === 'chalk') this.regrip(); this.act = null; }
    if (this.heelT > 0) this.heelT -= dt;
    // Coil
    if (this.coiling) {
      this.charge = Math.min(1, this.charge + dt / 0.75); this.overT = this.charge >= 1 ? (this.overT || 0) + dt : 0; this.over = this.overT > 0.45;
      if (this.auto && this.charge >= 0.42) this.launch();
      if (this.state !== 'climb') return;
    } else { this.charge = Math.max(0, this.charge - dt * 4); this.over = false; }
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
  latched(i, style) {
    const h = this.hands[i].hold; this.counts.grab++;
    this.emit('grab', { p: this.hands[i].p, hold: h });
    if (!this.used.has(h.id)) { this.used.add(h.id); this.score += 10; }
    if (style) this.lock(style, i);
    this.passed(h); this.pick();
  }
  /** Clip protection and bank a checkpoint. */
  passed(h) {
    if (h.path < 0) return;
    if (this.route.fall === 'rope') for (const d of this.wall.draws) if (!d.clipped && d.path <= h.path) { d.clipped = true; this.draws.push(d); this.counts.clip++; if (d.path >= this.check) this.check = d.path; this.emit('clip', { p: d.p }); }
    if (h.lip && !h.done) { h.done = true; this.check = h.path; this.score += 300; this.emit('pitch', { n: h.sector + 1 }); }
    else if (this.route.fall !== 'rope' && h.path - this.check >= 9 && h.type === 'jug') this.check = h.path;
  }

  air(dt) {
    const f = this.fly, u = this.t / f.T;
    this.slow = u > 0.30 && u < 0.92 ? 0.34 : 0.85;                            // hang time
    const t = Math.min(this.t, f.T), k = t / f.T, base = lerp3(f.p0, f.p1, k);
    const p = [base[0], f.p0[1] + f.vy * t - G * t * t / 2, Math.max(base[2] + f.out * Math.sin(k * Math.PI), this.z(base[0], f.p0[1] + f.vy * t - G * t * t / 2) + 0.28)];
    this.vel = mul(sub(p, this.pel), 1 / Math.max(dt, 1e-4)); this.pel = p;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, g = this.grip(f.hold, i, true), up = add(p, [s * 0.17 + (f.hold.x - p[0]) * 0.25, 1.10, -0.10]);
      const q = lerp3(up, g, ss(0.62, 1, u)); this.hands[i].p = lerp3(this.hands[i].p, u < 0.14 ? this.hands[i].p : q, u > 0.98 ? 1 : ease(30, dt));
      const F = add(p, [s * 0.17 + (i ? 0.05 : 0), -0.76 + (i ? 0.40 : 0.06) * Math.sin(k * Math.PI), 0.10 + 0.24 * Math.sin(k * Math.PI)]); this.feet[i].mv = null; this.feet[i].hold = null; this.feet[i].p = lerp3(this.feet[i].p, F, ease(u < 0.12 ? 3 : 12, dt));
    }
    if (u >= 1) {
      this.state = 'climb'; this.t = 0; const h = f.hold;
      for (let i = 0; i < 2; i++) { this.hands[i].hold = h; this.hands[i].mv = null; this.hands[i].p = this.hands[i].goal = this.grip(h, i, true); }
      this.vel = [f.p1[0] - f.p0[0], -1.8, 1.7]; this.cut = 0.55; this.used.add(h.id);
      this.award('dyno', 250 * (f.sweet ? 1.5 : 1) * clamp(f.dist / 1.9, 0.5, 1.5), h, f.sweet ? 'Perfect' : '');
      this.emit('stick', { p: [h.x, h.p[1], h.p[2] + 0.12], sweet: f.sweet }); this.counts.grab++;
      this.passed(h); this.pick();
    }
  }

  // ---------------------------------------------------------------- falling
  fall(why = 'Fall') {
    if (this.state !== 'climb') return;
    this.finish(); this.cancelCoil(); this.act = null; this.queue = null; this.heelT = 0; this.mantled = null;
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
