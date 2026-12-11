/**
 * Datteln-Wirtschaft: Ertrag der Palmen, Streichel-Bonus, Kamelpreise,
 * Speichern im Browser und Offline-Fortschritt.
 */
import { state } from './state.js';
import { rnd } from './pixel.js';

/* ---------- Balance ---------- */

/** Grundertrag der Oase in Datteln pro Sekunde, auch ohne Kamele. */
const BASE_RATE = 0.6;
/** Jedes Kamel hilft beim Ernten und bringt so viel zusätzlich pro Sekunde. */
const RATE_PER_CAMEL = 0.2;
/** Mit so vielen Kamelen startet ein neuer Stall. */
export const START_CAMELS = 4;
/** Preis des ersten gekauften Kamels und Faktor, um den jedes weitere teurer wird. */
const CAMEL_BASE_COST = 10;
const CAMEL_COST_GROWTH = 1.2;
/** Ein Kamel gibt erst nach dieser Pause wieder Datteln fürs Streicheln. */
export const PET_COOLDOWN = 5;
/** Offline-Fortschritt zählt höchstens so lange. */
const OFFLINE_CAP_S = 8 * 3600;
/** Kürzere Abwesenheiten bekommen keine Meldung. */
const OFFLINE_MIN_S = 60;

const SAVE_KEY = 'kamelstall-save-v1';

/* ---------- Werte ---------- */

export const rate = () => BASE_RATE + RATE_PER_CAMEL * state.camels.length;

/** Preis für das nächste Kamel, wächst mit jedem Kamel über dem Startbestand. */
export const camelCost = () =>
  Math.round(CAMEL_BASE_COST * CAMEL_COST_GROWTH ** Math.max(0, state.camels.length - START_CAMELS));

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
      camels: state.camels.map(c => ({ name: c.name, pal: c.pal })),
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
