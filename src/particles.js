// Chalk dust and spray, simulated on the CPU, drawn as soft billboards.
import { rand, clamp } from './math.js';
const MAX = 900;
export class Particles {
  constructor() { this.a = []; this.later = []; this.I = new Float32Array(MAX * 4); this.J = new Float32Array(MAX * 4); this.n = 0; }
  add(p, v, o) { if (this.a.length >= MAX) this.a.shift(); this.a.push({ p: [...p], v: [...v], t: 0, life: 1, size: 0.1, grow: 0.3, alpha: 0.5, g: 0, drag: 2, kind: 0, seed: Math.random(), ...o }); }
  /** Wisps: thin, see-through, carried off by the wind so the climber never disappears behind them. */
  chalk(p, power = 1, wind = 0.3) { const n = Math.round(5 + 4 * power), w = 0.35 + wind; for (let i = 0; i < n; i++) this.add([p[0] + rand(-0.05, 0.05), p[1] + rand(-0.04, 0.04), p[2]], [rand(-0.55, 0.55) * power - w, rand(-0.25, 0.55) * power, rand(-0.1, 0.5) * power], { life: rand(0.8, 2.0), size: rand(0.03, 0.07), grow: rand(0.14, 0.34) * (0.7 + power * 0.25), alpha: rand(0.07, 0.17), drag: 2.4, g: -0.05, push: -w * 1.6 }); }
  dust(p) { for (let i = 0; i < 3; i++) this.add(p, [rand(-0.25, 0.25), rand(-0.4, 0.1), rand(0.05, 0.4)], { life: rand(0.35, 0.8), size: 0.03, grow: 0.12, alpha: 0.14, drag: 3 }); }
  /** Crown, column and mist, then a second jet as the hole in the water closes. */
  splash(p) {
    const drop = (n, r0, out, up0, up1, sz, grow) => { for (let i = 0; i < n; i++) { const a = rand(0, 6.283), r = r0 * Math.sqrt(Math.random()), o = out * rand(0.7, 1.15); this.add([p[0] + Math.cos(a) * r, p[1] + 0.05, p[2] + Math.sin(a) * r], [Math.cos(a) * o, rand(up0, up1), Math.sin(a) * o], { life: rand(1.0, 2.3), size: sz * rand(0.4, 1.3), grow: grow * rand(0.4, 1.2), alpha: rand(0.65, 1), g: 9.8, drag: 0.30, kind: 1, floor: p[1] - 0.15 }); } };
    const mist = (n, up, sz, al) => { for (let i = 0; i < n; i++) { const a = rand(0, 6.283), o = rand(0.2, 2.4); this.add([p[0] + Math.cos(a) * 0.4, p[1] + 0.3, p[2] + Math.sin(a) * 0.4], [Math.cos(a) * o, rand(0.3, 1) * up, Math.sin(a) * o], { life: rand(1.0, 2.4), size: sz * rand(0.6, 1.2), grow: rand(0.4, 1.0), alpha: al * rand(0.6, 1.2), g: 4, drag: 1.1 }); } };
    drop(270, 0.7, 3.8, 3, 7.8, 0.080, 0.08); drop(230, 0.35, 1.2, 4, 11.5, 0.11, 0.11); drop(150, 0.9, 5.8, 1.2, 3.6, 0.045, 0.04); mist(22, 8, 0.45, 0.28);
    this.later.push([0.42, () => { drop(120, 0.2, 0.6, 5, 9.5, 0.10, 0.12); mist(8, 6, 0.3, 0.26); }]);
  }
  update(dt, eye) {
    this.n = 0; for (const l of this.later) if ((l[0] -= dt) <= 0) l[1](); this.later = this.later.filter((l) => l[0] > 0);
    this.a = this.a.filter((q) => (q.t += dt) < q.life && !(q.floor !== undefined && q.p[1] < q.floor && q.v[1] < 0));
    const S = this.a.slice().sort((a, b) => a.p[2] - b.p[2]);
    for (const q of S) {
      const k = Math.exp(-q.drag * dt); q.v[1] -= q.g * dt; if (q.push) q.v[0] += q.push * dt; for (let i = 0; i < 3; i++) { q.v[i] *= k; q.p[i] += q.v[i] * dt; }
      const u = q.t / q.life, j = this.n++ * 4; this.I[j] = q.p[0] - eye[0]; this.I[j + 1] = q.p[1] - eye[1]; this.I[j + 2] = q.p[2] - eye[2]; this.I[j + 3] = q.size + q.grow * Math.sqrt(q.t);
      this.J[j] = q.alpha * clamp(u * 12) * (1 - u) ** 1.3; this.J[j + 1] = q.seed; this.J[j + 2] = q.kind; this.J[j + 3] = 0;
    }
  }
}
