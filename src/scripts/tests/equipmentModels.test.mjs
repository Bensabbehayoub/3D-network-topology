// Modèles 3D de la salle des équipements, construits pour de vrai (sans carte graphique) : dimensions, placement dans les
// baies, chevauchements, nombre d'appels de dessin (src/scripts/render/equipment/*.mjs).
// Les textures sont des canevas muets (three-env.mjs) : on vérifie la géométrie, pas l'image.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from './three-env.mjs';

const { buildEquipment, buildTransceiver, blankPanel, lightPorts } = await import('../render/equipment/models.mjs');
const { buildRack } = await import('../render/equipment/rack.mjs');
const { createEquipmentRoom } = await import('../render/equipment/room.mjs');
const { EQUIPMENT, EQUIPMENT_IDS, TRANSCEIVERS } = await import('../render/equipment/catalog.mjs');
const { equipmentLayout, U_HEIGHT, PANEL_WIDTH, BODY_WIDTH } = await import('../render/equipment/layout.mjs');
const { EQUIPMENT_ROOM_PLAN, RACK_CABINET, uBottom, rackHeight, validatePlan, freeRuns, takeFromPlan } = await import('../render/equipment/rackPlan.mjs');
const { mergeInstances } = await import('../render/mergeStatic.mjs');
const { buildDeviceModel } = await import('../render/deviceModels.mjs');
const { LAB_SCALE, RACK_UNIT } = await import('../render/labLayout.mjs');
const { MODELS } = await import('../sim/catalog.mjs');

const sizeOf = (object) => new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
const boxOf = (object) => { object.updateMatrixWorld(true); return new THREE.Box3().setFromObject(object); };
const EPS = 1e-3;

test('modèles : chaque équipement du catalogue se construit, avec sa disposition', () => {
  for (const id of EQUIPMENT_IDS) {
    const object = buildEquipment(id);
    assert.equal(object.userData.equipment, id);
    assert.equal(object.userData.layout.id, id);
    let meshes = 0;
    object.traverse((child) => { if (child.isMesh) meshes += 1; });
    assert.ok(meshes >= 1, `${id} : au moins un maillage`);
    const size = sizeOf(object);
    for (const value of [size.x, size.y, size.z]) assert.ok(Number.isFinite(value) && value > 0, `${id} : dimensions finies`);
  }
});

test('modèles : un équipement de baie tient dans ses U et dans le panneau de 19 pouces', () => {
  for (const id of EQUIPMENT_IDS) {
    const spec = EQUIPMENT[id];
    const layout = equipmentLayout(id);
    if (layout.mount !== 'rack') continue;
    const box = boxOf(buildEquipment(id));
    assert.ok(box.min.y >= -EPS, `${id} : ne descend pas sous son U (${box.min.y})`);
    // Un modèle de la simulation (ref) a son couvercle 1 mm au-dessus de sa hauteur nominale (deviceModels.mjs) : même tolérance dans le laboratoire.
    assert.ok(box.max.y <= spec.units * U_HEIGHT + (spec.ref ? 2 * EPS : EPS), `${id} : ne monte pas au-dessus de son U (${box.max.y} > ${spec.units * U_HEIGHT})`);
    assert.ok(box.max.x - box.min.x <= PANEL_WIDTH + EPS, `${id} : largeur ${box.max.x - box.min.x}`);
    assert.ok(Math.abs(box.max.x + box.min.x) < 2 * EPS, `${id} : centré`);
    assert.ok(box.max.z <= layout.depth / 2 + 0.2, `${id} : ce qui dépasse devant (modules, fiches) reste raisonnable`);
  }
});

test('modèles : les boîtiers posés reposent sur leurs patins (rien ne flotte, rien ne s\'enfonce)', () => {
  for (const id of EQUIPMENT_IDS) {
    const layout = equipmentLayout(id);
    if (!['shelf', 'floor'].includes(layout.mount)) continue;
    const box = boxOf(buildEquipment(id));
    assert.ok(Math.abs(box.min.y) < EPS, `${id} : bas à y = ${box.min.y}`);
  }
  const ap = boxOf(buildEquipment('access-point'));
  assert.ok(Math.abs(ap.min.y) < 0.01, 'le point d\'accès se fixe au plafond');
});

test('modèles : un équipement de la simulation (ref) est le modèle existant, étiré à 19 pouces', () => {
  const reused = buildEquipment('access-switch-24');
  const original = buildDeviceModel({ type: 'switch', model: 'sw-24m' });
  assert.deepEqual(sizeOf(original).toArray().map((v) => +v.toFixed(4)), sizeOf(reused).toArray().map((v, i) => +(v / (i === 0 ? reused.scale.x : 1)).toFixed(4)));
  const body = boxOf(reused);
  assert.ok(body.max.x - body.min.x <= PANEL_WIDTH + 0.1);
  assert.equal(reused.userData.leds, original.userData.leds ? reused.userData.leds : null);
  assert.ok(MODELS['sw-24m']);
});

test('modèles : les voyants sont un seul InstancedMesh par boîtier, et une partie des ports est allumée', () => {
  const object = buildEquipment('access-switch-48');
  const leds = object.userData.leds;
  assert.ok(leds && leds.mesh.isInstancedMesh);
  let ledMeshes = 0;
  object.traverse((child) => { if (child.isInstancedMesh && child.instanceColor && child.count === leds.mesh.count) ledMeshes += 1; });
  assert.equal(ledMeshes, 1);
  const lit = Object.values(leds.ports).filter((entry) => {
    const color = new THREE.Color();
    leds.mesh.getColorAt(entry.link[0], color);
    return color.getHexString() === '22e06a'; // vert (les couleurs d'instance sont en flottants 32 bits : on compare la valeur hexadécimale)
  });
  assert.ok(lit.length > 20 && lit.length < Object.keys(leds.ports).length, `${lit.length} ports allumés sur ${Object.keys(leds.ports).length}`);
  assert.equal(typeof lightPorts, 'function');
});

test('modèles : modules optiques et plaques d\'obturation', () => {
  for (const type of Object.keys(TRANSCEIVERS)) {
    const size = sizeOf(buildTransceiver(type));
    assert.ok(size.x > 0 && size.x < 0.2 && size.z < 0.3, `${type} : petit module`);
  }
  assert.throws(() => buildTransceiver('xfp'), /inconnu/);
  const blank = boxOf(blankPanel(1));
  assert.ok(Math.abs(blank.max.y - blank.min.y - (U_HEIGHT - 0.004)) < EPS, 'hauteur de 1 U');
});

test('baies : chaque équipement est dans son U, entre les rails, sans chevaucher son voisin', () => {
  for (const rack of EQUIPMENT_ROOM_PLAN.racks) {
    const built = buildRack(rack);
    built.group.updateMatrixWorld(true);
    assert.equal(built.placed.length, rack.items.length);
    assert.ok(Math.abs(built.height - rackHeight(rack.units)) < 1e-9);
    const boxes = built.placed.map(({ id, u, object }) => {
      const box = boxOf(object);
      const layout = equipmentLayout(id);
      assert.ok(box.min.y >= uBottom(u) - EPS, `${rack.id} ${id} U${u} : flotte ou s'enfonce (${box.min.y} < ${uBottom(u)})`);
      assert.ok(box.max.y <= uBottom(u + layout.units) + 2 * EPS, `${rack.id} ${id} U${u} : dépasse en haut (${box.max.y} > ${uBottom(u + layout.units)})`);
      assert.ok(box.max.x <= PANEL_WIDTH * LAB_SCALE / 2 + EPS && box.min.x >= -PANEL_WIDTH * LAB_SCALE / 2 - EPS, `${rack.id} ${id} : dans les rails`);
      assert.ok(box.min.z >= -RACK_CABINET.depth / 2 && box.max.z <= RACK_CABINET.depth / 2 + 0.1, `${rack.id} ${id} : dans la profondeur de la baie`);
      return { id, u, box };
    });
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const overlap = boxes[i].box.clone().intersect(boxes[j].box);
        const thickness = overlap.isEmpty() ? 0 : overlap.max.y - overlap.min.y; // deux équipements voisins se touchent (au plus 1 mm de recouvrement), sans s'interpénétrer
        assert.ok(thickness < 2 * EPS, `${rack.id} : ${boxes[i].id} (U${boxes[i].u}) chevauche ${boxes[j].id} (U${boxes[j].u})`);
      }
    }
  }
});

test('baies : ce que portent les tablettes repose dessus', () => {
  const rack = EQUIPMENT_ROOM_PLAN.racks.find((r) => r.items.some((item) => item.on));
  const built = buildRack(rack);
  for (const item of rack.items.filter((i) => i.on)) {
    const holder = built.placed.find((p) => p.u === item.u && p.id === 'shelf-2u').object;
    const children = holder.children.filter((child) => child.userData.equipment && child.userData.equipment !== 'shelf-2u');
    assert.equal(children.length, item.on.length);
    const shelf = boxOf(holder);
    for (const child of children) {
      const box = boxOf(child);
      assert.ok(box.min.y >= shelf.min.y - EPS && box.max.y <= uBottom(item.u + 2) + EPS, `${child.userData.equipment} : sur sa tablette, sous la baie du dessus`);
    }
    for (let i = 1; i < children.length; i += 1) {
      assert.ok(boxOf(children[i]).min.x >= boxOf(children[i - 1]).max.x - EPS, 'deux boîtiers ne se chevauchent pas sur la tablette');
    }
  }
});

test('baies : les U libres reçoivent une plaque d\'obturation, un U à la fois', () => {
  for (const rack of EQUIPMENT_ROOM_PLAN.racks) {
    const blanks = freeRuns(rack).reduce((sum, run) => sum + run.units, 0);
    assert.ok(blanks >= 1);
    const built = buildRack(rack);
    let planes = 0;
    built.group.traverse((child) => { if (child.isMesh && child.geometry.type === 'PlaneGeometry' && child.material.map && Math.abs(child.scale.x - (PANEL_WIDTH - 0.18)) < 1e-6) planes += 1; });
    assert.equal(planes, blanks, `${rack.id} : ${blanks} U libres`);
  }
});

test('salle : se construit, à l\'intérieur de ses murs, avec peu d\'appels de dessin', () => {
  const plan = EQUIPMENT_ROOM_PLAN;
  assert.equal(validatePlan(plan).ok, true);
  const room = createEquipmentRoom({ plan });
  assert.ok(room.stats.devices >= 60, `${room.stats.devices} équipements`);
  assert.ok(room.stats.drawCalls < 250, `${room.stats.drawCalls} appels de dessin`);
  assert.deepEqual(room.bounds, { minX: plan.room.minX, maxX: plan.room.maxX, minZ: plan.room.minZ, maxZ: plan.room.maxZ });
  const box = boxOf(room.group);
  assert.ok(box.min.x >= plan.room.minX - 0.02 && box.max.x <= plan.room.maxX + 0.05 && box.min.z >= plan.room.minZ - 0.02 && box.max.z <= plan.room.maxZ + 0.02, 'tout est dans la salle');
  assert.ok(box.max.y <= plan.room.height + 0.02, 'sous le plafond');
  assert.ok(box.min.y >= -0.02, 'sur le sol');
  assert.equal(room.obstacles.length, plan.racks.length + plan.floor.length + plan.shelving.length + plan.catalog.length);
  assert.ok(room.entry.x < plan.room.maxX && Math.abs(room.entry.z - plan.door.z) < 1e-9);
  room.group.traverse((child) => {
    if (!child.isMesh) return;
    const position = child.geometry.attributes.position;
    for (let i = 0; i < position.array.length; i += 997) assert.ok(Number.isFinite(position.array[i]), 'aucune coordonnée invalide');
  });
  room.dispose();
});

test('salle : les volumes de visée désignent chaque équipement installé (plus de porte)', () => {
  const room = createEquipmentRoom();
  const hits = room.pickables.children.map((child) => child.userData);
  assert.equal(hits.filter((h) => h.kind === 'annexDoor').length, 0, 'passage libre : pas de porte à viser');
  const equipment = hits.filter((h) => h.kind === 'equipment');
  for (const rack of EQUIPMENT_ROOM_PLAN.racks) {
    for (const item of rack.items) assert.ok(equipment.some((h) => h.id === item.id && h.rack === rack.id && h.u === item.u), `${rack.id} U${item.u} ${item.id}`);
  }
  assert.ok(equipment.some((h) => h.where === 'floor') && equipment.some((h) => h.where === 'ceiling') && equipment.some((h) => h.where === 'spares'));
  for (const child of room.pickables.children) assert.equal(child.material.visible, false, 'invisible');
  // Un volume de visée englobe bien son équipement : son centre est dans la salle.
  for (const child of room.pickables.children) assert.ok(child.position.x > -5.6 && child.position.x < 5.6 && child.position.y > 0);
});

test('salle : la fusion regroupe les voyants et les pièces fixes sans changer ce qu\'on voit', () => {
  const group = new THREE.Group();
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshBasicMaterial();
  const a = new THREE.InstancedMesh(geometry, material, 2);
  const b = new THREE.InstancedMesh(geometry, material, 1);
  a.setMatrixAt(0, new THREE.Matrix4().makeTranslation(1, 0, 0));
  a.setMatrixAt(1, new THREE.Matrix4().makeTranslation(2, 0, 0));
  a.setColorAt(0, new THREE.Color(0xff0000)); a.setColorAt(1, new THREE.Color(0x00ff00));
  b.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 1, 0));
  b.position.set(0, 0, 5);
  group.add(a, b);
  const merged = mergeInstances(group);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].count, 3);
  assert.equal(group.children.length, 1);
  const m = new THREE.Matrix4();
  merged[0].getMatrixAt(2, m);
  assert.deepEqual(new THREE.Vector3().setFromMatrixPosition(m).toArray(), [0, 1, 5], 'matrice recalculée dans le repère du groupe');
  const color = new THREE.Color();
  merged[0].getColorAt(1, color);
  assert.equal(color.getHex(), 0x00ff00);
  merged[0].getColorAt(2, color);
  assert.equal(color.getHex(), 0xffffff, 'blanc quand l\'original n\'avait pas de couleur');
});

test('modèles existants : inchangés (la salle réutilise leurs briques sans les modifier)', () => {
  const expected = { 'sw-24m': [2.092, 0.2, 1.0], 'rt-4g': [1.9, 0.2, 1.0], 'pc-std': [2, 0.8, 1.0], 'srv-1g': [1.9, 0.36, 1.1] };
  for (const [model, [w, h]] of Object.entries(expected)) {
    const layout = equipmentLayout === undefined ? null : null;
    void layout;
    const object = buildDeviceModel({ type: MODELS[model].type, model });
    assert.equal(object.userData.layout.modelId, model);
    assert.ok(Math.abs(object.userData.layout.width - w) < 1e-3 && Math.abs(object.userData.layout.height - h) < 1e-3, `${model} : dimensions de la disposition`);
    assert.ok(object.userData.leds && Object.keys(object.userData.ports).length === Object.keys(object.userData.leds.ports).length);
  }
  assert.equal(RACK_UNIT, 0.1);
});

test('salle : BODY_WIDTH et U_HEIGHT sont ceux du laboratoire (les deux salles ont le même pas de U)', () => {
  assert.ok(Math.abs(U_HEIGHT * LAB_SCALE - RACK_UNIT) < 1e-12);
  assert.ok(BODY_WIDTH < PANEL_WIDTH);
});

test("salle : l'étagère du catalogue montre un exemplaire de chaque équipement, à prendre", () => {
  const room = createEquipmentRoom();
  const stock = room.pickables.children.map((c) => c.userData).filter((h) => h.kind === 'equipment' && /^stock-/.test(h.where));
  assert.deepEqual(new Set(stock.map((h) => h.id)), new Set(EQUIPMENT_IDS));
  const copy = takeFromPlan(EQUIPMENT_ROOM_PLAN, { id: 'edge-router-1u', where: 'stock-a' });
  assert.equal(copy.copy, true);
  assert.equal(copy.plan, EQUIPMENT_ROOM_PLAN, 'le plan ne change pas');
  room.dispose();
});

test('salle : chaque bobine du rack à câbles est un objet à prendre', () => {
  const room = createEquipmentRoom();
  const reels = room.pickables.children.map((c) => c.userData).filter((h) => h.kind === 'reel' && h.where === 'cables');
  const wanted = EQUIPMENT_ROOM_PLAN.shelving.find((u) => u.id === 'cables').boards.flatMap((b) => b.reels);
  assert.deepEqual(reels.map((h) => h.id).sort(), [...wanted].sort());
  assert.ok(reels.every((h) => h.where === 'cables'));
  room.dispose();
});
