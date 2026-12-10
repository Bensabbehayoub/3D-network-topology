// La table à dessin du laboratoire : le plan 2D posé dans la salle, avec ses boutons dessinés dessus.
// On y vise un point (viseur, doigt, rayon d'une manette ou d'une main en VR) et on appuie : la fenêtre
// du navigateur n'existant pas dans le casque, tout se fait sur la table.
//
// Module pur (le canevas lui est donné) : testé dans src/scripts/tests/planBoard.test.mjs.
// Un geste : ajouter par un bouton ; toucher un équipement le prend, toucher une case l'y pose.

import { CABLES, DEFAULT_CABLE, MODELS, modelsOfType } from '../sim/catalog.mjs';
import * as B from '../sim/builder.mjs';
import { snap, isTaken, freeCell, connected, GRID } from '../sim/plan2d.mjs';
import { drawPlan, drawTraffic, viewOf, TYPE_COLORS } from './planDrawing.mjs';
import { modelIdOf } from './devicePictures.mjs';

export const BOARD = Object.freeze({ width: 1024, height: 900, planTop: 192, planHeight: 612 });

const row = (y, h, items) => items.map(([id, label, color], i) => {
  const w = BOARD.width / items.length;
  return { id, label, color, x: i * w + 4, y, w: w - 8, h };
});

export const BUTTONS = Object.freeze([
  ...row(4, 90, ['host', 'server', 'switch', 'router', 'firewall'].map((type) =>
    [`add:${type}`, { host: '+ PC', server: '+ Serveur', switch: '+ Switch', router: '+ Routeur', firewall: '+ Pare-feu' }[type], TYPE_COLORS[type]])),
  ...row(98, 90, [['link', 'Relier', '#334155'], ['delete', 'Supprimer', '#334155'], ['undo', 'Annuler', '#334155'], ['auto', 'Adresser', '#334155'], ['clear', 'Vider', '#334155']]),
  { id: 'apply', label: 'APPLIQUER DANS LA SALLE', color: '#0ea5e9', x: 4, y: BOARD.height - 92, w: 632, h: 88 },
  { id: 'run', label: '▶ LANCER UN PING', color: '#16a34a', x: 644, y: BOARD.height - 92, w: BOARD.width - 648, h: 88 },
]);

/** État de la table pour le réseau affiché dans la salle. */
export function createBoard(scenario, message = '') {
  const plan = scenario && scenario.devices ? scenario : B.emptyDraft();
  return { loaded: plan, plan, past: [], selected: null, linking: false, choosing: null, message };
}

const edit = (state, plan, extra = {}) => ({ ...state, past: [...state.past, state.plan], plan, selected: null, choosing: null, message: '', ...extra });

/** Les cartes du choix d'un modèle, dans la zone du plan (trois par rangée). */
export function modelCards(type) {
  return modelsOfType(type).map((model, i) => ({
    model: model.id, x: (i % 3) * (BOARD.width / 3) + 8, y: BOARD.planTop + Math.floor(i / 3) * (BOARD.planHeight / 2) + 8,
    w: BOARD.width / 3 - 16, h: BOARD.planHeight / 2 - 16,
  }));
}

function addModel(state, model) {
  const position = freeCell(state.plan);
  if (!position) return { ...state, choosing: null, message: 'Le plan est plein.' };
  const added = B.addDevice(state.plan, MODELS[model].type, { model, position });
  return edit(state, added.draft, { selected: added.id, linking: false, message: 'Touchez une case pour le placer.' });
}

/**
 * Les deux bouts d'un ping, reliés par des câbles : depuis l'équipement touché (ou le premier) vers le
 * dernier poste ou serveur qu'il peut atteindre. null si aucune paire n'est reliée.
 */
export function pingEnds(plan, selected = null) {
  const ends = plan.devices.filter((d) => d.type !== 'switch');
  const chosen = ends.find((d) => d.id === selected);
  for (const from of chosen ? [chosen, ...ends.filter((d) => d !== chosen)] : ends) {
    const others = ends.filter((d) => d !== from && connected(plan, from.id, d.id));
    const to = [...others].reverse().find((d) => d.type === 'host' || d.type === 'server') || others[others.length - 1];
    if (to) return { from: from.id, to: to.id };
  }
  return null;
}

function pressButton(state, id) {
  const { plan, selected } = state;
  if (id.startsWith('add:')) {
    const type = id.slice(4);
    if (state.choosing === type) return { ...state, choosing: null, message: '' };
    return { ...state, choosing: type, selected: null, linking: false, message: 'Choisissez un modèle.' };
  }
  if (id === 'link') {
    return { ...state, linking: !state.linking, selected: null, message: state.linking ? '' : 'Touchez deux équipements.' };
  }
  if (id === 'delete') {
    return selected ? edit(state, B.removeDevice(plan, selected)) : { ...state, message: 'Touchez d\'abord un équipement.' };
  }
  if (id === 'undo') {
    if (!state.past.length) return state;
    return { ...state, plan: state.past[state.past.length - 1], past: state.past.slice(0, -1), selected: null, message: '' };
  }
  if (id === 'auto') return edit(state, B.autoAddress(plan).draft, { message: 'Adresses données.' });
  if (id === 'clear') return edit(state, B.emptyDraft(), { linking: false });
  return state;
}

function pressPlan(state, px, py) {
  const { plan, selected } = state;
  const view = viewOf(plan, BOARD.width, BOARD.planHeight);
  const [x, z] = view.toPlan(px, py - BOARD.planTop);
  const device = plan.devices.find((d) => Math.abs(d.position[0] - x) < GRID * 0.4 && Math.abs(d.position[2] - z) < GRID * 0.4);
  if (state.linking) {
    if (!device) return state;
    if (!selected) return { ...state, selected: device.id, message: `Câble depuis ${device.name} : touchez l'autre bout.` };
    if (selected === device.id) return { ...state, selected: null, message: 'Touchez deux équipements.' };
    return edit(state, B.addLink(plan, selected, device.id, { cable: DEFAULT_CABLE }).draft, { message: `Câble ${CABLES[DEFAULT_CABLE].name} posé.` });
  }
  if (device) return { ...state, selected: selected === device.id ? null : device.id, message: selected === device.id ? '' : `${device.name} : touchez une case pour le déplacer.` };
  if (!selected) return state;
  const [cx, , cz] = snap(x, z);
  if (isTaken(plan, cx, cz, selected)) return { ...state, message: 'Case trop près d\'un autre équipement.' };
  return edit(state, B.moveDevice(plan, selected, [cx, 0, cz]));
}

/**
 * Un appui au point (px, py) de la table (pixels du canevas, origine en haut à gauche).
 * @returns {{ state: Object, apply: boolean }} apply : installer `state.plan` dans la salle.
 */
export function pressBoard(state, px, py) {
  if (state.choosing && py >= BOARD.planTop && py <= BOARD.planTop + BOARD.planHeight) {
    const card = modelCards(state.choosing).find((c) => px >= c.x && px <= c.x + c.w && py >= c.y && py <= c.y + c.h);
    return { state: card ? addModel(state, card.model) : state, apply: false };
  }
  const button = BUTTONS.find((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
  if (button && button.id === 'apply') {
    const changed = state.plan !== state.loaded;
    return { state: changed ? state : { ...state, message: 'Rien à appliquer : le plan n\'a pas changé.' }, apply: changed };
  }
  if (button && button.id === 'run') {
    const run = pingEnds(state.plan, state.selected);
    if (!run) return { state: { ...state, choosing: null, message: 'Reliez d\'abord deux équipements : « Relier », puis touchez-les.' }, apply: false };
    const name = (id) => state.plan.devices.find((d) => d.id === id).name;
    return { state: { ...state, choosing: null, selected: null, linking: false, message: `Ping ${name(run.from)} → ${name(run.to)}` }, apply: false, run };
  }
  try {
    if (button) return { state: pressButton({ ...state, choosing: button.id.startsWith('add:') ? state.choosing : null }, button.id), apply: false };
    const inPlan = py >= BOARD.planTop && py <= BOARD.planTop + BOARD.planHeight;
    return { state: inPlan ? pressPlan(state, px, py) : state, apply: false };
  } catch (error) { // câble impossible, plus de port libre… : le message s'écrit sur la table
    return { state: { ...state, selected: null, message: (error.text && error.text.fr) || error.message }, apply: false };
  }
}

export function drawBoard(g, state, { picture = null, packets = [] } = {}) {
  const { width, height, planTop, planHeight } = BOARD;
  g.fillStyle = '#111a2e';
  g.fillRect(0, 0, width, height);
  g.save();
  g.translate(0, planTop);
  drawPlan(g, width, planHeight, state.plan, {
    selected: state.selected && { kind: 'device', id: state.selected },
    cableName: (link) => (CABLES[link.cable || DEFAULT_CABLE] || {}).name || '',
    picture: picture && ((def) => picture(modelIdOf(def))),
  });
  drawTraffic(g, width, planHeight, state.plan, packets);
  g.restore();
  if (state.choosing) drawChooser(g, state.choosing, picture);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const b of BUTTONS) {
    const on = b.id === 'link' && state.linking;
    g.fillStyle = on ? '#0ea5e9' : b.color;
    g.fillRect(b.x, b.y, b.w, b.h);
    g.fillStyle = b.id.startsWith('add:') ? '#0b1220' : '#f1f5f9';
    g.font = `bold ${b.id === 'apply' ? 40 : 32}px system-ui, sans-serif`;
    g.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2, b.w - 12);
  }
  if (state.message) {
    g.fillStyle = 'rgba(15, 23, 42, 0.92)';
    g.fillRect(0, planTop + planHeight - 46, width, 46);
    g.fillStyle = '#fbbf24';
    g.font = '28px system-ui, sans-serif';
    g.fillText(state.message, width / 2, planTop + planHeight - 23, width - 20);
  }
}

function drawChooser(g, type, picture) {
  g.fillStyle = '#111a2e';
  g.fillRect(0, BOARD.planTop, BOARD.width, BOARD.planHeight);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const card of modelCards(type)) {
    g.fillStyle = '#18233b';
    g.fillRect(card.x, card.y, card.w, card.h);
    g.strokeStyle = TYPE_COLORS[type];
    g.lineWidth = 4;
    g.strokeRect(card.x, card.y, card.w, card.h);
    const image = picture && picture(card.model);
    if (image) g.drawImage(image, card.x + 6, card.y + 8, card.w - 12, (card.w - 12) * (220 / 320));
    g.fillStyle = '#f1f5f9';
    g.font = 'bold 28px system-ui, sans-serif';
    g.fillText(MODELS[card.model].name, card.x + card.w / 2, card.y + card.h - 28, card.w - 12);
  }
}
