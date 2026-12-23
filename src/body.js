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
  const mat = (m) => { b.snow = m; }, LEG = k.long ? 2 : 1, TOP = k.top ? 2 : 1; b.snow = 0; b.special = 0;   // 1 skin, 2 cloth, 3 hair
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, H = j.hip[i], K = j.kn[i], A = j.an[i], td = norm(sub(K, H)), sd = norm(sub(A, K)), back = flat(add([0, 0, 1], mul(td, 0.01)), sd);
    // Bare or dressed legs: quads, calf, ankle.
    const L = k.long ? k.legs : skin, f = k.long ? 1.10 : 1;
    mat(LEG);
    b.tube([mad(H, td, -0.03), mad(H, td, 0.09), mad(H, td, 0.20), mad(H, td, 0.32), mad(K, td, -0.055), K], [0.088, 0.095, 0.086, 0.068, 0.054, 0.052].map((x) => x * f), L, { gloss: 0.10, seg: 16 });
    b.tube([K, mad(mad(K, sd, 0.06), back, 0.010), mad(mad(K, sd, 0.13), back, 0.020), mad(mad(K, sd, 0.22), back, 0.012), mad(K, sd, SHIN - 0.12), mad(A, sd, -0.01)], [0.052, 0.054, 0.062, 0.048, 0.034, 0.034].map((x) => x * (k.long ? 1.12 : 1)), L, { gloss: 0.10, seg: 16 });
    const kf = norm(sub(mul(td, 1), sd)), kcol = k.long ? mul(k.legs, 0.80) : mul(skin, 1.10);                  // kneecap
    if (len(sub(td, sd)) > 0.15) b.ball(mad(K, kf, 0.022), k.long ? 0.050 : 0.043, kcol, 0.10, [1, 1.05, 1], 12);
    if (!k.long) { mat(2); b.tube([mad(H, td, -0.05), mad(H, td, 0.08), mad(H, td, 0.19), mad(H, td, 0.27), mad(H, td, 0.292)], [0.108, 0.114, 0.115, 0.121, 0.120], (t, a) => (t > 0.93 ? k.trim : Math.abs(Math.cos(a) - 0.05) < 0.13 ? k.trim : k.legs), { gloss: 0.08, seg: 24 }); }
    else b.tube([mad(A, sd, -0.080), mad(A, sd, -0.045)], [0.047, 0.049], mul(k.legs, 0.6), { sub: 1 });
    // Climbing shoe: heel cup, straps, bright upper, thick contrasting rubber sole and rand.
    const T = j.toe[i], up = flat(mul(sd, -1), T), sole = mul(up, -1), S = cross(T, up); mat(0);
    b.tube([mad(A, sd, -0.022), mad(A, sd, 0.03)], [0.041, 0.045], k.shoe, { sub: 1, gloss: 0.3 });
    b.tube([mad(mad(A, T, -0.060), sole, 0.026), mad(mad(A, T, 0.02), sole, 0.028), mad(mad(A, T, 0.09), sole, 0.038), mad(mad(A, T, 0.160), sole, 0.058)], [0.038, 0.046, 0.045, 0.024], k.shoe, { side: S, flat: 0.80, gloss: 0.35, sub: 3 });
    b.tube([mad(mad(A, T, -0.070), sole, 0.050), mad(mad(A, T, 0.02), sole, 0.060), mad(mad(A, T, 0.09), sole, 0.066), mad(mad(A, T, 0.172), sole, 0.076)], [0.037, 0.047, 0.049, 0.030], [0.020, 0.020, 0.024], { side: S, flat: 0.42, gloss: 0.30, sub: 3 });
    b.tube([mad(mad(A, T, -0.074), sole, 0.036), mad(mad(A, T, 0.02), sole, 0.045), mad(mad(A, T, 0.09), sole, 0.052), mad(mad(A, T, 0.166), sole, 0.064)], [0.038, 0.0495, 0.0500, 0.029], [0.92, 0.88, 0.78], { side: S, flat: 0.16, gloss: 0.20, sub: 3 });
    for (const q of [0.035, 0.075]) b.tube([mad(mad(A, T, q), sole, 0.020 + q * 0.12), mad(mad(A, T, q + 0.017), sole, 0.021 + q * 0.12)], [0.0475, 0.0475], [0.92, 0.88, 0.78], { side: S, flat: 0.84, sub: 1, seg: 12, cap: false });
    // Arms: deltoid, biceps and triceps, a real elbow, forearm that narrows to the wrist.
    const h = j.sh[i], E = j.el[i], W = j.ha[i], ud = norm(sub(E, h)), fd = norm(sub(W, E)), pumpC = lerp3(skin, [0.72, 0.26, 0.18], clamp((c.pump - 0.35) * 0.9)), hinge = cross(ud, fd), bent = len(hinge) > 0.12, ef = bent ? norm(sub(ud, fd)) : back;
    mat(1);
    b.tube([mad(h, side, -s * 0.055), h, mad(h, ud, 0.07), mad(h, ud, 0.13), mad(h, ud, 0.20), mad(E, ud, -0.04), E], [0.058, 0.070, 0.063, 0.050, 0.053, 0.038, 0.036], (t) => mul(skin, 1 - 0.20 * Math.exp(-Math.pow((t - 0.47) * 12, 2))), { gloss: 0.16, seg: 16 });
    b.tube([E, mad(E, fd, 0.035), mad(E, fd, 0.085), mad(E, fd, 0.15), mad(E, fd, 0.21), mad(W, fd, -0.02)], [0.036, 0.046, 0.051, 0.040, 0.029, 0.025], pumpC, { gloss: 0.16, seg: 16 });
    b.ball(mad(E, ef, 0.014), 0.031, mul(skin, 1.08), 0.12, [1, 1, 1], 10);
    if (k.sleeve === 1) { mat(2); b.tube([mad(h, side, -s * 0.05), h, lerp3(h, E, 0.5), E, lerp3(E, W, 0.45), lerp3(E, W, 0.88)], [0.074, 0.084, 0.066, 0.053, 0.058, 0.040], (t) => (t > 0.95 ? k.trim : k.top), { gloss: 0.18, seg: 16 }); b.ball(mad(E, ef, 0.020), 0.045, mul(k.top, 0.72), 0.14, [1, 1, 1], 12); }
    else if (k.sleeve) { mat(2); b.tube([mad(h, side, -s * 0.05), h, mad(h, ud, 0.08), mad(h, ud, 0.150)], [0.070, 0.077, 0.073, 0.073], (t) => (t > 0.90 ? k.trim : k.top), { gloss: 0.08, seg: 16 }); }
    else b.ball(mad(mad(h, side, s * 0.012), front, -0.012), 0.061, skin, 0.16, [1, 1.1, 1], 14);          // deltoid cap
    hand(b, W, fd, i, c, k);
  }
  mat(TOP);
  // Torso: hips, narrow waist, lats, shoulders. Bare skin on Mallorca, with shoulder blades and spine groove.
  const T = k.top || skin, f = k.top ? 1.05 : 1, shade = (t, a) => { if (k.top) return t > 0.93 ? k.trim : k.top; const back = -Math.sin(a), groove = Math.exp(-Math.pow(Math.cos(a) * 7, 2)) * clamp(back) * (t > 0.15 && t < 0.85 ? 1 : 0); return mul(skin, 1 - groove * 0.34 - 0.10 * clamp(back) * Math.exp(-Math.pow((t - 0.66) * 9, 2)) * (Math.abs(Math.cos(a)) > 0.3 ? 1 : 0)); };
  b.tube([B(0, 0, -0.02), B(0.0, 0, 0.08), B(0.004, 0, 0.20), B(0.004, 0, 0.32), B(0, 0, 0.42), B(0.0, 0, 0.475), B(0.012, 0, 0.53)], [0.146, 0.132, 0.142, 0.176, 0.182, 0.138, 0.064].map((x) => x * f), shade, { side, flat: 0.64, sub: 6, seg: 22, gloss: k.top ? 0.08 : 0.16 });
  for (const s of [-1, 1]) b.ball(B(-0.050, s * 0.080, 0.36), 0.070, T, k.top ? 0.08 : 0.16, [1, 1.25, 0.62], 14);   // shoulder blades
  for (const s of [-1, 1]) b.tube([B(-0.012, s * 0.045, 0.500), B(-0.022, s * 0.115, 0.470), B(-0.015, s * 0.178, 0.440)], [0.050, 0.050, 0.052], T, { gloss: 0.12, sub: 3 });   // trapezius into the shoulder
  // Hips and seat.
  mat(2);
  const hs = j.hipSide, HB = (x, y, z) => add(mad(mul(hs, x), spine, y), [0, 0, z]);
  b.tube([HB(0, -0.10, 0.01), HB(0, -0.03, 0.012), HB(0, 0.055, 0.004)], [0.118, 0.158, 0.142], k.legs, { side: hs, flat: 0.72, sub: 4, seg: 18, gloss: 0.08 });
  for (const s of [-1, 1]) b.ball(HB(s * 0.070, -0.055, 0.052), 0.082, k.legs, 0.08, [1, 1.05, 0.9], 12);
  b.tube([HB(0, 0.045, 0.004), HB(0, 0.072, 0.004)], [0.146, 0.143], k.harness ? [0.05, 0.055, 0.065] : k.trim, { side: hs, flat: 0.75, sub: 1, seg: 18, gloss: 0.2 });
  mat(0); b.tube([HB(0, 0.050, 0.004), HB(0, 0.062, 0.004)], [0.151, 0.151], [0.10, 0.10, 0.11], { side: hs, flat: 0.76, sub: 1, seg: 18, gloss: 0.2, cap: false });   // chalk bag belt
  // Chalk bag: stiff rim, fleece and chalk inside, a trim band, a brush in its loop.
  const bg = HB(0.0, -0.012, 0.172), ug = norm(add(spine, [0, 0, 0.30])), bs = flat(hs, ug); mat(2);
  b.tube([mad(bg, ug, -0.105), mad(bg, ug, -0.07), mad(bg, ug, -0.02), mad(bg, ug, 0.012)], [0.044, 0.058, 0.063, 0.065], (t) => (t > 0.45 && t < 0.62 ? k.bag2 || [0.93, 0.90, 0.82] : k.bag), { gloss: 0.10, sub: 4, seg: 16 }); mat(0);
  b.tube([mad(bg, ug, 0.010), mad(bg, ug, 0.058)], [0.066, 0.068], [0.05, 0.05, 0.06], { sub: 1, gloss: 0.2, seg: 16, cap: false });
  b.ball(mad(bg, ug, 0.056), 0.063, [0.80, 0.795, 0.77], 0.02, [1, 0.32, 1], 14);
  b.tube([add(mad(bg, bs, 0.066), [0, -0.06, 0]), add(mad(bg, bs, 0.074), [0, 0.075, 0])], [0.007, 0.007], [0.62, 0.40, 0.18], { seg: 6, sub: 1 }); b.tube([add(mad(bg, bs, 0.074), [0, 0.065, 0]), add(mad(bg, bs, 0.077), [0, 0.105, 0])], [0.011, 0.012], [0.90, 0.88, 0.80], { seg: 6, sub: 1 });
  if (k.harness) {
    for (let i = 0; i < 2; i++) { const td = norm(sub(j.kn[i], j.hip[i])); b.tube([mad(j.hip[i], td, 0.115), mad(j.hip[i], td, 0.150)], [0.108, 0.106], k.trim, { sub: 1, gloss: 0.2 }); }
    // A rack of cams and draws on the gear loops.
    for (let i = 0; i < 6; i++) { const s = i < 3 ? -1 : 1, q = i % 3, p = HB(s * (0.128 + 0.008 * q), 0.03 - 0.01 * q, 0.075 - q * 0.055), sw = 0.05 * Math.sin(c.time * 3 + i), e = add(p, [sw * 0.3, -0.13, 0.02]); b.tube([p, e], [0.007, 0.007], [[0.9, 0.12, 0.05], [0.1, 0.4, 0.9], [0.95, 0.75, 0.05]][q], { seg: 6, sub: 1, cap: false }); b.ball(e, 0.021, [0.62, 0.64, 0.68], 0.8, [1.1, 1, 0.6], 8); }
  }
  // Neck and head.
  mat(1);
  b.tube([mad(neck, spine, -0.02), mad(mad(neck, spine, 0.06), front, 0.012), mad(head, headUp, -0.04)], [0.062, 0.050, 0.050], skin, { gloss: 0.12, sub: 2 });
  const hx = cross(look, headUp), Hd = (f2, s, u) => mad(mad(mad(head, look, f2), hx, s), headUp, u);
  b.tube([Hd(0.052, 0, -0.098), Hd(0.034, 0, -0.055), Hd(0.018, 0, 0.0), Hd(0.004, 0, 0.055), Hd(0, 0, 0.092)], [0.040, 0.063, 0.079, 0.078, 0.052], skin, { side: hx, flat: 1.16, sub: 4, seg: 16, gloss: 0.12 });
  b.tube([Hd(0.098, 0, 0.012), Hd(0.118, 0, -0.016)], [0.011, 0.015], skin, { sub: 1, seg: 8 });
  for (const s of [-1, 1]) b.ball(Hd(0.0, s * 0.082, -0.005), 0.021, skin, 0.12, [0.7, 1.3, 1], 8);
  mat(0); if (k.helmet) {
    b.tube([Hd(-0.012, 0, 0.012), Hd(-0.012, 0, 0.05), Hd(-0.008, 0, 0.098)], [0.102, 0.113, 0.080], (t, a) => (Math.abs(Math.cos(a)) > 0.35 && Math.abs(Math.cos(a)) < 0.55 && t > 0.3 ? k.trim : k.helmet), { side: hx, flat: 1.18, sub: 4, seg: 18, gloss: 0.6 });
    mat(3); b.tube([Hd(-0.060, 0, -0.075), Hd(-0.052, 0, -0.030), Hd(-0.045, 0, 0.0)], [0.050, 0.072, 0.080], k.hair, { side: hx, flat: 0.85, sub: 2, gloss: 0.2 });
  } else {
    const cap = k.beanie || k.hair; mat(k.beanie ? 2 : 3);
    b.tube([Hd(-0.036, 0, -0.050), Hd(-0.028, 0, 0.0), Hd(-0.018, 0, 0.045), Hd(-0.006, 0, 0.082), Hd(0.0, 0, 0.108)], k.beanie ? [0.060, 0.082, 0.094, 0.082, 0.045] : [0.056, 0.078, 0.088, 0.080, 0.046], (t) => (k.beanie && t < 0.42 ? (t < 0.2 ? k.hair : mul(cap, 0.7)) : cap), { side: hx, flat: 1.12, sub: 4, seg: 18, gloss: 0.18 });
    mat(3); if (!k.beanie) {
      const sw = 0.03 * Math.sin(c.time * 2.1) - c.vel[0] * 0.02, r = Hd(-0.105, 0, 0.055), tail = c.route.id === 'el-capitan';
      if (tail) { b.ball(r, 0.032, k.hair, 0.2, [1, 1, 1], 10); b.tube([mad(r, look, 0.012), mad(r, look, -0.012)], [0.026, 0.026], k.trim, { sub: 1, seg: 8 }); b.tube([r, add(r, [sw * 0.6, -0.04, 0.050]), add(r, [sw, -0.11, 0.050]), add(r, [sw * 2, -0.21, 0.032])], [0.022, 0.032, 0.028, 0.008], k.hair, { gloss: 0.25, sub: 4 }); }
      else for (let q = 0; q < 17; q++) {                                      // sun-bleached mop: overlapping locks from crown to nape
        const row = q % 3, a = ((q * 0.618) % 1 - 0.5) * 2.7, u0 = [0.085, 0.045, 0.0][row], len0 = [0.075, 0.075, 0.065][row], cs = Math.cos(a), sn = Math.sin(a), w0 = [0.050, 0.088, 0.086][row], fl = 0.006 * Math.sin(c.time * 5 + q) - c.vel[0] * 0.004, col = mul(k.hair, 0.75 + 0.75 * ((q * 0.37) % 1));
        b.tube([Hd(-cs * w0 * 0.75, sn * w0 * 0.72, u0 + 0.022), Hd(-cs * w0 * 1.12, sn * w0 * 1.02, u0 - len0 * 0.35), Hd(-cs * w0 * 1.22, sn * w0 * 1.10 + fl, u0 - len0)], [0.022, 0.025, 0.006], col, { seg: 7, sub: 3, gloss: 0.25 });
      }
    }
    mat(0);
  }
}
/** Palm, four fingers and a thumb that curl for the kind of hold. */
function hand(b, W, fd, i, c, k) {
  const h = c.hands[i], type = c.state === 'climb' && !(c.act?.kind === 'chalk' && c.act.hand === i) ? h.hold.type : 'open', s = i ? 1 : -1, n = [0, 0, -1];
  const up = type === 'undercling' ? [0, 0.4, -1] : type === 'sidepull' || type === 'crack' ? norm(add(mul([s, 0, 0], type === 'crack' ? -0.3 : 0.6), add(mul(fd, 0.7), [0, 0, -0.5]))) : norm(add(mul(fd, 0.8), [0, 0.35, -0.35]));
  const D = norm(up), S = norm(cross(D, Math.abs(D[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1])), P = cross(S, D), z = 1.16, tip = lerp3(SKIN, [0.80, 0.76, 0.71], 0.62), knuck = lerp3(SKIN, tip, 0.30), curl = type === 'open' ? 0.25 : type === 'sloper' ? 0.45 : 1, spread = type === 'open' || type === 'sloper' ? 0.10 : 0.03;
  const pd = P[2] < 0 ? P : mul(P, -1), ts = dot(S, [1, 0, 0]) > 0 ? -s : s; b.snow = 1;
  b.tube([mad(W, D, -0.034), mad(W, D, 0.006), mad(W, D, 0.030 * z), mad(W, D, 0.050 * z)], [0.025, 0.036 * z, 0.042 * z, 0.040 * z], (t) => lerp3(SKIN, knuck, t), { side: S, flat: 0.48, sub: 2, seg: 12, gloss: 0.08 });
  for (let f = 0; f < 4; f++) {                                                // each finger: knuckle, middle joint, tip that bites the hold
    const o = f - 1.5, l = [0.88, 1, 0.96, 0.78][f] * z, F = norm(mad(D, S, o * spread)), r = mad(mad(W, D, (0.050 - Math.abs(o) * 0.003) * z), S, o * 0.0225 * z), m = mad(mad(r, F, 0.034 * l), pd, -0.004), q = mad(mad(m, F, 0.022 * l * (1 - curl * 0.45)), pd, 0.016 * curl), e = mad(mad(q, F, 0.018 * l * (1 - curl * 0.95)), pd, 0.026 * curl);
    b.ball(mad(r, pd, -0.004), 0.0128 * z, knuck, 0.08, [1, 1, 1], 8); b.tube([r, m, q, e], [0.0112, 0.0118, 0.0102, 0.0082].map((x) => x * z), (t) => lerp3(knuck, tip, clamp(t * 1.4 - 0.2)), { seg: 8, sub: 2, gloss: 0.08 });
  }
  const th = mad(mad(W, D, 0.004), S, ts * 0.034 * z); b.tube([th, mad(mad(th, D, 0.030 * z), S, ts * 0.020 * z), mad(mad(mad(th, D, 0.054 * z), S, ts * 0.018 * z), pd, 0.012)], [0.0165, 0.0140, 0.0100].map((x) => x * z), (t) => lerp3(knuck, tip, t), { seg: 8, sub: 2, gloss: 0.08 });
  b.snow = 0;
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
