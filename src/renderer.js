// WebGL2 renderer: baked land and rock, sun shadows, HDR MSAA scene, bloom and grade. Everything is drawn relative to the eye.
import { program, use, mesh, upload, texture, target } from './gl.js';
import { FULL_VS, SKY_FS } from './shaders/common.js';
import { ROCK_FS as ROCK_BAKE, NOISE_FS, PANO_FS } from './shaders/bake.js';
import * as S from './shaders/scene.js';
import { CHUNK } from './wall.js';
import { areteX } from './routes.js';
import { forest, pads, boat, arch } from './scenery.js';
import { perspective, viewMatrix, mulMat, dot, cross, norm } from './math.js';

const FAR_H = 96, STRIPS = 24, MAX_MARK = 64, MAX_PUFF = 900;

export class Renderer {
  constructor(canvas, { mobile = false, quality = null } = {}) {
    const gl = (this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }));
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    const dbg = gl.getExtension('WEBGL_debug_renderer_info'), name = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '';
    this.gpu = name; this.canvas = canvas; this.soft = /swiftshader|llvmpipe|basic render/i.test(name);
    this.quality = quality ?? (this.soft ? 0.35 : mobile ? 0.6 : 1);
    this.hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    this.empty = gl.createVertexArray(); this.t0 = 0;
    this.prog = Object.fromEntries(Object.entries({
      sky: [FULL_VS, SKY_FS], rock: [S.ROCK_VS, S.ROCK_FS], model: [S.MODEL_VS, S.MODEL_FS], depth: [S.DEPTH_VS, S.DEPTH_FS], sea: [S.FLOOR_VS, S.SEA_FS], forest: [S.FLOOR_VS, S.FOREST_FS],
      mark: [S.MARK_VS, S.MARK_FS], puff: [S.PUFF_VS, S.PUFF_FS], bright: [FULL_VS, S.BRIGHT_FS], down: [FULL_VS, S.DOWN_FS], up: [FULL_VS, S.UP_FS], post: [FULL_VS, S.POST_FS],
      pano: [FULL_VS, PANO_FS], rockBake: [FULL_VS, ROCK_BAKE],
    }).map(([k, [v, f]]) => [k, program(gl, v, f, k)]));
    this.noise = this.bake(program(gl, FULL_VS, NOISE_FS, 'noise'), {}, 512);
    const N = (this.shadowN = this.quality > 0.8 ? 2048 : 1024), st = texture(gl, N, N, { format: gl.DEPTH_COMPONENT24, filter: gl.LINEAR });
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.shadow = target(gl, st, N, N, gl.DEPTH_ATTACHMENT); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    this.dyn = null; this.cache = {}; this.near = new Map(); this.farM = new Map(); this.props = {};
    const inst = (n) => { const m = mesh(gl, [[4, n * 16], [4, n * 16]], null, true); gl.bindVertexArray(m.vao); gl.vertexAttribDivisor(0, 1); gl.vertexAttribDivisor(1, 1); gl.bindVertexArray(null); return m; };
    this.marks = inst(MAX_MARK); this.puffs = inst(MAX_PUFF); this.mI = new Float32Array(MAX_MARK * 4); this.mJ = new Float32Array(MAX_MARK * 4);
    this.resize();
  }
  full(fbo, w, h) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, w, h); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  bake(p, u, N) {
    const gl = this.gl, tex = texture(gl, N, N, { wrap: gl.REPEAT, mips: true }), an = gl.getExtension('EXT_texture_filter_anisotropic');
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    use(gl, p, u); const t = target(gl, tex, N, N); this.full(t.fbo, N, N); gl.deleteFramebuffer(t.fbo); gl.bindTexture(gl.TEXTURE_2D, tex); gl.generateMipmap(gl.TEXTURE_2D);
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, this.quality > 0.8 ? 6 : 2);
    return tex;
  }

  /** Switch crag. Textures are cached, so going back is instant. */
  setRoute(route, wall) {
    const gl = this.gl; this.route = route; this.wall = wall; this.clearChunks();
    let c = this.cache[route.id];
    if (!c) {
      const W = this.quality > 0.8 ? 4096 : this.quality > 0.5 ? 2560 : 1280, H = W >> 1;
      c = this.cache[route.id] = { rock: this.bake(this.prog.rockBake, { uKind: route.rock }, this.quality > 0.5 ? 1024 : 512), pano: target(gl, texture(gl, W, H, { wrap: gl.REPEAT, wrapT: gl.CLAMP_TO_EDGE, mips: true }), W, H), strip: 0 };
    }
    this.cur = c;
    const P = this.props, one = (k, f) => { if (!P[k]) { const b = f(); P[k] = mesh(gl, b.attrs(), b.index()); } };
    if (route.id === 'fontainebleau') { one('forest', forest); one('pads', pads); }
    if (route.id === 'mallorca') { one('sail', () => boat(true)); one('motor', () => boat(false)); one('arch', arch); }
  }
  /** Bakes a few vertical strips of the panorama. Returns progress 0..1. */
  prepare(n = 2) {
    const gl = this.gl, c = this.cur, p = c.pano, r = this.route;
    if (c.strip >= STRIPS) return 1;
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.floor(c.strip * p.w / STRIPS), 0, Math.ceil(n * p.w / STRIPS) + 1, p.h);
    use(gl, this.prog.pano, { uRoute: r.index, uSteps: this.quality > 0.5 ? 240 : 130, ...this.light() }); this.full(p.fbo, p.w, p.h); gl.disable(gl.SCISSOR_TEST);
    c.strip += n; if (c.strip >= STRIPS) { gl.bindTexture(gl.TEXTURE_2D, p.tex); gl.generateMipmap(gl.TEXTURE_2D); }
    return Math.min(1, c.strip / STRIPS);
  }
  light() { const r = this.route; return { uSun: r.sun, uSunCol: r.sunCol, uAmb: r.amb, uZen: r.zen, uHor: r.hor, uGlow: r.glow, uBounce: r.bounce, uCloud: r.cloud, uFogLen: r.fog }; }

  free(m) { const gl = this.gl; m.buffers.forEach((b) => gl.deleteBuffer(b)); gl.deleteBuffer(m.ibo); gl.deleteVertexArray(m.vao); }
  clearChunks() { for (const M of [this.near, this.farM]) { M.forEach((m) => this.free(m)); M.clear(); } }
  /** Keep the rock around the climber built; at most one new chunk per frame once running. */
  stream(y, all = false) {
    const gl = this.gl, c = Math.floor(y / CHUNK), want = [0, 1, -1, 2, -2, -3].map((k) => c + k), f = Math.floor(y / FAR_H), wf = this.route.fall === 'rope' ? [f, f - 1, f + 1, f - 2, f - 3, f - 4, f - 5, f - 6, f - 7, f - 8] : [f, f - 1, f + 1];
    let budget = all ? 99 : 1;
    const need = (M, k, make) => { if (M.has(k) || budget <= 0) return; budget--; const b = make(); M.set(k, mesh(gl, b.attrs(), b.index())); };
    for (const k of want) need(this.near, k, () => this.wall.chunk(k, this.quality > 0.5 ? 0.16 : 0.2));
    for (const k of wf) need(this.farM, k, () => this.wall.far(k, FAR_H));
    for (const [M, w] of [[this.near, want], [this.farM, wf]]) for (const [k, m] of M) if (!w.includes(k) && Math.abs(k - w[0]) > 4) { this.free(m); M.delete(k); }
  }

  shadowMatrix(eye, focus, R = 8.5) {
    const D = 26, sun = this.route.sun, sR = norm(cross([0, 1, 0], sun)), sU = cross(sun, sR), texel = (2 * R) / this.shadowN, m = new Float32Array(16);
    [sR, sU, sun].forEach((ax, r) => { const c = dot(ax, focus), sn = r < 2 ? Math.round(c / texel) * texel : c, k = r < 2 ? 1 / R : -1 / D; for (let i = 0; i < 3; i++) m[i * 4 + r] = ax[i] * k; m[12 + r] = (dot(ax, eye) - sn) * k; });
    m[15] = 1; return m;
  }
  resize() {
    const gl = this.gl, c = this.canvas, dpr = Math.min(window.devicePixelRatio || 1, this.quality > 0.8 ? 1.75 : 1.5) * (this.quality < 0.5 ? 0.75 : 1), w = Math.max(2, Math.round(c.clientWidth * dpr)), h = Math.max(2, Math.round(c.clientHeight * dpr));
    if (this.w === w && this.h === h) return; this.w = c.width = w; this.h = c.height = h;
    for (const t of this.targets || []) { gl.deleteFramebuffer(t.fbo); if (t.tex) gl.deleteTexture(t.tex); if (t.rb) t.rb.forEach((r) => gl.deleteRenderbuffer(r)); }
    const F = this.hdr ? gl.RGBA16F : gl.RGBA8, T = (this.targets = []), samples = this.quality < 0.5 ? 2 : Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), rb = [gl.createRenderbuffer(), gl.createRenderbuffer()], fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    [[F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].forEach(([f, a], i) => { gl.bindRenderbuffer(gl.RENDERBUFFER, rb[i]); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a, gl.RENDERBUFFER, rb[i]); });
    this.ms = { fbo, rb }; this.scene = target(gl, texture(gl, w, h, { format: F }), w, h); T.push(this.ms, this.scene); this.bloom = [];
    for (let i = 1; i <= 5; i++) { const bw = Math.max(2, w >> i), bh = Math.max(2, h >> i), t = target(gl, texture(gl, bw, bh, { format: F }), bw, bh); this.bloom.push(t); T.push(t); }
  }
  dynamic(b) {
    const gl = this.gl;
    if (!this.dyn || this.dyn.cap < b.n || this.dyn.icap < b.k) { if (this.dyn) this.free(this.dyn); const cap = Math.ceil(b.n * 1.4), icap = Math.ceil(b.k * 1.4); this.dyn = mesh(gl, [[3, cap * 12], [3, cap * 12], [4, cap * 16], [4, cap * 16]], new Uint32Array(icap), true); this.dyn.cap = cap; this.dyn.icap = icap; }
    const d = this.dyn; upload(gl, d.buffers[0], b.pos, b.n * 3); upload(gl, d.buffers[1], b.nor, b.n * 3); upload(gl, d.buffers[2], b.col, b.n * 4); upload(gl, d.buffers[3], b.ext, b.n * 4);
    gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, d.ibo); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, b.idx, 0, b.k); d.count = b.k;
  }

  /** s: { cam, time, body, bodyAt, floorY, marks, particles, pump, slow, under, rush, splash } */
  render(s) {
    const gl = this.gl, r = this.route, { eye, R, U, F, fov } = s.cam, asp = this.w / this.h, tan = Math.tan(fov / 2), rel = (p) => [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
    const VP = mulMat(perspective(fov, asp, 0.08, 9000), viewMatrix(R, U, F)), SM = this.shadowMatrix(eye, s.bodyAt); this.dynamic(s.body);
    const draw = (m) => { gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0); }, chunk = (k, H) => [-eye[0], k * H - eye[1], -eye[2]], floor = s.floorY - eye[1], at = [s.anchorX - eye[0], floor, -eye[2]], bodyOff = rel(s.bodyAt);
    // Shadow pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow.fbo); gl.viewport(0, 0, this.shadowN, this.shadowN); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthFunc(gl.LEQUAL); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    for (const [k, m] of this.near) { if (Math.abs(k * CHUNK + CHUNK / 2 - s.bodyAt[1]) > 16) continue; use(gl, this.prog.depth, { uVP: SM, uOff: chunk(k, CHUNK) }); draw(m); }
    use(gl, this.prog.depth, { uVP: SM, uOff: bodyOff }); draw(this.dyn);
    if (r.fall === 'pads') { use(gl, this.prog.depth, { uVP: SM, uOff: at }); draw(this.props.pads); }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    // Scene
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms.fbo); gl.viewport(0, 0, this.w, this.h); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    const env = { uVP: VP, ...this.light(), uPano: this.cur.pano.tex, uNoise: this.noise, uTime: s.time, uShadow: this.shadow.tex, uShadowM: SM, uShadowTexel: 1 / this.shadowN };
    const rock = { ...env, uRock: this.cur.rock, cA: r.cA, cB: r.cB, cC: r.cC, uStreak: r.streak, uStrata: r.strata, uStreaks: r.streaks, uBump: r.bump, uKind: r.rock, uWet: r.fall === 'sea' ? s.floorY : -999, uScale: 1, uFar: 0 };
    use(gl, this.prog.model, env, { uOff: bodyOff }); draw(this.dyn);
    use(gl, this.prog.rock, rock);
    for (const [k, m] of this.near) { use(gl, this.prog.rock, { uOff: chunk(k, CHUNK), uOrg: [0, k * CHUNK, 0] }); draw(m); }
    for (const [k, m] of this.farM) { use(gl, this.prog.rock, { uOff: chunk(k, FAR_H), uOrg: [0, k * FAR_H, 0], uFar: 1 }); draw(m); }
    if (r.fall === 'sea') {
      use(gl, this.prog.rock, { uOff: [-92 - eye[0], floor, -46 - eye[2]], uOrg: [0, s.floorY, 0], uFar: 1, uScale: 1.35 }); draw(this.props.arch);
      const bob = (x, z, k) => [x - eye[0], floor + 0.12 * Math.sin(s.time * 0.9 + x), z - eye[2]];
      use(gl, this.prog.model, env); for (const [m, x, z] of [['sail', -78, -12], ['motor', -58, -34], ['sail', -240, -190], ['sail', -128, -118], ['motor', -160, -60]]) { use(gl, this.prog.model, { uOff: bob(x, z) }); draw(this.props[m]); }
      use(gl, this.prog.sea, env, { uDown: -floor, uSize: 5200, uEye: eye, uSplash: s.splash, uArete: areteX(s.floorY) }); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else if (r.fall === 'pads') {
      use(gl, this.prog.model, env, { uOff: at }); draw(this.props.pads); use(gl, this.prog.model, { uOff: [-eye[0], floor, -eye[2]] }); draw(this.props.forest);
      use(gl, this.prog.forest, env, { uDown: -floor, uSize: 95, uEye: eye }); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    use(gl, this.prog.sky, env, { uRight: R, uUp: U, uFwd: F, uTan: [tan * asp, tan] }); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
    // Blended: rings, then dust and spray.
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    const nm = Math.min(s.marks.length, MAX_MARK);
    if (nm) {
      if (s.marksOver) gl.disable(gl.DEPTH_TEST);
      s.marks.slice(0, nm).forEach((m, i) => { const q = rel(m.p), k = 1 - 0.42 / Math.hypot(...q); this.mI.set([q[0] * k, q[1] * k, q[2] * k, m.size * k], i * 4); this.mJ.set([...m.col, m.kind + Math.min(Math.max(m.a, 0), 0.985)], i * 4); });
      upload(gl, this.marks.buffers[0], this.mI, nm * 4); upload(gl, this.marks.buffers[1], this.mJ, nm * 4);
      use(gl, this.prog.mark, { uVP: VP, uRight: R, uUp: U, uTime: s.time }); gl.bindVertexArray(this.marks.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nm); gl.enable(gl.DEPTH_TEST);
    }
    if (s.particles.n) { upload(gl, this.puffs.buffers[0], s.particles.I, s.particles.n * 4); upload(gl, this.puffs.buffers[1], s.particles.J, s.particles.n * 4); use(gl, this.prog.puff, env, { uRight: R, uUp: U }); gl.bindVertexArray(this.puffs.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, s.particles.n); }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    // Resolve, bloom, grade
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.scene.fbo); gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    const B = this.bloom; let src = this.scene;
    B.forEach((t, i) => { use(gl, i ? this.prog.down : this.prog.bright, { uTex: src.tex, uTexel: [1 / src.w, 1 / src.h] }); this.full(t.fbo, t.w, t.h); src = t; });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = B.length - 1; i > 0; i--) { use(gl, this.prog.up, { uTex: B[i].tex, uTexel: [0.5 / B[i].w, 0.5 / B[i].h] }); this.full(B[i - 1].fbo, B[i - 1].w, B[i - 1].h); }
    gl.disable(gl.BLEND);
    use(gl, this.prog.post, { uTex: this.scene.tex, uBloom: B[0].tex, uTime: s.time, uExposure: r.exposure, uPump: s.pump, uSlow: s.slow, uUnder: s.under, uRush: s.rush }); this.full(null, this.w, this.h);
  }
}
