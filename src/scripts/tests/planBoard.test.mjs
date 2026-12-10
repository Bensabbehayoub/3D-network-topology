import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BOARD, BUTTONS, createBoard, pressBoard, modelCards, pingEnds } from '../render/planBoard.mjs';
import { viewOf } from '../render/planDrawing.mjs';
import { MODELS } from '../sim/catalog.mjs';
import * as B from '../sim/builder.mjs';

const button = (state, id) => {
  const b = BUTTONS.find((x) => x.id === id);
  return pressBoard(state, b.x + b.w / 2, b.y + b.h / 2);
};
/** « + PC », « + Switch » : le bouton puis la carte d'un modèle (le premier par défaut). */
const add = (state, type, index = 0) => {
  const chooser = button(state, `add:${type}`).state;
  const card = modelCards(type)[index];
  return pressBoard(chooser, card.x + card.w / 2, card.y + card.h / 2).state;
};
const point = (state, x, z) => {
  const [px, py] = viewOf(state.plan, BOARD.width, BOARD.planHeight).toCanvas(x, z);
  return pressBoard(state, px, py + BOARD.planTop).state;
};
const at = (state, id) => {
  const d = state.plan.devices.find((x) => x.id === id);
  return point(state, d.position[0], d.position[2]);
};

test('table à dessin : ajouter, déplacer, relier, annuler, appliquer', () => {
  let state = createBoard(B.emptyDraft());
  assert.equal(button(state, 'apply').apply, false, 'rien à appliquer');
  state = add(state, 'host');
  assert.equal(state.selected, 'pc1');
  state = point(state, 7, 3.5); // une case libre : il y est posé
  assert.deepEqual(state.plan.devices[0].position, [7, 0, 3.5]);
  state = add(state, 'switch');
  state = button(state, 'link').state;
  state = at(state, 'pc1');
  state = at(state, 'sw1');
  assert.equal(state.plan.links.length, 1);
  assert.equal(button(state, 'apply').apply, true);
  state = button(state, 'undo').state;
  assert.equal(state.plan.links.length, 0);
});

test('table à dessin : supprimer l\'équipement touché ; un câble impossible s\'explique sur la table', () => {
  let state = add(add(createBoard(B.emptyDraft()), 'host'), 'host');
  state = button(state, 'link').state;
  state = at(at(state, 'pc1'), 'pc2');
  assert.equal(state.plan.links.length, 0);
  assert.match(state.message, /switch/);
  state = button(state, 'link').state;
  state = at(state, 'pc2');
  state = button(state, 'delete').state;
  assert.deepEqual(state.plan.devices.map((d) => d.id), ['pc1']);
});

test('table à dessin : on choisit le modèle ; « Lancer » désigne les deux bouts du ping', () => {
  let state = add(createBoard(B.emptyDraft()), 'router', 2);
  assert.equal(state.plan.devices[0].model, modelCards('router')[2].model);
  assert.equal(button(state, 'run').run, undefined, 'un seul équipement');
  state = add(add(add(state, 'switch'), 'host'), 'server');
  assert.equal(button(state, 'run').run, undefined, 'rien n\'est relié');
  assert.match(button(state, 'run').state.message, /Reliez/);
  for (const id of ['r1', 'pc1', 'srv1']) state = { ...state, plan: B.addLink(state.plan, id, 'sw1').draft };
  assert.deepEqual(pingEnds(state.plan, 'pc1'), { from: 'pc1', to: 'srv1' });
  assert.deepEqual(button(state, 'run').run, { from: 'srv1', to: 'pc1' }, 'depuis l\'équipement touché');
});

test('table à dessin : les boutons ne se chevauchent pas et ne couvrent pas le plan', () => {
  for (const a of BUTTONS) {
    assert.ok(a.y + a.h <= BOARD.planTop || a.y >= BOARD.planTop + BOARD.planHeight, a.id);
    for (const b of BUTTONS) {
      if (a !== b) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.id} / ${b.id}`);
    }
  }
});

test('plan 2D : chaque modèle du catalogue a son image', () => {
  for (const id of Object.keys(MODELS)) assert.ok(fs.existsSync(new URL(`../../assets/devices/${id}.png`, import.meta.url)), id);
});
