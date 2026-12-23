// Chalk dust and spray, simulated on the CPU, drawn as soft billboards.
import { rand, clamp } from './math.js';
const MAX = 420;
export class Particles {
  constructor() { this.a = []; this.I = new Float32Array(MAX * 4); this.J = new Float32Array(MAX * 4); this.n = 0; }
  add(p, v, o) { if (this.a.length >= MAX) this.a.shift(); this.a.push({ p: [...p], v: [...v], t: 0, life: 1, size: 0.1, grow: 0.3, alpha: 0.5, g: 0, drag: 2, kind: 0, seed: Math.random(), ...o }); }
  chalk(p, power = 1, wind = 0.3) { const n = Math.round(9 * power); for (let i = 0; i < n; i++) this.add(p, [rand(-0.7, 0.7) * power + wind, rand(-0.3, 0.8) * power, rand(0.1, 0.9) * power], { life: rand(0.7, 1.7), size: rand(0.04, 0.09), grow: rand(0.16, 0.42) * (0.6 + power * 0.4), alpha: rand(0.25, 0.55), drag: 3.2, g: 0.15 }); }
  dust(p) { for (let i = 0; i < 3; i++) this.add(p, [rand(-0.25, 0.25), rand(-0.4, 0.1), rand(0.05, 0.4)], { life: rand(0.35, 0.8), size: 0.03, grow: 0.12, alpha: 0.30, drag: 3 }); }
  splash(p) {
    for (let i = 0; i < 330; i++) { const a = rand(0, 6.283), r = Math.pow(Math.random(), 0.6), up = rand(2, 10) * (1.1 - r * 0.55); this.add([p[0] + Math.cos(a) * r * 0.6, p[1], p[2] + Math.sin(a) * r * 0.6], [Math.cos(a) * r * 4.2, up, Math.sin(a) * r * 4.2], { life: rand(0.9, 2.1), size: rand(0.018, 0.07), grow: rand(0.0, 0.09), alpha: rand(0.7, 1), g: 9.8, drag: 0.35, kind: 1, floor: p[1] - 0.1 }); }
    for (let i = 0; i < 14; i++) { const a = rand(0, 6.283); this.add([p[0], p[1] + 0.3, p[2]], [Math.cos(a) * rand(0.5, 3), rand(1, 6), Math.sin(a) * rand(0.5, 3)], { life: rand(1.2, 2.4), size: 0.25, grow: rand(0.5, 1.0), alpha: 0.24, g: 3, drag: 1.4, kind: 0 }); }
  }
  update(dt, eye) {
    this.n = 0;
    this.a = this.a.filter((q) => (q.t += dt) < q.life && !(q.floor !== undefined && q.p[1] < q.floor && q.v[1] < 0));
    const S = this.a.slice().sort((a, b) => a.p[2] - b.p[2]);
    for (const q of S) {
      const k = Math.exp(-q.drag * dt); q.v[1] -= q.g * dt; for (let i = 0; i < 3; i++) { q.v[i] *= k; q.p[i] += q.v[i] * dt; }
      const u = q.t / q.life, j = this.n++ * 4; this.I[j] = q.p[0] - eye[0]; this.I[j + 1] = q.p[1] - eye[1]; this.I[j + 2] = q.p[2] - eye[2]; this.I[j + 3] = q.size + q.grow * Math.sqrt(q.t);
      this.J[j] = q.alpha * clamp(u * 12) * (1 - u) ** 1.3; this.J[j + 1] = q.seed; this.J[j + 2] = q.kind; this.J[j + 3] = 0;
    }
  }
}
