// Catalogue et disposition des équipements de la salle des équipements
// (src/scripts/render/equipment/catalog.mjs et layout.mjs), sans navigateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EQUIPMENT, EQUIPMENT_IDS, CATEGORIES, TRANSCEIVERS, equipmentOf, equipmentOfCategory } from '../render/equipment/catalog.mjs';
import { equipmentLayout, mountOf, unitsOfEquipment, EIA, MM, U_HEIGHT, PANEL_WIDTH, BODY_WIDTH, U_GAP } from '../render/equipment/layout.mjs';
import { deviceLayout } from '../render/deviceLayout.mjs';
import { MODELS } from '../sim/catalog.mjs';
import { LAB_SCALE, RACK_UNIT } from '../render/labLayout.mjs';

const ALL = EQUIPMENT_IDS.map((id) => ({ id, spec: EQUIPMENT[id], layout: equipmentLayout(id) }));
const rackMounted = ALL.filter(({ layout }) => layout.mount === 'rack');

test('standard 19 pouces : 1 U = 44,45 mm, panneau de 482,6 mm, à l\'échelle de la salle', () => {
  assert.equal(EIA.unit, 44.45);
  assert.equal(EIA.panelWidth, 482.6);
  assert.ok(Math.abs(U_HEIGHT * LAB_SCALE - RACK_UNIT) < 1e-12, '1 U = RACK_UNIT dans la salle');
  assert.ok(Math.abs(PANEL_WIDTH / U_HEIGHT - 482.6 / 44.45) < 1e-9, 'rapport largeur/hauteur réel');
  assert.ok(Math.abs(44.45 * MM - U_HEIGHT) < 1e-12);
  assert.ok(Math.abs(BODY_WIDTH * LAB_SCALE - 0.4509 * (RACK_UNIT / 0.04445)) < 1e-3, 'le corps fait 450 mm à l’échelle de la salle');
  assert.ok(BODY_WIDTH < PANEL_WIDTH, 'les oreilles dépassent du corps');
});

test('catalogue : chaque fiche est complète (nom et description en deux langues, catégorie connue)', () => {
  assert.ok(EQUIPMENT_IDS.length >= 35);
  for (const { id, spec } of ALL) {
    assert.ok(CATEGORIES[spec.category], `${id} : catégorie`);
    for (const lang of ['fr', 'en']) {
      assert.ok(spec.name[lang] && spec.description[lang], `${id} : texte ${lang}`);
    }
    assert.ok(spec.family, `${id} : famille`);
    assert.ok(spec.role, `${id} : rôle`);
  }
  assert.equal(new Set(ALL.map(({ spec }) => spec.name.fr)).size, ALL.length, 'deux équipements ne portent pas le même nom');
  assert.throws(() => equipmentOf('inconnu'), /Équipement inconnu/);
});

test('catalogue : toutes les catégories demandées sont représentées', () => {
  for (const category of Object.keys(CATEGORIES)) assert.ok(equipmentOfCategory(category).length > 0, category);
  const roles = new Set(ALL.map(({ spec }) => spec.role));
  for (const role of ['edge', 'core', 'modular', 'access', 'distribution', 'multilayer', 'layer2', 'firewall', 'appliance', 'controller', 'access-point', 'dsl', 'cable',
    'web', 'dns', 'dhcp', 'file', 'mail', 'auth', 'database', 'tower', 'nas', 'storage', 'backup', 'copper-patch', 'fiber-patch', 'fiber-termination', 'cable-management', 'shelf', 'ups', 'pdu']) {
    assert.ok(roles.has(role), `rôle « ${role} » manquant`);
  }
  assert.deepEqual(Object.keys(TRANSCEIVERS), ['sfp', 'sfp+', 'qsfp']);
});

test('catalogue : les modèles de la simulation sont réutilisés (ref), sans être redéfinis', () => {
  const refs = ALL.filter(({ spec }) => spec.ref);
  assert.ok(refs.length >= 8);
  for (const { id, spec, layout } of refs) {
    assert.ok(MODELS[spec.ref], `${id} : le modèle ${spec.ref} existe dans le catalogue de la simulation`);
    const base = deviceLayout({ type: MODELS[spec.ref].type, model: spec.ref });
    assert.equal(layout.ports.length, base.ports.length, `${id} : mêmes ports que le modèle de la simulation`);
    if (layout.mount === 'rack') {
      assert.equal(spec.units, Math.round(base.height / U_HEIGHT), `${id} : même hauteur en U`);
      assert.ok(layout.fit >= 0.98 && layout.fit < 1.2, `${id} : étirement ${layout.fit}`);
      assert.ok(Math.abs((base.width - (base.ears ? 0.1 : 0)) * layout.fit - BODY_WIDTH) < 1e-9, `${id} : le corps remplit l'ouverture entre les rails`);
    }
  }
});

test('équipements de baie : hauteur en U, largeur du panneau, profondeur utilisable', () => {
  assert.ok(rackMounted.length >= 30);
  for (const { id, spec, layout } of rackMounted) {
    assert.ok(Number.isInteger(spec.units) && spec.units >= 1 && spec.units <= 4, `${id} : hauteur en U`);
    assert.equal(unitsOfEquipment(id), spec.units);
    assert.ok(layout.height <= spec.units * U_HEIGHT + 1e-9, `${id} : tient dans ses U`);
    if (!spec.ref) {
      assert.ok(Math.abs(layout.height - (spec.units * U_HEIGHT - U_GAP)) < 1e-9, `${id} : hauteur = U moins le jeu`);
      assert.ok(Math.abs(layout.width - PANEL_WIDTH) < 1e-9, `${id} : 19 pouces`);
      assert.ok(layout.ears, `${id} : oreilles de fixation`);
    }
    assert.ok(layout.depth * LAB_SCALE <= 0.9, `${id} : profondeur (${layout.depth * LAB_SCALE} m)`);
  }
});

test('façades : les prises, voyants et baies restent dans le panneau, face à la bonne direction', () => {
  for (const { id, layout } of ALL) {
    for (const port of layout.ports) {
      assert.ok(Math.abs(port.x) <= layout.width / 2 + 1e-9, `${id} ${port.name} : x`);
      assert.ok(port.y > 0 && port.y < layout.height + 1e-9, `${id} ${port.name} : y ${port.y} / ${layout.height}`);
      assert.equal(Math.sign(port.z), port.face === 'front' ? 1 : -1, `${id} ${port.name} : sur sa face`);
      for (const led of port.leds) assert.ok(Math.abs(led.x) <= layout.width / 2 && led.y > 0 && led.y < layout.height + 0.05, `${id} ${port.name} : voyant`);
    }
    for (const bay of Array.isArray(layout.extras.bays) ? layout.extras.bays : []) { // (un modèle réutilisé garde son nombre de baies)
      assert.ok(bay.x - bay.w / 2 >= -layout.width / 2 && bay.x + bay.w / 2 <= layout.width / 2, `${id} : baie de disque dans le panneau`);
      assert.ok(bay.y - bay.h / 2 >= 0 && bay.y + bay.h / 2 <= layout.height + 1e-9, `${id} : baie de disque en hauteur`);
    }
  }
});

test('façades : aucune prise n\'en chevauche une autre', () => {
  const size = { rj45: [0.074, 0.06], sfp: [0.1, 0.045], keystone: [0.06, 0.05], lc: [0.12, 0.05], console: [0.074, 0.06], usb: [0.05, 0.026], iec: [0.1, 0.06], rj11: [0.05, 0.045], coax: [0.07, 0.07] };
  for (const { id, layout } of ALL) {
    for (const face of ['front', 'back']) {
      const list = layout.ports.filter((port) => port.face === face);
      for (let i = 0; i < list.length; i += 1) {
        for (let j = i + 1; j < list.length; j += 1) {
          const a = list[i]; const b = list[j];
          const sa = size[a.kind].map((v) => v * (a.scale || 1)); const sb = size[b.kind].map((v) => v * (b.scale || 1));
          const apartX = Math.abs(a.x - b.x) >= (sa[0] + sb[0]) / 2 - 1e-9;
          const apartY = Math.abs(a.y - b.y) >= (sa[1] + sb[1]) / 2 - 1e-9;
          assert.ok(apartX || apartY, `${id} : ${a.name}/${a.kind} et ${b.name}/${b.kind} se chevauchent`);
        }
      }
    }
  }
});

test('façades : les blocs se suivent de gauche à droite sans se recouvrir', () => {
  for (const { id, layout } of rackMounted.filter(({ layout: l }) => l.blocks.length)) {
    const plates = layout.blocks.filter((block) => block.kind === 'plate');
    const sorted = [...layout.blocks].sort((a, b) => a.x0 - b.x0);
    for (let i = 1; i < sorted.length; i += 1) {
      if (sorted[i].kind === 'plate' || sorted[i - 1].kind === 'plate') continue; // une plaque contient ses prises
      assert.ok(sorted[i].x0 >= sorted[i - 1].x1 - 1e-9, `${id} : blocs ${i - 1} et ${i}`);
    }
    for (const block of layout.blocks) assert.ok(block.x0 >= -layout.width / 2 && block.x1 <= layout.width / 2, `${id} : bloc dans le panneau`);
    void plates;
  }
});

test('équipements : un routeur de cœur a plus de prises qu\'un routeur de bordure, un switch 48 en a 48', () => {
  const count = (id, kind) => equipmentLayout(id).ports.filter((port) => port.kind === kind && port.face === 'front').length;
  assert.equal(count('access-switch-48', 'rj45'), 48);
  assert.equal(count('access-switch-48', 'sfp'), 4);
  assert.equal(count('core-switch-2u', 'sfp'), 24);
  assert.equal(count('patch-panel-24', 'keystone'), 24);
  assert.equal(count('patch-panel-48', 'keystone'), 48);
  assert.equal(count('fiber-panel-24', 'lc'), 12, '24 fibres = 12 adaptateurs duplex');
  assert.equal(count('pdu-1u', 'iec'), 8);
  assert.equal(count('pdu-vertical', 'iec'), 24);
  assert.ok(count('core-router-2u', 'sfp') > count('edge-router-1u', 'sfp'));
  assert.ok(equipmentLayout('core-switch-2u').ports.filter((port) => port.populated === 'sfp+').length === 24, 'cages garnies de modules SFP+');
});

test('équipements : où se montent-ils ?', () => {
  assert.equal(mountOf(EQUIPMENT['edge-router-1u']), 'rack');
  assert.equal(mountOf(EQUIPMENT['dsl-modem']), 'shelf');
  assert.equal(mountOf(EQUIPMENT['wireless-router']), 'shelf');
  assert.equal(mountOf(EQUIPMENT['access-point']), 'ceiling');
  assert.equal(mountOf(EQUIPMENT['server-tower']), 'floor');
  assert.equal(mountOf(EQUIPMENT['pdu-vertical']), 'rail');
  assert.equal(unitsOfEquipment('pdu-vertical'), 0);
  assert.equal(unitsOfEquipment('server-tower'), 0);
});

test('équipements : la multiprise verticale prend la hauteur de la baie', () => {
  const tall = equipmentLayout('pdu-vertical', { height: 4.8 });
  assert.equal(tall.height, 4.8);
  assert.ok(tall.ports.every((port) => port.y > 0 && port.y < 4.8));
  assert.equal(equipmentLayout('pdu-vertical').height, 1.9);
});

test('équipements : une façade trop chargée est refusée avec un message clair', async () => {
  const { clearLayoutCache } = await import('../render/equipment/layout.mjs');
  const spec = EQUIPMENT['access-switch-48'];
  const original = spec.front;
  try {
    spec.front = [{ ports: 'rj45', count: 48, rows: 2, scale: 1 }];
    clearLayoutCache();
    assert.throws(() => equipmentLayout('access-switch-48'), /dépasse/);
  } finally {
    spec.front = original;
    clearLayoutCache();
  }
});

test('emporter au labo : chaque serveur, routeur, commutateur et pare-feu a un modèle simulé installable', async () => {
  const { EQUIPMENT_IDS, equipmentOf, labModelOf } = await import('../render/equipment/catalog.mjs');
  for (const id of EQUIPMENT_IDS) {
    const spec = equipmentOf(id);
    const model = labModelOf(id);
    if (['server', 'router', 'switch', 'security'].includes(spec.category)) assert.ok(model, `${id} : un équivalent dans le labo`);
    if (model) assert.ok(MODELS[model], `${id} : le modèle ${model} existe`);
  }
});
