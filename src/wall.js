// Endless wall: holds are generated pitch by pitch, rock meshes chunk by chunk. Same seed, same wall.
import { SEC, wallZ, wallN, pathX, areteX } from './routes.js';
import { rng, clamp, mix, ss, lerp3, cross, flat, mad, add, sub, mul, norm, noise2, TAU } from './math.js';
import { Builder } from './builder.js';

/** Pump per second, colour of its ring (green rest, amber tiring, blue balance, gold jump), label and what it is good for. */
export const TYPES = {
  jug:        { pump: -0.075, col: [0.30, 0.95, 0.38], label: 'Jug, rest', tint: [0.97, 1.02, 0.85] },
  crimp:      { pump: 0.105, col: [1.0, 0.24, 0.03], label: 'Crimp, be quick', tint: [1.06, 0.98, 0.80] },
  sloper:     { pump: 0.125, col: [1.0, 0.15, 0.03], label: 'Sloper, be quick', tint: [1.00, 0.92, 1.03] },
  pinch:      { pump: 0.078, col: [1.0, 0.27, 0.10], label: 'Pinch', tint: [1.10, 0.91, 0.90] },
  sidepull:   { pump: 0.068, col: [0.16, 0.52, 1.0], label: 'Sidepull, lean', tint: [0.88, 0.97, 1.08] },
  crack:      { pump: 0.034, col: [0.10, 0.88, 0.95], label: 'Crack, keep the beat', tint: [0.86, 0.96, 0.95] },
  undercling: { pump: 0.066, col: [0.86, 0.72, 1.0], label: 'Roof, step up', tint: [1.02, 0.98, 0.92] },
  dyno:       { pump: -0.030, col: [1.0, 0.88, 0.06], label: 'Dyno', tint: [1.26, 0.80, 0.56] },
};
export const REACH_X = 1.10, REACH_Y = 1.16, DYNO = 2.75, CHUNK = 8, LIP = 0.46;

export class Wall {
  constructor(route, seed = 7) { this.route = route; this.seed = seed; this.holds = []; this.path = []; this.draws = []; this.cracks = []; this.forks = []; this.nextSec = 0; this.uid = 0; this.ensure(SEC); }
  ensure(y) { while (this.nextSec * SEC < y + 26) this.sector(this.nextSec++); }

  put(x, y, type, o = {}) {
    const r = this.route, z = wallZ(r, x, y), h = { id: this.uid++, x, y, type, p: [x, y, z], n: wallN(r, x, y), side: 1, size: 1, path: -1, ...o };
    if (h.path === true) { h.path = this.path.length; this.path.push(h); }
    this.holds.push(h);
    return h;
  }

  sector(s) {
    const r = this.route, R = rng(this.seed * 131 + r.index, s + 1), base = s * SEC, top = base + SEC - LIP, bag = r.bag.map((k) => [R(), k]).sort((a, b) => a[0] - b[0]).map((a) => a[1]);
    let side = R() < 0.5 ? -1 : 1, y, guard = 0, since = 0;
    const next = (dy, type, spread = 0.25, o = {}) => { y += dy; side = -side; const q = this.path.at(-1), x = pathX(y) + side * spread + (R() - 0.5) * 0.16, h = this.put(q && s + guard > 0 ? clamp(x, q.x - 0.78, q.x + 0.78) : x, y, type, { side, path: true, size: mix(0.88, 1.15, R()), rot: (R() - 0.5) * 0.35, ...o }); return h; };
    const soft = () => { const k = R(), hard = clamp(0.25 + s * 0.05, 0, 0.6); return k < 0.40 - hard * 0.3 ? 'jug' : k < 0.62 ? 'crimp' : k < 0.80 ? 'pinch' : 'sloper'; };
    const extra = (h) => { if (R() < 0.55) { const sd = R() < 0.55 ? -h.side : h.side, x = h.x + sd * mix(0.48, 0.72, R()), yy = h.y + (R() - 0.5) * 0.28; if (x > areteX(yy) + 0.5 && x < 3.4) this.put(x, yy, soft(), { side: sd, size: 0.85 + R() * 0.2, rot: (R() - 0.5) * 0.5 }); } };
    if (s === 0) { y = 1.62; side = 1; next(0, 'jug', 0.22); next(0.06, 'jug', 0.22); } else { y = base - LIP; }
    /** Two lines between a pair of jugs. The easy one is the path; the bold one is shorter, tiring and worth more. */
    const fork = (jump) => {
      const base = next(0.58, 'jug', 0.12), sd = R() < 0.5 ? -1 : 1, H = jump ? mix(2.75, r.id === 'patagonia' ? 3.35 : 3.05, R()) : mix(2.7, 2.95, R()), k = R(), A = [], B = [], y0 = y;
      const at = (dy, s2, w, type, o = {}) => ({ x: pathX(y0 + dy) + s2 * w, y: y0 + dy, type, ...o }), jit = () => (R() - 0.5) * 0.10;
      if (k < 0.36) { const g = [0.56, 1.08, 1.62, 2.16]; ['pinch', 'jug', 'crimp', 'jug'].forEach((t, i) => A.push(at(g[i] * H / 2.75, -sd, [0.56, 0.80, 0.66, 0.50][i] + jit(), t, { side: i % 2 ? -sd : sd, size: t === 'jug' ? 1.2 : 1 }))); }
      else if (k < 0.68) { const g = [0.55, 1.10, 1.65, 2.18]; ['sidepull', 'sidepull', 'jug', 'crimp'].forEach((t, i) => A.push(at(g[i] * H / 2.75, -sd, [0.54, 0.80, 0.70, 0.48][i] + jit(), t, { side: i % 2 ? -sd : sd }))); }
      else for (let i = 0; i < 5; i++) A.push(at((0.52 + i * 0.44) * H / 2.8, -sd, 0.62 + 0.06 * Math.sin(i * 1.4), 'crack', { side: sd }));
      if (jump) { B.push(at(0.52, sd, 0.50, 'crimp', { side: sd })); B.push(at(H - 0.52, sd, 0.42, 'dyno', { side: sd, size: 1.1 })); }
      else { const n = 3; for (let i = 0; i < n; i++) B.push(at(H * (i + 1) / (n + 1), sd, 0.60 + (i % 2 ? 0.16 : -0.12) + jit(), i % 2 ? 'sloper' : 'crimp', { side: i % 2 ? sd : -sd })); }
      const f = { base, end: null, easy: [], bold: [], kind: jump ? 'dyno' : 'crimp', done: false };
      for (const [o, bold] of [...A.map((q) => [q, false]), ...B.map((q) => [q, true])].sort((p, q) => p[0].y - q[0].y)) { const { x, y: yy, type, ...rest } = o; (bold ? f.bold : f.easy).push(this.put(x, yy, type, { rot: (R() - 0.5) * 0.3, path: bold ? -1 : true, bold, ...rest })); }
      if (f.easy[0].type === 'crack') this.cracks.push(f.easy);
      y = y0 + H; side = -side; f.end = this.put(pathX(y) + jit(), y, 'jug', { side, path: true, size: 1.2, fork: f }); this.forks.push(f);
    };
    while (top - y > 2.2 && guard++ < 20) {
      const kind = s === 0 && guard === 1 ? 'ladder' : bag[(guard - 1) % bag.length]; let room = top - y;
      if (kind === 'dyno' || since > 0) { if (room > 4.4) { fork(kind === 'dyno'); since = 0; if (kind === 'dyno') continue; room = top - y; } }
      since++;
      if (kind === 'ladder') for (let i = 0; i < 4 && top - y > 1.5; i++) extra(next(mix(0.50, 0.70, R()), soft()));
      else if (kind === 'crack' && room > 3.4) {
        next(0.6, 'jug');
        const x0 = pathX(y) + (R() - 0.5) * 0.3, sd = R() < 0.5 ? -1 : 1, line = [];
        for (let i = 0; i < 5; i++) { y += mix(0.44, 0.52, R()); line.push(this.put(x0 + 0.10 * Math.sin(y * 1.3), y, 'crack', { side: sd, path: true })); }
        this.cracks.push(line);
      } else if (kind === 'gaston' && room > 3) {
        for (let i = 0; i < 3; i++) next(mix(0.52, 0.64, R()), 'sidepull', 0.30);
        extra(next(0.6, 'jug'));
      } else if (kind === 'heel' && room > 2.8) {
        next(0.6, 'pinch'); next(0.5, 'undercling', 0.16); extra(next(0.72, 'jug', 0.30, { size: 1.25 }));
      } else if (room > 2.2) extra(next(0.6, soft()));
    }
    const n = Math.max(1, Math.ceil((top - y) / 0.74)), dy = (top - y) / n;
    for (let i = 0; i < n - 1; i++) extra(next(dy, i % 2 ? 'crimp' : 'jug'));
    y = top; side = -side; const lq = this.path.at(-1);
    this.put(clamp(pathX(y) + side * 0.12, lq.x - 0.75, lq.x + 0.75), y, 'jug', { lip: true, side, path: true, size: 1.7, sector: s });
    // Protection about every fourth hold.
    if (r.fall === 'rope') for (const h of this.path) if (h.y > base && h.y <= top + 0.01 && (h.path % 4 === 1 || h.lip)) {
      const x = h.x + (h.side >= 0 ? 0.46 : -0.46), yy = h.y - 0.10, z = wallZ(r, x, yy);
      this.draws.push({ p: [x, yy, z], n: wallN(r, x, yy), path: h.path, clipped: false });
    }
  }
  /** Holds between two heights; the list is roughly sorted, so scan from the end. */
  near(y0, y1) {
    const out = [];
    for (let i = this.holds.length - 1; i >= 0; i--) { const h = this.holds[i]; if (h.y < y0 - 3) break; if (h.y >= y0 && h.y <= y1) out.push(h); }
    return out;
  }

  /** Detailed rock for y in [c, c + 1) * CHUNK. Positions are relative to the chunk base. */
  chunk(c, step = 0.2) {
    const r = this.route, y0 = c * CHUNK, xs = []; for (let x = -9; x < 13.01; x += x < -6.5 || x > 6 ? step * 1.6 : step) xs.push(x);
    const rows = Math.round(CHUNK / step) + 1, b = this.sheet(xs, rows, step, y0, 0);
    for (const h of this.holds) if (h.y >= y0 && h.y < y0 + CHUNK) holdMesh(b, h, r, y0, step);
    for (const line of this.cracks) if (line[0].y >= y0 && line[0].y < y0 + CHUNK) crackMesh(b, line, r, -y0);
    return b;
  }
  far(c, H) {
    const xs = []; for (let x = -26; x < 60; x += x < -9 ? 2 : x < 14 ? 0.8 : 4) xs.push(x);
    return this.sheet(xs, 41, H / 40, c * H, 1.1);
  }
  sheet(xs, rows, step, y0, back) {
    const r = this.route, W = xs.length, b = new Builder(rows * W + 9000, rows * W * 6 + 40000), Z = new Float32Array((rows + 2) * (W + 2));
    const X = (i) => (i < 0 ? 2 * xs[0] - xs[1] : i >= W ? 2 * xs[W - 1] - xs[W - 2] : xs[i]);
    for (let j = -1; j <= rows; j++) for (let i = -1; i <= W; i++) Z[(j + 1) * (W + 2) + i + 1] = wallZ(r, X(i), y0 + j * step) - back;
    for (let j = 0; j < rows; j++) for (let i = 0; i < W; i++) {
      const k = (j + 1) * (W + 2) + i + 1, z = Z[k], zl = Z[k - 1], zr = Z[k + 1], zd = Z[k - W - 2], zu = Z[k + W + 2];
      const n = norm([-(zr - zl) / (X(i + 1) - X(i - 1)), -(zu - zd) / (2 * step), 1]);
      const lap = (zl + zr + zd + zu) / 4 - z;
      b.vert([xs[i], j * step, z], n, [1, 1, 1], 0, clamp(1 - lap * (back ? 0.4 : 5), 0.35, 1.12), 0);
    }
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i, q = a + W; b.tri(a, a + 1, q); b.tri(a + 1, q + 1, q); }
    return b;
  }
}

const pw = (x, e) => Math.sign(x) * Math.pow(Math.abs(x), e);
const BODY = 0.64, SPOKES = 30, RINGS = 15;

/** Holds are part of the rock: a body that swells out of the wall, and a skirt that melts back into it and carries the
 *  contact shadow and chalk smudges. Each kind keeps its own silhouette, so you can read it before you grab it. */
function holdMesh(b, h, r, y0, step) {
  const N = h.n, U0 = flat([0, 1, 0], N), R0 = cross(U0, N), a = h.rot || 0, ca = Math.cos(a), sa = Math.sin(a), s = h.size, T = TYPES[h.type].tint;
  const R = add(mul(R0, ca), mul(U0, sa)), U = add(mul(R0, -sa), mul(U0, ca));
  const wallAo = (x, y) => clamp(1 - 5 * ((wallZ(r, x - step, y) + wallZ(r, x + step, y) + wallZ(r, x, y - step) + wallZ(r, x, y + step)) / 4 - wallZ(r, x, y)), 0.35, 1.12);
  /** pocket: [dx, dy, depth] hollows out the side you pull on; slope thins the body towards that side. */
  const lump = (rx, ry, rz, { e = 0.8, e2 = 0.8, cx = 0, cy = 0, bend = 0, topFlat = 1, botFlat = 1, rough = 0.12, pocket = null, slope = 0, skirt = 0.10, contact = 0.62, chalk = () => 0, tint = T } = {}) => {
    const P = [], A = [], base = b.n, M = SPOKES, K = RINGS, W = M + 1, hole = (c, sn, q) => (pocket ? clamp((c * pocket[0] + sn * pocket[1]) * 1.5 - 0.25) * ss(0.50, 0.86, q) : 0);
    for (let k = 0; k <= K; k++) for (let m = 0; m <= M; m++) {
      const v = k / K, u = (m / M) * TAU, cu = Math.cos(u), su = Math.sin(u), q = Math.min(v / BODY, 1), t = clamp((v - BODY) / (1 - BODY)), an = q * Math.PI / 2;
      const c = pw(cu, e), sn = pw(su, e), rag = 1 + rough * (1.7 * noise2(cu * 1.7 + h.id * 3.1, su * 1.7 + 4) + 0.9 * noise2(cu * 5 + h.id, su * 5)), ra = Math.pow(Math.sin(an), e2) * rag;
      let x = rx * ra * c, y = ry * ra * sn * (sn > 0 ? topFlat : botFlat), z = rz * Math.pow(Math.max(Math.cos(an), 0), e2 * 0.8);
      z *= 1 + rough * (2.0 * noise2(x * 11 + h.id, y * 11) + 1.1 * noise2(x * 27, y * 27 + h.id)); z *= 1 - slope * clamp(y / ry);
      const f = hole(cu, su, q) * (1 - ss(0, 0.75, t)); if (f) { x -= pocket[0] * pocket[2] * f; y -= pocket[1] * pocket[2] * f; }
      x += bend * Math.pow(y / ry, 2) * ry + cu * t * skirt; y += su * t * skirt;
      const g = mad(mad(h.p, R, (cx + x) * s), U, (cy + y) * s); g[2] = wallZ(r, g[0], g[1]);
      P.push(mad(g, N, z * s + (t > 0 ? mix(0.010, -0.016, t * t) : 0.010))); if (k === K) A.push(wallAo(g[0], g[1]));
    }
    const at = (k, m) => P[clamp(k, 0, K) * W + ((m + M) % M)];
    for (let k = 0; k <= K; k++) for (let m = 0; m <= M; m++) {
      const v = k / K, u = (m / M) * TAU, cu = Math.cos(u), su = Math.sin(u), q = Math.min(v / BODY, 1), t = clamp((v - BODY) / (1 - BODY)), p = P[k * W + m];
      let n = norm(cross(sub(at(k + 1, m), at(Math.max(k - 1, 0), m)), sub(at(Math.max(k, 1), m + 1), at(Math.max(k, 1), m - 1)))); if (t > 0) n = norm(add(mul(n, 1 - t), mul(N, t + 0.05)));
      // Baked occlusion: dark where the body meets the wall, darkest underneath and inside the pocket.
      const f = hole(cu, su, q) * (1 - ss(0, 0.6, t)), under = clamp(0.35 - su * 0.75), dk = (1 - contact * Math.pow(q, 5) * (0.15 + 0.85 * under) * (1 - ss(0, 1, t))) * (1 - (pocket && pocket[1] ? 0.80 : 0.55) * f), hold = 1 - ss(0, 0.8, t);
      const ch = t > 0 ? clamp(chalk(cu, su, 1)) * 0.6 * (1 - ss(0, 0.7, t)) : clamp(chalk(cu, su, q));
      b.vert([p[0], p[1] - y0, p[2]], n, mul(lerp3([1, 1, 1], tint, hold), dk), ch * (1 - f * 0.7), mix(A[m], 0.82, 1 - t) * mix(1, 0.8, f), hold);
    }
    for (let k = 0; k < K; k++) for (let m = 0; m < M; m++) { const i = base + k * W + m, q = i + W; b.tri(i, q, i + 1); b.tri(i + 1, q, q + 1); }
  };
  const up = (x, y, q) => clamp(y * 1.5 + 0.15) * ss(0.15, 0.6, q) + (1 - q) * 0.25;
  switch (h.type) {
    case 'jug':
      if (h.lip) { lump(0.40, 0.085, 0.14, { e: 0.6, e2: 0.5, topFlat: 0.8, rough: 0.16, pocket: [0, 1, 0.035], chalk: up }); break; }
      lump(0.165, 0.092, 0.140, { e: 0.80, e2: 0.62, rough: 0.12, pocket: [0, 1, 0.075], chalk: up }); break;
    case 'crimp': lump(0.155, 0.027, 0.060, { e: 0.55, e2: 0.42, rough: 0.20, skirt: 0.085, contact: 0.80, chalk: (x, y, q) => clamp(y * 1.6 + 0.25) * 0.72 }); break;
    case 'sloper': lump(0.24, 0.175, 0.125, { e: 1, e2: 0.95, rough: 0.13, skirt: 0.12, contact: 0.5, chalk: (x, y, q) => clamp(y + 0.45) * (1 - q * 0.6) * 0.50 }); break;
    case 'pinch': lump(0.052, 0.165, 0.130, { e: 0.75, e2: 0.55, rough: 0.16, chalk: (x, y, q) => Math.abs(x) * q * 0.95 }); break;
    case 'sidepull': { const k = h.side; lump(0.066, 0.200, 0.125, { e: 0.8, e2: 0.55, bend: -k * 0.30, rough: 0.14, pocket: [-k, 0, 0.045], contact: 0.7, chalk: (x, y, q) => clamp(-x * k * 1.3) * ss(0.2, 0.6, q) + 0.10 }); break; }
    case 'crack': lump(0.040, 0.14, 0.055, { e: 0.8, e2: 0.6, cx: h.side * 0.085, rough: 0.22, skirt: 0.06, chalk: (x) => clamp(-x * h.side * 1.2 + 0.1) * 0.8 }); break;
    case 'undercling': lump(0.19, 0.115, 0.150, { e: 0.75, e2: 0.55, slope: 0.70, rough: 0.14, pocket: [0, -1, 0.070], contact: 0.85, chalk: (x, y, q) => clamp(-y * 1.4) * ss(0.2, 0.6, q) + 0.08 }); break;
    case 'dyno': lump(0.24, 0.130, 0.195, { e: 0.78, e2: 0.58, rough: 0.13, pocket: [0, 1, 0.095], contact: 0.75, chalk: (x, y, q) => up(x, y, q) * 1.1 }); break;
  }
}
/** A real splitter: a black slot between two raised, broken lips that links the crack holds. */
function crackMesh(b, line, r, oy) {
  const y0 = line[0].y - 0.5, y1 = line.at(-1).y + 0.55, n = Math.ceil((y1 - y0) / 0.07), side = line[0].side;
  const cx = (y) => { const k = line.findIndex((h) => h.y > y), a = line[Math.max((k < 0 ? line.length : k) - 1, 0)], c = line[k < 0 ? line.length - 1 : k], t = c === a ? 0 : (y - a.y) / (c.y - a.y); return mix(a.x, c.x, t) + 0.03 * noise2(y * 3, 5) ; };
  const hi = 0.070, lo = 0.030, prof = [[-0.20, -0.016, 1, 0, 0], [-0.10, side < 0 ? hi * 0.8 : lo * 0.8, 1, 0.10, 0.3], [-0.045, side < 0 ? hi : lo, 0.95, 0.42, 0.6], [-0.034, 0.014, 0.05, 0, 1], [0.034, 0.014, 0.05, 0, 1], [0.045, side > 0 ? hi : lo, 0.95, 0.42, 0.6], [0.10, side > 0 ? hi * 0.8 : lo * 0.8, 1, 0.10, 0.3], [0.20, -0.016, 1, 0, 0]];
  const base = b.n, W = prof.length;
  for (let j = 0; j <= n; j++) {
    const y = mix(y0, y1, j / n), x = cx(y), w = Math.min(1, 6 * Math.min(j / n, 1 - j / n)), j2 = 1 + 0.5 * noise2(y * 5, 3);
    prof.forEach(([px, pz, ao, ch, hold], i) => {
      const X = x + px * (0.35 + 0.65 * w) * j2, dark = ao < 0.1, nx = i < 3 ? (i === 2 ? 0.8 : -0.5) : i > 4 ? (i === 5 ? -0.8 : 0.5) : 0;
      b.vert([X, y + oy, wallZ(r, X, y) + pz * w], norm([nx, 0, 1]), dark ? [0.05, 0.045, 0.04] : [1, 1, 1], ch * w * clamp(0.5 + 1.4 * noise2(y * 3, 9)), ao, hold);
    });
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < W - 1; i++) { const a = base + j * W + i, q = a + W; b.tri(a, a + 1, q); b.tri(a + 1, q + 1, q); }
}
