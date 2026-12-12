/** Einstiegspunkt: Setup, Eingabe, Resize und Game-Loop. */
import { state } from './state.js';
import { rnd } from './pixel.js';
import { camelBox } from './sprites.js';
import { buildWorld } from './world.js';
import {
  spawnInitial, spawnFromEdge, relocateCamels, settleCamels, updateCamel, pet, maxCamels, tryBreed, rareLabel,
} from './camels.js';
import { Renderer } from './render.js';
import { loadTrails, resizeTrails, updateTrails } from './trails.js';
import {
  START_CAMELS, PET_COOLDOWN, rate, camelCost, bactrianCost, bactrianUnlocked, petBonus, earn, trySpend, updateHarvest,
  popup, fmt, fmtDuration, save, load, applyOffline,
  UPGRADES, level, upgradeCost, upgradeMax, buyUpgrade, BREED_EVERY,
} from './economy.js';

const canvas = document.getElementById('c');
const countEl = document.getElementById('count');
const datesEl = document.getElementById('dates');
const rateEl = document.getElementById('rate');
const hintEl = document.getElementById('hint');
const addBtn = document.getElementById('add');
const costEl = document.getElementById('cost');
const add2Btn = document.getElementById('add2');
const cost2El = document.getElementById('cost2');
const toastEl = document.getElementById('toast');
const buildBtn = document.getElementById('build');
const shopEl = document.getElementById('shop');
const shopList = document.getElementById('shop-list');

const renderer = new Renderer(canvas);
let weedT = 8;
let saveT = 10;
let breedT = rnd(...BREED_EVERY);

const hideHint = () => hintEl.classList.add('hidden');

function updateCount() {
  const n = state.camels.length;
  countEl.textContent = `Stall: ${n}/${maxCamels()} Kamele`;
}

/** Datteln, Ertrag und Kaufknopf; läuft jeden Frame, schreibt aber nur bei Änderungen ins DOM. */
let hudCache = '';
function updateHud() {
  const full = state.camels.length >= maxCamels();
  const cost = camelCost(), cost2 = bactrianCost(), unlocked = bactrianUnlocked();
  const key = `${Math.floor(state.dates)}|${state.camels.length}|${full}|${unlocked}`;
  if (key === hudCache) return;
  hudCache = key;
  if (add2Btn.hidden === unlocked) {
    // Meldung nur, wenn die Trampeltiere während des Spielens dazukommen, nicht beim Laden
    if (unlocked && add2Btn.dataset.init) showToast('Neu in der Wüste: <b>Trampeltiere</b>!<br>Zwei Höcker, dreifache Ernte.<br><small>Tippen zum Schließen</small>');
    add2Btn.hidden = !unlocked;
    document.body.style.setProperty('--shop-top', `${document.getElementById('buttons').getBoundingClientRect().bottom + 12}px`);
  }
  add2Btn.dataset.init = 1;
  cost2El.textContent = full ? 'STALL VOLL' : `${fmt(cost2)} DATTELN`;
  add2Btn.disabled = full || state.dates < cost2;
  datesEl.textContent = `${fmt(state.dates)} Datteln`;
  rateEl.textContent = `+${fmt(rate(), true)} pro Sek.`;
  costEl.textContent = full ? 'STALL VOLL' : `${fmt(cost)} DATTELN`;
  addBtn.disabled = full || state.dates < cost;
  updateShop();
}

/* ---------- Bau-Menü ---------- */

shopList.innerHTML = UPGRADES.map(u => `
  <div class="row">
    <div class="info"><b>${u.name}</b> <span class="lvl" id="lvl-${u.id}"></span><p>${u.desc}</p></div>
    <button class="px buy" id="buy-${u.id}" data-id="${u.id}"></button>
  </div>`).join('');

function updateShop() {
  if (shopEl.hidden) return;
  for (const u of UPGRADES) {
    const lv = level(u.id), max = upgradeMax(u), done = lv >= max, cost = upgradeCost(u);
    document.getElementById(`lvl-${u.id}`).textContent = `${lv}/${max}`;
    const btn = document.getElementById(`buy-${u.id}`);
    btn.textContent = done ? 'FERTIG' : `${fmt(cost)} D`;
    btn.disabled = done || state.dates < cost;
  }
}

function toggleShop(open = shopEl.hidden) {
  shopEl.hidden = !open;
  if (open) hideHint();
  buildBtn.setAttribute('aria-expanded', open);
  hudCache = '';
}
buildBtn.addEventListener('click', () => toggleShop());
document.getElementById('shop-x').addEventListener('click', () => toggleShop(false));
addEventListener('keydown', e => { if (e.key === 'Escape') toggleShop(false); });

shopList.addEventListener('click', e => {
  const u = UPGRADES.find(x => x.id === e.target.closest('.buy')?.dataset.id);
  if (!u || !buyUpgrade(u)) return;
  buildWorld();
  settleCamels();
  state.prints.length = 0;
  hudCache = '';
  updateCount();
  save();
});

function showToast(html) {
  toastEl.innerHTML = html;
  toastEl.hidden = false;
}
toastEl.addEventListener('click', () => { toastEl.hidden = true; });

/* ---------- Loop ---------- */

function tickList(list, dt, maxT) {
  for (let i = list.length - 1; i >= 0; i--) {
    list[i].t += dt;
    if (list[i].t > maxT) list.splice(i, 1);
  }
}

function update(dt) {
  state.time += dt;
  for (const c of state.camels) {
    updateCamel(c, dt);
    if (c.grewUp) {
      c.grewUp = false;
      popup(c.x, c.y - 18, `${c.name} ist groß!`);
      hudCache = '';
    }
  }

  breedT -= dt;
  if (breedT <= 0) {
    breedT = rnd(...BREED_EVERY);
    const born = tryBreed();
    if (born) {
      popup(born.baby.x, born.baby.y - 14, rareLabel(born.baby) && !rareLabel(born.mom) && !rareLabel(born.dad) ? 'Seltenes Fohlen!' : 'Nachwuchs!');
      updateCount();
      hudCache = '';
      save();
    }
  }
  tickList(state.prints, dt, 30);
  tickList(state.hearts, dt, 1.4);
  tickList(state.drops, dt, 1.6);
  tickList(state.popups, dt, 1.2);
  updateHarvest(dt);
  updateTrails(dt);

  saveT -= dt;
  if (saveT <= 0) { saveT = 10; save(); }

  weedT -= dt;
  if (weedT <= 0) {
    weedT = rnd(18, 40);
    state.weeds.push({ x: -8, y: rnd(20, state.H - 10), vx: rnd(22, 34), b: 0 });
  }
  for (let i = state.weeds.length - 1; i >= 0; i--) {
    const w = state.weeds[i];
    w.x += w.vx * dt;
    w.b += dt * 7;
    if (w.x > state.W + 10) state.weeds.splice(i, 1);
  }

  if (state.selected) {
    state.selT -= dt;
    if (state.selT <= 0) state.selected = null;
  }
}

let last = performance.now();
function frame(now) {
  update(Math.min(0.05, (now - last) / 1000));
  last = now;
  renderer.render();
  updateHud();
  requestAnimationFrame(frame);
}

/* ---------- Eingabe ---------- */

function camelAt(ex, ey) {
  const px = ex / state.S, py = ey / state.S;
  const hits = state.camels.filter(c => {
    const b = camelBox(c);
    return px >= b.x - 2 && px <= b.x + b.w + 2 && py >= b.y - 2 && py <= b.y + b.h + 2;
  });
  hits.sort((a, b) => b.y - a.y);
  return hits[0] ?? null;
}

canvas.addEventListener('pointerdown', e => {
  const c = camelAt(e.clientX, e.clientY);
  state.selected = c;
  if (c) {
    state.selT = 5;
    if (pet(c, PET_COOLDOWN)) {
      const n = petBonus();
      earn(n);
      popup(c.x + 14, c.y - 4, `+${fmt(n)}`);
    }
    hideHint();
  }
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') state.hovered = camelAt(e.clientX, e.clientY);
});
canvas.addEventListener('pointerleave', () => { state.hovered = null; });
function buyCamel(kind, cost) {
  if (state.camels.length >= maxCamels() || state.dates < cost) return;
  const c = spawnFromEdge(kind);
  if (!c) return;
  trySpend(cost);
  if (rareLabel(c)) {
    const to = c.path.at(-1) ?? c;
    popup(to.x, to.y - 18, 'Seltenes Kamel!');
  }
  updateCount();
  save();
}
addBtn.addEventListener('click', () => buyCamel('dromedar', camelCost()));
add2Btn.addEventListener('click', () => buyCamel('trampeltier', bactrianCost()));

addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
addEventListener('pagehide', save);

/* ---------- Resize ---------- */

/**
 * Größe eines Welt-Pixels in CSS-Pixeln. Wächst nur langsam mit dem Bildschirm
 * (Handy 2, Laptop/Full-HD 3, große Monitore 4) – mehr Platz heißt also vor allem mehr Wüste.
 */
const PX_PER_SCALE_STEP = 360;
const pixelScale = (w, h) => Math.max(2, Math.min(4, Math.round(Math.min(w, h) / PX_PER_SCALE_STEP)));

function resize(first) {
  const iw = innerWidth, ih = innerHeight;
  state.DPR = Math.min(2, devicePixelRatio || 1);
  state.S = pixelScale(iw, ih);
  state.W = Math.ceil(iw / state.S);
  state.H = Math.ceil(ih / state.S);
  renderer.resize(iw, ih);
  buildWorld();
  resizeTrails();
  state.prints.length = 0;
  if (first) {
    spawnInitial(saved?.camels, START_CAMELS);
    if (saved) {
      const { gain, away } = applyOffline(saved.t);
      for (const c of state.camels) if (c.grow > 0) c.grow = Math.max(1, c.grow - away); // Fohlen wachsen auch, wenn du weg bist
      if (gain >= 1) showToast(`Während du weg warst (${fmtDuration(away)}),<br>haben deine Kamele <b>${fmt(gain)} Datteln</b> geerntet.<br><small>Tippen zum Schließen</small>`);
    }
  } else relocateCamels();
  updateCount();
}

let resizeTimer;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => resize(false), 200);
});

const saved = load();
loadTrails();
resize(true);
save();
setTimeout(hideHint, 9000);
requestAnimationFrame(frame);
