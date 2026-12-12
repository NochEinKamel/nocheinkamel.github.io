/**
 * Datteln-Wirtschaft: Ertrag der Palmen, Streichel-Bonus, Kamelpreise,
 * Speichern im Browser und Offline-Fortschritt.
 */
import { state } from './state.js';
import { rnd } from './pixel.js';

/* ---------- Balance ---------- */

/** Jede Palme wirft so viele Datteln pro Sekunde ab, auch ohne Kamele. */
const RATE_PER_PALM = 0.3;
/** Jedes Kamel hilft beim Ernten und bringt so viel zusätzlich pro Sekunde. */
const RATE_PER_CAMEL = 0.2;
/** Mit so vielen Kamelen startet ein neuer Stall. */
export const START_CAMELS = 4;
/** Preis des ersten gekauften Kamels und Faktor, um den jedes weitere teurer wird. */
const CAMEL_BASE_COST = 10;
const CAMEL_COST_GROWTH = 1.2;
/** Trampeltiere: teurer, ernten dafür dreimal so viel wie ein Dromedar. */
const BACTRIAN_BASE_COST = 120;
const BACTRIAN_COST_GROWTH = 1.3;
const BACTRIAN_HARVEST = 3;
/** Ab so vielen je geernteten Datteln kommen Trampeltiere in die Wüste. */
export const BACTRIAN_UNLOCK = 100;
/** Ein Kamel gibt erst nach dieser Pause wieder Datteln fürs Streicheln. */
export const PET_COOLDOWN = 5;
/** Offline-Fortschritt zählt höchstens so lange. */
const OFFLINE_CAP_S = 8 * 3600;
/** Kürzere Abwesenheiten bekommen keine Meldung. */
const OFFLINE_MIN_S = 60;

const SAVE_KEY = 'kamelstall-save-v1';

/* ---------- Werte ---------- */

/**
 * Die Bauten. `max` ist die höchste Stufe, `cost` wächst je Stufe um `growth`.
 * Die Wirkung steckt in rate() und in camels.js (Durst, Platz im Stall).
 */
export const UPGRADES = [
  { id: 'palm', name: 'Palme', desc: 'Noch eine Palme an der Oase: +0,3 Datteln pro Sek.', base: 30, growth: 1.8, max: 6 },
  { id: 'stall', name: 'Stall', desc: 'Ein Zelt für die Herde: +6 Plätze für Kamele.', base: 50, growth: 2.2, max: 8 },
  { id: 'sail', name: 'Schattensegel', desc: 'Ausgeruhte Kamele ernten fleißiger: +15 % auf alles.', base: 90, growth: 2.4, max: 4 },
  { id: 'well', name: 'Brunnen', desc: 'Frisches Wasser: Kamele ernten 50 % mehr und haben seltener Durst.', base: 150, growth: 3, max: 3 },
  { id: 'oasis', name: 'Größere Oase', desc: 'Der Teich wächst: +25 % auf alles.', base: 300, growth: 3.5, max: 3 },
];

export const level = id => state.upgrades[id] ?? 0;
export const upgradeCost = u => Math.round(u.base * u.growth ** level(u.id));

/** Kamelplätze: 10 im Grundbestand, 6 mehr je Stall-Stufe, gedeckelt durch die Fläche der Wüste. */
export const STALL_BASE = 10, STALL_STEP = 6;
export const areaCamelCap = () => Math.max(30, Math.round(state.W * state.H / 6000));

/** Höchste sinnvolle Stufe; der Stall endet, sobald die Wüste keine Kamele mehr fasst. */
export function upgradeMax(u) {
  if (u.id !== 'stall') return u.max;
  return Math.min(u.max, Math.ceil((areaCamelCap() - STALL_BASE) / STALL_STEP));
}

/** Kauft eine Stufe, wenn genug Datteln da sind. */
export function buyUpgrade(u) {
  if (level(u.id) >= upgradeMax(u) || !trySpend(upgradeCost(u))) return false;
  state.upgrades[u.id] = level(u.id) + 1;
  return true;
}

export const rate = () => {
  // Fohlen ernten noch nicht mit, erst wenn sie groß sind; Trampeltiere zählen dreifach
  const workers = state.camels.reduce((n, c) => n + (c.grow > 0 ? 0 : c.kind === 'trampeltier' ? BACTRIAN_HARVEST : 1), 0);
  const camels = RATE_PER_CAMEL * workers * (1 + 0.5 * level('well'));
  const bonus = (1 + 0.25 * level('oasis')) * (1 + 0.15 * level('sail'));
  return (RATE_PER_PALM * state.palmCount + camels) * bonus;
};

const countKind = kind => state.camels.filter(c => (c.kind ?? 'dromedar') === kind).length;

/** Preis für das nächste Dromedar, wächst mit jedem Dromedar über dem Startbestand. */
export const camelCost = () =>
  Math.round(CAMEL_BASE_COST * CAMEL_COST_GROWTH ** Math.max(0, countKind('dromedar') - START_CAMELS));

/** Preis für das nächste Trampeltier, wächst mit jedem Trampeltier. */
export const bactrianCost = () => Math.round(BACTRIAN_BASE_COST * BACTRIAN_COST_GROWTH ** countKind('trampeltier'));

/** Trampeltiere gibt es, sobald genug Datteln geerntet wurden oder schon eines im Stall steht. */
export const bactrianUnlocked = () => state.totalDates >= BACTRIAN_UNLOCK || countKind('trampeltier') > 0;

/** Alle so viele Sekunden (zufällig dazwischen) gibt es Nachwuchs, wenn Platz im Stall ist. */
export const BREED_EVERY = [70, 130];

/** Bonus fürs Streicheln: eine Sekunde Ertrag, mindestens eine Dattel. */
export const petBonus = () => Math.max(1, Math.round(rate()));

export function earn(n) {
  state.dates += n;
  state.totalDates += n;
}

export function trySpend(n) {
  if (state.dates < n) return false;
  state.dates -= n;
  return true;
}

/* ---------- Palmen ---------- */

/**
 * Verteilt den laufenden Ertrag auf die Palmen. Jede Palme sammelt still
 * und lässt alle paar Sekunden eine Dattel fallen, die den Betrag gutschreibt.
 */
export function updateHarvest(dt) {
  const palms = state.decor.filter(d => d.palm);
  if (!palms.length) { earn(rate() * dt); return; }
  const share = rate() * dt / palms.length;
  for (const p of palms) {
    p.acc = (p.acc ?? 0) + share;
    p.dropT = (p.dropT ?? rnd(1, 4)) - dt;
    if (p.dropT > 0) continue;
    p.dropT = rnd(2.5, 5);
    const amount = p.acc;
    p.acc = 0;
    earn(amount);
    const x = p.x + Math.round(rnd(-7, 7));
    state.drops.push({ x, y0: p.y - 20, y1: p.y + Math.round(rnd(1, 5)), t: 0 });
    popup(x, p.y - 22, `+${fmt(amount, true)}`);
  }
}

export function popup(x, y, text) {
  state.popups.push({ x, y, text, t: 0 });
  if (state.popups.length > 40) state.popups.shift();
}

/* ---------- Anzeige ---------- */

const nfInt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const nfOne = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const nfBig = new Intl.NumberFormat('de-DE', { notation: 'compact', maximumFractionDigits: 2 });

/** Deutsche Zahl, ab einer Million kompakt. Mit `frac` bei kleinen Zahlen eine Nachkommastelle. */
export function fmt(n, frac = false) {
  if (n >= 1e6) return nfBig.format(n);
  if (frac && n < 10) return nfOne.format(n);
  return nfInt.format(Math.floor(n));
}

/* ---------- Speichern ---------- */

export function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      v: 1,
      t: Date.now(),
      dates: state.dates,
      totalDates: state.totalDates,
      seed: state.seed,
      upgrades: state.upgrades,
      camels: state.camels.map(c => ({ name: c.name, pal: c.pal, kind: c.kind, grow: Math.ceil(c.grow) || undefined })),
    }));
  } catch { /* privater Modus oder Speicher voll: dann eben ohne */ }
}

/** Lädt den Spielstand. Gibt null zurück, wenn es keinen gibt. */
export function load() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (!d || d.v !== 1) return null;
    state.dates = +d.dates || 0;
    state.totalDates = +d.totalDates || 0;
    if (Number.isFinite(d.seed)) state.seed = d.seed >>> 0;
    for (const u of UPGRADES) state.upgrades[u.id] = Math.max(0, Math.min(u.max, d.upgrades?.[u.id] | 0));
    return { camels: Array.isArray(d.camels) ? d.camels : [], t: +d.t || Date.now() };
  } catch {
    return null;
  }
}

/** Schreibt den Ertrag der Abwesenheit gut. Gibt die Datteln zurück oder 0 bei zu kurzer Pause. */
export function applyOffline(savedAt) {
  const away = Math.min(OFFLINE_CAP_S, (Date.now() - savedAt) / 1000);
  if (!(away >= OFFLINE_MIN_S)) return { gain: 0, away: 0 };
  const gain = rate() * away;
  earn(gain);
  return { gain, away };
}

/** "3 Std. 12 Min." bzw. "5 Min." */
export function fmtDuration(s) {
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  return h ? `${h} Std. ${m} Min.` : `${Math.max(1, m)} Min.`;
}
