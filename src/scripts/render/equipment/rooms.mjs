// L'AILE DES ÉQUIPEMENTS : un couloir derrière le laboratoire et dix salles, une par type de matériel.
//
//   - Chaque salle d'équipements a cinq sections, une par marque (brands.mjs), de quatre modèles chacune.
//     Trois dispositions :
//       racks     une baie 19 pouces par marque, garnie de ses modèles (routeurs, commutateurs, pare-feu,
//                 serveurs, baies et énergie) ; les boîtiers posés sont sur des tablettes, les tours au sol ;
//       vitrines  une étagère murale par marque, modèles à taille réelle (sans fil, accès Internet, postes) ;
//       reels     une étagère de bobines de câble par marque (câbles).
//   - La salle du mobilier présente les meubles qu'on installe dans le labo (baies, postes de travail, tables).
//
// Tout est DONNÉES et calcul (module pur, sans Three.js) : les plans passent par validatePlan (rackPlan.mjs),
// testés dans src/scripts/tests/rooms.test.mjs. La 3D est faite par room.mjs (une salle) et annex.mjs (l'aile).
//
// Repères :
//   - salle : comme rackPlan.mjs. Les salles de GAUCHE ont leur passage sur le mur +x (côté couloir) ; celles de
//     DROITE sont le miroir des premières (passage sur le mur -x) ;
//   - aile : origine au milieu du passage du labo, sur le mur du fond du labo ; le couloir part vers -z.

import { equipmentOf, equipmentOfRoom, CABLE_REELS } from './catalog.mjs';
import { BRANDS } from './brands.mjs';
import { mountOf, PANEL_WIDTH, unitsOfEquipment } from './layout.mjs';
import { LAB_SCALE } from '../labLayout.mjs';
import { validatePlan } from './rackPlan.mjs';

const t = (fr, en) => ({ fr, en });

/** Dimensions d'une salle (m), dans son repère : passage sur le mur maxX, au milieu (z = 0). */
export const ROOM_BOX = Object.freeze({ minX: -5.4, maxX: 4.0, minZ: -3.5, maxZ: 3.5, height: 3.2 });

/** Le couloir : largeur (celle du passage du labo), entrée avant la première salle, hauteur. */
export const CORRIDOR = Object.freeze({ width: 3, entry: 1.0, end: 0.6, height: 3.0 });

/** Largeur d'une salle le long du couloir (m). */
export const ROOM_PITCH = ROOM_BOX.maxZ - ROOM_BOX.minZ;

/**
 * Les salles, dans l'ordre du couloir. `side` : -1 à gauche, +1 à droite en partant du labo ; `index` : rang
 * depuis l'entrée. La salle du mobilier est la première à droite : on y passe souvent pour construire un montage.
 */
export const ROOMS = Object.freeze([
  { id: 'routers', side: -1, index: 0, layout: 'racks', title: t('Routeurs', 'Routers'), accent: '#f97316', brands: ['cisco', 'huawei', 'juniper', 'mikrotik', 'nokia'] },
  { id: 'switches', side: -1, index: 1, layout: 'racks', title: t('Commutateurs', 'Switches'), accent: '#10b981', brands: ['cisco', 'huawei', 'aruba', 'juniper', 'arista'] },
  { id: 'firewalls', side: -1, index: 2, layout: 'racks', title: t('Pare-feu', 'Firewalls'), accent: '#dc2626', brands: ['fortinet', 'paloalto', 'cisco', 'checkpoint', 'sophos'] },
  { id: 'wireless', side: -1, index: 3, layout: 'vitrines', title: t('Sans fil', 'Wireless'), accent: '#a855f7', brands: ['cisco', 'huawei', 'aruba', 'ubiquiti', 'ruckus'] },
  { id: 'internet', side: -1, index: 4, layout: 'vitrines', title: t('Accès Internet', 'Internet access'), accent: '#0ea5e9', brands: ['huawei', 'zte', 'nokia', 'netgear', 'tplink'] },
  { id: 'furniture', side: 1, index: 0, layout: 'furniture', title: t('Mobilier', 'Furniture'), accent: '#34d399', brands: [] },
  { id: 'cables', side: 1, index: 1, layout: 'reels', title: t('Câbles', 'Cables'), accent: '#38bdf8', brands: ['belden', 'commscope', 'panduit', 'corning', 'nexans'] },
  { id: 'servers', side: 1, index: 2, layout: 'racks', title: t('Serveurs', 'Servers'), accent: '#8b5cf6', brands: ['dell', 'hpe', 'lenovo', 'cisco', 'supermicro'] },
  { id: 'power', side: 1, index: 3, layout: 'racks', title: t('Baies et énergie', 'Racks and power'), accent: '#94a3b8', brands: ['apc', 'eaton', 'vertiv', 'panduit', 'legrand'] },
  { id: 'endpoints', side: 1, index: 4, layout: 'vitrines', title: t('Postes et téléphonie', 'Endpoints and telephony'), accent: '#38bdf8', brands: ['dell', 'hp', 'lenovo', 'cisco', 'yealink'] },
]);

/** Salles par identifiant. */
export const ROOM_BY_ID = Object.freeze(Object.fromEntries(ROOMS.map((room) => [room.id, room])));

/** Nombre de salles d'un côté du couloir. */
const PER_SIDE = Math.max(...ROOMS.map((room) => room.index)) + 1;

/** Longueur du couloir (m), de l'entrée (mur du labo, z = 0) au mur du fond. */
export const CORRIDOR_LENGTH = CORRIDOR.entry + PER_SIDE * ROOM_PITCH + CORRIDOR.end;

// ------------------------------------------------------------------ position des salles dans l'aile

/** Centre (z, repère de l'aile) d'une salle le long du couloir. */
export const roomCenterZ = (room) => -(CORRIDOR.entry + room.index * ROOM_PITCH + ROOM_PITCH / 2);

/**
 * Décalage repère de la salle → repère de l'aile : x_aile = x_salle + dx, z_aile = z_salle + dz (sans rotation :
 * une salle de droite est déjà construite en miroir). Le mur du passage coïncide avec le mur du couloir.
 */
export function roomOffset(room) {
  const half = CORRIDOR.width / 2;
  const dx = room.side < 0 ? -half - ROOM_BOX.maxX : half + ROOM_BOX.maxX; // à droite, le mur du passage est minX = -maxX
  return { dx, dz: roomCenterZ(room) };
}

/** Rectangle (repère de l'aile) occupé par une salle. */
export function roomRect(room) {
  const { dx, dz } = roomOffset(room);
  const box = room.side < 0 ? ROOM_BOX : mirrorRect(ROOM_BOX);
  return { minX: box.minX + dx, maxX: box.maxX + dx, minZ: box.minZ + dz, maxZ: box.maxZ + dz };
}

/** Rectangle du couloir (repère de l'aile). */
export const corridorRect = () => ({ minX: -CORRIDOR.width / 2, maxX: CORRIDOR.width / 2, minZ: -CORRIDOR_LENGTH, maxZ: 0 });

/** Où se trouve un point de l'aile : { place: 'lab' | 'corridor' | 'room' | 'outside', room? }. */
export function locate(x, z) {
  if (z > 0) return { place: 'lab' };
  const c = corridorRect();
  if (x >= c.minX && x <= c.maxX && z >= c.minZ) return { place: 'corridor' };
  for (const room of ROOMS) {
    const r = roomRect(room);
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) return { place: 'room', room };
  }
  return { place: 'outside' };
}

// ------------------------------------------------------------------ miroir (salles de droite)

const mirrorRect = (r) => ({ ...r, minX: -r.maxX, maxX: -r.minX });
const MIRROR_WALL = Object.freeze({ minX: 'maxX', maxX: 'minX', minZ: 'minZ', maxZ: 'maxZ' });
/** Rotation d'un meuble dans le miroir : un quart de tour change de sens (0 → 0, 90 → 270, 180 → 180). */
const mirrorRot = (rot) => [0, 270, 180, 90][((Math.round((Number(rot) || 0) / 90) % 4) + 4) % 4];

/** Plan miroir (x → -x) : les murs minX et maxX s'échangent, le passage passe sur le mur minX. */
export function mirrorPlan(plan) {
  const wallItem = (unit) => ({ ...unit, wall: MIRROR_WALL[unit.wall], at: unit.wall === 'minZ' || unit.wall === 'maxZ' ? -unit.at : unit.at });
  return {
    ...plan,
    mirrored: true,
    room: mirrorRect(plan.room),
    door: { ...plan.door, wall: MIRROR_WALL[plan.door.wall] },
    racks: plan.racks.map((rack) => ({ ...rack, x: -rack.x, rot: mirrorRot(rack.rot) })),
    floor: plan.floor.map((item) => ({ ...item, x: -item.x, rot: mirrorRot(item.rot) })),
    ceiling: plan.ceiling.map((item) => ({ ...item, x: -item.x })),
    catalog: plan.catalog.map(wallItem),
    shelving: plan.shelving.map(wallItem),
    banners: (plan.banners || []).map(wallItem),
    labFurniture: (plan.labFurniture || []).map((item) => ({ ...item, x: -item.x, rot: mirrorRot(item.rot) })),
    trays: plan.trays.map((tray) => (tray.axis === 'x'
      ? { ...tray, from: -tray.to, to: -tray.from }
      : { ...tray, at: -tray.at })),
  };
}

// ------------------------------------------------------------------ disposition « racks »

/** Emplacements des cinq baies : deux rangées qui se font face, allée froide au milieu, axe vers le passage. */
const RACK_SLOTS = Object.freeze([
  { x: -3.0, z: -1.85, rot: 0 }, { x: -1.0, z: -1.85, rot: 0 }, { x: 1.0, z: -1.85, rot: 0 },
  { x: -3.0, z: 1.85, rot: 180 }, { x: -1.0, z: 1.85, rot: 180 },
]);
/** Tours posées au sol le long du mur du fond, façade vers la salle. */
const TOWER_SLOTS = Object.freeze([-2.6, -1.3, 0, 1.3, 2.6]);
const RACK_UNITS = 24;

/** Boîtiers posés (desktop) groupés par tablette : la largeur d'une tablette borne ce qu'elle porte (comme validatePlan). */
function shelfLoads(ids) {
  const loads = [];
  for (const id of ids) {
    const width = equipmentOf(id).size[0];
    const last = loads[loads.length - 1];
    const used = last ? 0.2 + 0.1 * last.length + last.reduce((sum, other) => sum + equipmentOf(other).size[0], 0) + width : Infinity;
    if (last && used <= PANEL_WIDTH) last.push(id); else loads.push([id]);
  }
  return loads;
}

/** Baie d'une marque : panneau et passe-câbles en bas, chaque modèle suivi d'un passe-câbles, une multiprise en haut. */
function brandRack(room, brand, slot, index) {
  const ids = equipmentOfRoom(room.id, brand);
  const rackIds = ids.filter((id) => mountOf(equipmentOf(id)) === 'rack');
  const shelfIds = ids.filter((id) => mountOf(equipmentOf(id)) === 'shelf');
  const items = [];
  let u = 1;
  const put = (id, extra = {}) => { items.push({ id, u, ...extra }); u += unitsOfEquipment(id); };
  const accessories = room.id !== 'power'; // la salle « baies et énergie » montre ses propres panneaux et multiprises
  if (accessories) { put('patch-panel-24'); put('cable-manager-1u'); }
  for (const id of rackIds) {
    put(id);
    if (u <= RACK_UNITS - 3) put('cable-manager-1u');
  }
  for (const load of shelfLoads(shelfIds)) { put('shelf-2u', { on: load }); }
  if (accessories && u <= RACK_UNITS) put('pdu-1u');
  if (u - 1 > RACK_UNITS) throw new Error(`${room.id} : la baie ${brand} déborde (${u - 1} U)`);
  const name = (BRANDS[brand].short || BRANDS[brand].name).toUpperCase();
  return {
    id: `${room.id}-${brand}`, brand, name,
    title: { fr: `${BRANDS[brand].name} — ${room.title.fr}`, en: `${BRANDS[brand].name} — ${room.title.en}` },
    ...slot, units: RACK_UNITS, items, zeroU: [{ id: 'pdu-vertical', side: -1 }, { id: 'pdu-vertical', side: 1 }],
    order: index,
  };
}

function racksLayout(room) {
  const racks = room.brands.map((brand, i) => brandRack(room, brand, RACK_SLOTS[i], i));
  const floor = [];
  room.brands.forEach((brand, i) => {
    for (const id of equipmentOfRoom(room.id, brand).filter((other) => mountOf(equipmentOf(other)) === 'floor')) {
      floor.push({ id, x: -4.75, z: TOWER_SLOTS[i], rot: 90, brand });
    }
  });
  return {
    racks, floor, ceiling: [], catalog: [], shelving: [],
    trays: [
      { axis: 'x', at: -1.85, from: -3.6, to: 1.65 },
      { axis: 'x', at: 1.85, from: -3.6, to: -0.35 },
      { axis: 'z', at: -3.6, from: -1.85, to: 1.85 },
    ],
  };
}

// ------------------------------------------------------------------ dispositions murales

/** Étagères murales d'une salle sans baies : deux au fond, deux à gauche, une à droite. */
const WALL_SLOTS = Object.freeze([
  { wall: 'minX', at: -1.7, length: 2.6 }, { wall: 'minX', at: 1.7, length: 2.6 },
  { wall: 'minZ', at: -2.7, length: 2.4 }, { wall: 'minZ', at: 0.6, length: 2.4 },
  { wall: 'maxZ', at: -2.7, length: 2.4 },
]);
const pairs = (ids) => [ids.slice(0, 2), ids.slice(2, 4)];

function vitrinesLayout(room) {
  const catalog = room.brands.map((brand, i) => ({
    id: `${room.id}-${brand}`, brand, ...WALL_SLOTS[i], fullSize: true,
    title: { fr: BRANDS[brand].name, en: BRANDS[brand].name }, rows: pairs(equipmentOfRoom(room.id, brand)),
  }));
  // Sans fil : un point d'accès de chaque marque au plafond, au-dessus de l'allée (décor, comme dans un vrai bâtiment).
  const ceiling = room.id === 'wireless'
    ? room.brands.map((brand, i) => ({ id: equipmentOfRoom(room.id, brand).find((id) => mountOf(equipmentOf(id)) === 'ceiling'), x: -3.6 + i * 1.5, z: 0 })).filter((item) => item.id)
    : [];
  return { racks: [], floor: [], ceiling, catalog, shelving: [], trays: [] };
}

function reelsLayout(room) {
  const shelving = room.brands.map((brand, i) => {
    const reels = Object.keys(CABLE_REELS).filter((id) => CABLE_REELS[id].maker === brand);
    return { id: `${room.id}-${brand}`, brand, ...WALL_SLOTS[i], title: { fr: BRANDS[brand].name, en: BRANDS[brand].name }, boards: pairs(reels).map((list) => ({ reels: list })) };
  });
  return { racks: [], floor: [], ceiling: [], catalog: [], shelving, trays: [] };
}

/** Meubles du labo (labLayout.mjs, FURNITURE), à taille réelle, rangés par sorte ; une banderole par section. */
function furnitureLayout() {
  return {
    racks: [], floor: [], ceiling: [], catalog: [], shelving: [], trays: [],
    labFurniture: [
      { kind: 'rack12', x: -3.4, z: -2.5, rot: 0 }, { kind: 'rack6', x: -1.4, z: -2.5, rot: 0 },
      { kind: 'desk', x: -3.4, z: 2.1, rot: 180 }, { kind: 'desk', x: -1.2, z: 2.1, rot: 180 },
      { kind: 'table', x: 1.2, z: -2.6, rot: 0 }, { kind: 'table', x: 1.2, z: 2.6, rot: 180 },
    ],
    banners: [
      { wall: 'minZ', at: -2.4, length: 2.6, text: t('BAIES', 'RACKS') },
      { wall: 'maxZ', at: -2.3, length: 2.8, text: t('POSTES DE TRAVAIL', 'WORKSTATIONS') },
      { wall: 'minZ', at: 1.2, length: 1.8, text: t('TABLES', 'BENCHES') },
      { wall: 'maxZ', at: 1.2, length: 1.8, text: t('TABLES', 'BENCHES') },
    ],
  };
}

const LAYOUTS = { racks: racksLayout, vitrines: vitrinesLayout, reels: reelsLayout, furniture: furnitureLayout };

/** Sections d'une salle (pour l'annuaire) : { title, count }. */
function sectionsOf(room, parts) {
  if (room.layout === 'furniture') return [{ title: t('Baies', 'Racks'), count: 2 }, { title: t('Postes de travail', 'Workstations'), count: 2 }, { title: t('Tables', 'Benches'), count: 2 }];
  return room.brands.map((brand) => ({
    title: { fr: BRANDS[brand].name, en: BRANDS[brand].name },
    count: room.layout === 'reels' ? parts.shelving.find((unit) => unit.brand === brand).boards.flatMap((b) => b.reels).length : equipmentOfRoom(room.id, brand).length,
  }));
}

/** Plan complet d'une salle (dans son repère ; miroir pour les salles de droite). */
export function planOf(room) {
  const parts = LAYOUTS[room.layout](room);
  const plan = {
    id: room.id, title: room.title, accent: room.accent, layout: room.layout,
    room: { ...ROOM_BOX }, door: { wall: 'maxX', z: 0 }, doorSign: t('↩ COULOIR', '↩ CORRIDOR'),
    floor: [], ceiling: [], catalog: [], shelving: [], trays: [], banners: [], labFurniture: [],
    ...parts,
    sections: sectionsOf(room, parts),
  };
  return room.side < 0 ? plan : mirrorPlan(plan);
}

/** Plans de toutes les salles, par identifiant (construits une fois). */
export const ROOM_PLANS = Object.freeze(Object.fromEntries(ROOMS.map((room) => [room.id, planOf(room)])));

/** Contrôle toutes les salles : { ok, issues: [{ room, …issue }] }. */
export function validateRooms() {
  const issues = [];
  for (const room of ROOMS) for (const issue of validatePlan(ROOM_PLANS[room.id]).issues) issues.push({ room: room.id, ...issue });
  return { ok: issues.length === 0, issues };
}

/** Échelle d'un équipement dans la salle (m par unité de la scène) : celle du labo. */
export const EQUIPMENT_SCALE = LAB_SCALE;
