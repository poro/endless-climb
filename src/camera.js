// Three-quarter chase camera: rock on the right, the drop on the left. Pulls back for dynos, looks down on falls.
import { add, sub, mul, dot, cross, norm, mix, clamp, ease } from './math.js';
import { wallZ } from './routes.js';

export class Camera {
  constructor() { this.focus = [0, 1, 0]; this.k = { dist: 6, yaw: 0.6, pitch: 0.2, bias: 0, lift: 0.5, fov: 0.8 }; this.shake = 0; this.orbit = 0; this.snap = true; this.zz = 0; this.up = 0; this.side = 0; }
  update(c, dt, asp, mode) {
    const port = asp < 0.8, air = c.state === 'air', drop = c.state === 'fall' || c.state === 'hang' || c.state === 'down';
    let g;
    if (mode === 'title') g = port ? { dist: 6.6, yaw: 0.80, pitch: 0.10, bias: 0.05, lift: -1.35, fov: 0.98 } : { dist: 5.6, yaw: 0.72 + 0.04 * Math.sin(c.time * 0.13), pitch: 0.13, bias: 0.31, lift: 0.18, fov: 0.80 };
    else g = port ? { dist: 5.9, yaw: 0.86, pitch: 0.22, bias: 0.09, lift: 0.80, fov: 0.98 } : { dist: 4.05, yaw: 0.80, pitch: 0.25, bias: 0.14, lift: 0.46, fov: 0.88 };
    const need = c.target && c.state === 'climb' && mode !== 'title' ? clamp((c.target.y - c.pel[1] - 1.75) / 1.6) : 0;   // make room for a jump before it happens
    g.dist += need * 1.2; g.lift += need * (port ? 0.45 : 0.80);
    if (c.coiling) { g.dist += 0.4; g.lift += port ? 0.5 : 0.3; g.fov += 0.04; }
    if (air) { g.dist += 0.9; g.lift += 0.35; g.pitch -= 0.05; g.yaw += 0.08; }
    const sea = c.route.fall === 'sea', down = c.state === 'down';
    if (drop) { g.dist += sea ? (down ? 5.0 : 2.4) : c.route.fall === 'rope' ? 2.6 : 2.6; g.pitch = sea ? (down ? 0.30 : 0.50) : c.route.fall === 'pads' ? 0.34 : 0.58; g.lift = sea && down ? 1.5 : 0.2; if (sea) g.bias = 0.04; }
    if (c.w.mantle > 0.3 && mode !== 'title') g.pitch += 0.05;
    const s = this.snap ? 1 : ease(air ? 5 : drop ? 3.2 : 2.4, dt); for (const k in g) this.k[k] = mix(this.k[k], g[k], s);
    const fs = this.snap ? 1 : ease(drop ? 7 : air ? 7 : 3.6, dt), wz = wallZ(c.route, c.pel[0], c.pel[1] + 0.4);
    this.zz = mix(this.zz, drop ? c.pel[2] * (sea ? 1 : 0.5) : wz, this.snap ? 1 : ease(sea && drop ? 4 : 1.6, dt));
    // Falling: ride along with most of the speed, so the body stays in frame while the wall and the water rush past.
    if (c.state === 'fall') this.focus[1] += c.vel[1] * dt * c.slow * 0.88;
    const play = mode === 'play' && c.state === 'climb', far = play ? c.ahead : null;
    const t = [c.pel[0] * (drop ? 1 : 0.85), down && sea ? c.floorY : c.pel[1], this.zz]; for (let i = 0; i < 3; i++) this.focus[i] = mix(this.focus[i], t[i], fs);
    this.snap = false; this.shake *= Math.exp(-5 * dt);
    const k = this.k, yaw = k.yaw + this.orbit, br = Math.sin(c.time * 0.7) * 0.02, sh = () => (Math.random() - 0.5) * this.shake, o = add(this.focus, [Math.cos(yaw) * this.side, k.lift + this.up, -Math.sin(yaw) * this.side]);
    this.eye = add(o, [Math.sin(yaw) * Math.cos(k.pitch) * k.dist + sh(), Math.sin(k.pitch) * k.dist + br + sh(), Math.cos(yaw) * Math.cos(k.pitch) * k.dist]);
    if (sea && c.floorY !== undefined) this.eye[1] = Math.max(this.eye[1], c.floorY + 1.4);
    const d = norm(sub(o, this.eye)), y2 = Math.atan2(d[0], -d[2]) - k.bias, cp = Math.sqrt(1 - d[1] * d[1]);
    this.F = [Math.sin(y2) * cp, d[1], -Math.cos(y2) * cp]; this.R = norm(cross(this.F, [0, 1, 0])); this.U = cross(this.R, this.F); this.fov = k.fov;
    this.asp = asp; this.tan = Math.tan(this.fov / 2);
    // The next three holds stay on screen and clear of the numbers at the top.
    if (far && far.length) {
      const q = far.map((h) => this.project(h.p)), e = (port ? 0.105 : 0.05) - Math.min(...q.map((v) => v[1])), r = Math.max(...q.map((v) => v[0])) - 0.88, l = 0.12 - Math.min(...q.map((v) => v[0]));
      this.up = clamp(this.up + (e > 0 ? e * 16 : Math.max(Math.min(e + 0.04, 0) * 6, -0.8)) * dt, 0, port ? 0.8 : 0.6);
      this.side = clamp(this.side + (r > 0 ? r * 12 : l > 0 ? -l * 12 : -this.side * 0.5 * clamp(-Math.max(r, l) * 8)) * dt, -0.7, 0.9);
    } else { this.up = mix(this.up, 0, ease(1.5, dt)); this.side = mix(this.side, 0, ease(1.5, dt)); }
  }
  /** World to normalised screen: [x 0..1, y 0..1, depth]. */
  project(p) { const d = sub(p, this.eye), z = dot(d, this.F); return [0.5 + dot(d, this.R) / (z * this.tan * this.asp) / 2, 0.5 - dot(d, this.U) / (z * this.tan) / 2, z]; }
}
