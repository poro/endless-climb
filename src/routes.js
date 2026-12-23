// The four crags: light, rock, sector names and the shape of the wall as a pure function of position.
// World axes: x right along the wall, y up, z out of the wall towards the camera.
import { norm, noise1, noise2, hash, ss } from './math.js';

export const SEC = 16;                                                       // metres per pitch
export const ROUTES = {
  'el-capitan': {
    id: 'el-capitan', index: 0, name: 'El Capitan', place: 'Yosemite Valley, California', tag: 'Granite big wall, lead rope', unit: 'Pitch',
    sectors: ['Freeblast', 'Heart Ledges', 'Hollow Flake', 'The Monster', 'El Cap Spire', 'Texas Flake', 'Boot Flake', 'Great Roof', 'Changing Corners', 'Headwall'],
    fall: 'rope', kit: 'granite', lean: 0.55, relief: 1.0, corner: 1.7, flute: 0, rock: 0, drop: 0, wind: 0.7, waves: 0,
    sun: norm([-0.66, 0.56, 0.50]), sunCol: [3.5, 2.75, 1.85], amb: [0.46, 0.60, 0.88], bounce: [0.30, 0.24, 0.15], zen: [0.10, 0.27, 0.66], hor: [0.60, 0.74, 0.90], glow: [1.0, 0.72, 0.40],
    cA: [0.56, 0.43, 0.275], cB: [0.40, 0.335, 0.26], cC: [0.66, 0.40, 0.16], streak: [0.13, 0.12, 0.115], strata: 0, streaks: 0.75, bump: 1.0, fog: 900, exposure: 0.66, cloud: 0.35,
    bag: ['ladder', 'crack', 'dyno', 'ladder', 'gaston', 'crack', 'heel'],
  },
  mallorca: {
    id: 'mallorca', index: 1, name: 'Es Pontas', place: 'Mallorca, Balearic Islands', tag: 'Deep-water solo above the sea', unit: 'Sector',
    sectors: ['Sea Cave', 'The Arch', 'Honey Wall', 'Tufa Curtain', 'Psicobloc', 'Cova del Diablo', 'Sun Lip', 'The Keystone'],
    fall: 'sea', kit: 'beach', lean: 1.7, relief: 0.9, corner: 1.3, flute: 0.22, rock: 1, drop: 30, base: 5.5, wind: 0.3, waves: 1,
    sun: norm([-0.72, 0.52, 0.42]), sunCol: [3.7, 2.95, 2.0], amb: [0.50, 0.60, 0.80], bounce: [0.16, 0.24, 0.22], zen: [0.07, 0.26, 0.68], hor: [0.62, 0.80, 0.92], glow: [1.0, 0.80, 0.50],
    cA: [0.68, 0.39, 0.135], cB: [0.55, 0.40, 0.23], cC: [0.74, 0.27, 0.065], streak: [0.23, 0.19, 0.16], strata: 0.35, streaks: 0.6, bump: 1.15, fog: 1500, exposure: 0.66, cloud: 0.30,
    bag: ['ladder', 'dyno', 'gaston', 'ladder', 'heel', 'crack', 'dyno'],
  },
  fontainebleau: {
    id: 'fontainebleau', index: 2, name: 'Fontainebleau', place: 'Forêt de Fontainebleau, France', tag: 'Sandstone bouldering over pads', unit: 'Problem',
    sectors: ['Bas Cuvier', 'La Marie-Rose', "L'Éléphant", 'Cul de Chien', 'Franchard Isatis', 'Apremont', 'Rocher Canon', 'Le Toit'],
    fall: 'pads', kit: 'forest', lean: 0.95, relief: 1.15, corner: 1.1, flute: 0, rock: 2, drop: 5.2, base: 0.15, wind: 0.25, waves: 0,
    sun: norm([-0.58, 0.60, 0.55]), sunCol: [3.9, 2.85, 1.55], amb: [0.32, 0.43, 0.50], bounce: [0.20, 0.20, 0.07], zen: [0.12, 0.34, 0.70], hor: [0.42, 0.54, 0.34], glow: [0.95, 0.66, 0.26],
    cA: [0.42, 0.325, 0.21], cB: [0.25, 0.215, 0.17], cC: [0.46, 0.29, 0.12], streak: [0.17, 0.18, 0.13], strata: 0.30, streaks: 0.45, bump: 0.8, fog: 230, exposure: 0.70, cloud: 0.3,
    bag: ['heel', 'ladder', 'gaston', 'dyno', 'ladder', 'heel', 'crack'],
  },
  patagonia: {
    id: 'patagonia', index: 3, name: 'Fitz Roy', place: 'Patagonia, Argentina', tag: 'Alpine cracks and huge dynos', unit: 'Pitch',
    sectors: ['Brecha de los Italianos', 'La Silla', 'Franco-Argentina', 'Afanassieff', 'Goretta Pillar', 'Casarotto', 'Supercanaleta', 'Summit Ridge'],
    fall: 'rope', kit: 'alpine', lean: 0.65, relief: 1.35, corner: 2.0, flute: 0, rock: 3, drop: 0, wind: 1, waves: 0,
    sun: norm([-0.74, 0.44, 0.48]), sunCol: [3.9, 2.70, 1.60], amb: [0.42, 0.57, 0.90], bounce: [0.30, 0.34, 0.42], zen: [0.07, 0.20, 0.54], hor: [0.62, 0.73, 0.88], glow: [1.2, 0.74, 0.40],
    cA: [0.47, 0.335, 0.235], cB: [0.29, 0.265, 0.26], cC: [0.60, 0.31, 0.12], streak: [0.10, 0.10, 0.115], strata: 0, streaks: 0.55, bump: 1.35, fog: 800, exposure: 0.68, cloud: 1,
    bag: ['crack', 'dyno', 'ladder', 'crack', 'gaston', 'dyno', 'heel'],
  },
};
export const ORDER = Object.keys(ROUTES);

/** The line of the climb wanders gently across the face. */
export const pathX = (y) => 1.9 * noise1(y * 0.045, 11) + 0.7 * noise1(y * 0.13, 12);
/** Left arete: past it the wall drops away and the view opens. */
export const areteX = (y) => -3.0 + pathX(y) * 0.35 + 0.9 * noise1(y * 0.08, 5) + 0.35 * noise1(y * 0.45, 6);

/** How far the rock stands out at (x, y). */
export function wallZ(r, x, y) {
  const u = y / SEC, s = Math.floor(u), f = u - s, A = s < 0 ? r.lean * 0.3 : r.lean * (0.75 + 0.5 * hash(s, 3));
  let z = A * (f < 0.955 ? Math.pow(f / 0.955, 1.35) : 1 - ss(0.955, 1, f));  // leans out, then a lip
  const far = ss(0.5, 2.4, Math.abs(x - pathX(y)));                         // calm near the line, wild elsewhere
  const rr = r.relief;
  z += rr * 1.5 * noise2(x * 0.21, y * 0.10, 1) * (0.25 + 0.75 * far);
  const e = noise2(x * 0.42 + 0.18 * y * 0.42, y * 0.20, 7);
  z += rr * (0.24 - Math.abs(e) * 1.1) * (0.22 + 0.78 * far);
  z += rr * 0.13 * noise2(x * 1.5, y * 0.9, 2);
  if (r.flute) z += r.flute * Math.pow(Math.abs(Math.sin(x * 2.3 + 1.6 * noise2(x * 0.3, y * 0.16, 21))), 3) * (0.35 + 0.65 * far) * ss(-0.2, 0.35, noise2(x * 0.4, y * 0.09, 22) + 0.1);
  const cr = 4.3 + 1.5 * noise1(y * 0.05, 9) + 0.25 * noise1(y * 0.6, 8);     // open-book corner on the right
  z += r.corner * ss(cr, cr + 0.5, x) * (0.75 + 0.5 * noise1(y * 0.09, 14));
  const d = areteX(y) - x;
  if (d > 0) { const q = Math.min(d, 1.8); z -= (q * q * 1.25 + q * 0.35) * (1 + 0.55 * noise2(y * 0.16, q * 0.35, 41) + 0.22 * noise2(y * 0.6, q * 0.9, 42)) + 38 * Math.max(0, d - 1.8); }
  return z;
}
export function wallN(r, x, y, h = 0.14) {
  return norm([wallZ(r, x - h, y) - wallZ(r, x + h, y), wallZ(r, x, y - h) - wallZ(r, x, y + h), 2 * h]);
}
/** Height above the sea or the forest floor. It saturates, so the drop stays dramatic but never dull. */
export const dropBelow = (r, y) => (r.drop ? r.drop * (1 - Math.exp(-Math.max(y, -r.drop) / r.drop)) + r.base : 1e4);
