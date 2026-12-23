// Numbers, meters, callouts and the little label on the targeted hold.
import { TYPES } from './wall.js';
import { SEC } from './routes.js';
import { MOVES } from './climber.js';

const $ = (id) => document.getElementById(id), fmt = (n) => Math.round(n).toLocaleString('en-US');
export class Hud {
  constructor() { this.e = Object.fromEntries(['height', 'feet', 'sector', 'pitch', 'pitchbar', 'score', 'best', 'combo', 'combobar', 'pump', 'pumpbar', 'callouts', 'tag', 'veil', 'hint'].map((k) => [k, $(k)])); this.pads = [...document.querySelectorAll('#pads button')]; this.last = {}; }
  text(k, v) { if (this.last[k] !== v) { this.last[k] = v; this.e[k].textContent = v; } }
  update(c, best, cam, w, h, playing) {
    const r = c.route, s = Math.max(0, Math.floor((c.pel[1] + 0.6) / SEC)), f = Math.min(1, Math.max(0, ((c.pel[1] + 0.6) - s * SEC) / SEC)), t = this.text.bind(this);
    t('height', c.height.toFixed(c.height < 100 ? 1 : 0)); t('feet', fmt(c.height * 3.28084) + ' ft'); t('sector', r.sectors[s % r.sectors.length]); t('pitch', `${r.unit} ${s + 1}`);
    t('score', fmt(c.score)); t('best', 'Best ' + fmt(Math.max(best, c.score))); t('combo', '×' + c.combo.toFixed(1).replace('.0', ''));
    this.e.combo.classList.toggle('hot', c.combo >= 2); this.e.pitchbar.style.transform = `scaleX(${f})`; this.e.combobar.style.transform = `scaleX(${Math.max(0, c.comboT / 9)})`;
    this.e.pumpbar.style.transform = `scaleX(${c.pump})`; this.e.pump.classList.toggle('mid', c.pump > 0.5); this.e.pump.classList.toggle('high', c.pump > 0.78);
    const T = c.state === 'climb' && playing ? c.target : null, tag = this.e.tag;
    if (T) { const q = cam.project(T.p), dy = c.range(T) === 1; this.e.tag.style.transform = `translate(${q[0] * w > w - 175 ? q[0] * w - 34 - tag.offsetWidth : q[0] * w + (w < 700 ? 24 : 34)}px, ${q[1] * h - 13}px)`; t('tag', dy ? 'Dyno' : T.lip ? 'Ledge' : TYPES[T.type].label); tag.style.setProperty('--c', `rgb(${TYPES[T.type].col.map((x) => Math.round(255 * Math.sqrt(x))).join(' ')})`); }
    tag.classList.toggle('on', !!T);
    if (c.state === 'climb') { const held = c.hands.map((k) => k.hold), op = c.options(), on = {
      dyno: op.some((o) => o.h.type === 'dyno' && o.r === 1) || (c.target && c.range(c.target) === 1),
      gaston: held.some((x) => x.type === 'sidepull' && !c.locked.has('g' + x.id)) || op.some((o) => o.r === 2 && o.h.type === 'sidepull' && !c.used.has(o.h.id)),
      leche: held.some((x) => ['crack', 'undercling'].includes(x.type) && !c.locked.has('l' + x.id)) || op.some((o) => o.r === 2 && o.h.type === 'crack' && !c.used.has(o.h.id)),
      heel: held.some((x) => x.lip && c.mantled !== x) || (c.heelT <= 0 && !!c.heelHold()), chalk: c.pump > 0.4,
    }; for (const b of this.pads) { b.classList.toggle('can', !!on[b.dataset.act]); b.classList.toggle('busy', c.coiling && b.dataset.act === 'dyno'); } if (c.coiling) this.pads[0].style.setProperty('--q', c.charge); }
  }
  call(label, pts = 0, cls = '') {
    const d = document.createElement('div'), b = document.createElement('b'), box = this.e.callouts; d.className = 'callout ' + cls; b.textContent = label; d.append(b);
    if (pts) { const s = document.createElement('span'); s.textContent = '+' + fmt(pts); d.append(s); }
    box.prepend(d); while (box.children.length > 4) box.lastChild.remove(); setTimeout(() => d.remove(), 2600);
  }
  move(e) { this.call(e.move === 'dyno' ? e.label + '!' : e.label, e.pts, e.move === 'dyno' ? 'big' : e.move === 'chalk' || !e.pts ? 'soft' : ''); }
  hint(t) { this.e.hint.textContent = t; this.e.hint.classList.add('on'); clearTimeout(this.ht); this.ht = setTimeout(() => this.e.hint.classList.remove('on'), 1900); }
  veil(color, ms = 260) { const v = this.e.veil; v.style.background = color; v.classList.add('on'); setTimeout(() => v.classList.remove('on'), ms); }
  clear() { this.e.callouts.replaceChildren(); this.e.hint.classList.remove('on'); }
}
export { MOVES };
