// Matériaux et textures de la salle des équipements.
//
// Les matériaux de base (aluminium brossé, tôle de boîtier, plastique des prises, caoutchouc, voyants)
// sont ceux de deviceModels.mjs : on les réutilise (alias ci-dessous), on ne les recopie pas.
// Ce module ajoute ceux qui manquaient : tôle noire de baie, plastique noir mat, aluminium anodisé,
// peinture blanche, grille d'aération, connecteurs de fibre, gaines de câbles, verre des écrans.
//
// Tous sont des MeshStandardMaterial (ou MeshBasicMaterial pour les voyants, qui ne reçoivent pas
// l'éclairage : `toneMapped: false`, comme partout dans le rendu), partagés par clé : deux baies
// n'ont jamais deux exemplaires d'un même matériau, et mergeStatic peut fusionner leurs pièces.

import * as THREE from 'three';
import { MAT as DEVICE_MATERIALS, shared, standard, canvasTexture, FONT } from '../deviceModels.mjs';

/** Matériaux : chaque entrée est une fonction qui retourne le matériau partagé. */
export const EQ = {
  // --- repris de deviceModels.mjs
  brushedAluminium: DEVICE_MATERIALS.silver, // aluminium brossé : arêtes, vis, bagues, façades argent
  chassis: DEVICE_MATERIALS.chassis, // tôle grise des boîtiers de la simulation
  jack: DEVICE_MATERIALS.jack, // plastique noir mat des prises RJ45
  rubber: DEVICE_MATERIALS.rubber, // patins en caoutchouc
  led: DEVICE_MATERIALS.led, // voyants (couleur par instance)
  consoleJack: DEVICE_MATERIALS.consoleJack, // prise console bleue

  // --- ajoutés pour la salle des équipements
  /** Tôle sombre des boîtiers de baie. */
  rackMetalDark: () => shared('eq:rackMetalDark', () => standard(0x23272d, { metalness: 0.75, roughness: 0.42 })),
  /** Acier noir peint (montants et toit des baies). */
  rackBlack: () => shared('eq:rackBlack', () => standard(0x1a1c20, { metalness: 0.6, roughness: 0.5 })),
  /** Plastique noir mat (poignées, entourages, passe-câbles). */
  matteBlack: () => shared('eq:matteBlack', () => standard(0x121418, { metalness: 0.05, roughness: 0.9 })),
  /** Aluminium anodisé bleu nuit (plaques de cartes, bagues). */
  anodizedBlue: () => shared('eq:anodizedBlue', () => standard(0x27476f, { metalness: 0.8, roughness: 0.35 })),
  /** Aluminium anodisé gris (plaques de cartes, tiroirs). */
  anodizedGrey: () => shared('eq:anodizedGrey', () => standard(0x6d7683, { metalness: 0.8, roughness: 0.38 })),
  /** Boîtier peint en blanc (point d'accès, modem). */
  paintedWhite: () => shared('eq:paintedWhite', () => standard(0xe9ecf0, { metalness: 0.05, roughness: 0.45 })),
  /** Plastique noir satiné (modem câble, routeur Wi-Fi, serveur tour). */
  satinBlack: () => shared('eq:satinBlack', () => standard(0x191b1f, { metalness: 0.1, roughness: 0.45 })),
  /** Fond des grilles d'aération et des ouvertures. */
  ventDark: () => shared('eq:ventDark', () => standard(0x050607, { metalness: 0, roughness: 0.95 })),
  /** Plastique blanc des prises keystone. */
  keystone: () => shared('eq:keystone', () => standard(0xf3f5f7, { metalness: 0, roughness: 0.45 })),
  /** Adaptateur LC (fibre multimode OM3, aqua). */
  fiberAqua: () => shared('eq:fiberAqua', () => standard(0x19b8c9, { metalness: 0, roughness: 0.4 })),
  /** Embout de connecteur de fibre monomode (jaune). */
  fiberYellow: () => shared('eq:fiberYellow', () => standard(0xf2c315, { metalness: 0, roughness: 0.4 })),
  /** Corps blanc cassé d'un connecteur LC / bouchon antipoussière. */
  fiberCap: () => shared('eq:fiberCap', () => standard(0xdfe6ec, { metalness: 0, roughness: 0.55 })),
  /** Voyants fixes (décor : la salle n'est pas animée). */
  ledGreen: () => shared('eq:ledGreen', () => new THREE.MeshBasicMaterial({ color: 0x22e06a, toneMapped: false })),
  ledAmber: () => shared('eq:ledAmber', () => new THREE.MeshBasicMaterial({ color: 0xffb020, toneMapped: false })),
  ledBlue: () => shared('eq:ledBlue', () => new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false })),
  ledRed: () => shared('eq:ledRed', () => new THREE.MeshBasicMaterial({ color: 0xff3b30, toneMapped: false })),
};

/** Couleur de peinture : tôle ou plastique peint, partagé par couleur. */
export const painted = (color, extra = {}) => shared(`eq:paint:${color}:${JSON.stringify(extra)}`, () => standard(color, { metalness: 0.2, roughness: 0.5, ...extra }));

/** Gaine d'un cordon de brassage, de la couleur donnée. */
export const jacket = (color) => shared(`eq:jacket:${color}`, () => standard(color, { metalness: 0, roughness: 0.5 }));

/** Couleurs des cordons de brassage : gris, bleu, jaune (fibre), vert, rouge, blanc. */
export const CORD_COLORS = Object.freeze({ grey: 0x8b929c, blue: 0x2563eb, yellow: 0xf2c315, green: 0x16a34a, red: 0xdc2626, white: 0xe5e7eb, aqua: 0x19b8c9 });

/** Verre d'un écran : noir brillant, dont l'image (texture) est émissive. */
export function displayGlass(key, texture) {
  return shared(`eq:glass:${key}`, () => new THREE.MeshStandardMaterial({
    color: 0x050608, roughness: 0.2, metalness: 0, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.9,
  }));
}

// ---------------------------------------------------------------- textures

/** Texte d'un écran de supervision (routeur, switch de cœur, onduleur…), 2 à 4 lignes. */
export function displayTexture(key, lines, { tint = '#5eead4', background = '#04161d' } = {}) {
  return canvasTexture(`display:${key}`, 256, 128, (g, W, H) => {
    g.fillStyle = background;
    g.fillRect(0, 0, W, H);
    g.fillStyle = tint;
    g.font = `700 ${Math.round(H * 0.19)}px ui-monospace, Consolas, monospace`;
    g.textBaseline = 'top';
    lines.slice(0, 4).forEach((line, i) => g.fillText(line, W * 0.06, H * 0.08 + i * H * 0.23));
    g.fillStyle = 'rgba(255, 255, 255, 0.05)'; // trame de pixels
    for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
  });
}

/** Rail de baie : trous carrés (trois par U) et numéro du U, de bas en haut. */
export function railTexture(units) {
  const cell = 48;
  return canvasTexture(`rail:${units}`, 32, units * cell, (g, W, H) => {
    g.fillStyle = '#b4bac3';
    g.fillRect(0, 0, W, H);
    for (let u = 1; u <= units; u += 1) {
      const y = H - u * cell;
      g.fillStyle = '#2b3038';
      for (const k of [0.17, 0.5, 0.83]) g.fillRect(W * 0.5 - 6, y + cell * k - 6, 12, 12);
      g.fillStyle = '#e9edf2';
      g.font = `700 ${Math.round(cell * 0.28)}px ${FONT}`;
      g.textAlign = 'left';
      g.fillText(String(u), 3, y + cell * 0.34);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(0, y, W, 2); // séparation entre deux U
    }
  });
}

/** Plaque d'obturation 1U : fentes d'aération et vis. */
export function blankTexture() {
  return canvasTexture('eq:blank', 512, 48, (g, W, H) => {
    g.fillStyle = '#25282e';
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.fillRect(0, 0, W, 2);
    g.fillStyle = '#0c0d10';
    for (let x = W * 0.14; x < W * 0.86; x += 20) g.fillRect(x, H * 0.38, 12, 5);
    g.fillStyle = '#8f98a5';
    for (const x of [W * 0.03, W * 0.97 - 8]) { g.beginPath(); g.arc(x + 4, H / 2, 4, 0, Math.PI * 2); g.fill(); }
  });
}
