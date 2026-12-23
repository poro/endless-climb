// Static things around the crag: pines and crash pads at Fontainebleau, boats and the Es Pontas arch off Mallorca.
import { Builder } from './builder.js';
import { rng, norm, mix, add, mul, mad, cross, flat, noise2, TAU } from './math.js';

function tree(b, x, z, h, R, kind) {
  const lean = (R() - 0.5) * 0.12, at = (t) => [x + lean * h * t + 0.25 * Math.sin(t * 5 + x), h * t - 0.3, z + 0.2 * Math.sin(t * 4 + z)], r = h * 0.0165 + 0.05;
  const bark = kind === 'pine' ? (t) => (t > 0.45 ? [0.42, 0.19, 0.075] : [0.17, 0.10, 0.065]) : (t, a) => (Math.sin(t * 90 + Math.sin(a * 3) * 2) > 0.82 ? [0.08, 0.075, 0.07] : [0.56, 0.54, 0.48]);
  b.special = 0; b.tube([0, 0.2, 0.42, 0.65, 0.92].map(at), [1.35, 1, 0.85, 0.65, 0.25].map((k) => k * r), bark, { seg: 9, sub: 3, cap: false, gloss: 0.03 });
  const n = kind === 'pine' ? 9 : 11;
  for (let i = 0; i < n; i++) {
    const t = kind === 'pine' ? mix(0.62, 1.0, i / n) : mix(0.34, 1.0, i / n), a = R() * TAU, d = h * (kind === 'pine' ? 0.17 : 0.15) * (1.15 - t * 0.7) * (0.5 + R()), c = at(t), e = add(c, [Math.cos(a) * d, h * 0.03, Math.sin(a) * d]);
    b.special = 0; b.tube([add(c, [0, -0.5, 0]), e], [r * 0.3, r * 0.12], bark(0.7, 0), { seg: 5, sub: 1, cap: false });
    b.special = -1; const g = kind === 'pine' ? [0.075, 0.125, 0.045] : [0.20, 0.25, 0.055], q = 0.75 + 0.5 * R(), s = h * (kind === 'pine' ? 0.105 : 0.12) * (0.7 + 0.6 * R());
    for (const k of [1, 0.72]) b.ball(e, s * k, mul(g, q), 0.02, [1.25, kind === 'pine' ? 0.55 : 0.85, 1.25], 14);
  }
  b.special = 0;
}
export function forest() {
  const b = new Builder(90000, 420000), R = rng(5, 77);
  for (let i = 0; i < 46; i++) {
    const a = mix(-2.95, -0.75, R()), d = mix(13, 62, Math.pow(R(), 0.8)), x = Math.cos(a) * d - 4, z = Math.sin(a) * d * 0.9 + 2;
    if (x > -8 && z > -13) continue;
    tree(b, x, z, mix(13, 23, R()), R, R() < 0.62 ? 'pine' : 'birch');
  }
  for (let i = 0; i < 9; i++) tree(b, -mix(9, 24, R()), mix(-4, 12, R()), mix(14, 22, R()), R, i % 2 ? 'pine' : 'birch');
  // Bracken near the boulder.
  b.special = -1; for (let i = 0; i < 70; i++) { const x = -mix(5, 26, R()), z = mix(-20, 9, R()), s = mix(0.3, 0.75, R()); b.ball([x, s * 0.35, z], s, mul([0.13, 0.19, 0.045], 0.7 + 0.6 * R()), 0.02, [1.4, 0.7, 1.3], 10); } b.special = 0;
  return b;
}
/** Crash pads: bright, slightly bent slabs with straps. */
export function pads() {
  const b = new Builder(3000, 12000), C = [[0.05, 0.22, 0.45], [0.80, 0.20, 0.03], [0.06, 0.32, 0.20], [0.85, 0.55, 0.05]];
  [[-0.75, 1.15, 0.12, 0], [0.70, 1.05, -0.15, 1], [0.0, 2.35, 0.35, 2], [1.75, 2.1, -0.5, 3], [-1.95, 1.9, 0.6, 1], [-4.1, 0.6, 0.35, 0], [-5.3, -0.9, -0.3, 3], [-4.6, -2.6, 0.9, 1], [-6.4, 0.9, 0.15, 2]].forEach(([x, z, a, c], i) => {
    const X = [Math.cos(a), 0, Math.sin(a)], Z = [-Math.sin(a), 0, Math.cos(a)], y = 0.10 + (i % 5) * 0.012;
    b.box([x, y, z], [0.68, 0.075, 0.50], C[c], 0.12, X, [0, 1, 0], Z); b.box([x, y + 0.077, z], [0.62, 0.004, 0.44], mul(C[c], 1.35), 0.08, X, [0, 1, 0], Z);
    b.box(mad([x, y + 0.083, z], X, 0.02), [0.018, 0.004, 0.50], [0.03, 0.03, 0.035], 0.2, X, [0, 1, 0], Z); b.box(mad([x, y, z], Z, 0.505), [0.12, 0.03, 0.012], [0.85, 0.85, 0.82], 0.2, X, [0, 1, 0], Z);
  });
  return b;
}
export function boat(sail = true) {
  const b = new Builder(3000, 12000), L = sail ? 5.4 : 4.2, hull = (t, a) => (Math.sin(a) > 0.2 ? [0.55, 0.36, 0.18] : [0.93, 0.94, 0.94]);
  b.tube([[-L, 0.75, 0], [-L * 0.55, 0.5, 0], [0, 0.42, 0], [L * 0.6, 0.55, 0], [L, 1.0, 0]], [0.75, 1.25, 1.45, 1.0, 0.12], hull, { side: [0, 0, 1], flat: 0.62, seg: 16, sub: 4, gloss: 0.4 });
  b.box([-0.8, 1.45, 0], [1.6, 0.42, 0.75], [0.92, 0.93, 0.93], 0.5, [1, 0, 0], [0, 1, 0], [0, 0, 1], 0.8); b.box([-0.8, 1.5, 0], [1.42, 0.16, 0.78], [0.03, 0.06, 0.10], 0.8);
  if (sail) {
    b.tube([[0.5, 1, 0], [0.5, 14.5, 0]], [0.09, 0.05], [0.8, 0.8, 0.8], { seg: 6, sub: 1, gloss: 0.5 });
    const cloth = (p, q, r, belly) => { const N = 8, base = b.n; for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const u = i / N, v = j / N * (1 - u), w = 1 - u - v, P = add(add(mul(p, w), mul(q, u)), mul(r, v)); P[2] += belly * 27 * u * v * w + belly * 2 * w * v; b.vert(P, norm([0.1, 0.1, 1]), [0.95, 0.94, 0.90], 0.05); } for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = base + i * (N + 1) + j, c = a + N + 1; b.tri(a, c, a + 1); b.tri(a + 1, c, c + 1); } };
    cloth([0.3, 2.2, 0], [0.4, 14.2, 0], [-5, 2.3, 0.2], 0.5); cloth([0.8, 1.7, 0], [0.6, 12.6, 0], [L, 1.4, 0], 0.4);
  }
  return b;
}
/** Es Pontas: a free-standing arch, noisy enough to read as eroded limestone. Rock vertex format. */
export function arch() {
  const b = new Builder(16000, 90000), N = 90, M = 40, P = (t) => { const a = Math.PI * (1.03 - 1.06 * t); const x = Math.cos(a) * 15.5 * (1 + 0.10 * Math.sin(a * 3)); return [x * 0.5, Math.max(-4, 17.0 * Math.pow(Math.max(Math.sin(a), 0), 0.62) - (Math.sin(a) < 0.05 ? 4 : 0)) - 1.5, x * -0.87]; };
  const V = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, c = P(t), d = norm(add(P(Math.min(t + 0.01, 1)), mul(P(Math.max(t - 0.01, 0)), -1))), X = [0.87, 0, 0.5], Y = norm(cross(d, X)), r = 4.6 + 3.2 * Math.pow(Math.abs(t - 0.5) * 2, 2) + 0.8 * Math.sin(t * 9);
    for (let j = 0; j <= M; j++) { const a = (j % M) / M * TAU, k = r * (1 + 0.34 * noise2(Math.cos(a) * 1.4 + t * 5, Math.sin(a) * 1.4 + t * 3, 31) + 0.22 * noise2(Math.cos(a) * 3.5 + t * 17, Math.sin(a) * 3.5, 32) + 0.05 * Math.sin((c[1] + Math.sin(a) * r) * 2.1)); V.push(add(c, add(mul(X, Math.cos(a) * k * 0.85), mul(Y, Math.sin(a) * k * (Math.sin(a) * Y[1] > 0 ? 0.85 : 0.72))))); }
  }
  const W = M + 1, at = (i, j) => V[Math.min(Math.max(i, 0), N) * W + ((j + M) % M)];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { const n = cross(add(at(i + 1, j), mul(at(i - 1, j), -1)), add(at(i, j + 1), mul(at(i, j - 1), -1))); b.vert(at(i, j), norm(mul(n, -1)), [1, 1, 1], 0, 1, 0); }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * W + j, c = a + W; b.tri(a, c, a + 1); b.tri(a + 1, c, c + 1); }
  return b;
}
