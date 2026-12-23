// Numbers, meters, callouts and the little label on the targeted hold.
import { TYPES } from './wall.js';
import { SEC } from './routes.js';
import { MOVES } from './climber.js';

const MEANING = { jug: 'Jug · Rest', crimp: 'Crimp · Fast', sloper: 'Sloper · Fast', pinch: 'Pinch · Fast', crack: 'Crack · Rhythm', undercling: 'Roof · Step up' };
const $ = (id) => document.getElementById(id), fmt = (n) => Math.round(n).toLocaleString('en-US');
export class Hud {
  constructor() { this.e = Object.fromEntries(['height', 'feet', 'sector', 'pitch', 'pitchbar', 'score', 'best', 'combo', 'combobar', 'pump', 'pumpbar', 'callouts', 'tag', 'veil', 'hint', 'cue'].map((k) => [k, $(k)])); this.pads = [...document.querySelectorAll('#pads button')]; this.last = {}; this.e.dynoLabel = this.pads[1].querySelector('b'); }
  text(k, v) { if (this.last[k] !== v) { this.last[k] = v; this.e[k].textContent = v; } }
  update(c, best, cam, w, h, playing) {
    const r = c.route, s = Math.max(0, Math.floor((c.pel[1] + 0.6) / SEC)), f = Math.min(1, Math.max(0, ((c.pel[1] + 0.6) - s * SEC) / SEC)), t = this.text.bind(this);
    t('height', c.height.toFixed(c.height < 100 ? 1 : 0)); t('feet', fmt(c.height * 3.28084) + ' ft'); t('sector', r.sectors[s % r.sectors.length]); t('pitch', `${r.unit} ${s + 1}`);
    t('score', fmt(c.score)); t('best', 'Best ' + fmt(Math.max(best, c.score))); t('combo', '×' + c.combo.toFixed(1).replace('.0', ''));
    this.e.combo.classList.toggle('hot', c.combo >= 2); this.e.pitchbar.style.transform = `scaleX(${f})`; this.e.combobar.style.transform = `scaleX(${Math.max(0, c.comboT / 9)})`;
    this.e.pumpbar.style.transform = `scaleX(${c.pump})`; this.e.pump.classList.toggle('mid', c.pump > 0.5); this.e.pump.classList.toggle('high', c.pump > 0.78);
    const T = c.state === 'climb' && playing ? c.target : null, tag = this.e.tag;
    if (T) { const q = cam.project(T.p), dy = c.range(T) === 1, sx = q[0] * w, sy = q[1] * h, W = tag.offsetWidth, H = tag.offsetHeight;
      // Sit beside the hold, or below it when there is no room (screen edge or the top HUD).
      let x = sx + (w < 700 ? 26 : 36), y = sy - H / 2;
      if (x + W > w - 8) x = sx - (w < 700 ? 26 : 36) - W;
      if (y < 64 || x < 8 || x + W > w - 8) { x = sx - W / 2; y = sy + (w < 700 ? 26 : 34); }
      x = Math.min(Math.max(x, 8), w - W - 8); y = Math.min(Math.max(y, 64), h - H - 8);
      tag.style.transform = `translate(${x}px, ${y}px)`;
      t('tag', dy || T.type === 'dyno' ? 'Dyno · Hold & catch' : T.lip ? 'Ledge · Step up' : T.type === 'sidepull' ? 'Sidepull · Lean ' + (c.leanDir(T) < 0 ? '←' : '→') : MEANING[T.type] || TYPES[T.type].label);
      tag.style.setProperty('--c', `rgb(${TYPES[T.type].col.map((x) => Math.round(255 * Math.sqrt(x))).join(' ')})`); }
    tag.classList.toggle('on', !!T);
    this.cue(c, cam, w, h, playing);
    const [step, dyno, chalk] = this.pads, air = c.state === 'air', hot = c.over || !!c.gate;
    step.classList.toggle('need', hot); step.style.setProperty('--q', c.gate ? 1 : Math.min(1, c.stretchV));
    dyno.classList.toggle('busy', c.coiling); dyno.classList.toggle('sweet', c.coiling && c.sweet); dyno.classList.toggle('air', air); dyno.classList.toggle('open', c.catchOpen); if (c.coiling) dyno.style.setProperty('--q', c.charge); t('dynoLabel', air ? 'Catch' : 'Dyno');
    chalk.classList.toggle('need', c.pump > 0.6 && c.hands.some((k) => TYPES[k.hold.type].pump < 0));
  }
  /** One small line next to the reason for a move: which way to lean, feet, beat or catch. */
  cue(c, cam, w, h, playing) {
    const e = this.e.cue; let p = null, s = '', k = '';
    if (playing && c.state === 'air') { if (c.catchOpen) { p = c.fly.hold.p; s = 'Now!'; k = 'go'; } }
    else if (playing && c.state === 'climb') {
      if (c.barn) { p = c.barn.hold.p; s = c.leanDir(c.barn.hold) < 0 ? 'Lean left' : 'Lean right'; k = 'blue'; }
      else if (c.gate) { p = c.steps()[1]?.p; s = c.gate.lip ? 'Step up to mantle' : 'Step up under the roof'; k = 'hot'; }
      else if (c.over) { p = c.steps()[1]?.p; s = 'Step up'; k = 'hot'; }
      else if (c.flow > 1) { p = c.hands[c.top].hold.p; s = 'In rhythm ×' + c.flow; k = 'crack'; }
    }
    if (p) { const q = cam.project(p), W = e.offsetWidth, x = Math.min(Math.max(q[0] * w + (k === 'go' ? -W / 2 : 26), 8), w - W - 8); e.style.transform = `translate(${x}px, ${q[1] * h + (k === 'go' ? 34 : -12)}px)`; this.text('cue', s); if (this.cueK !== k) { this.cueK = k; e.className = k; } }
    e.classList.toggle('on', !!p); this.e.tag.classList.toggle('dim', !!p);
  }
  call(label, pts = 0, cls = '') {
    const d = document.createElement('div'), b = document.createElement('b'), box = this.e.callouts; d.className = 'callout ' + cls; b.textContent = label; d.append(b);
    if (pts) { const s = document.createElement('span'); s.textContent = '+' + fmt(pts); d.append(s); }
    box.prepend(d); while (box.children.length > 4) box.lastChild.remove(); setTimeout(() => d.remove(), 2600);
  }
  move(e) { this.call(e.move === 'dyno' ? e.label + '!' : e.label, e.pts, e.move === 'dyno' ? 'big' : e.move === 'chalk' || !e.pts ? 'soft' : ''); }
  hint(t, ms = 1900) { this.e.hint.textContent = t; this.e.hint.classList.add('on'); clearTimeout(this.ht); this.ht = setTimeout(() => this.e.hint.classList.remove('on'), ms); }
  veil(color, ms = 260) { const v = this.e.veil; v.style.background = color; v.classList.add('on'); setTimeout(() => v.classList.remove('on'), ms); }
  clear() { this.e.callouts.replaceChildren(); this.e.hint.classList.remove('on'); }
}
export { MOVES };
