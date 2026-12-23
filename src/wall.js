// Endless wall: holds are generated pitch by pitch, rock meshes chunk by chunk. Same seed, same wall.
import { SEC, wallZ, wallN, pathX, areteX } from './routes.js';
import { rng, clamp, mix, cross, flat, mad, add, sub, mul, norm, noise2, TAU } from './math.js';
import { Builder } from './builder.js';

/** Pump per second, colour of its ring, label and what it is good for. */
export const TYPES = {
  jug:        { pump: -0.055, col: [0.42, 0.95, 0.50], label: 'Jug', tint: [0.62, 1.00, 0.55] },
  crimp:      { pump: 0.046, col: [1.0, 0.82, 0.25], label: 'Crimp', tint: [1.35, 1.05, 0.40] },
  sloper:     { pump: 0.058, col: [0.74, 0.52, 1.0], label: 'Sloper', tint: [0.80, 0.62, 1.30] },
  pinch:      { pump: 0.036, col: [1.0, 0.46, 0.70], label: 'Pinch', tint: [1.25, 0.58, 0.85] },
  sidepull:   { pump: 0.040, col: [0.30, 0.74, 1.0], label: 'Sidepull / Gaston', tint: [0.42, 0.78, 1.45] },
  crack:      { pump: 0.020, col: [0.20, 0.92, 0.80], label: 'Crack / Layback', tint: [0.50, 1.02, 1.05] },
  undercling: { pump: 0.040, col: [1.0, 0.95, 0.84], label: 'Undercling', tint: [1.25, 1.20, 1.15] },
  dyno:       { pump: -0.030, col: [1.0, 0.40, 0.12], label: 'Dyno target', tint: [1.60, 0.58, 0.25] },
};
export const REACH_X = 1.10, REACH_Y = 1.16, DYNO = 2.75, CHUNK = 8;

export class Wall {
  constructor(route, seed = 7) { this.route = route; this.seed = seed; this.holds = []; this.path = []; this.draws = []; this.cracks = []; this.nextSec = 0; this.uid = 0; this.ensure(SEC); }
  ensure(y) { while (this.nextSec * SEC < y + 26) this.sector(this.nextSec++); }

  put(x, y, type, o = {}) {
    const r = this.route, z = wallZ(r, x, y), h = { id: this.uid++, x, y, type, p: [x, y, z], n: wallN(r, x, y), side: 1, size: 1, path: -1, ...o };
    if (h.path === true) { h.path = this.path.length; this.path.push(h); }
    this.holds.push(h);
    return h;
  }

  sector(s) {
    const r = this.route, R = rng(this.seed * 131 + r.index, s + 1), base = s * SEC, top = base + SEC - 0.30, bag = r.bag.map((k) => [R(), k]).sort((a, b) => a[0] - b[0]).map((a) => a[1]);
    let side = R() < 0.5 ? -1 : 1, y;
    const next = (dy, type, spread = 0.25, o = {}) => { y += dy; side = -side; const h = this.put(pathX(y) + side * spread + (R() - 0.5) * 0.16, y, type, { side, path: true, size: mix(0.88, 1.15, R()), rot: (R() - 0.5) * 0.35, ...o }); return h; };
    const soft = () => { const k = R(), hard = clamp(0.25 + s * 0.05, 0, 0.6); return k < 0.40 - hard * 0.3 ? 'jug' : k < 0.62 ? 'crimp' : k < 0.80 ? 'pinch' : 'sloper'; };
    const extra = (h) => { if (R() < 0.8) { const sd = R() < 0.55 ? -h.side : h.side, x = h.x + sd * mix(0.48, 0.72, R()), yy = h.y + (R() - 0.5) * 0.28; if (x > areteX(yy) + 0.5 && x < 3.4) this.put(x, yy, soft(), { side: sd, size: 0.85 + R() * 0.2, rot: (R() - 0.5) * 0.5 }); } };
    if (s === 0) { y = 1.62; side = 1; next(0, 'jug', 0.22); next(0.06, 'jug', 0.22); } else { y = base - 0.30; }
    let guard = 0;
    while (top - y > 2.2 && guard++ < 20) {
      const kind = bag[(guard - 1) % bag.length], room = top - y;
      if (kind === 'ladder') for (let i = 0; i < 4 && top - y > 1.5; i++) extra(next(mix(0.50, 0.70, R()), soft()));
      else if (kind === 'crack' && room > 3.4) {
        next(0.6, 'jug');
        const x0 = pathX(y) + (R() - 0.5) * 0.3, sd = R() < 0.5 ? -1 : 1, line = [];
        for (let i = 0; i < 5; i++) { y += mix(0.44, 0.52, R()); line.push(this.put(x0 + 0.10 * Math.sin(y * 1.3), y, 'crack', { side: sd, path: true })); }
        this.cracks.push(line);
      } else if (kind === 'gaston' && room > 3) {
        for (let i = 0; i < 3; i++) next(mix(0.52, 0.64, R()), 'sidepull', 0.30);
        extra(next(0.6, 'jug'));
      } else if (kind === 'dyno' && room > 4.2) {
        next(0.56, 'crimp'); next(0.34, 'jug', 0.2);
        const gap = mix(1.72, r.id === 'patagonia' ? 2.45 : 2.15, R());
        y += gap; side = -side;
        this.put(pathX(y) + side * mix(0.05, 0.5, R()), y, 'dyno', { side, path: true, size: 1.1 });
      } else if (kind === 'heel' && room > 2.8) {
        next(0.6, 'pinch'); next(0.5, 'undercling', 0.16); extra(next(0.72, 'jug', 0.30, { size: 1.25 }));
      } else if (room > 2.2) extra(next(0.6, soft()));
    }
    const n = Math.max(1, Math.ceil((top - y) / 0.74)), dy = (top - y) / n;
    for (let i = 0; i < n - 1; i++) extra(next(dy, i % 2 ? 'crimp' : 'jug'));
    y = top; side = -side;
    this.put(pathX(y) + side * 0.12, y, 'jug', { lip: true, side, path: true, size: 1.7, sector: s });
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
    for (const h of this.holds) if (h.y >= y0 && h.y < y0 + CHUNK) holdMesh(b, h, [0, -y0, 0]);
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

/** Parametric surface with numeric normals. f(u, v) -> point; c(u, v, p) -> [tint, chalk, ao]. */
function surf(b, f, c, M = 18, K = 9) {
  const base = b.n, P = [];
  for (let k = 0; k <= K; k++) for (let m = 0; m <= M; m++) P.push(f((m / M) * TAU, k / K));
  const at = (k, m) => P[clamp(k, 0, K) * (M + 1) + ((m + M) % M)];
  for (let k = 0; k <= K; k++) for (let m = 0; m <= M; m++) {
    let n = cross(sub(at(k + 1, m), at(Math.max(k - 1, 0), m)), sub(at(Math.max(k, 1), m + 1), at(Math.max(k, 1), m - 1)));
    const p = P[k * (M + 1) + m], q = c((m / M) * TAU, k / K);
    b.vert(p, norm(n), q[0], q[1], q[2], 1);
  }
  for (let k = 0; k < K; k++) for (let m = 0; m < M; m++) { const a = base + k * (M + 1) + m, q = a + M + 1; b.tri(a, q, a + 1); b.tri(a + 1, q, q + 1); }
}
const pw = (x, e) => Math.sign(x) * Math.pow(Math.abs(x), e);

/** Each kind of hold has its own silhouette, so you can read it before you grab it. */
function holdMesh(b, h, off) {
  const N = h.n, U0 = flat([0, 1, 0], N), R0 = cross(U0, N), a = h.rot || 0, ca = Math.cos(a), sa = Math.sin(a), s = h.size;
  const R = add(mul(R0, ca), mul(U0, sa)), U = add(mul(R0, -sa), mul(U0, ca)), o = add(h.p, off), T = TYPES[h.type].tint;
  const lump = (rx, ry, rz, { e = 0.8, e2 = 0.8, cx = 0, cy = 0, bend = 0, topFlat = 1, botFlat = 1, sink = 0.03, rough = 0.10, scoop = 0, chalk = () => 0.4, tint = T, ao = 1 } = {}) =>
    surf(b, (u, v) => {
      const q = v * Math.PI / 2, c = pw(Math.cos(u), e), sn = pw(Math.sin(u), e), ra = Math.pow(Math.sin(q), e2) * (1 + rough * 2 * noise2(Math.cos(u) * 1.7 + h.id * 3.1, Math.sin(u) * 1.7 + v * 2)), hh = Math.pow(Math.cos(q), e2 * 0.8);
      let x = rx * ra * c, y = ry * ra * sn * (sn > 0 ? topFlat : botFlat), z = rz * hh * (1 + rough * 1.6 * noise2(x * 14 + h.id, y * 14));
      if (scoop) z += scoop * clamp(sn * ra) * (1 - v) * rz;
      x += bend * Math.pow(y / ry, 2) * ry;
      return mad(mad(mad(o, R, (cx + x) * s), U, (cy + y) * s), N, z * s - sink);
    }, (u, v) => [tint, clamp(chalk(Math.cos(u), Math.sin(u), v)), ao * mix(1, 0.42, Math.pow(v, 3))]);
  const up = (x, y, v) => clamp(y * 1.4 + 0.1) * (1 - v * 0.4);
  switch (h.type) {
    case 'jug':
      if (h.lip) { lump(0.34, 0.075, 0.13, { e: 0.45, e2: 0.45, topFlat: 0.7, rough: 0.12, chalk: up }); lump(0.20, 0.06, 0.09, { e: 0.5, e2: 0.5, cx: 0.36, cy: -0.02, chalk: up }); break; }
      lump(0.165, 0.10, 0.135, { e: 0.6, e2: 0.5, topFlat: 0.5, scoop: 0.25, chalk: up });
      lump(0.12, 0.016, 0.115, { e: 0.6, e2: 0.4, cy: 0.056, tint: [0.10, 0.09, 0.08], rough: 0, chalk: () => 0.25, ao: 0.5 }); break;
    case 'crimp': lump(0.15, 0.030, 0.062, { e: 0.4, e2: 0.35, rough: 0.16, chalk: (x, y, v) => 0.95 - v * 0.5 }); lump(0.08, 0.02, 0.035, { e: 0.4, e2: 0.4, cx: -0.10, cy: -0.05, chalk: () => 0.2 }); break;
    case 'sloper': lump(0.25, 0.185, 0.115, { e: 0.92, e2: 0.7, rough: 0.12, sink: 0.05, chalk: (x, y, v) => (1 - v) * 0.62 * clamp(y + 0.7) }); break;
    case 'pinch': lump(0.050, 0.165, 0.130, { e: 0.55, e2: 0.45, rough: 0.12, chalk: (x, y, v) => Math.abs(x) * 0.9 }); break;
    case 'sidepull': { const k = h.side; lump(0.062, 0.205, 0.120, { e: 0.7, e2: 0.5, bend: -k * 0.32, rough: 0.12, chalk: (x) => clamp(-x * k * 1.2 + 0.1) }); lump(0.02, 0.15, 0.05, { e: 0.6, e2: 0.4, cx: -k * 0.075, tint: [0.09, 0.08, 0.075], rough: 0, chalk: () => 0.35, ao: 0.4 }); break; }
    case 'crack': for (const k of [-1, 1]) lump(0.045, 0.20, k === h.side ? 0.100 : 0.055, { e: 0.6, e2: 0.5, cx: k * 0.075, rough: 0.2, chalk: (x) => clamp(-x * k * 1.3) }); break;
    case 'undercling': lump(0.19, 0.12, 0.150, { e: 0.6, e2: 0.5, botFlat: 0.35, rough: 0.12, chalk: (x, y, v) => clamp(-y * 1.5) }); lump(0.13, 0.016, 0.10, { e: 0.6, e2: 0.4, cy: -0.055, tint: [0.08, 0.07, 0.065], rough: 0, chalk: () => 0.3, ao: 0.4 }); break;
    case 'dyno': lump(0.25, 0.135, 0.200, { e: 0.6, e2: 0.5, topFlat: 0.6, scoop: 0.22, rough: 0.10, chalk: (x, y, v) => up(x, y, v) * 1.2 }); lump(0.17, 0.02, 0.17, { e: 0.6, e2: 0.4, cy: 0.088, tint: [0.10, 0.09, 0.08], rough: 0, chalk: () => 0.4, ao: 0.5 }); break;
  }
}
/** A real splitter: a black slot between two raised, broken lips that links the crack holds. */
function crackMesh(b, line, r, oy) {
  const y0 = line[0].y - 0.5, y1 = line.at(-1).y + 0.55, n = Math.ceil((y1 - y0) / 0.07), side = line[0].side;
  const cx = (y) => { const k = line.findIndex((h) => h.y > y), a = line[Math.max((k < 0 ? line.length : k) - 1, 0)], c = line[k < 0 ? line.length - 1 : k], t = c === a ? 0 : (y - a.y) / (c.y - a.y); return mix(a.x, c.x, t) + 0.03 * noise2(y * 3, 5) ; };
  const prof = [[-0.17, -0.02, 1, 0], [-0.075, side < 0 ? 0.075 : 0.03, 1, 0.35], [-0.036, side < 0 ? 0.06 : 0.02, 0.5, 0.5], [-0.030, 0.012, 0.05, 0], [0.030, 0.012, 0.05, 0], [0.036, side > 0 ? 0.06 : 0.02, 0.5, 0.5], [0.075, side > 0 ? 0.075 : 0.03, 1, 0.35], [0.17, -0.02, 1, 0]];
  const base = b.n, W = prof.length;
  for (let j = 0; j <= n; j++) {
    const y = mix(y0, y1, j / n), x = cx(y), w = Math.min(1, 6 * Math.min(j / n, 1 - j / n)), j2 = 1 + 0.5 * noise2(y * 5, 3);
    prof.forEach(([px, pz, ao, ch], i) => {
      const X = x + px * (0.35 + 0.65 * w) * j2, dark = ao < 0.1, nx = i < 3 ? (i === 2 ? 0.8 : -0.5) : i > 4 ? (i === 5 ? -0.8 : 0.5) : 0;
      b.vert([X, y + oy, wallZ(r, X, y) + pz * w], norm([nx, 0, 1]), dark ? [0.05, 0.045, 0.04] : [0.94, 0.98, 0.96], ch * w * clamp(0.6 + noise2(y * 4, 9)), ao, 1);
    });
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < W - 1; i++) { const a = base + j * W + i, q = a + W; b.tri(a, a + 1, q); b.tri(a + 1, q + 1, q); }
}
