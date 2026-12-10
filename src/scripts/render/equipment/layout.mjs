// Disposition 3D des équipements de la salle des équipements : à partir d'une fiche de catalog.mjs,
// calcule les dimensions, la façade (blocs, prises, voyants, baies de disques) et l'arrière.
//
// Module pur (sans Three.js), testé dans src/scripts/tests/equipmentLayout.test.mjs. Il rend la même
// forme que deviceLayout.mjs (ports, status, extras…) : les voyants et les prises sont donc
// construits par le code existant (buildLeds, buildJacks de deviceModels.mjs).
//
// Repère d'un équipement : origine au sol (ou au bas du boîtier), au centre ; y vers le haut ; façade
// vers +z. Dimensions en unités de la scène (1 unité = 50 cm dans le laboratoire).
//
// STANDARD 19 POUCES (EIA-310) : 1 U = 44,45 mm, panneau de façade de 482,6 mm de large. Les mesures
// sont définies en millimètres puis converties : 1 U vaut exactement RACK_UNIT dans le laboratoire
// (10 cm : la salle est à environ 2,25 fois l'échelle réelle), et la largeur du panneau garde le
// rapport réel de 10,86 pour 1 d'un équipement 1U.

import { deviceLayout, JACK, SFP, LED_COLORS } from '../deviceLayout.mjs';
import { MODELS } from '../../sim/catalog.mjs';
import { LAB_SCALE, RACK_UNIT } from '../labUnits.mjs'; // (pas labLayout.mjs : il lit lui-même ces fiches, voir labLook.mjs)
import { EQUIPMENT, CATEGORIES, TRANSCEIVERS, equipmentOf } from './catalog.mjs';

export { LED_COLORS };

/** Normes EIA-310, en millimètres. */
export const EIA = Object.freeze({ unit: 44.45, panelWidth: 482.6, railOpening: 450.9, holeSpacing: [15.875, 15.875, 12.7] });
/** Un U en unités de la scène : RACK_UNIT m dans la salle, divisé par l'échelle de la topologie. */
export const U_HEIGHT = RACK_UNIT / LAB_SCALE;
/** Millimètres réels → unités de la scène (largeur et hauteur : même facteur que le U). */
export const MM = U_HEIGHT / EIA.unit;
/** Largeur du panneau de façade d'un équipement de baie (19 pouces). */
export const PANEL_WIDTH = EIA.panelWidth * MM;
/** Largeur du corps d'un équipement de baie : l'ouverture entre les rails (450 mm) ; les oreilles dépassent jusqu'au panneau de 482,6 mm. */
export const BODY_WIDTH = EIA.railOpening * MM;
/** Jeu laissé sous la face d'un équipement de baie : on distingue deux équipements voisins. */
export const U_GAP = 0.004;

const EAR = 0.06; // oreille de fixation : largeur
const MARGIN = 0.03; // marge entre l'oreille et la façade utile
const IDENT = 0.3; // zone d'identité à gauche : marque, modèle, voyants d'état
const BLOCK_GAP = 0.04;
const PLATE_PAD = 0.03;

/** Familles montées en baie (hauteur en U) et familles posées ailleurs. */
export const RACK_FAMILIES = Object.freeze(['appliance', 'modular', 'server', 'patch', 'fiber', 'cable', 'shelf', 'ups', 'pdu']);

/** Où se monte un équipement : 'rack' (en U), 'rail' (0U, arrière de la baie), 'shelf' (sur une tablette), 'floor' ou 'ceiling'. */
export function mountOf(spec) {
  if (spec.family === 'pdu' && spec.units === 0) return 'rail';
  if (RACK_FAMILIES.includes(spec.family)) return 'rack';
  if (spec.family === 'desktop' || spec.family === 'laptop' || spec.family === 'phone') return 'shelf'; // posés sur une tablette ou une étagère
  if (spec.family === 'ap') return 'ceiling';
  return 'floor';
}

/** Nombre d'U occupés dans une baie (0 pour ce qui n'en prend pas). */
export function unitsOfEquipment(id) {
  const spec = equipmentOf(id);
  return mountOf(spec) === 'rack' ? spec.units : 0;
}

/** Ordonnées des rangées de prises (de haut en bas) pour un boîtier de hauteur `height`. */
function rowCenters(rows, height) {
  if (rows === 1) return [height * 0.47];
  const span = Math.min(0.36 * height, 0.1) * (rows - 1);
  return Array.from({ length: rows }, (unused, i) => height / 2 + span / 2 - i * (span / (rows - 1)));
}

/** Les deux voyants d'une prise (lien à gauche, activité à droite), dans les coins du haut. */
function portLeds(x, y, z, jackWidth, jackHeight, flip) {
  const dy = (jackHeight / 2 - 0.009) * (flip ? -1 : 1);
  return [
    { role: 'link', x: x - jackWidth / 2 + 0.012, y: y + dy, z },
    { role: 'act', x: x + jackWidth / 2 - 0.012, y: y + dy, z },
  ];
}

const BLOCK_KINDS = ['ports', 'bays', 'display', 'vent', 'tape'];
const kindOfBlock = (block) => BLOCK_KINDS.find((kind) => block[kind] !== undefined);

/** Largeur d'un bloc de prises : colonnes × pas, plus un petit intervalle entre groupes. */
function portsMetrics(block) {
  const kind = block.ports;
  const s = block.scale || 1;
  const rows = block.rows || 1;
  const count = kind === 'lc' ? Math.ceil(block.count / 2) : block.count; // une paire de fibres par adaptateur duplex
  const columns = Math.ceil(count / rows);
  const pitch = { rj45: JACK.pitch * s * (block.spacing || 1), keystone: 0.082, sfp: SFP.pitch * s, lc: 0.14, console: 0.11, usb: 0.07, rj11: 0.08, coax: 0.1, iec: 0.12 }[kind];
  if (!pitch) throw new Error(`Type de prise inconnu : « ${kind} »`);
  const gap = block.gapEvery ? Math.floor((columns - 1) / block.gapEvery) * JACK.groupGap * s : 0;
  const unit = { rj45: JACK.width * s, keystone: 0.06, sfp: SFP.width * s, lc: 0.12, console: 0.074, usb: 0.05, rj11: 0.05, coax: 0.07, iec: 0.1 }[kind];
  return { columns, rows, pitch, gap, unit, width: (columns - 1) * pitch + gap + unit };
}

const jackSize = (kind, s = 1) => ({
  rj45: [JACK.width * s, JACK.height * s], keystone: [0.06, 0.05], sfp: [SFP.width * s, SFP.height * s], lc: [0.12, 0.05],
  console: [0.074, 0.06], usb: [0.05, 0.026], rj11: [0.05, 0.045], coax: [0.07, 0.07], iec: [0.1, 0.06],
}[kind]);

/** Largeur « naturelle » d'un bloc de façade. */
function blockWidth(block) {
  const kind = kindOfBlock(block);
  if (kind === 'ports') return portsMetrics(block).width;
  if (kind === 'display' || kind === 'vent' || kind === 'tape') return block[kind];
  if (kind === 'bays') return block.bays.cols * (block.bays.kind === 'sff' ? 0.12 : 0.22);
  if (block.blank) return block.width;
  throw new Error('Bloc de façade inconnu');
}

/**
 * Place les blocs de la façade de gauche à droite entre `from` et `to`. Un bloc `vent` (grille
 * d'aération) absorbe la place restante : ce qui le suit se retrouve à droite de la façade.
 * @returns {{ placed: Array<{ block, kind, x0, x1 }>, free: number }}  free : place restante (négative = ça ne tient pas)
 */
function flow(front, from, to) {
  const widths = front.map((block) => {
    const w = blockWidth(block);
    return block.plate ? w + 2 * PLATE_PAD : w;
  });
  const used = widths.reduce((sum, w) => sum + w, 0) + BLOCK_GAP * Math.max(front.length - 1, 0);
  const free = to - from - used;
  const flexible = front.findIndex((block) => block.vent !== undefined);
  let cursor = from;
  const placed = front.map((block, i) => {
    const w = widths[i] + (i === flexible && free > 0 ? free : 0);
    const item = { block, kind: kindOfBlock(block) || 'plate', x0: cursor, x1: cursor + w };
    cursor += w + BLOCK_GAP;
    return item;
  });
  return { placed, free: flexible >= 0 ? Math.min(free, 0) : free };
}

/** Ports d'un bloc de prises, sur la face `face` ('front' → +z, 'back' → -z). */
function layPorts(block, x0, x1, height, depth, face, plate) {
  const m = portsMetrics(block);
  const s = block.scale || 1;
  const kind = block.ports;
  const [jw, jh] = jackSize(kind, s);
  const inner = plate ? x0 + PLATE_PAD : x0;
  const ys = rowCenters(m.rows, height);
  const z = face === 'back' ? -depth / 2 : depth / 2;
  const prefix = block.prefix ?? 'p';
  const from = block.from ?? 1;
  const ports = [];
  for (let i = 0; i < block.count; i += 1) {
    const logical = kind === 'lc' ? Math.floor(i / 2) : i;
    const column = Math.floor(logical / m.rows);
    const row = logical % m.rows;
    if (kind === 'lc' && i % 2) continue; // un adaptateur duplex porte deux fibres : un seul objet
    const x = inner + jw / 2 + column * m.pitch + (block.gapEvery ? Math.floor(column / block.gapEvery) * JACK.groupGap * s : 0);
    const y = ys[row];
    const flip = m.rows > 1 && row === m.rows - 1;
    const hasLeds = (kind === 'rj45' || kind === 'sfp') && !block.noLeds;
    const populated = kind === 'sfp' && block.populated ? block.populated : null;
    const speed = populated ? TRANSCEIVERS[populated].speed : kind === 'sfp' ? 10000 : 1000;
    const leds = !hasLeds ? []
      : kind === 'sfp' ? [{ role: 'link', x: x - 0.02 * s, y: y + jh / 2 + 0.014, z }, { role: 'act', x: x + 0.02 * s, y: y + jh / 2 + 0.014, z }]
        : portLeds(x, y, z, jw, jh, flip);
    ports.push({
      name: `${prefix}${typeof from === 'number' ? from + (kind === 'lc' ? Math.floor(i / 2) : i) : ''}`,
      speed, kind, x, y, z, face, flip, scale: s === 1 ? undefined : s, leds, populated,
    });
  }
  return ports;
}

/** Cases de disques d'un bloc `bays` : rectangles réguliers dans la zone [x0, x1]. */
function layBays(block, x0, x1, height) {
  const { cols, rows, kind } = block.bays;
  const pitch = Math.min(kind === 'sff' ? 0.17 : 0.24, (x1 - x0) / cols);
  const total = pitch * cols;
  const left = x0 + (x1 - x0 - total) / 2; // centré dans la zone
  const margin = 0.03;
  const cellHeight = (height - 2 * margin) / rows;
  const out = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      out.push({ x: left + (c + 0.5) * pitch, y: height - margin - (r + 0.5) * cellHeight, w: pitch - 0.012, h: cellHeight - 0.014, kind });
    }
  }
  return out;
}

/** Arrière d'un équipement de baie : deux blocs d'alimentation, ventilateurs, et les prises éventuelles. */
function layRear(spec, width, height, depth) {
  const psuWidth = Math.min(0.5, width * 0.22);
  const psus = [-1, 1].map((side) => ({ x: side * (width / 2 - 0.14 - psuWidth / 2), w: psuWidth, h: height * 0.82 }));
  const ports = [];
  const groups = (spec.rear && spec.rear.ports) || [];
  let cursor = -0.75;
  for (const group of groups) {
    const laid = layPorts({ ...group, noLeds: false }, cursor, cursor + 2, height, depth, 'back', false);
    cursor += portsMetrics(group).width + 0.1;
    ports.push(...laid);
  }
  return { psus, ports };
}

/** Voyants d'état (alimentation et système) dans la zone d'identité. */
function statusLeds(x0, height, depth) {
  return [
    { role: 'pwr', x: x0 + 0.05, y: height * 0.3, z: depth / 2 },
    { role: 'sys', x: x0 + 0.1, y: height * 0.3, z: depth / 2 },
  ];
}

const cache = new Map();

/**
 * Disposition complète d'un équipement du catalogue.
 * @param {string} id  identifiant (catalog.mjs)
 * @param {{ height?: number }} [options]  `height` : hauteur imposée (multiprise verticale, selon la baie)
 * @returns {{
 *   id, family, category, mount: 'rack'|'rail'|'shelf'|'floor'|'ceiling', units: number, ref: string|null,
 *   width: number, height: number, depth: number, ears: boolean, finish: string, accent: string, brand: string, label: string,
 *   blocks: Array, ports: Array, status: Array, extras: Object, rear: { psus: Array, ports: Array }|null, fit: number }}
 */
export function equipmentLayout(id, options = {}) {
  const key = `${id}:${options.height || ''}`;
  if (cache.has(key)) return cache.get(key);
  const layout = computeLayout(id, options);
  cache.set(key, layout);
  return layout;
}

function computeLayout(id, options) {
  const spec = equipmentOf(id);
  const category = CATEGORIES[spec.category];
  const mount = mountOf(spec);
  const base = { id, family: spec.family, category: spec.category, mount, units: spec.units || 0, ref: spec.ref || null, accent: category.accent, fit: 1 };

  // Modèle de la simulation réutilisé : sa disposition, étirée à la largeur du panneau de 19 pouces.
  if (spec.ref) {
    const model = MODELS[spec.ref];
    const layout = deviceLayout({ type: model.type, model: spec.ref });
    // Étirement horizontal (de 1,0 à 1,15 environ) : le corps du modèle réutilisé remplit l'ouverture entre les rails.
    const fit = mount === 'rack' ? BODY_WIDTH / (layout.width - (layout.ears ? 0.1 : 0)) : 1;
    return { ...layout, ...base, fit, blocks: [], rear: null };
  }

  const finish = spec.finish || 'dark';
  const brand = spec.brand ?? ''; // accessoire sans marque : rien d'imprimé
  const label = spec.label || id;

  // --- Équipements posés (modem, routeur Wi-Fi, point d'accès, serveur tour)
  if (mount === 'shelf' || mount === 'ceiling' || mount === 'floor') {
    const [width, height, depth] = spec.size;
    const face = mount === 'shelf' ? 'back' : 'front';
    const ports = [];
    let cursor = -width / 2 + 0.1;
    for (const block of spec.front || []) {
      if (block.ports === undefined) continue;
      const laid = layPorts({ ...block, noLeds: true }, cursor, cursor + 2, height, depth, block.face || face, false);
      // Face arrière lue de derrière : les prises vont de droite à gauche.
      for (const port of laid) { port.leds = []; port.x = face === 'back' ? -port.x : port.x; }
      ports.push(...laid);
      cursor += portsMetrics(block).width + 0.12;
    }
    const roles = spec.leds || ['pwr', 'lan'];
    const status = roles.map((role, i) => ({ role, x: -width / 2 + 0.16 + i * 0.1, y: height * 0.5, z: depth / 2 }));
    const extras = {};
    if (spec.antennas) extras.antennas = spec.antennas;
    if (mount === 'floor') extras.bays = layBays(spec.front[0], -width / 2 + 0.14, width / 2 - 0.14, height * 0.7).map((bay) => ({ ...bay, y: bay.y + height * 0.22 }));
    return { ...base, width, height, depth, ears: false, finish, brand, label, blocks: [], ports, status, extras, rear: null };
  }

  // --- Multiprise verticale : 0U, fixée à l'arrière de la baie
  if (mount === 'rail') {
    const [width, defaultHeight, depth] = spec.size;
    const height = options.height || defaultHeight;
    const pitch = (height - 0.2) / spec.count;
    const ports = Array.from({ length: spec.count }, (unused, i) => ({
      name: `o${i + 1}`, speed: 0, kind: 'iec', x: 0, y: 0.1 + (i + 0.5) * pitch, z: depth / 2, face: 'front', flip: false, leds: [], populated: null,
    }));
    return { ...base, width, height, depth, ears: false, finish, brand, label, blocks: [], ports, status: [], extras: { vertical: true }, rear: null };
  }

  // --- Équipements de baie : panneau de 19 pouces
  const units = spec.units;
  const height = units * U_HEIGHT - U_GAP;
  const depth = spec.depth;
  const width = PANEL_WIDTH;
  const ears = true;
  const left = -width / 2 + EAR + MARGIN;
  const right = width / 2 - EAR - MARGIN;
  const blocks = [];
  let ports = [];
  let status = [];
  const extras = {};
  let rear = null;

  if (spec.family === 'patch' || spec.family === 'fiber') {
    const kind = spec.family === 'patch' ? 'keystone' : 'lc';
    const rows = spec.family === 'patch' && spec.count > 24 ? 2 : 1;
    const block = { ports: kind, count: spec.count, rows, prefix: kind === 'lc' ? 'f' : 'p', from: 1, gapEvery: spec.family === 'patch' ? 6 : 0 };
    const m = portsMetrics(block);
    const x0 = left + 0.2 + (right - left - 0.4 - m.width) / 2; // centré
    ports = layPorts(block, x0, x0 + m.width, height, depth, 'front', false);
    if (spec.family === 'fiber' && spec.tray) extras.cassettes = Math.max(2, Math.floor(spec.count / 2));
    blocks.push({ kind: 'ports', x0, x1: x0 + m.width, ports: kind });
    extras.strip = { x0: left + 0.1, x1: right - 0.1 };
  } else if (spec.family === 'cable') {
    extras.rings = 6;
  } else if (spec.family === 'shelf') {
    extras.tray = { depth: depth * 0.9 };
  } else if (spec.family === 'ups') {
    extras.display = { x: -width / 2 + 0.7, y: height * 0.55, w: 0.5, h: height * 0.5 };
    extras.vents = { x0: width / 2 - 0.9, x1: right };
    status = statusLeds(left, height, depth);
  } else if (spec.family === 'pdu') {
    const count = spec.count;
    const m = portsMetrics({ ports: 'iec', count, rows: 1 });
    const x0 = left + 0.55;
    ports = layPorts({ ports: 'iec', count, rows: 1, prefix: 'o', from: 1 }, x0, x0 + m.width, height, depth, 'front', false);
    extras.breaker = { x: left + 0.15, y: height * 0.5 };
    extras.meter = { x: right - 0.2, y: height * 0.5 };
  } else {
    // appliance, modular, server : blocs de façade.
    const identWidth = spec.family === 'server' ? 0.26 : IDENT;
    const flowFrom = left + identWidth;
    const { placed, free } = flow(spec.front || [], flowFrom, right);
    if (free < -1e-9) throw new Error(`« ${id} » : la façade dépasse de ${(-free).toFixed(3)} unités`);
    status = statusLeds(left, height, depth);
    extras.bays = [];
    for (const { block, kind, x0, x1 } of placed) {
      const inner0 = block.plate ? x0 + PLATE_PAD : x0;
      const inner1 = block.plate ? x1 - PLATE_PAD : x1;
      if (block.plate) blocks.push({ kind: 'plate', x0, x1, blank: !!block.blank });
      if (kind === 'ports') {
        const laid = layPorts(block, inner0, inner1, height, depth, 'front', block.plate);
        ports.push(...laid);
        if (block.ports === 'console') extras.console = laid[0];
        blocks.push({ kind: 'ports', x0: inner0, x1: inner1, ports: block.ports });
      } else if (kind === 'bays') {
        extras.bays.push(...layBays(block, inner0, inner1, height));
        blocks.push({ kind: 'bays', x0: inner0, x1: inner1 });
      } else if (kind === 'display') {
        extras.display = { x: (x0 + x1) / 2, y: height * 0.5, w: inner1 - inner0, h: height * (block.plate ? 0.5 : 0.55) };
        blocks.push({ kind: 'display', x0: inner0, x1: inner1 });
      } else if (kind === 'vent') {
        blocks.push({ kind: 'vent', x0: inner0, x1: inner1 });
      } else if (kind === 'tape') {
        extras.tape = { x: (x0 + x1) / 2, y: height / 2, w: inner1 - inner0, h: height * 0.7 };
        blocks.push({ kind: 'tape', x0: inner0, x1: inner1 });
      }
    }
    rear = layRear(spec, width, height, depth);
    ports.push(...rear.ports);
  }
  return { ...base, width, height, depth, ears, finish, brand, label, blocks, ports, status, extras, rear };
}

/** Réinitialise le cache (tests). */
export function clearLayoutCache() { cache.clear(); }
/** Tous les identifiants du catalogue qui ont une disposition valide (tests). */
export const layoutIds = () => Object.keys(EQUIPMENT);
