/** Kamel-Verhalten: Spawnen, Umherlaufen, Trinken, Dösen. */
import { state } from './state.js';
import { rnd } from './pixel.js';
import { PAL_WEIGHTS, BACTRIAN_PAL_WEIGHTS, RARE_PALS, BACTRIAN_RARE_PALS, FRAME, CAMEL_SPRITES, BACTRIAN_SPRITES, BABY_SPRITES, BABY_BACTRIAN_SPRITES } from './sprites.js';
import { blocked, pathClear, lpath } from './world.js';
import { tread, trailScore } from './trails.js';
import { areaCamelCap, STALL_BASE, STALL_STEP } from './economy.js';
import { NEED_STATUS, THINK_TIME, showBubble, updateBubble } from './needs.js';

/** Obergrenze für Kamele: so viele, wie der Stall fasst, höchstens so viele, wie in die Wüste passen. */
export const maxCamels = () => Math.min(areaCamelCap(), STALL_BASE + STALL_STEP * (state.upgrades.stall ?? 0));

const NAMES = ['Kurt', 'Hildegard', 'Brösel', 'Frieda', 'Höcker-Horst', 'Sandra', 'Karl', 'Lotti', 'Mustafa',
  'Wüsten-Willi', 'Dünen-Dieter', 'Gisela', 'Bruno', 'Oase-Olga', 'Fatima', 'Paul', 'Zimtstern', 'Helmut',
  'Saharah', 'Knut', 'Dattel', 'Trudi', 'Erwin', 'Krümel', 'Ilse', 'Yusuf', 'Rudi', 'Mila', 'Ottokar', 'Sternchen'];
let nameIdx = Math.random() * NAMES.length | 0;
const BACTRIAN_NAMES = ['Batu', 'Zottel', 'Gobi-Gustav', 'Doppel-Dora', 'Temür', 'Flauschi', 'Steppen-Stefan',
  'Wolle', 'Altai', 'Zwei-Höcker-Hanna', 'Puschel', 'Bolor', 'Tundra-Toni', 'Mähnchen', 'Oyuna', 'Filz-Fritz'];
let bactrianIdx = Math.random() * BACTRIAN_NAMES.length | 0;

/** Kamelarten. Trampeltiere haben zwei Höcker, ernten mehr und haben seltener Durst. */
export const KINDS = {
  dromedar: { label: 'Dromedar', names: () => NAMES[(nameIdx++) % NAMES.length], pals: PAL_WEIGHTS, rare: RARE_PALS, sprites: CAMEL_SPRITES, babySprites: BABY_SPRITES, thirst: 1 },
  trampeltier: { label: 'Trampeltier', names: () => BACTRIAN_NAMES[(bactrianIdx++) % BACTRIAN_NAMES.length], pals: BACTRIAN_PAL_WEIGHTS, rare: BACTRIAN_RARE_PALS, sprites: BACTRIAN_SPRITES, babySprites: BABY_BACTRIAN_SPRITES, thirst: 0.6 },
};
export const kindOf = c => KINDS[c.kind] ?? KINDS.dromedar;

/** So oft kommt ein Kamel in einer seltenen Farbe zur Welt oder in die Wüste. */
export const RARE_CHANCE = 0.03;
/** Bezeichnung der seltenen Farbe ("Goldenes") oder undefined bei gewöhnlichem Fell. */
export const rareLabel = c => kindOf(c).rare[c.pal];
/** "Goldenes Dromedar", "Trampeltier" ... */
export const kindLabel = c => [rareLabel(c), kindOf(c).label].filter(Boolean).join(' ');

/** Zufälliges Fell der Art: meist gewöhnlich, mit RARE_CHANCE eine seltene Farbe. */
function randomPal(K) {
  const rare = Object.keys(K.rare);
  if (rare.length && Math.random() < RARE_CHANCE) return +rare[Math.random() * rare.length | 0];
  return K.pals[Math.random() * K.pals.length | 0];
}

export const STATUS = { walk: 'schlendert', idle: 'guckt rum', sit: 'döst', drink: 'trinkt', ...NEED_STATUS };

/* ---------- Entscheidungen ---------- */

function setPath(c, pts, after = null) {
  c.path = pts.slice(1).map(([x, y]) => ({ x, y }));
  c.after = after;
  c.state = 'walk';
}

/** Wie stark Kamele vorhandene Wege bevorzugen (0 = gar nicht). */
const TRAIL_PULL = 1;

/**
 * Sucht ein paar mögliche Ziele und nimmt meist das, wohin schon ein Weg führt.
 * So laufen Kamele gern auf Trampelpfaden, und die werden immer deutlicher.
 */
function wander(c) {
  const { W, H } = state;
  let best = null, bestScore = -1, found = 0;
  for (let t = 0; t < 30 && found < 5; t++) {
    const R = 90;
    const tx = Math.max(12, Math.min(W - 12, c.x + rnd(-R, R)));
    const ty = Math.max(20, Math.min(H - 6, c.y + rnd(-R, R)));
    if (Math.abs(tx - c.x) + Math.abs(ty - c.y) < 15 || blocked(tx, ty)) continue;
    for (const hFirst of [true, false]) {
      const pts = lpath(c.x, c.y, tx, ty, hFirst);
      if (!pathClear(pts)) continue;
      const score = trailScore(pts) * TRAIL_PULL + rnd(0.3);
      if (score > bestScore) { best = pts; bestScore = score; }
      found++;
    }
  }
  if (best) setPath(c, best);
  return !!best;
}

/**
 * Erst zeigen, dann handeln: Das Kamel bleibt kurz stehen und zeigt eine Blase.
 * Der schon geplante Schritt (Weg zur Oase, Hinlegen, ...) wird so lange in `plan`
 * geparkt und startet, wenn die Blase ihre Zeit um hat.
 */
function announce(c, kind) {
  c.plan = { state: c.state, t: c.t };
  c.state = kind;
  c.t = THINK_TIME[kind];
  showBubble(c, kind);
}

function tryDrink(c) {
  const { W, H } = state, { cx, cy, rx, ry } = state.pond;
  const spots = [0, 1].map(side => {
    const oy = rnd(-0.3, 0.3) * ry, ext = rx * Math.sqrt(1 - (oy / ry) ** 2) + 9;
    return { x: side === 0 ? cx - ext : cx + ext, y: cy + oy, face: side === 0 ? 0 : 2 };
  });
  spots.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y));
  for (const s of spots) {
    if (s.x < 12 || s.x > W - 12 || s.y < 20 || s.y > H - 6) continue;
    const opts = [false, true].map(h => lpath(c.x, c.y, Math.round(s.x), Math.round(s.y), h)).filter(pathClear);
    if (!opts.length) continue;
    // lieber den schon ausgetretenen Weg zum Wasser
    const pts = opts.reduce((a, b) => trailScore(b) * TRAIL_PULL + rnd(0.2) > trailScore(a) * TRAIL_PULL + rnd(0.2) ? b : a);
    setPath(c, pts, { state: 'drink', dir: s.face });
    announce(c, 'durst');
    return true;
  }
  return false;
}

/** Fohlen bleiben in der Nähe der Mutter: liegt sie zu weit weg, läuft es zu ihr. */
function followMom(c) {
  const m = c.mom;
  if (!m || !state.camels.includes(m) || Math.hypot(m.x - c.x, m.y - c.y) < 22) return false;
  for (let t = 0; t < 8; t++) {
    const tx = Math.round(m.x + rnd(-14, 14)), ty = Math.round(m.y + rnd(-6, 6));
    if (blocked(tx, ty)) continue;
    const pts = lpath(c.x, c.y, tx, ty, Math.random() < 0.5);
    if (pathClear(pts)) { setPath(c, pts); return true; }
  }
  return false;
}

function decide(c) {
  if (c.thirst > 1 && tryDrink(c)) return;
  if (c.grow > 0 && Math.random() < 0.8 && followMom(c)) return;
  if (c.state === 'sit') { c.state = 'idle'; c.t = rnd(1.5, 3); return; }
  if (c.tired > 1) { c.state = 'sit'; c.t = rnd(8, 20); return announce(c, 'muede'); }
  const r = Math.random();
  if (r < 0.5 && wander(c)) { if (Math.random() < 0.3) announce(c, 'neugier'); return; }
  if (r < 0.55 && c.petT <= 0) { c.state = 'idle'; c.t = rnd(1, 2); return announce(c, 'kuscheln'); }
  if (r < 0.9) { c.state = 'idle'; c.t = rnd(2, 6); return; }
  c.state = 'sit';
  c.t = rnd(6, 14);
}

/* ---------- Spawnen ---------- */

function newCamel(x, y, saved = null, kind = 'dromedar') {
  kind = saved?.kind in KINDS ? saved.kind : kind;
  const K = KINDS[kind];
  const c = {
    kind,
    x, y,
    dir: Math.random() * 4 | 0,
    state: 'idle', t: rnd(0.5, 3),
    path: [], after: null,
    anim: 0, lastF: -1, tail: 0,
    thirst: rnd(0, 0.9), thirstRate: 1 / rnd(45, 100),
    tired: rnd(0, 0.8), tiredRate: 1 / rnd(50, 110),
    bubble: null, plan: null,
    name: saved?.name ?? K.names(),
    pal: saved?.pal in K.sprites ? saved.pal : randomPal(K),
    petT: 0,
    speed: kind === 'trampeltier' ? rnd(6, 8) : rnd(7, 10), // Trampeltiere trotten gemütlicher
    grow: Math.max(0, +saved?.grow || 0), // Sekunden, bis ein Fohlen erwachsen ist; 0 = erwachsen
    mom: null,
  };
  state.camels.push(c);
  return c;
}

/**
 * Verteilt die Kamele beim Start über die Wüste: die gespeicherten
 * oder, bei einem neuen Stall, `n` frische.
 */
export function spawnInitial(saved, n) {
  const { W, H, camels } = state;
  const list = saved?.length ? saved : Array.from({ length: n }, () => null);
  for (const s of list) for (let t = 0; t < 60; t++) {
    const x = rnd(14, W - 14), y = rnd(22, H - 8);
    if (t < 59 && (blocked(x, y) || camels.some(c => Math.hypot(c.x - x, c.y - y) < 20))) continue;
    const c = newCamel(Math.round(x), Math.round(y), s);
    if (Math.random() < 0.3) { c.state = 'sit'; c.t = rnd(3, 15); }
    break;
  }
}

/** Lässt ein Kamel der Art `kind` vom Bildschirmrand hereinlaufen. Gibt das Kamel oder null zurück. */
export function spawnFromEdge(kind = 'dromedar') {
  const { W, H } = state;
  if (state.camels.length >= maxCamels()) return null;
  for (let t = 0; t < 30; t++) {
    const side = Math.random() * 4 | 0;
    let x, y, tx, ty;
    if (side === 0) { x = -12; y = rnd(20, H - 14); tx = rnd(20, W * 0.4); ty = y; }
    else if (side === 1) { x = W + 12; y = rnd(20, H - 14); tx = rnd(W * 0.6, W - 20); ty = y; }
    else if (side === 2) { x = rnd(20, W - 20); y = -4; tx = x; ty = rnd(26, H * 0.4); }
    else { x = rnd(20, W - 20); y = H + 20; tx = x; ty = rnd(H * 0.6, H - 8); }
    [x, y, tx, ty] = [x, y, tx, ty].map(Math.round);
    if (blocked(tx, ty)) continue;
    const pts = [[x, y], [tx, ty]];
    if (!pathClear(pts)) continue;
    const c = newCamel(x, y, null, kind);
    setPath(c, pts);
    return c;
  }
  return null;
}

/** Nach einem Resize: Kamele in die neue Welt einpassen. */
export function relocateCamels() {
  const { W, H } = state;
  for (const c of state.camels) {
    c.x = Math.max(12, Math.min(W - 12, c.x));
    c.y = Math.max(20, Math.min(H - 6, c.y));
    for (let t = 0; t < 60 && blocked(c.x, c.y); t++) { c.x = rnd(14, W - 14); c.y = rnd(22, H - 8); }
    c.path = []; c.after = null; c.state = 'idle'; c.t = rnd(0.5, 2); c.plan = null;
  }
}

/* ---------- Nachwuchs ---------- */

/** So lange bleibt ein Fohlen klein. */
export const GROW_TIME = 240;

export const isAdult = c => !(c.grow > 0);

/**
 * Zwei erwachsene Kamele bekommen ein Fohlen, wenn im Stall Platz ist. Die Mutter ist
 * bevorzugt eines, das gerade an der Oase trinkt. Der Vater ist von derselben Art, das Fohlen
 * auch. Das Fell kommt von Mutter oder Vater (auch eine seltene Farbe vererbt sich), selten
 * auch eine ganz neue Farbe der Art. Gibt das Fohlen oder null zurück.
 */
export function tryBreed() {
  const adults = state.camels.filter(isAdult);
  if (adults.length < 2 || state.camels.length >= maxCamels()) return null;
  const sameKind = (a, b) => (a.kind ?? 'dromedar') === (b.kind ?? 'dromedar');
  const canPair = adults.filter(c => adults.some(o => o !== c && sameKind(o, c)));
  if (!canPair.length) return null;
  const drinking = canPair.filter(c => c.state === 'drink');
  const pool = drinking.length ? drinking : canPair;
  const mom = pool[Math.random() * pool.length | 0];
  const others = adults.filter(c => c !== mom && sameKind(c, mom));
  const dad = others[Math.random() * others.length | 0];
  const K = kindOf(mom);
  for (let t = 0; t < 30; t++) {
    const x = Math.round(mom.x + rnd(-12, 12)), y = Math.round(mom.y + rnd(2, 8));
    if (x < 12 || x > state.W - 12 || y < 20 || y > state.H - 6 || blocked(x, y)) continue;
    const r = Math.random();
    const pal = r < 0.1 ? randomPal(K) : r < 0.55 ? mom.pal : dad.pal;
    const baby = newCamel(x, y, { pal, grow: GROW_TIME, kind: mom.kind });
    baby.mom = mom;
    baby.dir = mom.dir;
    baby.speed = mom.speed * 1.15;
    for (const c of [mom, dad, baby]) state.hearts.push({ x: c.x, y: c.y - 6, t: 0 });
    return { baby, mom, dad };
  }
  return null;
}

/**
 * Nach einem Kauf, der die Wüste verändert: nur Kamele umsetzen, die jetzt in einem
 * Bau stehen, und Wege abbrechen, die durch einen Bau führen. Alle anderen laufen weiter.
 */
export function settleCamels() {
  const { W, H } = state;
  for (const c of state.camels) {
    if (blocked(c.x, c.y)) {
      for (let t = 0; t < 60 && blocked(c.x, c.y); t++) { c.x = rnd(14, W - 14); c.y = rnd(22, H - 8); }
      c.path = [];
    }
    if (c.path.length && !pathClear([[c.x, c.y], ...c.path.map(p => [p.x, p.y])])) {
      c.path = []; c.after = null; c.state = 'idle'; c.t = rnd(0.5, 2);
    }
    if (c.state === 'walk' && !c.path.length) { c.state = 'idle'; c.t = rnd(0.5, 2); }
  }
}

/**
 * Reaktion aufs Antippen: Herz und manchmal stehenbleiben.
 * Gibt true zurück, wenn das Kamel gerade Lust auf Streicheln hatte (dann gibt es Datteln).
 */
export function pet(c, cooldown) {
  state.hearts.push({ x: c.x, y: c.y - 6, t: 0 });
  if (c.bubble?.kind === 'kuscheln') c.bubble = null;
  const happy = c.petT <= 0;
  if (happy) c.petT = cooldown;
  if (c.state === 'walk' && Math.random() < 0.4) {
    c.state = 'idle'; c.t = rnd(2, 4); c.path = []; c.after = null;
  }
  return happy;
}

/* ---------- Update ---------- */

export function camelFrame(c) {
  if (c.state === 'walk') return Math.floor(c.anim) % 4;
  if (c.state === 'sit') return FRAME.SIT;
  if (c.state === 'drink') return FRAME.DRINK;
  return FRAME.STAND;
}

function leavePrint(c, f) {
  const horiz = c.dir % 2 === 0, sg = c.dir === 2 ? -1 : 1;
  state.prints.push(horiz
    ? { x: Math.round(c.x + (f === 0 ? -4 : 3) * sg), y: Math.round(c.y) + (f === 0 ? 0 : 1), t: 0 }
    : { x: Math.round(c.x) + (f === 0 ? -2 : 2), y: Math.round(c.y), t: 0 });
  if (state.prints.length > 700) state.prints.shift();
}

/**
 * Blickrichtung beim Laufen. Es gibt nur Sprites für vier Richtungen: Schräg laufende
 * Kamele zeigen die Seitenansicht, nur fast senkrecht laufende die Front oder den Rücken.
 */
const walkDir = (dx, dy) => Math.abs(dx) * 2 >= Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3);

export function updateCamel(c, dt) {
  c.thirst += dt * c.thirstRate * kindOf(c).thirst * (state.upgrades.well ? 0.6 : 1);
  c.petT -= dt;
  if (c.grow > 0) { c.grow -= dt; if (c.grow <= 0) { c.grow = 0; c.mom = null; c.grewUp = true; } }
  c.t -= dt;
  c.tired = Math.max(0, c.tired + dt * (c.state === 'sit' ? -c.tiredRate * 6 : c.tiredRate));
  updateBubble(c, dt);
  if (Math.random() < dt * (c.state === 'walk' ? 0.8 : 0.5)) c.tail ^= 1;

  if (c.state === 'walk') {
    let step = c.speed * dt;
    const x0 = c.x, y0 = c.y;
    while (step > 0 && c.path.length) {
      const wp = c.path[0], dx = wp.x - c.x, dy = wp.y - c.y, dist = Math.hypot(dx, dy);
      if (dist <= step) { c.x = wp.x; c.y = wp.y; step -= dist; c.path.shift(); c.anim += dist / 4; continue; }
      c.x += dx / dist * step; c.y += dy / dist * step; c.dir = walkDir(dx, dy);
      c.anim += step / 4;
      step = 0;
    }
    tread(c.x, c.y, c.dir, Math.hypot(c.x - x0, c.y - y0), c.grow > 0 ? 0.5 : 1); // Fohlen treten leichter auf
    const f = Math.floor(c.anim) % 4;
    if (f !== c.lastF && (f === 0 || f === 2)) leavePrint(c, f);
    c.lastF = f;
    if (!c.path.length) {
      if (c.after) { c.state = c.after.state; c.dir = c.after.dir; c.t = rnd(4, 7); c.after = null; }
      else { c.state = 'idle'; c.t = rnd(1, 4); }
    }
  } else if (c.t <= 0) {
    if (c.plan) { c.state = c.plan.state; c.t = c.plan.t; c.plan = null; return; }
    if (c.state === 'drink') {
      c.thirst = 0;
      if (Math.random() < 0.5) { c.state = 'idle'; c.t = 0; return announce(c, 'zufrieden'); }
    }
    decide(c);
  }
}
