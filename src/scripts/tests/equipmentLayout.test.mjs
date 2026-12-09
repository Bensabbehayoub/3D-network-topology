// Catalogue et disposition des équipements de l'aile des équipements
// (src/scripts/render/equipment/brands.mjs, catalog.mjs et layout.mjs), sans navigateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EQUIPMENT, EQUIPMENT_IDS, CATEGORIES, TRANSCEIVERS, CABLE_REELS, equipmentOf, equipmentOfCategory, equipmentOfRoom, simCableOf } from '../render/equipment/catalog.mjs';
import { BRANDS, CATEGORY_OF_ROOM } from '../render/equipment/brands.mjs';
import { CABLES } from '../sim/catalog.mjs';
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
  assert.ok(EQUIPMENT_IDS.length >= 160);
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
  for (const role of ['branch', 'edge', 'core', 'carrier', 'access', 'distribution', 'multilayer', 'datacenter', 'firewall', 'controller', 'access-point',
    'ont', 'dsl', 'cable', 'mobile', 'web', 'application', 'database', 'storage', 'tower', 'copper-patch', 'fiber-patch', 'cable-management', 'shelf', 'ups', 'pdu', 'kvm',
    'desktop', 'laptop', 'phone']) {
    assert.ok(roles.has(role), `rôle « ${role} » manquant`);
  }
  assert.deepEqual(Object.keys(TRANSCEIVERS), ['sfp', 'sfp+', 'qsfp']);
});

test('marques : chaque salle a cinq marques réelles, quatre modèles chacune, de la catégorie de la salle', () => {
  const rooms = Object.keys(CATEGORY_OF_ROOM);
  assert.equal(rooms.length, 8);
  for (const room of rooms) {
    const makers = new Set(ALL.filter(({ spec }) => spec.room === room).map(({ spec }) => spec.maker));
    assert.equal(makers.size, 5, `${room} : ${[...makers]}`);
    for (const maker of makers) {
      assert.ok(BRANDS[maker], `${maker} : marque connue`);
      const ids = equipmentOfRoom(room, maker);
      assert.equal(ids.length, 4, `${room}/${maker}`);
      for (const id of ids) {
        assert.equal(EQUIPMENT[id].category, CATEGORY_OF_ROOM[room], `${id} : catégorie`);
        assert.ok(EQUIPMENT[id].label, `${id} : nom du modèle`);
        assert.ok(EQUIPMENT[id].name.fr.includes(BRANDS[maker].short || BRANDS[maker].name), `${id} : la marque est dans le nom`);
      }
    }
  }
  // Une marque n'est qu'un nom écrit en toutes lettres et une couleur : aucun logo.
  for (const brand of Object.values(BRANDS)) for (const key of Object.keys(brand)) assert.ok(['name', 'short', 'color'].includes(key), key);
  // Les accessoires de baie (panneaux, passe-câbles, multiprises) n'ont pas de marque.
  for (const id of ['patch-panel-24', 'cable-manager-1u', 'shelf-2u', 'pdu-1u', 'pdu-vertical']) assert.equal(EQUIPMENT[id].brand, '');
});

test('câbles : cinq fabricants, quatre bobines chacun ; chaque câble cuivre a son équivalent simulé', () => {
  const makers = {};
  for (const [id, reel] of Object.entries(CABLE_REELS)) {
    makers[reel.maker] = (makers[reel.maker] || 0) + 1;
    assert.ok(reel.kind && reel.label, `${id} : type et nom`);
    const sim = simCableOf(id);
    if (sim) assert.ok(CABLES[sim], `${id} : ${sim} existe dans la simulation`);
    if (/^Cat/.test(reel.kind)) assert.ok(sim, `${id} : un câble cuivre se branche dans le labo`);
  }
  assert.deepEqual(Object.values(makers), [4, 4, 4, 4, 4]);
  assert.equal(simCableOf('inconnu'), null);
});

test('équipements de baie : hauteur en U, largeur du panneau, profondeur utilisable', () => {
  assert.ok(rackMounted.length >= 90);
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
  assert.equal(count('cisco-c9200l', 'rj45'), 48);
  assert.equal(count('cisco-c9200l', 'sfp'), 4);
  assert.equal(count('arista-720xp24', 'rj45'), 24);
  assert.equal(count('patch-panel-24', 'keystone'), 24);
  assert.equal(count('fiber-panel-24', 'lc'), 12, '24 fibres = 12 adaptateurs duplex');
  assert.equal(count('pdu-1u', 'iec'), 8);
  assert.equal(count('pdu-vertical', 'iec'), 24);
  assert.ok(count('cisco-asr1002hx', 'sfp') > count('cisco-isr4331', 'sfp'));
  assert.ok(count('arista-7050sx3', 'sfp') >= 48, 'commutateur de centre de données : 48 cages et plus');
});

test('équipements : où se montent-ils ?', () => {
  assert.equal(mountOf(EQUIPMENT['cisco-isr4331']), 'rack');
  assert.equal(mountOf(EQUIPMENT['cisco-isr1100']), 'shelf');
  assert.equal(mountOf(EQUIPMENT['netgear-dm200']), 'shelf');
  assert.equal(mountOf(EQUIPMENT['dell-latitude']), 'shelf');
  assert.equal(mountOf(EQUIPMENT['yealink-t54w']), 'shelf');
  assert.equal(mountOf(EQUIPMENT['aruba-ap515']), 'ceiling');
  assert.equal(mountOf(EQUIPMENT['dell-t560']), 'floor');
  assert.equal(mountOf(EQUIPMENT['pdu-vertical']), 'rail');
  assert.equal(unitsOfEquipment('pdu-vertical'), 0);
  assert.equal(unitsOfEquipment('dell-t560'), 0);
  assert.equal(unitsOfEquipment('supermicro-6049p'), 4);
});

test('équipements : la multiprise verticale prend la hauteur de la baie', () => {
  const tall = equipmentLayout('pdu-vertical', { height: 4.8 });
  assert.equal(tall.height, 4.8);
  assert.ok(tall.ports.every((port) => port.y > 0 && port.y < 4.8));
  assert.equal(equipmentLayout('pdu-vertical').height, 1.9);
});

test('équipements : une façade trop chargée est refusée avec un message clair', async () => {
  const { clearLayoutCache } = await import('../render/equipment/layout.mjs');
  const spec = EQUIPMENT['cisco-c9200l'];
  const original = spec.front;
  try {
    spec.front = [{ ports: 'rj45', count: 48, rows: 2, scale: 1 }];
    clearLayoutCache();
    assert.throws(() => equipmentLayout('cisco-c9200l'), /dépasse/);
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
