// Climber geometry: pose() solves joints with IK from the simulated hands, feet and hips; dress() sweeps skin and clothes.
import { add, sub, mul, mad, dot, cross, norm, len, lerp3, mix, clamp, rotate, flat, ik, TAU } from './math.js';
import { Builder } from './builder.js';

const THIGH = 0.445, SHIN = 0.435, UP = 0.315, FORE = 0.285, TORSO = 0.50;
const SKIN = [0.50, 0.255, 0.145];
const KIT = {
  granite: { top: [0.03, 0.30, 0.36], trim: [0.95, 0.42, 0.06], legs: [0.36, 0.27, 0.16], shoe: [0.85, 0.16, 0.03], hair: [0.045, 0.026, 0.016], bag: [0.95, 0.42, 0.06], sleeve: 0.42, long: 1, harness: 1 },
  beach: { top: null, trim: [0.98, 0.95, 0.88], legs: [0.92, 0.13, 0.09], shoe: [0.03, 0.24, 0.55], hair: [0.16, 0.085, 0.03], bag: [0.05, 0.35, 0.62], sleeve: 0, long: 0, harness: 0 },
  forest: { top: [0.86, 0.46, 0.04], trim: [0.10, 0.11, 0.13], legs: [0.05, 0.085, 0.16], shoe: [0.10, 0.35, 0.12], hair: [0.07, 0.035, 0.02], bag: [0.55, 0.07, 0.06], sleeve: 0.40, long: 1, harness: 0, beanie: [0.50, 0.06, 0.05] },
  alpine: { top: [0.74, 0.045, 0.03], trim: [0.05, 0.055, 0.07], legs: [0.04, 0.05, 0.075], shoe: [0.85, 0.42, 0.03], hair: [0.05, 0.03, 0.02], bag: [0.04, 0.35, 0.55], sleeve: 1, long: 1, harness: 1, helmet: [0.96, 0.44, 0.03] },
};

/** Joints relative to the hips. */
export function pose(c) {
  const w = c.w, o = c.pel, t = c.time, rel = (p) => sub(p, o), ha = c.hands.map((h) => rel(h.p)), ft = c.feet.map((f) => rel(f.p)), falling = c.state === 'fall' || c.state === 'down', hang = c.state === 'hang';
  const shake = Math.max(0, c.pump - 0.7) * 0.03, trem = [Math.sin(t * 41) * shake, Math.sin(t * 37 + 1) * shake, 0];
  const held = c.hands[c.act?.hand ?? c.top].hold, sd = held?.side || 1, roll = Math.atan2(ha[1][1] - ha[0][1], 0.62 + Math.abs(ha[1][0] - ha[0][0]));
  const m = c.hands.findIndex((h) => h.mv), reach = m >= 0 ? Math.sin(clamp(c.hands[m].mv.t) * Math.PI) * (m ? 1 : -1) : 0, cx = (ha[0][0] + ha[1][0]) / 2;
  // Spine leans towards the hands; a layback leans away from the crack.
  let spine = norm(add([clamp(cx * 0.42, -0.4, 0.4) - w.leche * sd * 0.34 + reach * 0.10, 1, 0.03 + w.coil * c.charge * 0.24 - w.mantle * 0.30 + w.leche * 0.10], trem));
  if (falling) spine = norm([0.25 * Math.sin(t * 3), 1, 0.32]);
  if (hang) spine = norm([0, 1, 0.42]);
  let side = flat([1, roll * 0.42, 0], spine);
  const yaw = clamp(c.swing * 1.5 + reach * 0.34 + w.leche * -sd * 0.70 + w.chalk * (c.act?.hand ? -0.42 : 0.42) + c.lean[0] * -0.12, -1.1, 1.1);
  side = rotate(side, spine, yaw); spine = rotate(spine, [0, 0, 1], -c.swing * 0.3);
  side = flat(side, spine);
  const front = cross(spine, side), neck = mad(mul(spine, TORSO), front, w.air * 0.03), sh = [-1, 1].map((k, i) => mad(mad(mad(mul(spine, TORSO - 0.055), side, k * 0.182), [0, 1, 0], clamp((ha[i][1] - 0.35) * 0.09, -0.02, 0.055)), front, 0.0));
  const hipSide = norm(add(side, mul([1, 0, 0], 0.8))), hip = [-1, 1].map((k) => mad(mul(hipSide, k * 0.098), spine, -0.035));
  if (w.chalk > 0.02 && c.act?.kind === 'chalk') {                            // dip into the bag, then shake it out
    const i = c.act.hand, k = i ? 1 : -1, bag = add(mul(front, -0.20), mul(side, k * 0.10)), out = add(mul(side, k * 0.42), [0, -0.18 + 0.05 * Math.sin(t * 26), 0.16]);
    const g = lerp3(bag, out, clamp((c.act.t - 0.55) * 4) * clamp((1.25 - c.act.t) * 5)); ha[i] = lerp3(ha[i], g, w.chalk); c.chalkP = add(o, ha[i]);
  }
  // Ankles sit off the wall behind the toes.
  const air = c.state !== 'climb' || c.cut > 0, ank = ft.map((f, i) => (air ? f : add(f, [(i ? 1 : -1) * 0.02, 0.045, 0.135]))), heel = w.heel > 0.3 ? c.heelI : -1;
  if (heel >= 0) ank[heel] = add(ft[heel], [heel ? 0.0 : 0.0, 0.05, 0.05]);
  const el = [], hd = [], kn = [], an = [];
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, high = clamp((ha[i][1] - sh[i][1]) * 2.2, -1, 1), g = w.gaston * ((c.act?.kind === 'gaston' ? c.act.hand : c.hands.findIndex((h) => h.hold.type === 'sidepull')) === i ? 1 : 0);
    let bend = add(add(mul(side, s * (0.9 + 0.5 * high)), [0, -0.75, 0]), mul(front, -0.30 - 0.25 * w.mantle));
    bend = lerp3(bend, add(mul(side, s * 1.7), add([0, 0.75, 0], mul(front, -0.65))), g);   // Gaston: elbow high and out
    const a = ik(sh[i], ha[i], UP, FORE, norm(bend)); el.push(a.joint); hd.push(a.end);
    let kb = add([s * 1.55, 0.55, 0.34], mul(side, s * 0.2)); if (falling || hang || w.air > 0.5) kb = [s * 0.5, 0.4, -0.9]; if (w.leche > 0.4) kb = [s * 0.55 - sd * 0.3, 0.55, 0.95]; if (i === heel) kb = [s * 1.2, 0.15, 0.7];
    const l = ik(hip[i], ank[i], THIGH, SHIN, norm(kb)); kn.push(l.joint); an.push(l.end);
  }
  const look = norm(add(mul(front, 1), c.target && c.state !== 'fall' ? mul(norm(sub(c.target.p, o)), 0.55) : [0, falling ? -0.9 : 0.35, 0])), headUp = flat(add(spine, mul(front, look[1] > 0 ? -0.35 : 0.2)), look);
  const head = mad(mad(neck, spine, 0.150), front, 0.035 - 0.05 * clamp(look[1]));
  const toe = [0, 1].map((i) => (i === heel ? norm([i ? 0.75 : -0.75, 0.62, 0.18]) : air ? norm([0, -0.65, -0.75]) : norm(add(sub(ft[i], an[i]), [(i ? 1 : -1) * 0.02, -0.012, -0.03]))));
  return { spine, side, front, neck, sh, el, ha: hd, hip, kn, an, toe, head, look, headUp, hipSide };
}

export class BodyMesh {
  constructor() { this.b = new Builder(16000, 90000); }
  update(c, kit, extra) {
    const b = this.b.clear(), j = pose(c), k = KIT[kit]; this.joints = j;
    dress(b, j, k, c); if (extra) extra(b, j, c.pel);
    return b;
  }
}

function dress(b, j, k, c) {
  const { spine, side, front, neck, head, headUp, look } = j, B = (f, s, u) => mad(mad(mul(front, f), side, s), spine, u), skin = SKIN;
  b.snow = 0; b.special = 0;
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, H = j.hip[i], K = j.kn[i], A = j.an[i], td = norm(sub(K, H)), sd = norm(sub(A, K)), back = flat(add([0, 0, 1], mul(td, 0.01)), sd);
    // Bare or dressed legs: quads, calf, ankle.
    const L = k.long ? k.legs : skin, f = k.long ? 1.10 : 1;
    b.tube([mad(H, td, -0.03), mad(H, td, 0.10), lerp3(H, K, 0.55), mad(K, td, -0.05), K], [0.088, 0.092, 0.078, 0.060, 0.056].map((x) => x * f), L, { gloss: 0.10, seg: 14 });
    b.tube([K, mad(mad(K, sd, 0.11), back, 0.016), mad(mad(K, sd, 0.22), back, 0.010), mad(K, sd, SHIN - 0.10), mad(A, sd, -0.01)], [0.056, 0.061, 0.050, 0.037, 0.036].map((x) => x * (k.long ? 1.12 : 1)), k.long ? k.legs : skin, { gloss: 0.10, seg: 14 });
    if (!k.long) b.tube([mad(H, td, -0.05), mad(H, td, 0.10), mad(H, td, 0.24), mad(H, td, 0.285)], [0.108, 0.112, 0.112, 0.114], (t) => (t > 0.90 ? k.trim : k.legs), { gloss: 0.08, seg: 14 });
    else b.tube([mad(A, sd, -0.075), mad(A, sd, -0.045)], [0.047, 0.048], mul(k.legs, 0.7), { sub: 1 });
    // Climbing shoe: heel cup, downturned toe, rubber rand.
    const T = j.toe[i], up = flat(mul(sd, -1), T), sole = mul(up, -1), S = cross(T, up);
    b.tube([mad(A, sd, -0.02), mad(A, sd, 0.03)], [0.040, 0.043], k.shoe, { sub: 1, gloss: 0.3 });
    b.tube([mad(mad(A, T, -0.055), sole, 0.028), mad(mad(A, T, 0.02), sole, 0.032), mad(mad(A, T, 0.09), sole, 0.042), mad(mad(A, T, 0.155), sole, 0.062)], [0.036, 0.045, 0.045, 0.026], (t, a) => (Math.sin(a) > 0.35 ? [0.025, 0.025, 0.03] : k.shoe), { side: S, flat: 0.80, gloss: 0.35, sub: 3 });
    // Arms: deltoid, biceps, elbow, forearm, wrist.
    const h = j.sh[i], E = j.el[i], W = j.ha[i], ud = norm(sub(E, h)), fd = norm(sub(W, E)), pumpC = lerp3(skin, [0.72, 0.26, 0.18], clamp((c.pump - 0.35) * 0.9));
    b.tube([mad(h, side, -s * 0.055), h, mad(h, ud, 0.085), lerp3(h, E, 0.58), mad(E, ud, -0.03), E], [0.060, 0.066, 0.059, 0.052, 0.042, 0.041], skin, { gloss: 0.14, seg: 14 });
    b.tube([E, mad(E, fd, 0.055), mad(E, fd, 0.12), mad(E, fd, 0.20), mad(W, fd, -0.02)], [0.041, 0.050, 0.045, 0.033, 0.027], pumpC, { gloss: 0.14, seg: 14 });
    if (k.sleeve === 1) { b.tube([mad(h, side, -s * 0.05), h, lerp3(h, E, 0.5), E, lerp3(E, W, 0.5), lerp3(E, W, 0.90)], [0.074, 0.080, 0.066, 0.056, 0.055, 0.041], (t) => (t > 0.95 ? k.trim : k.top), { gloss: 0.18 }); }
    else if (k.sleeve) b.tube([mad(h, side, -s * 0.05), h, mad(h, ud, 0.09), mad(h, ud, 0.165)], [0.072, 0.079, 0.072, 0.073], (t) => (t > 0.90 ? k.trim : k.top), { gloss: 0.08 });
    hand(b, W, fd, i, c, k);
  }
  // Torso: hips, narrow waist, lats, shoulders. Bare skin on Mallorca, with shoulder blades and spine groove.
  const T = k.top || skin, f = k.top ? 1.05 : 1, shade = (t, a) => { if (k.top) return t > 0.93 ? k.trim : k.top; const back = -Math.sin(a), groove = Math.exp(-Math.pow(Math.cos(a) * 7, 2)) * clamp(back) * (t > 0.15 && t < 0.85 ? 1 : 0); return mul(skin, 1 - groove * 0.34 - 0.10 * clamp(back) * Math.exp(-Math.pow((t - 0.66) * 9, 2)) * (Math.abs(Math.cos(a)) > 0.3 ? 1 : 0)); };
  b.tube([B(0, 0, -0.02), B(0.0, 0, 0.08), B(0.004, 0, 0.20), B(0.004, 0, 0.32), B(0, 0, 0.42), B(0.0, 0, 0.475), B(0.012, 0, 0.53)], [0.146, 0.132, 0.142, 0.176, 0.182, 0.138, 0.064].map((x) => x * f), shade, { side, flat: 0.64, sub: 6, seg: 22, gloss: k.top ? 0.08 : 0.16 });
  for (const s of [-1, 1]) b.ball(B(-0.050, s * 0.080, 0.36), 0.070, T, k.top ? 0.08 : 0.16, [1, 1.25, 0.62], 14);   // shoulder blades
  // Hips and seat.
  const hs = j.hipSide, HB = (x, y, z) => add(mad(mul(hs, x), spine, y), [0, 0, z]);
  b.tube([HB(0, -0.10, 0.01), HB(0, -0.03, 0.012), HB(0, 0.055, 0.004)], [0.118, 0.158, 0.142], k.legs, { side: hs, flat: 0.72, sub: 4, seg: 18, gloss: 0.08 });
  for (const s of [-1, 1]) b.ball(HB(s * 0.070, -0.055, 0.052), 0.082, k.legs, 0.08, [1, 1.05, 0.9], 12);
  b.tube([HB(0, 0.045, 0.004), HB(0, 0.072, 0.004)], [0.146, 0.143], k.harness ? [0.05, 0.055, 0.065] : k.trim, { side: hs, flat: 0.75, sub: 1, seg: 18, gloss: 0.2 });
  // Chalk bag with a rim of chalk.
  const bg = HB(0.0, 0.0, 0.158), ug = norm(add(spine, [0, 0, 0.22]));
  b.tube([mad(bg, ug, -0.090), mad(bg, ug, -0.02), mad(bg, ug, 0.052)], [0.046, 0.055, 0.056], k.bag, { gloss: 0.10, sub: 3 });
  b.tube([mad(bg, ug, 0.050), mad(bg, ug, 0.066)], [0.060, 0.058], [0.90, 0.90, 0.88], { sub: 1, gloss: 0.02 });
  if (k.harness) {
    for (let i = 0; i < 2; i++) { const td = norm(sub(j.kn[i], j.hip[i])); b.tube([mad(j.hip[i], td, 0.115), mad(j.hip[i], td, 0.150)], [0.108, 0.106], k.trim, { sub: 1, gloss: 0.2 }); }
    // A rack of cams and draws on the gear loops.
    for (let i = 0; i < 6; i++) { const s = i < 3 ? -1 : 1, q = i % 3, p = HB(s * (0.128 + 0.008 * q), 0.03 - 0.01 * q, 0.075 - q * 0.055), sw = 0.05 * Math.sin(c.time * 3 + i), e = add(p, [sw * 0.3, -0.13, 0.02]); b.tube([p, e], [0.007, 0.007], [[0.9, 0.12, 0.05], [0.1, 0.4, 0.9], [0.95, 0.75, 0.05]][q], { seg: 6, sub: 1, cap: false }); b.ball(e, 0.021, [0.62, 0.64, 0.68], 0.8, [1.1, 1, 0.6], 8); }
  }
  // Neck and head.
  b.tube([mad(neck, spine, -0.02), mad(mad(neck, spine, 0.06), front, 0.012), mad(head, headUp, -0.04)], [0.062, 0.050, 0.050], skin, { gloss: 0.12, sub: 2 });
  const hx = cross(look, headUp), Hd = (f2, s, u) => mad(mad(mad(head, look, f2), hx, s), headUp, u);
  b.tube([Hd(0.052, 0, -0.098), Hd(0.034, 0, -0.055), Hd(0.018, 0, 0.0), Hd(0.004, 0, 0.055), Hd(0, 0, 0.092)], [0.040, 0.063, 0.079, 0.078, 0.052], skin, { side: hx, flat: 1.16, sub: 4, seg: 16, gloss: 0.12 });
  b.tube([Hd(0.098, 0, 0.012), Hd(0.118, 0, -0.016)], [0.011, 0.015], skin, { sub: 1, seg: 8 });
  for (const s of [-1, 1]) b.ball(Hd(0.0, s * 0.082, -0.005), 0.021, skin, 0.12, [0.7, 1.3, 1], 8);
  if (k.helmet) {
    b.tube([Hd(-0.012, 0, 0.012), Hd(-0.012, 0, 0.05), Hd(-0.008, 0, 0.098)], [0.102, 0.113, 0.080], (t, a) => (Math.abs(Math.cos(a)) > 0.35 && Math.abs(Math.cos(a)) < 0.55 && t > 0.3 ? k.trim : k.helmet), { side: hx, flat: 1.18, sub: 4, seg: 18, gloss: 0.6 });
    b.tube([Hd(-0.055, 0, -0.045), Hd(-0.045, 0, 0.0)], [0.066, 0.078], k.hair, { side: hx, flat: 0.85, sub: 2, gloss: 0.2 });
  } else {
    const cap = k.beanie || k.hair;
    b.tube([Hd(-0.036, 0, -0.050), Hd(-0.028, 0, 0.0), Hd(-0.018, 0, 0.045), Hd(-0.006, 0, 0.082), Hd(0.0, 0, 0.108)], k.beanie ? [0.060, 0.082, 0.094, 0.082, 0.045] : [0.056, 0.078, 0.088, 0.080, 0.046], (t) => (k.beanie && t < 0.42 ? (t < 0.2 ? k.hair : mul(cap, 0.7)) : cap), { side: hx, flat: 1.12, sub: 4, seg: 18, gloss: 0.18 });
    if (!k.beanie) { const sw = 0.03 * Math.sin(c.time * 2.1) - c.vel[0] * 0.02, r = Hd(-0.105, 0, 0.055); b.ball(r, 0.030, k.hair, 0.2, [1, 1, 1], 10); if (c.route.id === 'el-capitan') b.tube([r, add(r, [sw, -0.055, 0.035]), add(r, [sw * 2, -0.15, 0.030])], [0.022, 0.026, 0.008], k.hair, { gloss: 0.25, sub: 3 }); }
  }
}
/** Palm, four fingers and a thumb that curl for the kind of hold. */
function hand(b, W, fd, i, c, k) {
  const h = c.hands[i], type = c.state === 'climb' && !(c.act?.kind === 'chalk' && c.act.hand === i) ? h.hold.type : 'open', s = i ? 1 : -1, n = [0, 0, -1];
  const up = type === 'undercling' ? [0, 0.4, -1] : type === 'sidepull' || type === 'crack' ? norm(add(mul([s, 0, 0], type === 'crack' ? -0.3 : 0.6), add(mul(fd, 0.7), [0, 0, -0.5]))) : norm(add(mul(fd, 0.8), [0, 0.35, -0.35]));
  const D = norm(up), S = norm(cross(D, Math.abs(D[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1])), P = cross(S, D), col = lerp3(SKIN, [0.86, 0.80, 0.74], 0.45), curl = type === 'open' ? 0.25 : type === 'sloper' ? 0.5 : 1;
  b.tube([mad(W, D, -0.030), mad(W, D, 0.012), mad(W, D, 0.048)], [0.027, 0.041, 0.039], (t) => lerp3(SKIN, col, t), { side: S, flat: 0.52, sub: 2, seg: 10, gloss: 0.08 });
  const pd = P[2] < 0 ? P : mul(P, -1);
  for (let f = 0; f < 4; f++) { const r = mad(mad(W, D, 0.046), S, (f - 1.5) * 0.019), l = [0.9, 1, 0.97, 0.8][f], m = mad(mad(r, D, 0.034 * l), pd, 0.006), e = mad(mad(m, D, 0.026 * l * (1 - curl * 0.7)), pd, 0.034 * curl); b.tube([r, m, e], [0.0105, 0.0100, 0.0085], col, { seg: 7, sub: 2, gloss: 0.08 }); }
  const th = mad(mad(W, D, 0.004), S, (dot(S, [1, 0, 0]) > 0 ? -s : s) * 0.038); b.tube([th, mad(mad(th, D, 0.034), S, (dot(S, [1, 0, 0]) > 0 ? -s : s) * 0.014), mad(mad(th, D, 0.056), pd, 0.014)], [0.014, 0.0125, 0.010], col, { seg: 7, sub: 2, gloss: 0.08 });
}

/** Rope: gentle sag between the draws, tight when it holds a fall. */
export function rope(b, pts, tight) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], e = pts[i + 1], L = len(sub(e, a)), sag = i || !tight ? Math.min(0.10 * L, 0.35) * (i ? 0.5 : 1) : 0, P = [];
    for (let k = 0; k <= 6; k++) { const t = k / 6; P.push(add(lerp3(a, e, t), [0.05 * sag * Math.sin(t * 9), -sag * 4 * t * (1 - t) * 0.5, sag * 4 * t * (1 - t)])); }
    b.tube(P, P.map(() => 0.0085), (t, an) => (Math.sin(an * 2 + t * 60) > 0.4 ? [0.98, 0.86, 0.10] : [0.10, 0.55, 0.20]), { seg: 6, sub: 2, cap: false, gloss: 0.2 });
  }
}
/** Bolt, sling and two carabiners. */
export function draw(b, p, n) {
  const a = mad(p, n, 0.03), g = [0.70, 0.72, 0.76];
  b.ball(a, 0.022, g, 0.85, [1, 1, 0.6], 8);
  const ring = (c, r) => { const P = []; for (let i = 0; i <= 8; i++) { const t = (i / 8) * TAU; P.push(add(c, [Math.sin(t) * r * 0.62, Math.cos(t) * r, 0.012 * Math.sin(t * 2)])); } b.tube(P, P.map(() => 0.0055), g, { seg: 6, sub: 2, cap: false, gloss: 0.85 }); };
  const u = add(a, [0, -0.035, 0.02]), l = add(a, [0, -0.215, 0.045]);
  ring(u, 0.036); ring(l, 0.040); b.tube([add(u, [0, -0.03, 0]), add(l, [0, 0.035, 0])], [0.013, 0.013], [0.92, 0.18, 0.05], { flat: 0.35, seg: 8, sub: 1, gloss: 0.15 });
  return l;
}
