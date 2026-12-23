// Endless Climb: game loop, modes and the glue between climber, wall, picture and sound.
import { Renderer } from './renderer.js';
import { ROUTES, ORDER, pathX, dropBelow } from './routes.js';
import { Wall, TYPES } from './wall.js';
import { Climber } from './climber.js';
import { BodyMesh, rope, draw } from './body.js';
import { Autopilot } from './autopilot.js';
import { Camera } from './camera.js';
import { Input } from './input.js';
import { Particles } from './particles.js';
import { Audio } from './audio.js';
import { Hud } from './hud.js';
import { add, sub, mix, clamp, ease } from './math.js';

const Q = new URLSearchParams(location.search), $ = (id) => document.getElementById(id), body = document.body, canvas = $('view');
const coarse = matchMedia('(pointer: coarse)').matches, KEY = 'endless-climb-best';
let best = {}; try { best = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
let demo = Q.has('demo'); const cycle = demo && Q.has('cycle');
let id = ORDER.includes(Q.get('route')) ? Q.get('route') : ORDER[0], mode = 'load', paused = false, wall, climber, pilot, last = 0, time = 0, floorY = 0, anchorX = 0, splash = [0, 0, -99], rush = 0, slowV = 0, cycleT = 0, idle = 0, saved = 0, frames = [], seed = +(Q.get('seed') || 7);
const cam = new Camera(), bodyMesh = new BodyMesh(), puffs = new Particles(), audio = new Audio(), hud = new Hud(), renderer = boot();

function boot() {
  try { return new Renderer(canvas, { mobile: coarse, quality: Q.has('quality') ? +Q.get('quality') : null }); }
  catch (e) { body.classList.add('ready', 'broken'); $('lead').textContent = /WebGL2/.test(e.message) ? 'This game needs WebGL2, which this browser does not offer. A current Chrome, Edge, Firefox or Safari will run it.' : 'The graphics could not start: ' + e.message.slice(0, 160); console.error(e); return null; }
}
function fresh() {
  wall = new Wall(ROUTES[id], seed); climber = new Climber(ROUTES[id], wall); pilot = new Autopilot(climber); cam.snap = true; puffs.a = []; puffs.later = []; splash = [0, 0, -99]; time = 0; hud.clear();
  anchorX = climber.pel[0]; renderer.setRoute(ROUTES[id], wall); renderer.stream(climber.pel[1], true);
}
function setRoute(r) {
  if (!ROUTES[r]) return false;
  save(); id = r; body.dataset.route = r; fresh();
  for (const b of document.querySelectorAll('[data-pick]')) b.setAttribute('aria-pressed', b.dataset.pick === r);
  $('where').textContent = `${ROUTES[r].name}, ${ROUTES[r].place}`; bests(); body.classList.remove('ready'); return true;
}
function bests() { for (const b of document.querySelectorAll('[data-best]')) { const v = best[b.dataset.best]; b.textContent = v ? 'Best ' + Math.round(v).toLocaleString('en-US') : ''; } }
function save() { if (!climber || demo || mode !== 'play') return; const s = Math.round(climber.score); if (s > (best[id] || 0)) { best[id] = s; try { localStorage.setItem(KEY, JSON.stringify(best)); } catch {} } }
function setMode(m) { mode = m; body.classList.toggle('playing', m === 'play'); body.classList.toggle('demo', demo && m === 'play'); pause(false); if (m === 'title') bests(); }
function start() { if (mode === 'play') return; fresh(); setMode('play'); if (!demo) hud.hint(coarse ? 'Tap a ringed hold to climb' : 'Click a ringed hold, or press Q and E'); }
function pause(p) { paused = p && mode === 'play'; body.classList.toggle('paused', paused); $('pause').textContent = paused ? 'Resume' : 'Pause'; if (paused) save(); }
function act(a) {
  if (a === 'wake') { audio.start(); if (demo && mode === 'play') { idle = 0; } return; }
  if (a === 'go') return start();
  if (a === 'restart' && mode === 'play') { save(); fresh(); pause(false); }
  if (a === 'pause') { if (body.classList.contains('helping')) help(false); else if (mode === 'play') pause(!paused); }
  if (a === 'mute') { audio.start(); audio.setMuted(!audio.muted); $('mute').textContent = audio.muted ? 'Sound off' : 'Sound on'; $('mute').setAttribute('aria-pressed', audio.muted); }
  if (a === 'hide') body.classList.toggle('cinematic');
  if (a === 'help') help(!body.classList.contains('helping'));
  if (a === 'menu' && mode === 'play') { save(); demo = false; fresh(); setMode('title'); }
}
function help(on) { body.classList.toggle('helping', on); if (mode === 'play') pause(on); }

const told = new Set(), teach = (k, t) => { if (!demo && !told.has(k)) { told.add(k); hud.hint(t, 3200); } };
function events() {
  const c = climber, play = mode === 'play', w = ROUTES[id].wind * 0.5;
  for (const e of c.events) {
    if (e.type === 'grab') { puffs.dust(e.p); if (play) audio.grab(e.hold.type); }
    else if (e.type === 'slip') { puffs.chalk(e.p, 1.8, w); puffs.dust(e.p); cam.shake = 0.09; }
    else if (e.type === 'chalk') { puffs.chalk(e.p, e.big ? 1.5 : 0.9, w); if (play) audio.chalk(); }
    else if (e.type === 'stick') { puffs.chalk(e.p, 2.4, w); cam.shake = 0.10; if (play) audio.stick(e.sweet); }
    else if (e.type === 'step') { if (play && !e.quiet) audio.step(); else if (play && Math.random() < 0.5) audio.step(); }
    else if (e.type === 'splash') { splash = [e.p[0], e.p[2], time]; puffs.splash(e.p); cam.shake = 0.25; if (play) audio.splash(); }
    else if (e.type === 'pads') { cam.shake = 0.22; for (let i = 0; i < 16; i++) puffs.add([e.p[0] + Math.random() - 0.5, e.p[1] + 0.2, e.p[2]], [(Math.random() - 0.5) * 3, Math.random(), (Math.random() - 0.5) * 3], { life: 1.2, size: 0.1, grow: 0.5, alpha: 0.3 }); if (play) audio.pads(); }
    else if (e.type === 'catch') { cam.shake = 0.20; if (play) audio.twang(); }
    else if (e.type === 'reset') { if (!e.smooth) { cam.snap = true; hud.veil(ROUTES[id].fall === 'sea' ? '#0d6f7a' : '#1b2417'); } }
    if (!play) continue;
    if (e.type === 'move') { hud.move(e); if (e.move === 'gaston' || e.move === 'leche') audio.puff(0.4, 1100, 0.3, 1); if (e.pts && e.move !== 'dyno') audio.chime(Math.round(c.combo)); }
    else if (e.type === 'launch') { audio.launch(); teach('catch', 'Tap when the ring closes to catch'); }
    else if (e.type === 'slip') { hud.call(e.label, 0, 'warn'); if (!e.second) hud.hint(e.tip); audio.slip(); }
    else if (e.type === 'stepup') { if (!e.mantle) hud.call('Step up', 0, 'soft'); audio.puff(0.3, 1200, 0.12, 0.9); }
    else if (e.type === 'stretch') teach('stretch', coarse ? 'Legs are stretching. Tap a foothold or Step up' : 'Legs are stretching. Click a foothold or press F');
    else if (e.type === 'barn') { audio.creak(); teach('barn', coarse ? 'Sidepull: drag the way the arrow points' : 'Sidepull: lean the way the arrow points (A or D)'); }
    else if (e.type === 'save') hud.call('Held the swing', 0, 'soft');
    else if (e.type === 'window') audio.cue();
    else if (e.type === 'early') { hud.call('Too early', 0, 'warn'); audio.tick(); }
    else if (e.type === 'line') { hud.call('Direct line', e.pts, 'big'); audio.chime(8); }
    else if (e.type === 'clip') { hud.call('Clipped', 0, 'soft'); audio.metal(); }
    else if (e.type === 'pitch') { hud.call(`${ROUTES[id].unit} ${e.n} sent`, 300, 'big'); audio.chime(9); save(); }
    else if (e.type === 'fall') { hud.call(/early|catch/.test(e.why) ? e.why : e.how === 'rope' ? 'Whipper!' : e.how === 'sea' ? 'Splashdown!' : 'Onto the pads', 0, 'bad'); if (e.how === 'rope') audio.zip(); save(); }
    else if (e.type === 'hint') hud.hint(e.text); else if (e.type === 'tick') audio.tick();
  }
  c.events.length = 0;
}
/** What the wall tells you. Colour is the kind of hold, arrows and ticks say why a move is needed. */
const WARM = [1, 0.22, 0.04], GO = [0.35, 1, 0.38], PALE = [0.95, 1, 0.92];
function marks() {
  const c = climber, out = [], put = (p, size, col, kind, a) => out.push({ p, size, col, kind, a }); if (mode !== 'play') return out;
  const off = (p, x, y) => [p[0] + x, p[1] + y, p[2] + 0.05], beatT = 0.5 + 0.5 * Math.sin(time * 9);
  if (c.state === 'air') {                                                     // a ring closes onto the hold; green means tap
    const f = c.fly, left = (f.T - c.t) / f.T, open = c.catchOpen, col = f.caught || open ? GO : f.missed ? [1, 0.12, 0.05] : PALE;
    put(f.hold.p, 0.30, f.missed ? [1, 0.12, 0.05] : GO, 0, 0.75); if (!f.caught) put(f.hold.p, 0.31 + Math.max(left, 0) * 1.15, col, 3, 0.98); if (open) put(f.hold.p, 0.36, GO, 2, 0.97);
    return out;
  }
  if (c.state !== 'climb') return out;
  const top = c.hands[c.top].hold, opts = c.options(), near = new Set(), barn = c.barn;
  for (const s of c.steps()) { const hot = c.over || c.gate, col = hot ? WARM : PALE, a = hot ? 0.95 : 0.60; put(off(s.p, 0, 0), 0.15, col, 0, a); put(off(s.p, 0, 0.02 + (hot ? 0.03 * beatT : 0)), hot ? 0.12 : 0.095, col, 6, a); }
  if (c.stretchV > 0.72) for (let k = 0; k < 2; k++) for (let i = 1; i < 5; i++) { const p = c.feet[k].p, t = i / 5; put([p[0] + (c.pel[0] - p[0]) * t, p[1] + (c.pel[1] - p[1]) * t, p[2] + (c.pel[2] - p[2]) * t + 0.12], 0.022, c.over ? WARM : [1, 0.75, 0.3], 7, clamp((c.stretchV - 0.72) * 3) * 0.9); }
  if (barn) { const d = c.leanDir(barn.hold); put(off(barn.hold.p, d * (0.34 + 0.06 * beatT), 0), 0.19, TYPES.sidepull.col, d < 0 ? 4 : 5, 0.98); }
  if (c.coiling && c.target) { const f = c.arc(c.target), k = 1 - 0.45 * clamp(1 - c.charge / 0.64); for (let i = 1; i < 10; i++) { const p = c.arcAt(f, f.T * i / 10 * k); put([p[0], p[1] + 0.35, p[2]], 0.030 + 0.012 * c.charge, c.sweet ? GO : c.shaky ? WARM : PALE, 7, 0.9 - i * 0.05); } }
  for (const { h, r } of opts) {
    near.add(h.id); const T = TYPES[h.type], size = h.type === 'sloper' || h.type === 'dyno' ? 0.27 : h.lip ? 0.30 : 0.215, held = h === c.hands[0].hold || h === c.hands[1].hold, risky = r === 2 && !held && c.risk(h);
    if (h === c.target) { if (c.coiling) put(h.p, size * 1.75, c.sweet ? GO : c.shaky ? [1, 0.12, 0.05] : [1, 0.75, 0.15], 3, c.charge); put(h.p, size * 1.18, T.col, 2, risky ? 0.5 : 0.97); }
    else if (r === 2) put(h.p, size, T.col, 0, held ? 0.22 : risky ? 0.24 : h.y > c.handY - 0.3 ? 0.72 : 0.22);
    else if (h.type === 'dyno') put(h.p, size * 1.1, T.col, 1, 0.9); else put(h.p, size * 0.62, T.col, 0, 0.42);
    if (r === 2 && h.type === 'crack' && top.type === 'crack' && h.y > top.y && h.y < top.y + 0.6) { const g = c.time - c.crackAt; put(h.p, size * 1.45, g >= 0.28 && g <= 1 ? GO : T.col, 8, clamp(g / 0.28) * 0.98); }
  }
  // Looking ahead: small colour dots two or three moves up, so the two lines of a fork can be read from below.
  for (const h of wall.near(c.handY, c.handY + 4.4)) {
    if (!near.has(h.id)) { if (h.type === 'dyno') put(h.p, 0.24, TYPES.dyno.col, 1, 0.55); else put(h.p, 0.10, TYPES[h.type].col, 0, 0.55); }
    if (h.type === 'sidepull' && h !== barn?.hold && !c.locked.has('g' + h.id)) { const d = c.leanDir(h); put(off(h.p, d * 0.30, 0), 0.085, TYPES.sidepull.col, d < 0 ? 4 : 5, 0.72); }
    if (h.type === 'undercling' && !c.cleared.has(h.id)) put(off(h.p, 0, -0.26), 0.085, TYPES.undercling.col, 6, 0.72);
  }
  return out;
}
const extras = (b, j, o) => {
  if (ROUTES[id].fall !== 'rope') return;
  const c = climber, L = []; for (const d of wall.draws) if (Math.abs(d.p[1] - o[1]) < 11) { const l = draw(b, sub(d.p, o), d.n); if (d.clipped) L.unshift(l); }
  const tie = [j.front[0] * 0.13, 0.03, j.front[2] * 0.13], pts = [tie, ...L.slice(0, 4)], e = pts.at(-1); pts.push([e[0] + 0.2, e[1] - 9, e[2] + 0.5]); rope(b, pts, c.state === 'hang' || c.state === 'fall');
};

function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min((now - last) / 1000 || 0.016, 0.1); last = now;
  if (!body.classList.contains('ready')) {
    const p = renderer.prepare(renderer.soft ? 2 : 3); $('bar').style.transform = `scaleX(${p})`; if (p < 1) return; body.classList.add('ready'); if (mode === 'load') { if (demo || Q.has('play')) start(); else setMode('title'); }
  }
  const c = climber;
  if (!paused) {
    const dt = real * c.slow; let n = Math.max(1, Math.ceil(dt / (1 / 70)));
    if (mode === 'play' && !demo) input.update(real);
    for (let i = 0; i < n; i++) {
      if (demo || mode === 'title') pilot.update(dt / n);
      if (c.state === 'climb' || c.state === 'air') { const y = c.pel[1]; floorY = mix(floorY, y - dropBelow(c.route, y), cam.snap ? 1 : ease(4, dt / n)); anchorX = mix(anchorX, c.pel[0], cam.snap ? 1 : ease(0.6, dt / n)); }
      c.floorY = floorY; c.update(dt / n);
    }
    time += dt; events(); puffs.update(dt, cam.eye || [0, 0, 0]);
  }
  slowV = mix(slowV, c.state === 'air' && c.slow < 0.5 ? 1 : 0, ease(9, real)); rush = mix(rush, c.state === 'fall' ? clamp(-c.vel[1] / 14) : 0, ease(6, real));
  renderer.resize(); renderer.stream(c.state === 'fall' || c.state === 'down' ? c.pel[1] - 4 : c.pel[1]);
  const w = canvas.clientWidth, h = canvas.clientHeight; cam.update(c, real, w / h, mode);
  const mesh = bodyMesh.update(c, c.route.kit, extras);
  renderer.render({ cam, time, body: mesh, bodyAt: c.pel, floorY, anchorX, marks: marks(), marksOver: c.state === 'air' || c.coiling, particles: puffs, pump: mode === 'play' ? clamp((c.pump - 0.62) / 0.38) * (0.8 + 0.2 * Math.sin(time * 7)) : 0, slow: slowV, under: 0, rush, splash });
  if (mode === 'play') hud.update(c, demo ? 0 : best[id] || 0, cam, w, h, true);
  audio.update(c, time);
  // Drop resolution on slow machines instead of dropping frames.
  frames.push(now); if (frames.length > 90) { const avg = (now - frames[0]) / 90; frames = []; if (avg > 27 && avg < 90 && renderer.quality > 0.45) { renderer.quality -= 0.2; } }
  if (!paused && mode === 'play') { if ((saved += real) > 5) { saved = 0; save(); } if (cycle && (cycleT += real) > 32) { cycleT = 0; const k = ORDER[(ORDER.indexOf(id) + 1) % ORDER.length]; setRoute(k); mode = 'load'; } }
}

const input = new Input(canvas, { climber: () => climber, cam, active: () => mode === 'play' && !paused && !demo, act, size: () => [canvas.clientWidth, canvas.clientHeight] });
if (renderer) {
  for (const b of document.querySelectorAll('[data-pick]')) b.addEventListener('click', () => { audio.start(); if (b.dataset.pick !== id) setRoute(b.dataset.pick); });
  for (const [b, a] of [['go', 'go'], ['pause', 'pause'], ['resume', 'pause'], ['mute', 'mute'], ['hide', 'hide'], ['help', 'help'], ['how', 'help'], ['closehelp', 'help'], ['restart', 'restart'], ['menu', 'menu']]) $(b).addEventListener('click', (e) => { act(a); e.currentTarget.blur(); });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); location.reload(); });
  addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play' && !demo) pause(true); });
  body.classList.toggle('coarse', coarse); setRoute(id); requestAnimationFrame(frame);
}

/** Debug hook for tests: read state, list holds with screen positions, drive the climber. */
window.__EC = {
  get state() { return mode === 'play' ? climber.state : mode; }, get ready() { return body.classList.contains('ready'); }, get route() { return id; }, get height() { return climber.height; }, get pump() { return climber.pump; }, set pump(v) { climber.pump = v; }, get score() { return Math.round(climber.score); }, get combo() { return climber.combo; },
  get pos() { return [...climber.pel]; }, get moves() { return { ...climber.counts }; }, get hands() { return climber.hands.map((h) => h.hold.id + ':' + h.hold.type); }, get target() { return climber.target && climber.target.id; }, get charge() { return climber.charge; }, get busy() { return climber.busy; }, get floorY() { return floorY; }, get weights() { return { ...climber.w }; }, get chalking() { return climber.act?.kind === 'chalk'; },
  get holds() { return climber.options().map(({ h, r }) => { const q = input.screen(h.p); return { id: h.id, type: h.type, x: h.x, y: h.y, reach: r === 2, dyno: r === 1, sx: q[0], sy: q[1] }; }); }, 
  // Read-only view of the skill rules.
  get slips() { return climber.counts.slip; }, get stepUps() { return climber.counts.step; }, get stretch() { return climber.stretch; }, get overExtended() { return climber.over; }, get gate() { return climber.gate && climber.gate.id; }, get flow() { return climber.flow; }, get haste() { return climber.haste; },
  get barnDoor() { const b = climber.barn; return { active: !!b, hold: b ? b.hold.id : null, lean: b ? climber.leanDir(b.hold) : 0, time: b ? b.t : 0, energy: climber.barnE, swing: climber.swing }; }, get dynoPhase() { return climber.dynoPhase; }, get catchOpen() { return climber.catchOpen; }, get sweet() { return climber.coiling && climber.sweet; },
  get steps() { return climber.steps().map(({ foot, p }) => { const q = input.screen(p); return { foot, x: p[0], y: p[1], sx: q[0], sy: q[1] }; }); }, get forks() { return wall.forks.map((f) => ({ kind: f.kind, y: f.base.y, base: f.base.id, end: f.end.id, easy: f.easy.map((h) => h.id), bold: f.bold.map((h) => h.id), sent: f.done })); },
  get gpu() { return renderer?.gpu; }, screenOf: (p) => input.screen(p),
  setRoute, start, act, freeze: (v) => { paused = v; }, fall: () => climber.fall('Test'), climber: () => climber, get demo() { return demo; }, setDemo: (v) => { demo = v; },
};
