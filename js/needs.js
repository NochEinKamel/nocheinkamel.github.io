/**
 * Bedürfnisse und Denkblasen: Bevor ein Kamel etwas tut, weil es Durst hat, müde ist
 * oder neugierig wird, zeigt es kurz eine Pixel-Blase mit einem Symbol über dem Kopf.
 */
import { gridFrom, toCanvas } from './pixel.js';
import { BABY_SCALE } from './sprites.js';

const INK = '#5a3418', PAPER = '#fff3d6';

/** Symbole, je 7×6 Pixel. */
const ICONS = {
  durst: [['...b...', '..bbb..', '.bbbbb.', '.wbbbb.', '.bwbbb.', '..bbb..'], { b: '#3a9be0', w: '#c8ecff' }],
  muede: [['zzzz...', '...z...', '..z....', '.z..zzz', 'zzzz.z.', '....zzz'], { z: '#6a5acd' }],
  neugier: [['..qqq..', '.q...q.', '....q..', '...q...', '.......', '...q...'], { q: '#c0702a' }],
  kuscheln: [['.rr.rr.', 'rwrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'], { r: '#e8433a', w: '#ffd0c8' }],
  zufrieden: [['...nnnn', '...n..n', '...n..n', '.nnn.nn', 'nnnnnnn', '.nn..n.'], { n: '#3c8a3a' }],
};

/** Was das Kamel gerade fühlt; erscheint auch im Namensschild. */
export const NEED_STATUS = {
  durst: 'hat Durst',
  muede: 'ist müde',
  neugier: 'wird neugierig',
  kuscheln: 'will gestreichelt werden',
  zufrieden: 'ist zufrieden',
};

/** Leere Blase: 11×9 Körper mit runden Ecken, darunter ein Zipfel. Gesamt 11×11. */
const FRAME = [
  '.kkkkkkkkk.',
  'kpppppppppk',
  'kpppppppppk',
  'kpppppppppk',
  'kpppppppppk',
  'kpppppppppk',
  'kpppppppppk',
  'kpppppppppk',
  '.kkkkpkkkk.',
  '....kpk....',
  '.....k.....',
];

function makeBubble([rows, colors]) {
  const g = gridFrom(FRAME);
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== '.') g[y + 1][x + 2] = ch; }));
  return toCanvas(g, { k: INK, p: PAPER, ...colors });
}

const BUBBLES = Object.fromEntries(Object.entries(ICONS).map(([k, v]) => [k, makeBubble(v)]));
export const BUBBLE_W = 11, BUBBLE_H = 11;

/** Wie lange eine Blase stehen bleibt, bevor das Kamel loslegt (Sekunden). */
export const THINK_TIME = { durst: 1.4, muede: 1.3, neugier: 0.9, kuscheln: 4, zufrieden: 1.6 };

/** Zeigt eine Blase über dem Kamel. `linger` hält sie noch kurz, wenn es schon losläuft. */
export function showBubble(c, kind, linger = 0.5) {
  c.bubble = { kind, t: 0, dur: THINK_TIME[kind] + linger };
}

export function updateBubble(c, dt) {
  if (!c.bubble) return;
  c.bubble.t += dt;
  if (c.bubble.t >= c.bubble.dur) c.bubble = null;
}

/** Kopfspitze eines Kamels in Welt-Pixeln (passend zu den Sprites in sprites.js, Fohlen kleiner). */
function headOf(c) {
  const dy = c.state === 'sit' ? 4 : 0, side = c.dir % 2 === 0, k = c.grow > 0 ? BABY_SCALE : 1;
  return {
    x: c.x + (side ? (c.dir === 0 ? 6 : -6) : 0) * k,
    y: c.y - (16 - (side ? 1 : 2) - dy) * k,
  };
}

/**
 * Zeichnet alle Blasen in die Welt (niedrige Auflösung). Die Blase sitzt über dem Kopf:
 * bei der Seitenansicht vorn, bei Front- und Rückansicht mittig.
 */
export function drawBubbles(wx, camels) {
  for (const c of camels) {
    const b = c.bubble;
    if (!b) continue;
    const img = BUBBLES[b.kind], head = headOf(c);
    // aufploppen: erst 2 px tiefer, dann sanft wippen; am Ende verblassen
    const pop = b.t < 0.08 ? 2 : b.t < 0.16 ? 1 : 0;
    const bob = b.t > 0.3 && Math.floor(b.t * 2.5) % 2 ? -1 : 0;
    wx.globalAlpha = Math.max(0, Math.min(1, (b.dur - b.t) / 0.25));
    wx.drawImage(img, Math.round(head.x - (BUBBLE_W >> 1)), Math.round(head.y - BUBBLE_H - 1 + pop + bob));
  }
  wx.globalAlpha = 1;
}
