// Observer à grain fin : une modification du réseau affiché publie « scenario:changed » et sa
// différence (sim/scenarioDiff.mjs) au lieu de « scenario:loaded », qui fait tout reconstruire.
import test from 'node:test';
import assert from 'node:assert/strict';
import { diffById, diffScenario, modelKey } from '../sim/scenarioDiff.mjs';
import { Topics, onScenario } from '../sim/events.mjs';
import { createSimulation } from '../simulation.mjs';
import { createMockSimulation } from '../sim/mockEngine.mjs';
import { EventBus } from '../sim/eventBus.mjs';
import * as B from '../sim/builder.mjs';
import { readScenario } from './helpers.mjs';

test('différence : ajoutés, retirés et modifiés, repérés par leur identifiant', () => {
  const before = [{ id: 'a', x: 1 }, { id: 'b', x: 2 }, { id: 'c', x: 3 }];
  const after = [{ id: 'a', x: 1 }, { id: 'c', x: 4 }, { id: 'd', x: 5 }];
  assert.deepEqual(diffById(before, after), { added: ['d'], removed: ['b'], changed: ['c'] });
  assert.deepEqual(diffById(before, before.map((item) => ({ ...item }))), { added: [], removed: [], changed: [] }, 'une copie identique ne change rien');
});

test('différence : un geste du laboratoire ne touche que ce qu\'il modifie', () => {
  const ping = readScenario('ping');
  const base = B.draftFrom(ping);
  const { draft: plus, id: added } = B.addDevice(base, 'host');
  let diff = diffScenario(base, plus);
  assert.deepEqual(diff.devices, { added: [added], removed: [], changed: [] });
  assert.equal(diff.links.added.length + diff.links.removed.length + diff.links.changed.length, 0);
  assert.equal(diff.lab, false);
  assert.equal(diff.empty, false);

  const moved = B.moveDevice(base, base.devices[0].id, [5, 0, 5]);
  diff = diffScenario(base, moved);
  assert.deepEqual(diff.devices.changed, [base.devices[0].id]);
  assert.equal(diff.rest, false, 'déplacer un équipement ne change ni le titre ni les étapes');

  const furnished = { ...base, lab: { ...(base.lab || {}), furniture: [...((base.lab && base.lab.furniture) || []), { id: 'table-9', kind: 'table', x: 0, z: 0, rot: 0 }] } };
  diff = diffScenario(base, furnished);
  assert.equal(diff.lab, true, 'un meuble posé change le plan de la salle');
  assert.equal(diff.devices.changed.length, 0);

  assert.equal(diffScenario(base, structuredClone(base)).empty, true);
  assert.equal(diffScenario(null, base).devices.added.length, base.devices.length, 'sans réseau avant, tout est ajouté');
});

test('clé du modèle 3D : seuls le type, le modèle, l\'apparence et les vis refont l\'objet', () => {
  const def = { id: 'pc1', type: 'host', model: 'pc-office', name: 'PC1', position: [0, 0, 0] };
  assert.equal(modelKey(def), modelKey({ ...def, name: 'Autre', position: [3, 0, 1], interfaces: [] }));
  assert.notEqual(modelKey(def), modelKey({ ...def, model: 'pc-old' }));
  assert.notEqual(modelKey(def), modelKey({ ...def, look: 'dell-optiplex' }));
  assert.notEqual(modelKey(def), modelKey({ ...def, looseScrews: true }));
});

test('simulation : modifier le réseau affiché publie scenario:changed (et pas scenario:loaded)', async () => {
  const sim = createSimulation();
  const seen = [];
  sim.on(Topics.SCENARIO_LOADED, () => seen.push('loaded'));
  sim.on(Topics.SCENARIO_CHANGED, ({ previous, diff }) => seen.push(['changed', previous.devices.length, diff.devices.added.length]));
  const base = B.draftFrom(readScenario('ping'));
  await sim.updateScenario(base); // rien d'affiché : c'est un chargement
  const { draft: next, id } = B.addDevice(base, 'host');
  await sim.updateScenario(next);
  assert.deepEqual(seen, ['loaded', ['changed', base.devices.length, 1]]);
  assert.equal(sim.scenario, next);
  assert.ok(sim.network.device(id), 'le réseau simulé est reconstruit avec le nouvel équipement');
  await assert.rejects(sim.updateScenario({ ...next, format: 99 }), /invalide/);
  assert.equal(sim.scenario, next, 'un réseau invalide ne remplace pas le réseau affiché');
});

test('faux moteur : même interface pour une modification', async () => {
  const mock = createMockSimulation();
  const seen = [];
  onScenario(mock, (event) => seen.push(event.diff ? 'changed' : 'loaded'));
  const base = B.draftFrom(readScenario('ping'));
  await mock.updateScenario(base);
  await mock.updateScenario(B.addDevice(base, 'switch').draft);
  assert.deepEqual(seen, ['loaded', 'changed']);
});

test('onScenario : un abonné reçoit les deux sujets ; un seul désabonnement retire les deux', () => {
  const bus = new EventBus();
  const seen = [];
  const off = onScenario(bus, (payload, topic) => seen.push(topic));
  bus.emit(Topics.SCENARIO_LOADED, {});
  bus.emit(Topics.SCENARIO_CHANGED, {});
  off();
  bus.emit(Topics.SCENARIO_LOADED, {});
  bus.emit(Topics.SCENARIO_CHANGED, {});
  assert.deepEqual(seen, [Topics.SCENARIO_LOADED, Topics.SCENARIO_CHANGED]);
  assert.equal(bus.count(Topics.SCENARIO_LOADED) + bus.count(Topics.SCENARIO_CHANGED), 0);
});
