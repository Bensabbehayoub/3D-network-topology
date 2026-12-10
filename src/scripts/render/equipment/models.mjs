// Modèles 3D des équipements de la salle des équipements, construits dans le code d'après leur
// disposition (layout.mjs) : aucun fichier à télécharger.
//
// Un constructeur par FAMILLE (catalog.mjs) : boîtier de baie à façade de ports (appliance, modular),
// serveur et stockage, panneaux de brassage, passe-câbles, tablette, onduleur, multiprises, boîtiers
// posés (modem, routeur Wi-Fi), point d'accès, serveur tour. Ils réutilisent les briques de
// deviceModels.mjs : géométries, boîte aux arêtes arrondies, voyants (un InstancedMesh par
// équipement), prises RJ45 et cages SFP, fusion des pièces fixes (mergeStatic). Un modèle de la simulation
// (`ref` du catalogue) n'est pas redessiné : c'est buildDeviceModel qui le construit, étiré à 19 pouces.
//
// Repère : unités de la scène, origine au centre du bas du boîtier, façade vers +z (comme deviceModels.mjs).
// L'objet rendu porte dans userData : equipment (identifiant), layout, leds (voir deviceModels.mjs).

import * as THREE from 'three';
import {
  shared, standard, GEO, MAT as DEVICE_MATERIALS, block, canvasTexture, FONT, buildLeds, buildJacks, buildDeviceModel, roundedBox,
} from '../deviceModels.mjs';
import { LED_COLORS } from '../deviceLayout.mjs';
import { mergeStatic } from '../mergeStatic.mjs';
import { MODELS } from '../../sim/catalog.mjs';
import { EQ, painted, displayGlass, displayTexture, blankTexture } from './materials.mjs';
import { equipmentLayout, U_HEIGHT, BODY_WIDTH } from './layout.mjs';
import { equipmentOf, TRANSCEIVERS } from './catalog.mjs';

const Y_AXIS = new THREE.Vector3(0, 1, 0);
/** Hauteur des patins sous un boîtier posé (comme deviceModels.mjs). */
const FEET = 0.02;

/**
 * Écrit `text` à partir de (x, y) en réduisant la police jusqu'à ce qu'il tienne dans `maxWidth` pixels :
 * les noms de modèles réels (« Quantum Spark 1600 ») sont plus longs que la zone d'identité d'une façade 1U.
 */
function fitText(g, text, x, y, maxWidth, weight, size) {
  if (!text) return;
  let px = Math.max(6, Math.round(size));
  g.font = `${weight} ${px}px ${FONT}`;
  while (px > 6 && g.measureText(text).width > maxWidth) { px -= 1; g.font = `${weight} ${px}px ${FONT}`; }
  g.fillText(text, x, y);
}

// ------------------------------------------------------------------ finitions

/** Finition : matériau du boîtier, dégradé de la façade, encre, et réglages de la façade imprimée. */
const FINISHES = Object.freeze({
  dark: { body: EQ.rackMetalDark, face: ['#2b3037', '#1b1e23'], ink: '#e5e9f0', muted: '#8a94a6', metal: 0.55, rough: 0.42, recess: 'rgba(0,0,0,0.38)' },
  silver: { body: EQ.brushedAluminium, face: ['#d6dbe2', '#b4bbc6'], ink: '#1f2937', muted: '#4b5563', metal: 0.7, rough: 0.34, recess: 'rgba(30,41,59,0.28)' },
  black: { body: EQ.satinBlack, face: ['#202328', '#121417'], ink: '#e5e7eb', muted: '#8b94a3', metal: 0.2, rough: 0.5, recess: 'rgba(0,0,0,0.4)' },
  white: { body: EQ.paintedWhite, face: ['#f3f5f8', '#dfe3e9'], ink: '#1f2937', muted: '#64748b', metal: 0.05, rough: 0.45, recess: 'rgba(100,116,139,0.25)' },
});
const finishOf = (layout) => FINISHES[layout.finish] || FINISHES.dark;

// ------------------------------------------------------------------ géométries partagées

const G = {
  keystone: () => shared('eq:g:keystone', () => new THREE.BoxGeometry(0.06, 0.05, 0.016)),
  keystoneHole: () => shared('eq:g:keystoneHole', () => new THREE.BoxGeometry(0.042, 0.03, 0.018)),
  lcBody: () => shared('eq:g:lcBody', () => new THREE.BoxGeometry(0.12, 0.05, 0.03)),
  lcCap: () => shared('eq:g:lcCap', () => new THREE.BoxGeometry(0.032, 0.032, 0.034)),
  usb: () => shared('eq:g:usb', () => new THREE.BoxGeometry(0.05, 0.026, 0.012)),
  usbHole: () => shared('eq:g:usbHole', () => new THREE.BoxGeometry(0.04, 0.012, 0.014)),
  iec: () => shared('eq:g:iec', () => new THREE.BoxGeometry(0.1, 0.06, 0.016)),
  iecHole: () => shared('eq:g:iecHole', () => new THREE.BoxGeometry(0.07, 0.038, 0.018)),
  rj11: () => shared('eq:g:rj11', () => new THREE.BoxGeometry(0.05, 0.045, 0.016)),
  rj11Hole: () => shared('eq:g:rj11Hole', () => new THREE.BoxGeometry(0.036, 0.03, 0.018)),
  coax: () => shared('eq:g:coax', () => new THREE.CylinderGeometry(0.026, 0.026, 0.04, 14).rotateX(Math.PI / 2)),
  coaxCore: () => shared('eq:g:coaxCore', () => new THREE.CylinderGeometry(0.011, 0.011, 0.044, 10).rotateX(Math.PI / 2)),
  module: () => shared('eq:g:module', () => new THREE.BoxGeometry(0.08, 0.024, 0.05)),
  bail: () => shared('eq:g:bail', () => new THREE.BoxGeometry(0.07, 0.007, 0.007)),
  plug: () => shared('eq:g:plug', () => new THREE.BoxGeometry(0.03, 0.02, 0.026)),
  ring: () => shared('eq:g:ring', () => new THREE.TorusGeometry(0.03, 0.006, 6, 14, Math.PI).rotateZ(-Math.PI / 2).rotateY(-Math.PI / 2)),
  cyl: () => shared('eq:g:cyl', () => new THREE.CylinderGeometry(1, 1, 1, 14)),
};

/** Un InstancedMesh à partir d'une liste { x, y, z, ry?, sx?, sy?, sz?, color? } (maillage figé : aucune mise à jour par image). */
function instanced(group, geometry, material, items) {
  if (!items.length) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const position = new THREE.Vector3();
  items.forEach((item, i) => {
    turn.setFromAxisAngle(Y_AXIS, item.ry || 0);
    mesh.setMatrixAt(i, matrix.compose(position.set(item.x, item.y, item.z), turn, scale.set(item.sx || 1, item.sy || 1, item.sz || 1)));
    if (item.color !== undefined) mesh.setColorAt(i, new THREE.Color(item.color));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  group.add(mesh);
  return mesh;
}

// ------------------------------------------------------------------ façades imprimées

const bodyWidthOf = (layout) => (layout.ears ? BODY_WIDTH : layout.width);
const faceWidthOf = (layout) => bodyWidthOf(layout) - 0.012;
const numberOf = (name) => (String(name).match(/(\d+)$/) || [, ''])[1];

/** Façade imprimée : fond brossé, liseré de la catégorie, marque, modèle, plaques, numéros, grilles, enfoncements. */
function faceTexture(layout) {
  const faceWidth = faceWidthOf(layout);
  const W = 1536;
  const H = Math.max(96, Math.round(W * (layout.height / faceWidth)));
  const style = finishOf(layout);
  return canvasTexture(`eq:face:${layout.id}:${faceWidth.toFixed(3)}`, W, H, (g) => {
    const gradient = g.createLinearGradient(0, 0, 0, H);
    gradient.addColorStop(0, style.face[0]);
    gradient.addColorStop(1, style.face[1]);
    g.fillStyle = gradient;
    g.fillRect(0, 0, W, H);
    g.globalAlpha = 0.07; // aluminium brossé : fines lignes horizontales
    for (let y = 0; y < H; y += 2) { g.fillStyle = (y / 2) % 2 ? '#ffffff' : '#000000'; g.fillRect(0, y, W, 1); }
    g.globalAlpha = 1;
    const unit = W / faceWidth;
    const px = (x) => ((x + faceWidth / 2) / faceWidth) * W;
    const py = (y) => H - (y / layout.height) * H;
    // Liseré de catégorie.
    g.fillStyle = layout.accent;
    g.fillRect(Math.round(0.012 * unit), Math.round(H * 0.12), Math.max(5, Math.round(0.012 * unit)), Math.round(H * 0.76));
    // Marque et modèle (zone d'identité, à gauche).
    const left = px(-layout.width / 2 + 0.09);
    g.textBaseline = 'alphabetic';
    g.fillStyle = style.ink;
    // Zone d'identité : de la gauche jusqu'au premier bloc de la façade (ou 0,28 unité au plus).
    const firstBlock = layout.blocks.length ? Math.min(...layout.blocks.map((b) => b.x0)) : -layout.width / 2 + 0.4;
    const identWidth = Math.max(0.12, Math.min(0.28, firstBlock - (-layout.width / 2 + 0.09) - 0.02)) * unit;
    fitText(g, layout.brand, left, Math.round(H * (layout.height > 0.3 ? 0.3 : 0.42)), identWidth, 800, Math.min(H * 0.22, 0.045 * unit));
    g.fillStyle = style.muted;
    fitText(g, layout.label, left, Math.round(H * (layout.height > 0.3 ? 0.42 : 0.6)), identWidth, 600, Math.min(H * 0.16, 0.034 * unit));
    g.font = `600 ${Math.round(Math.min(H * 0.1, 0.02 * unit))}px ${FONT}`;
    for (const led of layout.status) g.fillText(led.role.toUpperCase(), px(led.x) - 0.014 * unit, py(led.y) + H * 0.13);
    // Plaques de cartes, grilles d'aération, enfoncements.
    for (const b of layout.blocks) {
      if (b.kind === 'plate') {
        const x0 = px(b.x0); const x1 = px(b.x1);
        g.fillStyle = style.recess;
        g.fillRect(x0, H * 0.06, x1 - x0, H * 0.88);
        g.strokeStyle = 'rgba(255,255,255,0.18)';
        g.lineWidth = 2;
        g.strokeRect(x0 + 1, H * 0.06 + 1, x1 - x0 - 2, H * 0.88 - 2);
        g.fillStyle = style.muted;
        for (const [sx, sy] of [[x0 + 8, H * 0.14], [x1 - 8, H * 0.14], [x0 + 8, H * 0.86], [x1 - 8, H * 0.86]]) { g.beginPath(); g.arc(sx, sy, 3, 0, Math.PI * 2); g.fill(); }
        if (b.blank) { // logement libre : plaque d'obturation fendue
          g.fillStyle = 'rgba(0,0,0,0.5)';
          for (let x = x0 + 14; x < x1 - 20; x += 14) g.fillRect(x, H * 0.3, 7, H * 0.4);
        }
      } else if (b.kind === 'vent') {
        const x0 = px(b.x0); const x1 = px(b.x1);
        g.fillStyle = layout.finish === 'silver' || layout.finish === 'white' ? 'rgba(40,50,60,0.45)' : 'rgba(0,0,0,0.55)';
        const step = Math.max(8, Math.round(0.022 * unit));
        for (let x = x0 + step / 2; x < x1 - step / 2; x += step) {
          for (let y = H * 0.2; y < H * 0.82; y += step) { g.beginPath(); g.arc(x, y, step * 0.27, 0, Math.PI * 2); g.fill(); }
        }
      } else if (b.kind === 'bays') {
        g.fillStyle = 'rgba(0,0,0,0.55)';
        g.fillRect(px(b.x0) - 4, H * 0.07, px(b.x1) - px(b.x0) + 8, H * 0.86);
      } else if (b.kind === 'tape') {
        g.fillStyle = 'rgba(0,0,0,0.6)';
        g.fillRect(px(b.x0), H * 0.12, px(b.x1) - px(b.x0), H * 0.76);
      }
    }
    // Numéros des prises, au-dessus (rangée du haut) ou au-dessous (rangée du bas).
    g.textAlign = 'center';
    g.fillStyle = style.muted;
    const labelFont = (scale) => `600 ${Math.round(Math.min(H * 0.1, 0.028 * unit) * Math.max(0.7, Math.sqrt(scale || 1)))}px ${FONT}`;
    for (const port of layout.ports) {
      if (port.face !== 'front') continue;
      if (!['rj45', 'sfp', 'keystone', 'lc', 'console', 'usb'].includes(port.kind)) continue;
      const text = port.kind === 'console' ? 'CON' : port.kind === 'usb' ? 'USB' : port.kind === 'sfp' ? `U${numberOf(port.name)}` : numberOf(port.name);
      g.font = labelFont(port.scale);
      const offset = (port.kind === 'sfp' ? 0.04 : port.kind === 'lc' ? 0.05 : 0.04) * (port.scale || 1) * (port.flip ? -1 : 1);
      g.fillText(text, px(port.x), py(port.y + offset) + (port.flip ? H * 0.06 : -H * 0.005));
    }
    // Bandeau d'étiquetage et repères propres aux panneaux de brassage.
    if (layout.extras.strip) {
      g.fillStyle = 'rgba(240,244,248,0.92)';
      g.fillRect(px(layout.extras.strip.x0), H * 0.88, px(layout.extras.strip.x1) - px(layout.extras.strip.x0), H * 0.06);
      g.fillStyle = layout.accent;
      g.fillRect(px(layout.extras.strip.x0), H * 0.94, px(layout.extras.strip.x1) - px(layout.extras.strip.x0), H * 0.025);
    }
    if (layout.extras.cassettes) { // boîtier de terminaison : tiroir à cassettes
      g.strokeStyle = 'rgba(0,0,0,0.5)';
      g.lineWidth = 3;
      g.strokeRect(px(-layout.width / 2 + 0.7), H * 0.12, px(layout.width / 2 - 0.7) - px(-layout.width / 2 + 0.7), H * 0.76);
      for (let i = 1; i < layout.extras.cassettes; i += 1) {
        const x = px(-layout.width / 2 + 0.7) + (i / layout.extras.cassettes) * (px(layout.width / 2 - 0.7) - px(-layout.width / 2 + 0.7));
        g.beginPath(); g.moveTo(x, H * 0.12); g.lineTo(x, H * 0.88); g.stroke();
      }
    }
    if (layout.extras.vents && layout.family === 'ups') { // grille d'aération de l'onduleur
      g.fillStyle = 'rgba(0,0,0,0.6)';
      for (let x = px(layout.extras.vents.x0); x < px(layout.extras.vents.x1); x += 14) g.fillRect(x, H * 0.2, 6, H * 0.6);
    }
  });
}

/** Face arrière : deux blocs d'alimentation à grille, ventilateurs, repères des prises. */
function rearTexture(layout) {
  const faceWidth = faceWidthOf(layout);
  const W = 1024;
  const H = Math.max(64, Math.round(W * (layout.height / faceWidth)));
  const style = finishOf(layout);
  return canvasTexture(`eq:rear:${layout.id}:${faceWidth.toFixed(3)}`, W, H, (g) => {
    g.fillStyle = layout.finish === 'silver' ? '#9ea6b1' : '#1f2328';
    g.fillRect(0, 0, W, H);
    const px = (x) => ((-x + faceWidth / 2) / faceWidth) * W; // vu de derrière : x inversé
    const unit = W / faceWidth;
    for (const psu of layout.rear.psus) {
      const x0 = px(psu.x + psu.w / 2); const x1 = px(psu.x - psu.w / 2);
      g.fillStyle = '#2d333b';
      g.fillRect(x0, H * 0.09, x1 - x0, H * 0.82);
      g.fillStyle = 'rgba(0,0,0,0.55)';
      for (let x = x0 + 10; x < x1 - 40; x += 11) g.fillRect(x, H * 0.18, 5, H * 0.64);
      g.fillStyle = '#0b0d10'; // embase C14
      g.fillRect(x1 - 36, H * 0.34, 28, H * 0.32);
      g.fillStyle = '#22e06a';
      g.fillRect(x0 + 6, H * 0.14, 8, 5);
    }
    g.fillStyle = 'rgba(0,0,0,0.5)'; // ventilateurs
    const fans = Math.max(2, Math.round(layout.depth > 0 ? 3 : 2));
    for (let i = 0; i < fans; i += 1) { g.beginPath(); g.arc(W * (0.3 + i * 0.12), H * 0.5, Math.min(H * 0.3, 0.05 * unit), 0, Math.PI * 2); g.fill(); }
    g.fillStyle = style.muted;
    g.font = `600 ${Math.round(Math.min(H * 0.16, 0.02 * unit))}px ${FONT}`;
    g.textAlign = 'center';
    for (const port of layout.rear.ports) g.fillText(numberOf(port.name), px(port.x), H * 0.18);
  });
}

// ------------------------------------------------------------------ pièces communes

/** Voyants : toutes les LED du boîtier sont UN InstancedMesh (deviceModels.buildLeds) ; quelques-unes sont allumées (décor). */
function addLeds(group, layout) {
  const leds = buildLeds(group, layout);
  if (!leds) return null;
  lightPorts(leds, layout);
  return leds;
}

/** Allume une partie des ports (lien vert, activité, quelques liens à 100 Mb/s en orange) : la salle est figée, pas animée. */
export function lightPorts(leds, layout) {
  const green = new THREE.Color(LED_COLORS.green);
  const amber = new THREE.Color(LED_COLORS.amber);
  let k = 0;
  for (const port of layout.ports) {
    const entry = leds.ports[port.name];
    if (!entry) continue;
    k += 1;
    if (k % 4 === 0) continue; // un port sur quatre n'est pas branché
    const linkColor = k % 11 === 5 ? amber : green;
    for (const i of entry.link) leds.mesh.setColorAt(i, linkColor);
    if (k % 3 === 0) for (const i of entry.act) leds.mesh.setColorAt(i, green);
  }
  leds.mesh.instanceColor.needsUpdate = true;
}

/** Les prises que buildJacks ne connaît pas : keystone, LC duplex, console, USB, RJ11, coaxial, IEC. */
function addOtherPorts(group, layout) {
  const placed = (kinds, dz) => layout.ports.filter((port) => kinds.includes(port.kind)).map((port) => {
    const back = port.face === 'back';
    return { x: port.x, y: port.y, z: port.z + (back ? -dz : dz), ry: back ? Math.PI : 0, sx: port.scale || 1, sy: port.scale || 1, sz: 1 };
  });
  instanced(group, G.keystone(), EQ.keystone(), placed(['keystone'], 0.004));
  instanced(group, G.keystoneHole(), EQ.jack(), placed(['keystone'], 0.006));
  const lc = placed(['lc'], 0.006);
  instanced(group, G.lcBody(), EQ.fiberAqua(), lc);
  instanced(group, G.lcCap(), EQ.fiberCap(), lc.flatMap((p) => [-0.03, 0.03].map((dx) => ({ ...p, x: p.x + dx, z: p.z + (p.ry ? -0.012 : 0.012) }))));
  const consoles = placed(['console'], 0.004);
  instanced(group, shared('eq:g:console', () => new THREE.BoxGeometry(0.07, 0.056, 0.014)), EQ.consoleJack(), consoles);
  instanced(group, GEO.jackHole(), EQ.jack(), consoles.map((p) => ({ ...p, z: p.z + (p.ry ? -0.003 : 0.003), sx: 0.9, sy: 0.9 })));
  const usb = placed(['usb'], 0.004);
  instanced(group, G.usb(), EQ.brushedAluminium(), usb);
  instanced(group, G.usbHole(), EQ.jack(), usb.map((p) => ({ ...p, z: p.z + (p.ry ? -0.003 : 0.003) })));
  const rj11 = placed(['rj11'], 0.004);
  instanced(group, G.rj11(), EQ.paintedWhite(), rj11);
  instanced(group, G.rj11Hole(), EQ.jack(), rj11.map((p) => ({ ...p, z: p.z + (p.ry ? -0.003 : 0.003) })));
  const coax = placed(['coax'], 0.02);
  instanced(group, G.coax(), EQ.brushedAluminium(), coax);
  instanced(group, G.coaxCore(), EQ.fiberYellow(), coax);
  const iec = placed(['iec'], 0.004);
  instanced(group, G.iec(), EQ.matteBlack(), iec);
  instanced(group, G.iecHole(), EQ.jack(), iec.map((p) => ({ ...p, z: p.z + (p.ry ? -0.003 : 0.003) })));
}

/** Modules optiques dans les cages SFP garnies : corps argent, levier de la couleur du type, bouchons LC. */
function addTransceivers(group, layout) {
  const cages = layout.ports.filter((port) => port.populated);
  if (!cages.length) return;
  const body = []; const bails = []; const plugs = [];
  for (const port of cages) {
    const s = port.scale || 1;
    const back = port.face === 'back';
    const sign = back ? -1 : 1;
    const base = { x: port.x, y: port.y, ry: back ? Math.PI : 0, sx: s, sy: s, sz: 1 };
    body.push({ ...base, z: port.z + sign * 0.03 });
    bails.push({ ...base, y: port.y - 0.016 * s, z: port.z + sign * 0.058, color: TRANSCEIVERS[port.populated].bail });
    for (const dx of [-0.018 * s, 0.018 * s]) plugs.push({ ...base, x: port.x + dx, z: port.z + sign * 0.062 });
  }
  instanced(group, G.module(), EQ.brushedAluminium(), body);
  instanced(group, G.bail(), shared('eq:bailMat', () => standard(0xffffff, { roughness: 0.5 })), bails);
  instanced(group, G.plug(), EQ.fiberCap(), plugs);
}

/** Oreilles de fixation (19 pouces) et leurs vis, en façade. */
function addEars(group, layout, material = EQ.rackMetalDark()) {
  const { width, height, depth } = layout;
  const ear = (width - bodyWidthOf(layout)) / 2; // largeur d'une oreille
  for (const side of [-1, 1]) {
    const x = side * (width / 2 - ear / 2);
    group.add(block(material, [ear, height, 0.012], [x, height / 2, depth / 2 - 0.004]));
    const screws = height > 0.3 ? [0.2, 0.5, 0.8] : [0.28, 0.72];
    screws.forEach((y, i) => {
      // Vis cruciforme. Celles du haut et du bas tiennent l'équipement dans la baie : Steve les serre en
      // l'installant dans le labo (labHands.mjs, `userData.screw`).
      const screw = new THREE.Group();
      screw.add(new THREE.Mesh(GEO.screw(), EQ.brushedAluminium()));
      for (const turn of [0, Math.PI / 2]) {
        const slot = new THREE.Mesh(GEO.screwSlot(), DEVICE_MATERIALS.jack());
        slot.position.z = 0.0042;
        slot.rotation.z = turn;
        screw.add(slot);
      }
      screw.position.set(x, height * y, depth / 2 + 0.004);
      if (i === 0 || i === screws.length - 1) screw.userData.screw = true;
      group.add(screw);
    });
  }
}

/** Boîtier : tôle aux arêtes arrondies + façade imprimée + face arrière. Retourne { group, bodyWidth }. */
function addChassis(layout, spec, { rear = true } = {}) {
  const group = new THREE.Group();
  const { width, height, depth } = layout;
  const style = finishOf(layout);
  const bodyWidth = bodyWidthOf(layout);
  const radius = layout.ears ? 0.01 : 0.022;
  group.add(new THREE.Mesh(roundedBox(bodyWidth, height, depth, radius), style.body()));
  const faceWidth = faceWidthOf(layout);
  const front = new THREE.Mesh(GEO.plane(), shared(`eq:m:face:${layout.id}:${faceWidth.toFixed(3)}`, () => standard(0xffffff, { map: faceTexture(layout), metalness: style.metal, roughness: style.rough })));
  front.scale.set(faceWidth, height - 0.012, 1);
  front.position.set(0, height / 2, depth / 2 + 0.002);
  group.add(front);
  if (rear && layout.rear) {
    const back = new THREE.Mesh(GEO.plane(), shared(`eq:m:rear:${layout.id}:${faceWidth.toFixed(3)}`, () => standard(0xffffff, { map: rearTexture(layout), metalness: 0.4, roughness: 0.55 })));
    back.scale.set(faceWidth, height - 0.012, 1);
    back.position.set(0, height / 2, -depth / 2 - 0.002);
    back.rotation.y = Math.PI;
    group.add(back);
  }
  if (layout.ears) addEars(group, layout, style.body());
  return { group, bodyWidth };
}

/** Écran de supervision : cadre noir et verre émissif dont l'image décrit l'équipement. */
function addDisplay(group, layout, spec) {
  const d = layout.extras.display;
  if (!d) return;
  const z = layout.depth / 2;
  group.add(block(EQ.matteBlack(), [d.w + 0.02, d.h + 0.02, 0.012], [d.x, d.y, z + 0.004]));
  const lines = displayLines(layout, spec);
  const key = `${layout.id}`;
  const glass = new THREE.Mesh(GEO.plane(), displayGlass(key, displayTexture(key, lines)));
  glass.scale.set(d.w, d.h, 1);
  glass.position.set(d.x, d.y, z + 0.0105);
  group.add(glass);
}

/** Texte de l'écran, d'après le rôle de l'équipement (décor : aucun chiffre ne vient de la simulation). */
function displayLines(layout, spec) {
  switch (spec.role) {
    case 'ups': return ['PU-3000', 'CHARGE  42 %', 'BATT.  100 %', '230 V  50 Hz'];
    case 'core': return [layout.label, 'ACTIF  PWR OK', 'CPU 12%  MEM 38%', 'FAN OK  TEMP 31C'];
    case 'multilayer': return [layout.label, 'L3  VLAN 42', 'CPU 9%'];
    case 'appliance': return [layout.label, 'IPS ACTIF', 'VPN 14 TUNNELS', 'SESS 12 480'];
    case 'controller': return [layout.label, 'AP 212 / 500', 'CLIENTS 1 604'];
    case 'nas': return [layout.label, 'RAID 6  OK', '48 TO LIBRES'];
    case 'backup': return [layout.label, 'DERNIERE SAUV.', '02:00  OK'];
    default: return [layout.label, 'READY'];
  }
}

/** Baies de disques : tiroirs, poignées et voyants (trois InstancedMesh). */
function addBays(group, layout) {
  const bays = Array.isArray(layout.extras.bays) ? layout.extras.bays : [];
  if (!bays.length) return;
  const z = layout.depth / 2;
  const caddy = layout.finish === 'silver' ? EQ.anodizedGrey() : DEVICE_MATERIALS.caddy();
  instanced(group, GEO.unit(), caddy, bays.map((b) => ({ x: b.x, y: b.y, z: z + 0.006, sx: b.w, sy: b.h, sz: 0.012 })));
  instanced(group, GEO.unit(), EQ.brushedAluminium(), bays.map((b) => ({ x: b.x, y: b.y - b.h * 0.3, z: z + 0.013, sx: b.w * 0.78, sy: Math.min(0.012, b.h * 0.1), sz: 0.006 })));
  const lit = bays.map((b, i) => ({ x: b.x + b.w * 0.32, y: b.y + b.h * 0.36, z: z + 0.014, color: i % 5 === 0 ? LED_COLORS.blue : LED_COLORS.green }));
  const lights = instanced(group, GEO.led(), EQ.led(), lit);
  if (lights) lights.raycast = () => {};
}

/** Lecteur de bandes : fente noire, bague argent, bouton d'éjection. */
function addTape(group, layout) {
  const t = layout.extras.tape;
  if (!t) return;
  const z = layout.depth / 2;
  group.add(block(EQ.brushedAluminium(), [t.w, t.h, 0.012], [t.x, t.y, z + 0.005]));
  group.add(block(EQ.ventDark(), [t.w * 0.84, t.h * 0.22, 0.014], [t.x, t.y + t.h * 0.12, z + 0.007]));
  group.add(block(EQ.matteBlack(), [t.w * 0.14, t.h * 0.1, 0.014], [t.x + t.w * 0.34, t.y - t.h * 0.25, z + 0.007]));
}

/** Plaque noire d'un bandeau d'obturation (U libre d'une baie). */
export function blankPanel(units = 1) {
  const group = new THREE.Group();
  const width = 2.1714285714;
  const height = units * U_HEIGHT - 0.004;
  const plate = new THREE.Mesh(GEO.plane(), shared('eq:m:blank', () => standard(0xffffff, { map: blankTexture(), metalness: 0.6, roughness: 0.5 })));
  plate.scale.set(width - 0.18, height, 1);
  plate.position.set(0, height / 2, 0);
  group.add(plate);
  return group;
}
// ------------------------------------------------------------------ constructeurs de famille

/** appliance, modular : boîtier à façade de ports (routeur, switch, pare-feu, contrôleur Wi-Fi). */
function buildAppliance(layout, spec) {
  const { group } = addChassis(layout, spec);
  buildJacks(group, layout);
  addOtherPorts(group, layout);
  addTransceivers(group, layout);
  addDisplay(group, layout, spec);
  return group;
}

/** server : serveur, stockage, NAS, appliance de sauvegarde — baies de disques et prises à l'arrière. */
function buildServer(layout, spec) {
  const { group } = addChassis(layout, spec);
  addBays(group, layout);
  addTape(group, layout);
  addDisplay(group, layout, spec);
  buildJacks(group, layout);
  addOtherPorts(group, layout);
  addTransceivers(group, layout);
  const button = new THREE.Mesh(GEO.screw(), EQ.brushedAluminium());
  button.scale.setScalar(1.8);
  button.position.set(-layout.width / 2 + 0.2, layout.height * 0.62, layout.depth / 2 + 0.006);
  group.add(button);
  return group;
}

/** patch, fiber : panneau de brassage cuivre (keystone) ou fibre (adaptateurs LC duplex). */
function buildPatch(layout, spec) {
  const { group } = addChassis(layout, spec, { rear: false });
  addOtherPorts(group, layout);
  if (spec.family === 'fiber' && spec.tray) {
    // Tiroir de cassettes : poignée en façade.
    group.add(block(EQ.brushedAluminium(), [0.3, 0.02, 0.03], [0, layout.height * 0.5, layout.depth / 2 + 0.014]));
  }
  return group;
}

/** cable : panneau passe-câbles horizontal à anneaux. */
function buildCableManager(layout, spec) {
  const { group } = addChassis(layout, spec, { rear: false });
  const rings = layout.extras.rings;
  const span = layout.width - 0.6;
  instanced(group, G.ring(), EQ.brushedAluminium(), Array.from({ length: rings }, (unused, i) => ({
    x: -span / 2 + (i + 0.5) * (span / rings), y: layout.height * 0.5, z: layout.depth / 2 + 0.012, sx: 1, sy: 1, sz: 1,
  })));
  group.add(block(EQ.ventDark(), [span, layout.height * 0.5, 0.012], [0, layout.height * 0.5, layout.depth / 2 + 0.002]));
  return group;
}

/** shelf : tablette de baie ventilée (plateau, lèvre, flancs). Les boîtiers posés dessus sont ajoutés par la baie. */
function buildShelf(layout, spec) {
  const group = new THREE.Group();
  const { width, depth } = layout;
  const plateDepth = spec.depth * 0.9;
  const vent = shared('eq:m:shelf', () => standard(0xffffff, { map: shelfTexture(), metalness: 0.6, roughness: 0.5 }));
  const top = new THREE.Mesh(GEO.plane(), vent);
  top.rotation.x = -Math.PI / 2;
  top.scale.set(width - 0.14, plateDepth, 1);
  top.position.set(0, 0.014, depth / 2 - plateDepth / 2);
  group.add(top);
  group.add(block(EQ.rackMetalDark(), [width - 0.1, 0.014, plateDepth], [0, 0.007, depth / 2 - plateDepth / 2]));
  group.add(block(EQ.rackMetalDark(), [width - 0.1, 0.05, 0.012], [0, 0.03, depth / 2 - 0.006])); // lèvre avant
  for (const side of [-1, 1]) group.add(block(EQ.rackMetalDark(), [0.012, 0.09, plateDepth], [side * (width / 2 - 0.07), 0.05, depth / 2 - plateDepth / 2]));
  addEars(group, { ...layout, height: 0.15 }, EQ.rackMetalDark());
  return group;
}
const shelfTexture = () => canvasTexture('eq:shelf', 256, 256, (g, W) => {
  g.fillStyle = '#31363d';
  g.fillRect(0, 0, W, W);
  g.fillStyle = '#0b0c0e';
  for (let x = 12; x < W; x += 24) for (let y = 12; y < W; y += 24) { g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill(); }
});

/** ups : onduleur — poignées, écran de charge, voyants, grille d'aération. */
function buildUps(layout, spec) {
  const { group } = addChassis(layout, spec, { rear: false });
  const z = layout.depth / 2;
  for (const side of [-1, 1]) group.add(block(EQ.matteBlack(), [0.12, layout.height * 0.55, 0.03], [side * (layout.width / 2 - 0.26), layout.height * 0.5, z + 0.012]));
  addDisplay(group, layout, spec);
  const d = layout.extras.display;
  const bars = Array.from({ length: 5 }, (unused, i) => ({ x: d.x - 0.2 + i * 0.1, y: d.y - d.h * 0.78, z: z + 0.012, sx: 2.2, sy: 1.2 }));
  const lights = instanced(group, GEO.led(), EQ.led(), bars.map((b, i) => ({ ...b, color: i < 4 ? LED_COLORS.green : LED_COLORS.off })));
  if (lights) lights.raycast = () => {};
  for (const x of [d.x + 0.4, d.x + 0.52]) {
    const button = new THREE.Mesh(GEO.screw(), EQ.brushedAluminium());
    button.scale.setScalar(1.3);
    button.position.set(x, d.y, z + 0.006);
    group.add(button);
  }
  return group;
}

/** pdu : multiprise de baie 1U (prises C13, disjoncteur, ampèremètre) ou verticale 0U. */
function buildPdu(layout, spec) {
  if (layout.extras.vertical) {
    const group = new THREE.Group();
    group.add(new THREE.Mesh(roundedBox(layout.width, layout.height, layout.depth, 0.012), EQ.matteBlack()));
    addOtherPorts(group, layout);
    return group;
  }
  const { group } = addChassis(layout, spec, { rear: false });
  addOtherPorts(group, layout);
  const z = layout.depth / 2;
  const b = layout.extras.breaker;
  group.add(block(EQ.ledRed(), [0.07, 0.07, 0.014], [b.x, b.y, z + 0.006]));
  group.add(block(EQ.ventDark(), [0.05, 0.05, 0.016], [b.x, b.y, z + 0.007]));
  const m = layout.extras.meter;
  group.add(block(EQ.matteBlack(), [0.2, 0.09, 0.012], [m.x, m.y, z + 0.005]));
  const meterKey = 'pdu-meter';
  const glass = new THREE.Mesh(GEO.plane(), displayGlass(meterKey, displayTexture(meterKey, ['8.4 A'], { tint: '#fca5a5', background: '#1a0505' })));
  glass.scale.set(0.17, 0.065, 1);
  glass.position.set(m.x, m.y, z + 0.0115);
  group.add(glass);
  return group;
}

/** desktop : modem, routeur Wi-Fi — petit boîtier posé, voyants sur le dessus, prises à l'arrière, antennes. */
function buildDesktop(layout, spec) {
  const root = new THREE.Group();
  const group = new THREE.Group(); // le boîtier : soulevé de la hauteur des patins
  group.position.y = FEET;
  root.add(group);
  const { width, height, depth } = layout;
  const style = finishOf(layout);
  group.add(new THREE.Mesh(roundedBox(width, height, depth, 0.03), style.body()));
  // Façade imprimée : marque, modèle, légendes des voyants.
  const key = `eq:m:desk:${layout.id}`;
  const front = new THREE.Mesh(GEO.plane(), shared(key, () => standard(0xffffff, {
    map: canvasTexture(`eq:t:desk:${layout.id}`, 512, Math.round(512 * (height / width)), (g, W, H) => {
      g.fillStyle = style.face[0];
      g.fillRect(0, 0, W, H);
      g.fillStyle = layout.accent;
      g.fillRect(W * 0.04, H * 0.18, 6, H * 0.64);
      g.fillStyle = style.ink;
      fitText(g, layout.brand, W * 0.08, H * 0.42, W * 0.6, 800, H * 0.24);
      g.fillStyle = style.muted;
      fitText(g, layout.label, W * 0.08, H * 0.68, W * 0.88, 600, H * 0.18);
      g.font = `600 ${Math.round(H * 0.1)}px ${FONT}`;
      layout.status.forEach((led, i) => g.fillText(led.role.toUpperCase(), ((led.x + width / 2) / width) * W - 8, H * 0.92 - (i % 2) * 0));
    }),
    metalness: style.metal, roughness: style.rough,
  })));
  front.scale.set(width - 0.02, height - 0.02, 1);
  front.position.set(0, height / 2, depth / 2 + 0.002);
  group.add(front);
  // Fentes d'aération sur le dessus.
  const slots = [];
  const count = layout.id === 'cable-modem' ? 12 : 9;
  for (let i = 0; i < count; i += 1) slots.push({ x: -width / 2 + width * 0.18 + (i / (count - 1)) * width * 0.64, y: height + 0.001, z: 0, sx: 0.012, sy: 0.002, sz: depth * 0.5 });
  instanced(group, GEO.unit(), EQ.ventDark(), slots);
  // Patins.
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const foot = new THREE.Mesh(GEO.foot(), EQ.rubber());
    foot.position.set(x * (width / 2 - 0.09), FEET / 2, z * (depth / 2 - 0.09));
    foot.scale.set(1, FEET / 0.02, 1);
    root.add(foot);
  }
  buildJacks(group, layout);
  addOtherPorts(group, layout);
  // Antennes : tiges articulées, repliées presque à plat vers l'arrière (le boîtier tient sous le U de la tablette qui le porte).
  const antennas = layout.extras.antennas || 0;
  const tilt = 1.35; // rad depuis la verticale (≈ 77°)
  for (let i = 0; i < antennas; i += 1) {
    const x = -width / 2 + width * (0.12 + (i / Math.max(antennas - 1, 1)) * 0.76);
    const joint = new THREE.Mesh(GEO.foot(), EQ.matteBlack());
    joint.scale.set(0.5, 1, 0.5);
    joint.position.set(x, height + 0.01, -depth / 2 + 0.06);
    group.add(joint);
    const rod = new THREE.Mesh(G.cyl(), EQ.matteBlack());
    rod.scale.set(0.014, 0.5, 0.014);
    rod.position.set(x, height + 0.01 + 0.25 * Math.cos(tilt), -depth / 2 + 0.06 - 0.25 * Math.sin(tilt));
    rod.rotation.x = -tilt;
    group.add(rod);
  }
  const leds = addStatusLeds(group, layout);
  return { group: root, leds };
}

/** Voyants d'état d'un boîtier posé : petits carrés allumés sur la façade (décor). */
function addStatusLeds(group, layout) {
  const colors = { pwr: LED_COLORS.green, dsl: LED_COLORS.green, net: LED_COLORS.green, ds: LED_COLORS.blue, us: LED_COLORS.blue, lan: LED_COLORS.green, sys: LED_COLORS.green };
  const items = layout.status.map((led) => ({ x: led.x, y: led.y + layout.height * 0.2, z: led.z + 0.004, color: colors[led.role] ?? LED_COLORS.green }));
  const mesh = instanced(group, GEO.led(), EQ.led(), items);
  if (mesh) mesh.raycast = () => {};
  return mesh;
}

/** tower : serveur tour — bloc noir, baies de disques, lecteur optique, bouton d'alimentation. */
function buildTower(layout, spec) {
  const root = new THREE.Group();
  const group = new THREE.Group();
  group.position.y = FEET;
  root.add(group);
  const { width, height, depth } = layout;
  group.add(new THREE.Mesh(roundedBox(width, height, depth, 0.04), EQ.satinBlack()));
  const faceKey = `eq:m:tower:${layout.id}`;
  const front = new THREE.Mesh(GEO.plane(), shared(faceKey, () => standard(0xffffff, {
    map: canvasTexture(`eq:t:tower:${layout.id}`, 256, Math.round(256 * (height / width)), (g, W, H) => {
      const gradient = g.createLinearGradient(0, 0, W, 0);
      gradient.addColorStop(0, '#24272c'); gradient.addColorStop(1, '#14161a');
      g.fillStyle = gradient;
      g.fillRect(0, 0, W, H);
      g.fillStyle = layout.accent;
      g.fillRect(W * 0.06, H * 0.05, W * 0.05, H * 0.06);
      g.fillStyle = '#dfe3ea';
      fitText(g, layout.brand, W * 0.14, H * 0.1, W * 0.8, 800, W * 0.09);
      g.fillStyle = '#8a94a6';
      fitText(g, layout.label, W * 0.14, H * 0.145, W * 0.8, 600, W * 0.07);
      g.fillStyle = 'rgba(0,0,0,0.6)'; // grille d'aération du bas
      for (let y = H * 0.9; y < H * 0.97; y += 8) g.fillRect(W * 0.12, y, W * 0.76, 4);
    }),
    metalness: 0.3, roughness: 0.5,
  })));
  front.scale.set(width - 0.04, height - 0.04, 1);
  front.position.set(0, height / 2, depth / 2 + 0.002);
  group.add(front);
  // Lecteur optique, bouton d'alimentation et baies de disques.
  group.add(block(EQ.brushedAluminium(), [width * 0.78, 0.1, 0.012], [0, height * 0.83, depth / 2 + 0.006]));
  group.add(block(EQ.ventDark(), [width * 0.6, 0.014, 0.014], [0, height * 0.835, depth / 2 + 0.008]));
  const button = new THREE.Mesh(GEO.screw(), EQ.brushedAluminium());
  button.scale.setScalar(2.4);
  button.position.set(width * 0.3, height * 0.72, depth / 2 + 0.007);
  group.add(button);
  addBays(group, layout);
  addStatusLeds(group, { ...layout, status: [{ role: 'pwr', x: -width * 0.3, y: height * 0.7, z: depth / 2 }, { role: 'sys', x: -width * 0.22, y: height * 0.7, z: depth / 2 }] });
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const foot = new THREE.Mesh(GEO.foot(), EQ.rubber());
    foot.position.set(x * (width / 2 - 0.1), FEET / 2, z * (depth / 2 - 0.1));
    foot.scale.set(1.4, FEET / 0.02, 1.4);
    root.add(foot);
  }
  void spec;
  return { group: root, leds: null };
}

/** ap : point d'accès de plafond — dôme blanc, anneau lumineux, plaque de fixation (dôme vers +y). */
function buildAccessPoint(layout) {
  const group = new THREE.Group();
  const r = layout.width / 2;
  const profile = [[0.001, 0], [r * 0.96, 0], [r, 0.02], [r * 0.97, 0.06], [r * 0.7, 0.11], [r * 0.3, 0.135], [0.001, 0.14]].map(([x, y]) => new THREE.Vector2(x, y));
  const dome = new THREE.Mesh(shared('eq:g:apDome', () => new THREE.LatheGeometry(profile, 36)), EQ.paintedWhite());
  group.add(dome);
  const ring = new THREE.Mesh(shared('eq:g:apRing', () => new THREE.TorusGeometry(r * 0.5, 0.011, 8, 40).rotateX(Math.PI / 2)), EQ.ledBlue());
  ring.position.y = 0.128;
  group.add(ring);
  const plate = new THREE.Mesh(GEO.foot(), EQ.satinBlack());
  plate.scale.set(5, 0.4, 5);
  plate.position.y = -0.004;
  group.add(plate);
  return group;
}

/** laptop : ordinateur portable ouvert — socle et clavier, écran incliné vers l'arrière, marque sous l'écran. */
function buildLaptop(layout) {
  const root = new THREE.Group();
  const { width, depth } = layout;
  const style = finishOf(layout);
  const baseHeight = 0.035;
  const base = new THREE.Mesh(roundedBox(width, baseHeight, depth, 0.012), style.body());
  base.position.y = 0; // posé à plat sur la tablette
  root.add(base);
  const keyboard = new THREE.Mesh(GEO.plane(), shared('eq:m:keyboard', () => standard(0xffffff, {
    map: canvasTexture('eq:t:keyboard', 512, 256, (g, W, H) => {
      g.fillStyle = '#16181c'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#2b2f36';
      for (let row = 0; row < 5; row += 1) for (let col = 0; col < 14; col += 1) g.fillRect(16 + col * 34.5, 14 + row * 30, 28, 24);
      g.fillStyle = '#23262c'; g.fillRect(W * 0.36, H * 0.72, W * 0.28, H * 0.22); // pavé tactile (sous le clavier)
    }),
    roughness: 0.8,
  })));
  keyboard.rotation.x = -Math.PI / 2;
  keyboard.scale.set(width * 0.9, depth * 0.78, 1);
  keyboard.position.set(0, baseHeight + 0.001, depth * 0.06);
  root.add(keyboard);
  // Écran : charnière au fond du socle, ouvert à 100°.
  const lidLength = Math.min(layout.height - baseHeight - FEET, depth * 0.95);
  const hinge = new THREE.Group();
  hinge.position.set(0, baseHeight, -depth / 2 + 0.01);
  hinge.rotation.x = -0.17; // ≈ 10° au-delà de la verticale
  root.add(hinge);
  const lid = new THREE.Mesh(roundedBox(width, lidLength, 0.018, 0.01), style.body());
  lid.position.set(0, lidLength / 2, -0.009);
  hinge.add(lid);
  const screen = new THREE.Mesh(GEO.plane(), shared(`eq:m:laptopScreen:${layout.id}`, () => new THREE.MeshBasicMaterial({
    map: canvasTexture(`eq:t:laptopScreen:${layout.id}`, 512, Math.round(512 * (lidLength / width)), (g, W, H) => {
      const gradient = g.createLinearGradient(0, 0, W, H);
      gradient.addColorStop(0, '#0b3b66'); gradient.addColorStop(1, '#0f766e');
      g.fillStyle = '#0a0a0c'; g.fillRect(0, 0, W, H);
      g.fillStyle = gradient; g.fillRect(W * 0.04, H * 0.05, W * 0.92, H * 0.82);
      g.fillStyle = '#e5e7eb';
      fitText(g, layout.brand, W * 0.06, H * 0.96, W * 0.5, 700, H * 0.08);
    }),
    toneMapped: false,
  })));
  screen.scale.set(width - 0.02, lidLength - 0.02, 1);
  screen.position.set(0, lidLength / 2, 0.0015);
  hinge.add(screen);
  return { group: root, leds: null };
}

/** phone : téléphone IP de bureau — socle, façade inclinée (écran, clavier), combiné à gauche. */
function buildPhone(layout) {
  const root = new THREE.Group();
  const { width, height, depth } = layout;
  const style = finishOf(layout);
  const base = new THREE.Mesh(roundedBox(width, 0.05, depth, 0.02), style.body()); // roundedBox part de y = 0
  root.add(base);
  const tilt = 0.95; // façade inclinée à ≈ 55° de l'horizontale
  const panelLength = Math.min(depth * 0.95, (height - 0.05) / Math.sin(tilt));
  const holder = new THREE.Group();
  holder.position.set(0, 0.05, depth / 2 - 0.02);
  holder.rotation.x = tilt; // la façade monte vers l’arrière
  root.add(holder);
  const panel = new THREE.Mesh(roundedBox(width, 0.03, panelLength, 0.015), style.body());
  panel.position.set(0, 0.015, -panelLength / 2);
  holder.add(panel);
  const face = new THREE.Mesh(GEO.plane(), shared(`eq:m:phoneFace:${layout.id}`, () => standard(0xffffff, {
    map: canvasTexture(`eq:t:phoneFace:${layout.id}`, 384, Math.round(384 * (panelLength / width)), (g, W, H) => {
      g.fillStyle = style.face[1]; g.fillRect(0, 0, W, H);
      g.fillStyle = '#0b1220'; g.fillRect(W * 0.32, H * 0.06, W * 0.62, H * 0.38); // écran
      g.fillStyle = '#38bdf8'; g.fillRect(W * 0.35, H * 0.1, W * 0.3, H * 0.04);
      g.fillStyle = '#334155';
      for (let row = 0; row < 4; row += 1) for (let col = 0; col < 3; col += 1) g.fillRect(W * (0.46 + col * 0.14), H * (0.52 + row * 0.1), W * 0.1, H * 0.07); // clavier
      g.fillStyle = style.ink;
      fitText(g, layout.brand, W * 0.34, H * 0.97, W * 0.6, 700, H * 0.06);
    }),
    roughness: 0.6,
  })));
  face.rotation.x = -Math.PI / 2;
  face.scale.set(width - 0.02, panelLength - 0.02, 1);
  face.position.set(0, 0.031, -panelLength / 2);
  holder.add(face);
  // Combiné posé sur la gauche de la façade.
  const handset = new THREE.Mesh(roundedBox(width * 0.22, 0.04, panelLength * 0.9, 0.018), style.body());
  handset.position.set(-width / 2 + width * 0.14, 0.05, -panelLength / 2);
  holder.add(handset);
  return { group: root, leds: null };
}

const FAMILY_BUILDERS = {
  appliance: buildAppliance, modular: buildAppliance, server: buildServer, patch: buildPatch, fiber: buildPatch,
  cable: buildCableManager, shelf: buildShelf, ups: buildUps, pdu: buildPdu,
  desktop: (layout, spec) => buildDesktop(layout, spec), tower: (layout, spec) => buildTower(layout, spec), ap: buildAccessPoint,
  laptop: (layout) => buildLaptop(layout), phone: (layout) => buildPhone(layout),
};

// ------------------------------------------------------------------ point d'entrée

/**
 * Objet 3D d'un équipement du catalogue (render/equipment/catalog.mjs), en unités de la scène.
 * Les modèles de la simulation (`ref`) sont construits par deviceModels.mjs puis étirés à 19 pouces.
 * @param {string} id
 * @param {{ height?: number, looseScrews?: boolean }} [options]  looseScrews : vis des oreilles gardées à part
 * @returns {THREE.Group}  userData : equipment, layout, leds
 */
export function buildEquipment(id, options = {}) {
  const spec = equipmentOf(id);
  const layout = equipmentLayout(id, options);
  let root;
  if (spec.ref) {
    const model = MODELS[spec.ref];
    const def = { type: model.type, model: spec.ref, interfaces: spec.interfaces, looseScrews: !!options.looseScrews };
    const device = buildDeviceModel(def);
    root = new THREE.Group();
    root.add(device);
    root.scale.set(layout.fit, 1, 1);
    root.userData.leds = device.userData.leds;
    if (device.userData.leds) lightPorts(device.userData.leds, layout);
    if (layout.mount !== 'rack') {
      // Un boîtier de bureau de deviceModels.mjs est soulevé de la hauteur de ses patins : on le repose sur sa tablette.
      const lift = new THREE.Box3().setFromObject(device).min.y;
      device.position.y -= lift;
    }
  } else {
    const built = FAMILY_BUILDERS[spec.family](layout, spec);
    root = built.group || built;
    let leds = built.leds ?? null;
    if (!built.group) leds = addLedsOf(root, layout);
    root.userData.leds = leds;
    // Tenu en main pour être installé (lookModel.mjs) : les vis des oreilles restent à part, Steve les serre.
    if (options.looseScrews) root.traverse((child) => { if (child.userData.screw) child.userData.keep = true; });
    mergeStatic(root);
  }
  root.userData.equipment = id;
  root.userData.layout = layout;
  return root;
}

/** Voyants des familles qui n'en ont pas déjà posé eux-mêmes (boîtiers de baie). */
function addLedsOf(root, layout) {
  if (!layout.ports.some((port) => port.leds.length) && !layout.status.length) return null;
  if (layout.mount !== 'rack') return null;
  return addLeds(root, layout);
}

/** Module optique seul (SFP, SFP+ ou QSFP), à l'échelle du catalogue, pour les plateaux de pièces de rechange. */
export function buildTransceiver(type) {
  const info = TRANSCEIVERS[type];
  if (!info) throw new Error(`Module optique inconnu : « ${type} »`);
  const group = new THREE.Group();
  const wide = type === 'qsfp' ? 1.5 : 1;
  const body = new THREE.Mesh(G.module(), EQ.brushedAluminium());
  body.scale.set(wide, 1, 1.6);
  body.position.set(0, 0.012, 0);
  group.add(body);
  const bail = new THREE.Mesh(G.bail(), painted(new THREE.Color(info.bail).getHex()));
  bail.scale.set(wide, 1.2, 1.2);
  bail.position.set(0, 0.004, 0.047);
  group.add(bail);
  for (const dx of type === 'qsfp' ? [-0.03, 0, 0.03] : [-0.018, 0.018]) {
    const plug = new THREE.Mesh(G.plug(), EQ.fiberCap());
    plug.position.set(dx * wide, 0.012, 0.08);
    group.add(plug);
  }
  mergeStatic(group);
  return group;
}
