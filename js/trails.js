/**
 * Trampelpfade: Jeder Schritt drückt den Sand ein wenig fest. Wo viele Kamele
 * dieselbe Strecke laufen, wird daraus ein sichtbarer Weg, den der Wind langsam
 * wieder verweht. Kamele laufen lieber auf vorhandenen Wegen, so verdichten sie sich.
 */
import { state } from './state.js';
import { BAYER } from './pixel.js';

/** So viel Abnutzung hinterlässt ein Kamel pro gelaufenem Pixel in der Mitte seiner Spur. */
const STEP_WEAR = 0.06;
/** Nach so vielen Sekunden ohne Kamel ist ein Weg nur noch halb so deutlich. */
const HALF_LIFE = 8 * 60;
/** Während du weg bist, verweht höchstens so viel Zeit die Wege. */
const OFFLINE_CAP_S = HALF_LIFE;
/** So oft wird die Wegeschicht neu gezeichnet bzw. gespeichert (Sekunden). */
const REDRAW_EVERY = 0.5;
const SAVE_EVERY = 10;
const SAVE_KEY = 'kamelstall-trails-v1';

/** Querprofil der Spur: Beine links und rechts, also zwei Rillen mit festgetretener Mitte. */
const ACROSS_H = [[-2, 0.25], [-1, 0.6], [0, 1], [1, 1], [2, 0.6], [3, 0.25]];               // läuft waagerecht: Spur in y
const ACROSS_V = [[-3, 0.3], [-2, 0.9], [-1, 0.7], [0, 0.6], [1, 0.7], [2, 0.9], [3, 0.3]]; // läuft senkrecht: Spur in x

/* Farben: leicht festgetreten, deutlicher Weg, und der aufgeworfene Rand. */
const TINT = [[140, 88, 40, 0.16], [140, 88, 40, 0.3]];
const CORE = [190, 140, 86];
const CORE_DARK = [172, 124, 74];
const RIM = [248, 224, 176, 0.6];

let W = 0, H = 0;
let wear = new Float32Array(0);
let decayT = 1, redrawT = 0, saveT = SAVE_EVERY;
let pending = null; // geladener Stand, bis die Welt ihre Größe kennt

export const trails = {
  canvas: document.createElement('canvas'),
  dirty: true,
};
const tctx = trails.canvas.getContext('2d');

const idx = (x, y) => y * W + x;

/** Abnutzung an einem Weltpixel, 0..1. */
export function wearAt(x, y) {
  x = Math.round(x); y = Math.round(y);
  return x >= 0 && y >= 0 && x < W && y < H ? wear[idx(x, y)] : 0;
}

/** Ein Kamel ist `dist` Pixel in Richtung `dir` gelaufen und steht jetzt bei (x, y). */
export function tread(x, y, dir, dist, weight = 1) {
  const cx = Math.round(x), cy = Math.round(y), amt = STEP_WEAR * dist * weight;
  const horiz = dir % 2 === 0;
  for (const [o, w] of horiz ? ACROSS_H : ACROSS_V) {
    const px = horiz ? cx : cx + o, py = horiz ? cy + o : cy;
    if (px < 0 || py < 0 || px >= W || py >= H) continue;
    const i = idx(px, py);
    wear[i] = Math.min(1, wear[i] + amt * w * (1.15 - wear[i]));
  }
}

/** Mittlere Abnutzung entlang eines Pfads aus Punkten [[x, y], ...]: wie "ausgetreten" er ist. */
export function trailScore(pts) {
  let sum = 0, n = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const k = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2));
    for (let s = 1; s <= k; s++) {
      const x = x0 + (x1 - x0) * s / k, y = y0 + (y1 - y0) * s / k;
      sum += Math.max(wearAt(x, y), wearAt(x, y + 1), wearAt(x, y - 1));
      n++;
    }
  }
  return n ? sum / n : 0;
}

/**
 * Passt die Wegeschicht an eine neue Weltgröße an. Bestehende Wege werden
 * mitskaliert, damit sie nach einem Drehen des Handys grob an ihrem Platz bleiben.
 */
export function resizeTrails() {
  const nw = state.W, nh = state.H;
  if (nw === W && nh === H && !pending) return;
  const src = pending ?? { w: W, h: H, data: wear };
  const next = new Float32Array(nw * nh);
  if (src.w && src.h) {
    for (let y = 0; y < nh; y++) {
      const sy = Math.min(src.h - 1, Math.floor(y * src.h / nh));
      for (let x = 0; x < nw; x++) next[y * nw + x] = src.data[sy * src.w + Math.min(src.w - 1, Math.floor(x * src.w / nw))];
    }
  }
  W = nw; H = nh; wear = next; pending = null;
  if (src.coarse) smooth();
  trails.canvas.width = W;
  trails.canvas.height = H;
  trails.dirty = true;
}

/** Ein Weichzeichner-Durchgang, damit grob gespeicherte Wege nicht treppig aussehen. */
function smooth() {
  const out = new Float32Array(wear.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const w = dx || dy ? 1 : 2;
      s += wear[yy * W + xx] * w; n += w;
    }
    out[y * W + x] = s / n;
  }
  wear = out;
}

function decay(seconds) {
  const f = 0.5 ** (seconds / HALF_LIFE);
  for (let i = 0; i < wear.length; i++) {
    const v = wear[i];
    if (v) wear[i] = v < 0.004 ? 0 : v * f;
  }
}

export function updateTrails(dt) {
  decayT -= dt;
  if (decayT <= 0) { decay(1 - decayT); decayT = 1; }
  redrawT -= dt;
  if (redrawT <= 0) { redrawT = REDRAW_EVERY; trails.dirty = true; }
  saveT -= dt;
  if (saveT <= 0) { saveT = SAVE_EVERY; saveTrails(); }
}

/** Zeichnet die Wege mit Bayer-Raster, damit sie zur Pixel-Optik passen. */
export function drawTrails() {
  if (!trails.dirty || !W) return trails.canvas;
  trails.dirty = false;
  const img = tctx.createImageData(W, H), D = img.data;
  const set = (i, [r, g, b, a = 1]) => { D[i] = r; D[i + 1] = g; D[i + 2] = b; D[i + 3] = a * 255; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v0 = wear[idx(x, y)];
    if (v0 < 0.06) continue;
    const v = v0 + (BAYER[y & 3][x & 3] / 16 - 0.47) * 0.22, i = idx(x, y) * 4;
    if (v > 0.42) set(i, v > 0.75 && (x + y) % 5 === 0 ? CORE_DARK : CORE);
    else if (v > 0.24) {
      // Rand eines festen Wegs: aufgeworfener, hellerer Sand
      const edge = v0 > 0.3 && (wearAt(x, y - 1) > 0.5 || wearAt(x, y + 1) > 0.5 || wearAt(x - 1, y) > 0.5 || wearAt(x + 1, y) > 0.5);
      set(i, edge ? RIM : TINT[1]);
    } else if (v > 0.1) set(i, TINT[0]);
  }
  tctx.putImageData(img, 0, 0);
  return trails.canvas;
}

/* ---------- Speichern ---------- */

/**
 * Speichert die Wege grob (2×2 Pixel je Wert, 16 Stufen) als Text,
 * lange Strecken ohne Weg werden zu "(Anzahl)" zusammengefasst.
 */
export function saveTrails() {
  if (!W) return;
  try {
    const w = Math.ceil(W / 2), h = Math.ceil(H / 2);
    let s = '';
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = Math.max(wearAt(2 * x, 2 * y), wearAt(2 * x + 1, 2 * y), wearAt(2 * x, 2 * y + 1), wearAt(2 * x + 1, 2 * y + 1));
      s += Math.min(15, Math.round(v * 15)).toString(16);
    }
    s = s.replace(/0{4,}/g, m => `(${m.length})`);
    localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, t: Date.now(), w, h, s }));
  } catch { /* ohne Speicher eben ohne */ }
}

/** Lädt gespeicherte Wege; sie werden beim nächsten resizeTrails() eingesetzt. */
export function loadTrails() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (!d || d.v !== 1 || !(d.w > 0 && d.h > 0) || typeof d.s !== 'string') return;
    const s = d.s.replace(/\((\d+)\)/g, (_, n) => '0'.repeat(+n));
    if (s.length !== d.w * d.h) return;
    const data = Float32Array.from(s, ch => parseInt(ch, 16) / 15 || 0);
    // Wind weht auch, wenn du weg bist
    const away = Math.min(OFFLINE_CAP_S, Math.max(0, (Date.now() - d.t) / 1000));
    const f = 0.5 ** (away / HALF_LIFE);
    for (let i = 0; i < data.length; i++) data[i] *= f;
    pending = { w: d.w, h: d.h, data, coarse: true };
  } catch { /* kaputter Stand: frische Wüste */ }
}

addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveTrails(); });
addEventListener('pagehide', saveTrails);
