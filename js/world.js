/** Wüstenhintergrund, Oase, Deko sowie Kollisionsabfragen. */
import { state } from './state.js';
import { BAYER, rnd, hex, makeNoise, pxEllipse, seeded } from './pixel.js';
import {
  makeCactus, makeRock, makePalm, PALM_FOOT, makeWell, WELL_FOOT, makeSail, SAIL_FOOT, makeTent, TENT_FOOT,
} from './sprites.js';

const DECOR_SHADOW = 'rgba(120,70,30,0.22)';
const WELL = makeWell(), TENT = makeTent(), SAILS = [0, 1, 2, 3].map(makeSail);

/** Feste Kennzahl je Bauteil, damit jedes seinen eigenen, stabilen Zufallsstrom bekommt. */
const SEED = { pond: 1, ground: 2, shrubs: 3, palms: 4, extraPalms: 5, well: 6, sail: 7, tent: 8, cacti: 9, rocks: 10 };
/** Wie stark jede Oasen-Stufe den Teich wachsen lässt. */
const POND_GROWTH = 0.2;

/**
 * Baut die Wüste. Alles Zufällige hängt am Seed des Spielstands, so dass ein Kauf
 * nur das Gekaufte hinzufügt und der Rest an seinem Platz bleibt.
 */
export function buildWorld() {
  const { W, H, seed, upgrades: up } = state;
  const rng = (part, fn) => seeded(seed + part * 7919, fn);

  const bg = document.createElement('canvas');
  bg.width = W;
  bg.height = H;
  const b = bg.getContext('2d'), img = b.createImageData(W, H), D = img.data;
  const [S0, S1, S2, S3, SL, PB] = ['#ecc98f', '#e0b77b', '#d3a86c', '#c2955a', '#f6dcaa', '#a8794a'].map(hex);
  const [DEEP, MID, SHAL, FOAM, WET] = ['#2f6fb0', '#3f8fd0', '#5fb0e0', '#8fd3ef', '#b98a52'].map(hex);
  const GR = ['#6aa84f', '#4d8a3c', '#8cc960'].map(hex);
  const SH = ['#8f8a3e', '#6e6a2c', '#a9a052'].map(hex);
  const levels = [S2, S1, S0];

  // Teich: Lage hängt nur vom Seed ab, die Größe wächst mit der Oasen-Stufe
  const pr = Math.max(14, Math.min(W, H) * 0.13), grow = 1 + POND_GROWTH * up.oasis;
  const pond = rng(SEED.pond, () => ({ fx: Math.random(), fy: Math.random() }));
  pond.rx = Math.round(Math.min(pr * grow, W / 2 - 34));
  pond.ry = Math.round(Math.min(pr * 0.68 * grow, H / 2 - 40));
  pond.cx = Math.round(pond.rx + 30 + pond.fx * Math.max(0, W - 2 * pond.rx - 60));
  // Der Teich liegt ganz unterhalb des oberen Drittels, damit HUD und Knöpfe ihn nicht verdecken.
  // Auf sehr flachen Bildschirmen rutscht er so weit hoch wie nötig.
  const pondLo = Math.max(pond.ry + 44, Math.ceil(H / 3) + pond.ry), pondHi = H - pond.ry - 30;
  pond.cy = Math.round(Math.min(pondLo, pondHi) + pond.fy * Math.max(0, pondHi - pondLo));
  const waterPx = [];

  rng(SEED.ground, () => {
    const n1 = makeNoise(W, H, 30), n2 = makeNoise(W, H, 9);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const n = n1(x, y), m = n2(x, y);
      const dune = Math.sin((x * 0.8 + y * 0.5) * 0.06 + n * 6);
      const lv = (dune * 0.5 + 0.5) * 2 + (BAYER[y & 3][x & 3] / 16 - 0.47) * 0.9 + (m - 0.5) * 0.5;
      let col = levels[Math.max(0, Math.min(2, Math.round(lv)))];
      const rip = Math.sin(x * 0.32 + y * 0.14 + n * 11 + Math.sin(y * 0.1) * 1.5);
      if (rip > 0.97 && dune > -0.2) col = S3;
      else if (rip < -0.992) col = SL;
      const r = Math.random();
      if (r < 0.006) col = PB; else if (r < 0.01) col = SL;

      const ex = (x - pond.cx) / pond.rx, ey = (y - pond.cy) / pond.ry, ne = Math.sqrt(ex * ex + ey * ey);
      if (ne < 1) {
        const w = ne + (BAYER[y & 3][x & 3] / 16 - 0.5) * 0.14;
        col = w < 0.5 ? DEEP : w < 0.8 ? MID : w < 0.93 ? SHAL : FOAM;
        waterPx.push(x, y);
      } else if (ne < 1.1) col = WET;
      else if (ne < 1.55) {
        const p = 1 - (ne - 1.1) / 0.45;
        if (Math.random() < p * p * 0.85) col = GR[Math.random() * 3 | 0];
      }
      const i = (y * W + x) * 4;
      D[i] = col[0]; D[i + 1] = col[1]; D[i + 2] = col[2]; D[i + 3] = 255;
    }
  });

  // trockene Büsche
  rng(SEED.shrubs, () => {
    const shrubs = Math.round(W * H / 2200);
    for (let s = 0; s < shrubs; s++) {
      const sx = rnd(4, W - 4) | 0, sy = rnd(4, H - 4) | 0;
      const ex = (sx - pond.cx) / pond.rx, ey = (sy - pond.cy) / pond.ry;
      const k = 3 + (Math.random() * 5 | 0), px = [];
      for (let j = 0; j < k; j++) px.push([sx + (rnd(-2, 2.5) | 0), sy + (rnd(-1.5, 2) | 0), Math.random() * 3 | 0]);
      if (ex * ex + ey * ey < 2.6) continue;
      for (const [x, y, c] of px) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const i = (y * W + x) * 4;
        D[i] = SH[c][0]; D[i + 1] = SH[c][1]; D[i + 2] = SH[c][2];
      }
    }
  });
  b.putImageData(img, 0, 0);

  const decor = [];
  const add = (o, shadow) => { decor.push(o); if (shadow) pxEllipse(b, ...shadow, DECOR_SHADOW); };
  const free = (x, y, r) => {
    if (x < 10 + r || x > W - 10 - r || y < 22 || y > H - 6) return false;
    const ex = (x - pond.cx) / (pond.rx + r + 8), ey = (y - pond.cy) / (pond.ry + r + 8);
    if (ex * ex + ey * ey < 1) return false;
    if (x < 100 && y < 55) return false; // HUD freihalten
    if (x > W - 72 && y < 66) return false; // Knöpfe oben rechts freihalten
    return decor.every(o => Math.hypot(o.x - x, o.y - y) >= o.r + r + 12);
  };
  const palm = (x, y) => add(
    { x, y, r: 1, base: y, palm: true, img: makePalm(), dx: x - PALM_FOOT.x, dy: y - PALM_FOOT.y },
    [x + 3, y + 1, 10, 3]);

  // Palmen direkt am Ufer
  const ring = rng(SEED.palms, () => {
    const np = 2 + (Math.random() * 2 | 0), pa = rnd(6.28);
    for (let i = 0; i < np; i++) {
      const a = pa + i * (6.28 / np) + rnd(-0.4, 0.4);
      palm(Math.round(pond.cx + Math.cos(a) * (pond.rx + 4)), Math.round(pond.cy + Math.sin(a) * (pond.ry + 3)));
    }
    return { np, pa };
  });

  // gekaufte Palmen: zweiter, etwas weiterer Ring um die Oase
  let extra = 0;
  for (let k = 0; k < 12 && extra < up.palm; k++) {
    const a = ring.pa + (k * 5 + 0.5) * (6.28 / 12);
    const x = Math.round(pond.cx + Math.cos(a) * (pond.rx + 22)), y = Math.round(pond.cy + Math.sin(a) * (pond.ry + 16));
    if (x < 14 || x > W - 14 || y < 40 || y > H - 6 || (x < 100 && y < 55) || decor.some(o => Math.hypot(o.x - x, o.y - y) < 22)) continue;
    rng(SEED.extraPalms + extra * 31, () => palm(x, y));
    extra++;
  }

  /** Sucht für einen Bau einen freien Platz, zuerst nah an der Oase. */
  const place = (part, r, near) => rng(part, () => {
    for (let t = 0; t < 120; t++) {
      const spread = near ? 1.6 + t * 0.06 : 99, a = rnd(6.28);
      const x = Math.round(near ? pond.cx + Math.cos(a) * (pond.rx + r + 14) * rnd(1, spread) : rnd(12, W - 12));
      const y = Math.round(near ? pond.cy + Math.sin(a) * (pond.ry + r + 10) * rnd(1, spread) : rnd(24, H - 8));
      if (free(x, y, r)) return { x, y };
    }
    return null;
  });

  if (up.well) {
    const p = place(SEED.well, 8, true);
    if (p) add({ x: p.x, y: p.y, r: 8, base: p.y, img: WELL, dx: p.x - WELL_FOOT.x, dy: p.y - WELL_FOOT.y },
      [p.x + 2, p.y, 10, 3]);
  }
  if (up.stall) {
    const p = place(SEED.tent, 15, false);
    if (p) add({ x: p.x, y: p.y, r: 15, base: p.y, img: TENT, dx: p.x - TENT_FOOT.x, dy: p.y - TENT_FOOT.y },
      [p.x + 3, p.y, 17, 3]);
  }
  for (let i = 0; i < up.sail; i++) {
    const p = place(SEED.sail + i * 101, 16, false);
    // Schatten unter dem Tuch, leicht versetzt zur Sonne
    if (p) add({ x: p.x, y: p.y, r: 16, base: p.y, img: SAILS[i % SAILS.length], dx: p.x - SAIL_FOOT.x, dy: p.y - SAIL_FOOT.y },
      [p.x + 4, p.y - 3, 16, 5]);
  }

  // Kakteen
  rng(SEED.cacti, () => {
    const nc = Math.max(3, Math.round(W * H / 13000));
    for (let i = 0; i < nc; i++) for (let t = 0; t < 40; t++) {
      const x = Math.round(rnd(10, W - 10)), y = Math.round(rnd(20, H - 6)), img = makeCactus();
      if (!free(x, y, 5)) continue;
      add({ x, y, r: 5, base: y, img, dx: x - 5, dy: y - 13 }, [x + 3, y, 5, 2]);
      break;
    }
  });

  // Felsen
  rng(SEED.rocks, () => {
    const nr = Math.max(2, Math.round(W * H / 15000));
    for (let i = 0; i < nr; i++) for (let t = 0; t < 40; t++) {
      const w = 7 + (Math.random() * 5 | 0), h = 5 + (Math.random() * 3 | 0);
      const x = Math.round(rnd(10, W - 10)), y = Math.round(rnd(14, H - 8)), img = makeRock(w, h);
      if (!free(x, y, w / 2)) continue;
      add({ x, y, r: w / 2, base: y + h / 2, img, dx: Math.round(x - w / 2 - 1), dy: Math.round(y - h / 2 - 1) },
        [x + 2, y + 2, Math.round(w / 2), Math.round(h / 2)]);
      break;
    }
  });

  const palmCount = decor.filter(d => d.palm).length;
  Object.assign(state, { bg, pond, waterPx, decor, palmCount });
}

/* ---------- Kollision ---------- */

export function blocked(x, y) {
  const { pond, decor } = state;
  const ex = (x - pond.cx) / (pond.rx + 8), ey = (y - pond.cy) / (pond.ry + 3);
  if (ex * ex + ey * ey < 1) return true;
  return decor.some(o => Math.abs(o.x - x) < o.r + 9 && Math.abs(o.base - y) < 5);
}

export function pathClear(pts) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 3));
    for (let k = 1; k <= n; k++) if (blocked(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n)) return false;
  }
  return true;
}

/**
 * Knick-Pfad aus einem schrägen Stück (genau 45°) und einem geraden Stück, wie in
 * klassischen Pixelspielen mit acht Laufrichtungen. `diagFirst` legt fest, ob das
 * Kamel erst schräg oder erst gerade läuft. Liegt das Ziel genau gerade oder genau
 * schräg, bleibt nur ein Stück übrig.
 */
export function lpath(x0, y0, x1, y1, diagFirst) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.min(Math.abs(dx), Math.abs(dy));
  const sx = Math.sign(dx) * d, sy = Math.sign(dy) * d;
  const mid = diagFirst ? [x0 + sx, y0 + sy] : [x1 - sx, y1 - sy];
  return [[x0, y0], mid, [x1, y1]].filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
}
