// Three-quarter chase camera: rock on the right, the drop on the left. Pulls back for dynos, looks down on falls.
import { add, sub, mul, dot, cross, norm, mix, clamp, ease } from './math.js';
import { wallZ } from './routes.js';

export class Camera {
  constructor() { this.focus = [0, 1, 0]; this.k = { dist: 6, yaw: 0.6, pitch: 0.2, bias: 0, lift: 0.5, fov: 0.8 }; this.shake = 0; this.orbit = 0; this.snap = true; this.zz = 0; }
  update(c, dt, asp, mode) {
    const port = asp < 0.8, air = c.state === 'air', drop = c.state === 'fall' || c.state === 'hang' || c.state === 'down';
    let g;
    if (mode === 'title') g = port ? { dist: 6.6, yaw: 0.80, pitch: 0.10, bias: 0.05, lift: -1.35, fov: 0.98 } : { dist: 5.6, yaw: 0.72 + 0.04 * Math.sin(c.time * 0.13), pitch: 0.13, bias: 0.31, lift: 0.18, fov: 0.80 };
    else g = port ? { dist: 6.3, yaw: 0.62, pitch: 0.19, bias: 0.125, lift: 0.34, fov: 0.98 } : { dist: 4.95, yaw: 0.62, pitch: 0.19, bias: 0.15, lift: 0.50, fov: 0.86 };
    if (c.coiling) { g.dist += 0.7; g.lift += port ? 1.0 : 0.45; g.fov += 0.04; }
    if (air) { g.dist += 0.5; g.lift += 0.25; g.pitch -= 0.05; g.yaw += 0.12; }
    if (drop) { g.dist += c.route.fall === 'rope' ? 2.2 : 3.0; g.pitch = c.route.fall === 'pads' ? 0.34 : c.state === 'down' ? 0.42 : 0.62; g.lift = 0.2; }
    if (c.w.mantle > 0.3 && mode !== 'title') g.pitch += 0.05;
    const s = this.snap ? 1 : ease(air ? 5 : drop ? 3.5 : 2.4, dt); for (const k in g) this.k[k] = mix(this.k[k], g[k], s);
    const fs = this.snap ? 1 : ease(drop ? 7 : air ? 7 : 3.6, dt), wz = wallZ(c.route, c.pel[0], c.pel[1] + 0.4);
    this.zz = mix(this.zz, drop ? c.pel[2] * 0.5 : wz, this.snap ? 1 : ease(1.6, dt));
    const t = [c.pel[0] * 0.85, c.pel[1], this.zz]; for (let i = 0; i < 3; i++) this.focus[i] = mix(this.focus[i], t[i], fs);
    this.snap = false; this.shake *= Math.exp(-5 * dt);
    const k = this.k, yaw = k.yaw + this.orbit, br = Math.sin(c.time * 0.7) * 0.02, sh = () => (Math.random() - 0.5) * this.shake, o = add(this.focus, [0, k.lift, 0]);
    this.eye = add(o, [Math.sin(yaw) * Math.cos(k.pitch) * k.dist + sh(), Math.sin(k.pitch) * k.dist + br + sh(), Math.cos(yaw) * Math.cos(k.pitch) * k.dist]);
    const d = norm(sub(o, this.eye)), y2 = Math.atan2(d[0], -d[2]) - k.bias, cp = Math.sqrt(1 - d[1] * d[1]);
    this.F = [Math.sin(y2) * cp, d[1], -Math.cos(y2) * cp]; this.R = norm(cross(this.F, [0, 1, 0])); this.U = cross(this.R, this.F); this.fov = k.fov;
    this.asp = asp; this.tan = Math.tan(this.fov / 2);
  }
  /** World to normalised screen: [x 0..1, y 0..1, depth]. */
  project(p) { const d = sub(p, this.eye), z = dot(d, this.F); return [0.5 + dot(d, this.R) / (z * this.tan * this.asp) / 2, 0.5 - dot(d, this.U) / (z * this.tan) / 2, z]; }
}
