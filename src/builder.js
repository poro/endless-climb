// Mesh builder shared by the Endless series. Vertex: position, normal, colour + gloss, extra (u, v, snow, special).
import { add, sub, mul, mad, cross, norm, len, clamp, flat, TAU } from './math.js';

export class Builder {
  constructor(maxV = 4000, maxI = maxV * 5) {
    this.pos = new Float32Array(maxV * 3);
    this.nor = new Float32Array(maxV * 3);
    this.col = new Float32Array(maxV * 4);
    this.ext = new Float32Array(maxV * 4);
    this.idx = new Uint32Array(maxI);
    this.clear();
  }
  clear() { this.n = 0; this.k = 0; this.snow = 0; this.special = 0; this.o = [0, 0, 0]; return this; }
  grow() {
    for (const k of ['pos', 'nor', 'col', 'ext']) { const a = new Float32Array(this[k].length * 2); a.set(this[k]); this[k] = a; }
  }
  vert(p, n, c, g = 0.1, u = 0, v = 0) {
    const i = this.n++, o = this.o;
    if (i * 3 + 3 > this.pos.length) this.grow();
    this.pos[i * 3] = p[0] + o[0]; this.pos[i * 3 + 1] = p[1] + o[1]; this.pos[i * 3 + 2] = p[2] + o[2];
    this.nor[i * 3] = n[0]; this.nor[i * 3 + 1] = n[1]; this.nor[i * 3 + 2] = n[2];
    this.col[i * 4] = c[0]; this.col[i * 4 + 1] = c[1]; this.col[i * 4 + 2] = c[2]; this.col[i * 4 + 3] = g;
    this.ext[i * 4] = u; this.ext[i * 4 + 1] = v; this.ext[i * 4 + 2] = this.snow; this.ext[i * 4 + 3] = this.special;
    return i;
  }
  tri(a, b, c) {
    if (this.k + 3 > this.idx.length) { const t = new Uint32Array(this.idx.length * 2); t.set(this.idx); this.idx = t; }
    this.idx[this.k++] = a; this.idx[this.k++] = b; this.idx[this.k++] = c;
  }
  quad(a, b, c, d, col, g = 0.1, n = norm(cross(sub(b, a), sub(d, a)))) {
    const i = this.vert(a, n, col, g, 0, 0);
    this.vert(b, n, col, g, 1, 0); this.vert(c, n, col, g, 1, 1); this.vert(d, n, col, g, 0, 1);
    this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
  }
  /** Oriented box: centre, half extents along the frame x, y, z. */
  box(c, h, col, g = 0.1, X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], taper = 1) {
    const p = (x, y, z) => { const t = y > 0 ? taper : 1; return mad(mad(mad(c, X, x * h[0] * t), Y, y * h[1]), Z, z * h[2] * t); };
    const f = (a, b, d, e) => this.quad(p(...a), p(...b), p(...d), p(...e), col, g);
    f([-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]);
    f([-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]);
    f([-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]);
    f([1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]);
    f([1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]);
    f([-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]);
  }
  /** Sweep an elliptical tube through pts with Catmull-Rom joints. flat: depth/width ratio. */
  tube(pts, r, color, { flat: fl = 1, side = null, sub: div = 4, gloss = 0.15, seg = 12, cap = true } = {}) {
    const n = pts.length, base = this.n, rings = [];
    const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    const at = (arr, i) => arr[clamp(i, 0, n - 1)];
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < div + (i === n - 2 ? 1 : 0); k++) {
        const t = k / div, q0 = at(pts, i - 1), q1 = at(pts, i), q2 = at(pts, i + 1), q3 = at(pts, i + 2);
        rings.push({
          p: [cr(q0[0], q1[0], q2[0], q3[0], t), cr(q0[1], q1[1], q2[1], q3[1], t), cr(q0[2], q1[2], q2[2], q3[2], t)],
          r: Math.max(cr(at(r, i - 1), at(r, i), at(r, i + 1), at(r, i + 2), t), 0.004), t: (i + t) / (n - 1),
        });
      }
    let list = rings;
    const dn = norm(sub(rings.at(-1).p, rings.at(-2).p));
    if (cap) {
      const end = (g, dir) => [0.97, 0.75, 0.42].map((h, i) => ({ p: mad(g.p, dir, g.r * h * 0.8), r: g.r * [0.25, 0.66, 0.91][i], t: g.t }));
      list = [...end(rings[0], norm(sub(rings[0].p, rings[1].p))), ...rings, ...end(rings.at(-1), dn).reverse()];
    }
    let ref = side || (Math.abs(dn[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
    for (let i = 0; i < list.length; i++) {
      const g = list[i], a = list[Math.max(i - 1, 0)], b = list[Math.min(i + 1, list.length - 1)];
      const t = norm(sub(b.p, a.p)), x = flat(ref, t), y = cross(t, x);
      if (!side) ref = x;
      const slope = clamp((a.r - b.r) / (len(sub(b.p, a.p)) || 1), -2.5, 2.5);
      for (let j = 0; j <= seg; j++) {
        const an = (j / seg) * TAU, c = Math.cos(an), s = Math.sin(an);
        const off = mad(mul(x, c * g.r), y, s * g.r * fl);
        this.vert(add(g.p, off), norm(mad(mad(mul(x, c), y, s / fl), t, slope)), typeof color === 'function' ? color(g.t, an) : color, gloss, j / seg, g.t);
      }
    }
    const W = seg + 1;
    for (let i = 0; i < list.length - 1; i++)
      for (let j = 0; j < seg; j++) {
        const a = base + i * W + j, b = a + W;
        this.tri(a, b, a + 1); this.tri(a + 1, b, b + 1);
      }
  }
  ball(c, r, col, g = 0.1, fl = [1, 1, 1], seg = 12) {
    const base = this.n, R = Math.max(5, seg >> 1);
    for (let i = 0; i <= R; i++)
      for (let j = 0; j <= seg; j++) {
        const a = (i / R) * Math.PI, b = (j / seg) * TAU, n = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
        this.vert([c[0] + n[0] * r * fl[0], c[1] + n[1] * r * fl[1], c[2] + n[2] * r * fl[2]], norm([n[0] / fl[0], n[1] / fl[1], n[2] / fl[2]]), typeof col === 'function' ? col(i / R, b) : col, g, j / seg, i / R);
      }
    for (let i = 0; i < R; i++) for (let j = 0; j < seg; j++) { const a = base + i * (seg + 1) + j, b = a + seg + 1; this.tri(a, b, a + 1); this.tri(a + 1, b, b + 1); }
  }
  /** Trimmed copies for a static upload. */
  attrs() { return [[3, this.pos.slice(0, this.n * 3)], [3, this.nor.slice(0, this.n * 3)], [4, this.col.slice(0, this.n * 4)], [4, this.ext.slice(0, this.n * 4)]]; }
  index() { return this.idx.slice(0, this.k); }
}
