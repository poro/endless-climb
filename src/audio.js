// Every sound is synthesised: filtered noise for wind, sea, rock and rope; oscillators for heartbeat, metal and chimes.
import { clamp, rand } from './math.js';

const SCALE = [0, 2, 4, 7, 9], CHORDS = { rope: [[0, 7, 14, 21], [-5, 7, 11, 19], [-3, 9, 12, 19], [-7, 5, 12, 21]], sea: [[0, 7, 16, 23], [2, 9, 14, 21], [-3, 9, 16, 19], [-5, 7, 14, 23]], pads: [[0, 7, 12, 16], [-3, 4, 12, 19], [-7, 5, 9, 16], [-5, 2, 11, 19]] };

export class Audio {
  constructor() { this.muted = false; this.ctx = null; this.bar = 0; this.barAt = 0; this.beatAt = 0; }
  /** Browsers only allow audio after a gesture, so this runs on first input. */
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = (this.ctx = new AC()); this.master = c.createGain(); this.master.gain.value = 0; this.master.connect(c.createDynamicsCompressor()).connect(c.destination);
    const make = (brown) => { const n = c.sampleRate * 4, buf = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); let l = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; l = (l + 0.02 * w) / 1.02; d[i] = brown ? l * 3.5 : w; } for (let i = 0; i < 2000; i++) d[i] = d[i] * (i / 2000) + d[n - 2000 + i] * (1 - i / 2000); } return buf; };
    this.white = make(false); this.brown = make(true);
    const layer = (buf, type, freq, q) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; s.loopEnd = 4 - 2000 / c.sampleRate; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(this.master); s.start(0, rand(0, 3)); return { f, g }; };
    this.wind = layer(this.brown, 'bandpass', 300, 0.5); this.whistle = layer(this.white, 'bandpass', 900, 4); this.surf = layer(this.brown, 'lowpass', 500, 0.3); this.hiss = layer(this.white, 'bandpass', 2600, 0.5); this.leaves = layer(this.white, 'bandpass', 4200, 0.6); this.rush = layer(this.white, 'bandpass', 700, 0.7);
    this.music = c.createGain(); this.music.gain.value = 0; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 720; lp.connect(this.music).connect(this.master);
    this.pad = [0, 7, 14, 21].map((n, i) => { const o = c.createOscillator(), g = c.createGain(); o.type = i ? 'triangle' : 'sine'; o.detune.value = rand(-7, 7); g.gain.value = i ? 0.20 : 0.34; o.frequency.value = this.hz(n); o.connect(g).connect(lp); o.start(); return o; });
    this.setMuted(this.muted);
  }
  hz(s) { return 130.81 * Math.pow(2, s / 12); }
  setMuted(m) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.08); }

  update(c, time) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, set = (p, v) => p.setTargetAtTime(v, t, 0.12), r = c.route, hi = clamp(0.35 + c.height / 120), gust = 0.75 + 0.25 * Math.sin(time * 0.6) * Math.sin(time * 0.23), fall = c.state === 'fall' ? clamp(-c.vel[1] / 18) : 0;
    set(this.wind.g.gain, r.wind * hi * gust * 0.42 + fall * 0.5); set(this.wind.f.frequency, 230 + 160 * gust * hi + 500 * fall); set(this.whistle.g.gain, r.wind * hi * 0.022 * gust); set(this.whistle.f.frequency, 760 + 260 * Math.sin(time * 0.5));
    const wave = Math.pow(0.5 + 0.5 * Math.sin(time * 0.78), 2), near = r.waves * clamp(1.15 - c.height / 160, 0.35, 1);
    set(this.surf.g.gain, near * (0.30 + 0.55 * wave)); set(this.surf.f.frequency, 280 + 520 * wave); set(this.hiss.g.gain, near * 0.035 * Math.pow(0.5 + 0.5 * Math.sin(time * 0.78 - 0.9), 3));
    set(this.leaves.g.gain, r.fall === 'pads' ? 0.016 * gust : 0); set(this.rush.g.gain, fall * 0.25 + (c.state === 'air' ? 0.06 : 0));
    if (r.fall === 'pads' && Math.random() < 0.004) { const f = rand(2400, 3800), n = 2 + (Math.random() * 4 | 0); for (let i = 0; i < n; i++) this.note(f * rand(0.92, 1.1), t + i * 0.11, 0.012, 0.09); }
    if (c.pump > 0.62 && c.state === 'climb' && t > this.beatAt) { const p = clamp((c.pump - 0.62) / 0.38); this.beatAt = t + 0.95 - 0.42 * p; this.beat(0.25 + 0.5 * p); setTimeout(() => this.beat(0.16 + 0.34 * p), 150); }
    set(this.music.gain, c.state === 'fall' ? 0.015 : 0.07 * (1 - 0.5 * clamp(c.pump * 1.4 - 0.7)));
    if (t > this.barAt) { this.barAt = t + 5.6; const set2 = CHORDS[r.fall], ch = set2[this.bar++ % set2.length]; this.pad.forEach((o, i) => o.frequency.setTargetAtTime(this.hz(ch[i]), t, 0.4)); for (let i = 0; i < 7; i++) if (Math.random() < 0.5) this.note(this.hz(24 + ch[1 + (i % 3)] % 12 + (Math.random() < 0.3 ? 12 : 0)), t + 0.2 + i * 0.7, 0.024, 1.7); }
  }
  note(f, t, a, len, type = 'sine') { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0004, t + len); o.connect(g).connect(this.master); o.start(t); o.stop(t + len + 0.05); }
  puff(power = 1, freq = 900, len = 0.5, q = 0.5, end = 0.4) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.white; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(freq * 1.6, t); f.frequency.exponentialRampToValueAtTime(freq * end, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.32 * power, t + 0.010); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(f).connect(g).connect(this.master); s.start(t, rand(0, 2), len + 0.1); }
  thud(power = 1, from = 110) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.22 + power * 0.2); g.gain.setValueAtTime(0.6 * Math.min(power, 1.4), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3 + power * 0.3); o.connect(g).connect(this.master); o.start(t); o.stop(t + 1); }
  beat(p) { this.thud(p, 62); }
  grab(type) { const rough = type === 'jug' || type === 'dyno' ? 0.8 : 1; this.puff(0.55 * rough, type === 'sloper' ? 1300 : 2300, 0.11, 0.9); this.puff(0.22, 4200, 0.17, 1.4, 0.7); this.thud(0.16, 150); }
  step() { this.puff(0.16, 1500, 0.08, 1); }
  chalk() { this.puff(0.55, 1500, 0.09, 0.5); this.puff(0.25, 5200, 0.42, 0.5, 0.8); this.thud(0.18, 190); }
  launch() { this.puff(0.7, 900, 0.45, 0.6, 1.6); }
  stick(sweet) { this.thud(0.9, 130); this.puff(0.9, 1900, 0.16, 0.7); this.puff(0.4, 5200, 0.5, 0.5, 0.7); this.chime(sweet ? 7 : 4); }
  metal() { if (!this.ctx) return; const t = this.ctx.currentTime; [1760, 2637, 4186, 5230].forEach((f, i) => { this.note(f * rand(0.98, 1.02), t, 0.035 / (i + 1), 0.22, 'triangle'); this.note(f * 0.84, t + 0.07, 0.028 / (i + 1), 0.16, 'triangle'); }); }
  /** Rope running through carabiners: a train of rising clicks over a hiss. */
  zip() { if (!this.ctx) return; this.puff(0.7, 1700, 0.85, 2.4, 3); const t = this.ctx.currentTime; for (let i = 0; i < 34; i++) this.note(240 + i * 17, t + i * 0.021, 0.020, 0.03, 'sawtooth'); }
  twang() { if (!this.ctx) return; this.thud(1.2, 90); const t = this.ctx.currentTime; this.note(98, t, 0.22, 0.7, 'triangle'); this.note(147, t, 0.10, 0.5, 'triangle'); this.metal(); }
  splash() { this.thud(1.5, 120); this.puff(2.0, 1000, 1.5, 0.3, 0.35); this.puff(1.1, 3600, 1.0, 0.4, 0.5); setTimeout(() => this.puff(0.8, 2600, 1.9, 0.3, 0.6), 260); if (this.ctx) { const t = this.ctx.currentTime; for (let i = 0; i < 16; i++) this.note(rand(280, 900), t + 0.5 + rand(0, 1.3), 0.035, 0.08); } }
  pads() { this.thud(1.4, 85); this.puff(0.9, 420, 0.35, 0.5); this.puff(0.3, 1800, 0.5, 0.4); }
  /** Skin skidding on rock. */
  slip() { this.puff(1.1, 2600, 0.20, 1.6, 0.35); this.thud(0.45, 120); }
  /** The catch window is open: now. */
  cue() { if (!this.ctx) return; const t = this.ctx.currentTime; this.note(1568, t, 0.10, 0.12, 'triangle'); this.note(2349, t + 0.03, 0.05, 0.14); }
  creak() { this.puff(0.35, 380, 0.40, 5, 1.8); }
  chime(step = 0) { if (!this.ctx) return; [0, 2, 4].forEach((off, k) => { const n = step + off, semi = Math.min(SCALE[n % 5] + 12 * Math.floor(n / 5), 28), t = this.ctx.currentTime + k * 0.07; this.note(523.25 * Math.pow(2, semi / 12), t, 0.09, 0.6); this.note(523.25 * Math.pow(2, semi / 12) * 2.76, t, 0.022, 0.25); }); }
  tick() { if (this.ctx) this.note(1250, this.ctx.currentTime, 0.018, 0.05, 'triangle'); }
}
