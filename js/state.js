/**
 * Gemeinsamer, veränderlicher Zustand der Szene.
 * Alle Koordinaten in Welt-Pixeln (vor der Skalierung um S).
 */
export const state = {
  // Viewport
  W: 0,      // Weltbreite in Pixeln
  H: 0,      // Welthöhe in Pixeln
  S: 2,      // Skalierungsfaktor Welt -> CSS-Pixel
  DPR: 1,    // devicePixelRatio (gedeckelt)
  time: 0,   // laufende Zeit in Sekunden

  // Welt
  bg: null,       // vorgerenderter Hintergrund
  pond: null,     // {cx, cy, rx, ry}
  decor: [],      // Palmen, Kakteen, Felsen, Bauten
  palmCount: 0,   // Palmen insgesamt (Grundbestand + gekaufte)
  waterPx: [],    // flaches [x0,y0,x1,y1,...] aller Wasserpixel

  // Bewohner & Effekte
  camels: [],
  prints: [],
  hearts: [],
  weeds: [],
  drops: [],      // fallende Datteln {x, y0, y1, t}
  popups: [],     // schwebende Texte wie "+3" {x, y, text, t}

  // Spielstand
  dates: 0,       // Datteln im Vorrat
  totalDates: 0,  // je geerntete Datteln insgesamt
  seed: (Math.random() * 2 ** 32) >>> 0, // fester Zufall für die Wüste dieses Spielstands
  upgrades: { palm: 0, well: 0, oasis: 0, sail: 0, stall: 0 }, // gekaufte Stufen

  // Interaktion
  selected: null,
  selT: 0,
  hovered: null,
};
