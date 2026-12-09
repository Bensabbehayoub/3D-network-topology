// Règles d'un plan de salle d'équipements : baies, équipements installés dans chaque baie (en U), meubles
// au sol, étagères murales. Les plans eux-mêmes sont des DONNÉES (rooms.mjs, une salle par type de matériel) ;
// rien n'est codé en dur dans la construction 3D (room.mjs, rack.mjs).
//
// Module pur (sans Three.js), testé dans src/scripts/tests/rackPlan.test.mjs : allocation des U,
// détection des chevauchements, des équipements trop grands, des dégagements entre baies et devant
// la porte (validatePlan).
//
// Repère : celui de la salle, en mètres (x à droite, z vers le spectateur, y en haut). Une baie de
// rotation 0 a sa façade tournée vers +z ; 180 : vers -z. Les U se comptent depuis le bas (U1).

import { RACK_UNIT, LAB_SCALE } from '../labLayout.mjs';
import { equipmentOf, EQUIPMENT, TRANSCEIVERS, CABLE_REELS } from './catalog.mjs';
import { FURNITURE } from '../labLayout.mjs';
import { equipmentLayout, mountOf, unitsOfEquipment, PANEL_WIDTH } from './layout.mjs';

/**
 * Baie 19 pouces. Largeur de l'armoire 600 mm et panneau 482,6 mm à l'échelle de la salle (×2,25 : 1 U = RACK_UNIT) ;
 * la profondeur est celle des baies du laboratoire, un peu plus profonde pour les serveurs.
 */
export const RACK_CABINET = Object.freeze({
  width: 1.35, depth: 1.15,
  base: 0.15, // socle et roulettes sous le premier U
  top: 0.12, // toit et passe-câbles
  frontInset: 0.06, // la façade des équipements est à cette distance de la façade de la baie
  unit: RACK_UNIT,
});
/** Hauteur totale d'une baie de `units` U (m). */
export const rackHeight = (units) => RACK_CABINET.base + units * RACK_CABINET.unit + RACK_CABINET.top;
/** Hauteur (m) du bas du U numéro `u` (U1 = premier). */
export const uBottom = (u) => RACK_CABINET.base + (u - 1) * RACK_CABINET.unit;

/** Dégagements minimum (m). */
export const CLEARANCE = Object.freeze({
  between: 0.6, // entre deux meubles au sol : passage d'une personne (corps de 56 cm)
  wall: 0.9, // entre une baie et un mur : on passe derrière
  door: 1.6, // devant la porte
});

const quarter = (rot) => ((Math.round((Number(rot) || 0) / 90) % 4) + 4) % 4;

/** Empreinte au sol d'une baie ou d'un meuble { x, z, rot, size: [largeur, profondeur] }. */
export function footprintOf(item, size) {
  const [w, d] = size;
  const turned = quarter(item.rot) % 2 === 1;
  const hw = (turned ? d : w) / 2;
  const hd = (turned ? w : d) / 2;
  return { minX: item.x - hw, maxX: item.x + hw, minZ: item.z - hd, maxZ: item.z + hd };
}
const rackFootprint = (rack) => footprintOf(rack, [RACK_CABINET.width, RACK_CABINET.depth]);
const overlaps = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
/** Distance (m) entre deux rectangles : 0 s'ils se touchent ou se chevauchent. */
export function gapBetween(a, b) {
  const dx = Math.max(a.minX - b.maxX, b.minX - a.maxX, 0);
  const dz = Math.max(a.minZ - b.maxZ, b.minZ - a.maxZ, 0);
  return Math.hypot(dx, dz);
}

// ------------------------------------------------------------------ occupation d'une baie

/** U occupés par un élément de baie : [bas, haut] (inclus). */
export const spanOf = (item) => [item.u, item.u + unitsOfEquipment(item.id) - 1];

/** Tableau (indice = numéro de U, de 1 à `units`) des éléments qui occupent chaque U (null = libre). */
export function occupancy(rack) {
  const slots = Array(rack.units + 1).fill(null);
  rack.items.forEach((item, index) => {
    const [from, to] = spanOf(item);
    for (let u = Math.max(from, 1); u <= Math.min(to, rack.units); u += 1) slots[u] = slots[u] === null ? index : -1; // -1 : conflit
  });
  return slots;
}

/**
 * Peut-on monter l'équipement `id` au U `u` de la baie ? `ignoreIndex` : l'élément que l'on déplace.
 * @returns {{ ok: boolean, reason?: 'kind'|'range'|'taken'|'depth' }}
 */
export function canPlaceInRack(rack, id, u, ignoreIndex = -1) {
  const spec = equipmentOf(id);
  if (mountOf(spec) !== 'rack') return { ok: false, reason: 'kind' };
  const units = spec.units;
  if (!Number.isInteger(u) || u < 1 || u + units - 1 > rack.units) return { ok: false, reason: 'range' };
  if (equipmentLayout(id).depth * LAB_SCALE > RACK_CABINET.depth - 0.25) return { ok: false, reason: 'depth' };
  for (let i = 0; i < rack.items.length; i += 1) {
    if (i === ignoreIndex) continue;
    const [from, to] = spanOf(rack.items[i]);
    if (u <= to && from <= u + units - 1) return { ok: false, reason: 'taken' };
  }
  return { ok: true };
}

/** Plages libres, du bas vers le haut : [{ u, units }]. */
export function freeRuns(rack) {
  const slots = occupancy(rack);
  const runs = [];
  for (let u = 1; u <= rack.units; u += 1) {
    if (slots[u] !== null) continue;
    const last = runs[runs.length - 1];
    if (last && last.u + last.units === u) last.units += 1;
    else runs.push({ u, units: 1 });
  }
  return runs;
}

/** Premier U libre où `id` tient (le plus bas), ou null. */
export function firstFreeU(rack, id) {
  for (let u = 1; u <= rack.units; u += 1) if (canPlaceInRack(rack, id, u).ok) return u;
  return null;
}

/** Nouvelle baie avec `id` monté au premier U libre (ou au U demandé). Lève une erreur si c'est impossible. */
export function allocate(rack, id, u = firstFreeU(rack, id)) {
  if (u === null) throw new Error(`Plus de place dans ${rack.id} pour « ${id} »`);
  const check = canPlaceInRack(rack, id, u);
  if (!check.ok) throw new Error(`« ${id} » ne peut pas aller en U${u} de ${rack.id} (${check.reason})`);
  return { ...rack, items: [...rack.items, { id, u }] };
}

/** U occupés / U au total. */
export function usedUnits(rack) {
  return rack.items.reduce((sum, item) => sum + unitsOfEquipment(item.id), 0);
}

// ------------------------------------------------------------------ meubles du labo exposés dans une salle

/** Empreinte au sol d'un meuble du labo ({ kind, x, z, rot }) exposé dans la salle du mobilier. */
export const labFurnitureFootprint = (item) => footprintOf(item, FURNITURE[item.kind].size);

/** Marge entre un équipement posé sur une tablette et les bords du panneau (en unités de la scène). */
const SHELF_MARGIN = 0.1;

/**
 * Contrôle un plan. Retourne { ok, issues } ; chaque problème : { code, message, … }.
 * Codes : unknown, kind, range, overlap, depth, shelf, wall, aisle, door, floor.
 */
export function validatePlan(plan) {
  const issues = [];
  const report = (code, message, extra = {}) => issues.push({ code, message, ...extra });
  const room = plan.room;
  const boxes = []; // meubles au sol : { id, box }

  for (const rack of plan.racks) {
    const seen = [];
    rack.items.forEach((item) => {
      if (!EQUIPMENT[item.id]) { report('unknown', `${rack.id} : équipement inconnu « ${item.id} »`, { rack: rack.id, id: item.id }); return; }
      const spec = EQUIPMENT[item.id];
      if (mountOf(spec) !== 'rack') { report('kind', `${rack.id} : « ${item.id} » ne se monte pas en baie`, { rack: rack.id, id: item.id }); return; }
      const check = canPlaceInRack({ ...rack, items: seen }, item.id, item.u);
      if (!check.ok) {
        const code = check.reason === 'taken' ? 'overlap' : check.reason;
        report(code, `${rack.id} : « ${item.id} » en U${item.u} (${check.reason})`, { rack: rack.id, id: item.id, u: item.u });
      } else {
        seen.push(item);
      }
      if (item.on) {
        const layout = equipmentLayout(item.id);
        if (spec.family !== 'shelf') { report('shelf', `${rack.id} : « ${item.id} » n'est pas une tablette`, { rack: rack.id, id: item.id }); return; }
        let used = 2 * SHELF_MARGIN + 0.1 * Math.max(item.on.length - 1, 0);
        for (const onId of item.on) {
          const carried = EQUIPMENT[onId];
          if (!carried || mountOf(carried) !== 'shelf') { report('shelf', `${rack.id} : « ${onId} » ne se pose pas sur une tablette`, { rack: rack.id, id: onId }); continue; }
          used += carried.size[0];
          if (carried.size[1] > layout.height - 0.05) report('shelf', `${rack.id} : « ${onId} » est trop haut pour la tablette`, { rack: rack.id, id: onId });
          if (carried.size[2] > spec.depth) report('shelf', `${rack.id} : « ${onId} » est trop profond pour la tablette`, { rack: rack.id, id: onId });
        }
        if (used > PANEL_WIDTH) report('shelf', `${rack.id} : trop d'équipements sur la tablette en U${item.u}`, { rack: rack.id, u: item.u });
      }
    });
    for (const zero of rack.zeroU || []) {
      const spec = EQUIPMENT[zero.id];
      if (!spec || mountOf(spec) !== 'rail') report('kind', `${rack.id} : « ${zero.id} » n'est pas une multiprise verticale`, { rack: rack.id, id: zero.id });
    }
    boxes.push({ id: rack.id, box: rackFootprint(rack), rack: true });
  }
  for (const unit of plan.shelving || []) {
    for (const [index, spec] of unit.boards.entries()) {
      let used = 0.2;
      for (const id of spec.items || []) {
        const carried = EQUIPMENT[id];
        if (!carried || mountOf(carried) !== 'shelf') { report('shelf', `${unit.id} : « ${id} » ne se pose pas sur une étagère`, { id }); continue; }
        used += carried.size[0] * LAB_SCALE + 0.12;
        if (carried.size[2] * LAB_SCALE + (carried.antennas ? 0.3 : 0) > 0.42) report('shelf', `${unit.id} : « ${id} » est trop profond pour l'étagère`, { id });
      }
      for (const reel of spec.reels || []) if (!CABLE_REELS[reel]) report('unknown', `${unit.id} : bobine de câble inconnue « ${reel} »`, { id: reel });
      for (const type of spec.transceivers || []) if (!TRANSCEIVERS[type]) report('unknown', `${unit.id} : module optique inconnu « ${type} »`, { id: type });
      if (spec.transceivers) used += spec.transceivers.length * 0.16 + 0.3;
      used += (spec.reels || []).length * 0.4;
      if (used > unit.length) report('shelf', `${unit.id} : la planche ${index + 1} est trop chargée (${used.toFixed(2)} m pour ${unit.length} m)`, { id: unit.id });
    }
  }
  for (const unit of plan.catalog || []) {
    for (const id of unit.rows.flat()) if (!EQUIPMENT[id]) report('unknown', `${unit.id} : équipement inconnu « ${id} »`, { id });
    boxes.push({ id: unit.id, box: shelvingFootprint(unit, room), shelving: true });
  }
  for (const item of plan.floor || []) {
    const spec = EQUIPMENT[item.id];
    if (!spec || mountOf(spec) !== 'floor') { report('floor', `« ${item.id} » ne se pose pas au sol`, { id: item.id }); continue; }
    boxes.push({ id: item.id, box: footprintOf(item, [spec.size[0] * LAB_SCALE, spec.size[2] * LAB_SCALE]) });
  }

  for (const unit of plan.shelving || []) boxes.push({ id: unit.id, box: shelvingFootprint(unit, room), shelving: true });
  for (const [index, item] of (plan.labFurniture || []).entries()) {
    if (!FURNITURE[item.kind]) { report('unknown', `meuble inconnu « ${item.kind} »`, { id: item.kind }); continue; }
    boxes.push({ id: `${item.kind}#${index}`, box: labFurnitureFootprint(item) });
  }
  for (const item of plan.ceiling || []) {
    const spec = EQUIPMENT[item.id];
    if (!spec || mountOf(spec) !== 'ceiling') report('kind', `« ${item.id} » ne se fixe pas au plafond`, { id: item.id });
  }
  const inside = (box, margin) => box.minX >= room.minX + margin && box.maxX <= room.maxX - margin && box.minZ >= room.minZ + margin && box.maxZ <= room.maxZ - margin;
  for (const { id, box, rack, shelving } of boxes) {
    if (shelving) continue; // une étagère est contre son mur
    if (!inside(box, 0.25)) report('wall', `« ${id} » touche un mur`, { id });
    else if (rack && !inside(box, CLEARANCE.wall)) report('wall', `« ${id} » : pas assez de place pour passer derrière (${CLEARANCE.wall} m)`, { id });
  }
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      if (overlaps(boxes[i].box, boxes[j].box)) report('overlap', `« ${boxes[i].id} » chevauche « ${boxes[j].id} »`, { id: boxes[i].id, other: boxes[j].id });
      else if (gapBetween(boxes[i].box, boxes[j].box) < CLEARANCE.between) report('aisle', `« ${boxes[i].id} » et « ${boxes[j].id} » sont trop proches (${CLEARANCE.between} m)`, { id: boxes[i].id, other: boxes[j].id });
    }
  }
  const door = doorZone(plan);
  for (const { id, box } of boxes) if (overlaps(box, door)) report('door', `« ${id} » bloque la porte`, { id });
  return { ok: issues.length === 0, issues };
}

/** Rectangle à dégager devant la porte. */
export function doorZone(plan) {
  const { room, door } = plan;
  const half = 0.8;
  if (door.wall === 'maxX') return { minX: room.maxX - CLEARANCE.door, maxX: room.maxX, minZ: door.z - half, maxZ: door.z + half };
  if (door.wall === 'minX') return { minX: room.minX, maxX: room.minX + CLEARANCE.door, minZ: door.z - half, maxZ: door.z + half };
  if (door.wall === 'maxZ') return { minX: door.z - half, maxX: door.z + half, minZ: room.maxZ - CLEARANCE.door, maxZ: room.maxZ };
  return { minX: door.z - half, maxX: door.z + half, minZ: room.minZ, maxZ: room.minZ + CLEARANCE.door };
}

/** Obstacles au sol (pour la marche de Steve) : rectangles { minX, maxX, minZ, maxZ }. */
export function obstaclesOf(plan) {
  const list = plan.racks.map((rack) => rackFootprint(rack));
  for (const item of plan.floor || []) {
    const spec = EQUIPMENT[item.id];
    list.push(footprintOf(item, [spec.size[0] * LAB_SCALE, spec.size[2] * LAB_SCALE]));
  }
  for (const unit of [...(plan.shelving || []), ...(plan.catalog || [])]) list.push(shelvingFootprint(unit, plan.room));
  for (const item of plan.labFurniture || []) list.push(labFurnitureFootprint(item));
  return list;
}

/** Empreinte d'une étagère murale (profondeur 0,5 m). */
export function shelvingFootprint(unit, room, depth = 0.5) {
  const half = unit.length / 2;
  if (unit.wall === 'minX') return { minX: room.minX, maxX: room.minX + depth, minZ: unit.at - half, maxZ: unit.at + half };
  if (unit.wall === 'maxX') return { minX: room.maxX - depth, maxX: room.maxX, minZ: unit.at - half, maxZ: unit.at + half };
  if (unit.wall === 'minZ') return { minX: unit.at - half, maxX: unit.at + half, minZ: room.minZ, maxZ: room.minZ + depth };
  return { minX: unit.at - half, maxX: unit.at + half, minZ: room.maxZ - depth, maxZ: room.maxZ };
}

/**
 * Hauteur (m) et profondeur (m) du centre d'un équipement monté au U `u` d'une baie, dans le repère de la baie
 * (façade vers +z) : y est le bas du boîtier, z le centre du boîtier.
 */
export function slotPose(id, u) {
  const layout = equipmentLayout(id);
  const front = RACK_CABINET.depth / 2 - RACK_CABINET.frontInset;
  // Centré dans la hauteur de ses U (un boîtier de scène de 0,196 laisse un filet de jour entre deux équipements voisins).
  const slot = Math.max(layout.units, 1) * RACK_UNIT;
  return { y: uBottom(u) + (slot - layout.height * LAB_SCALE) / 2, z: front - (layout.depth * LAB_SCALE) / 2, front };
}

/** Le plan de la salle sous forme de liste d'équipements installés (pour les infobulles et les tests). */
export function installedEquipment(plan) {
  const list = [];
  for (const rack of plan.racks) for (const item of rack.items) list.push({ id: item.id, where: rack.id, u: item.u });
  for (const item of plan.floor || []) list.push({ id: item.id, where: 'floor' });
  for (const item of plan.ceiling || []) list.push({ id: item.id, where: 'ceiling' });
  return list;
}


// ------------------------------------------------------------------ déplacer un équipement (prendre / poser)

/** Numéro du U à la hauteur `y` (m) du sol. */
export const uAt = (y) => Math.floor((y - RACK_CABINET.base) / RACK_CABINET.unit) + 1;

const withRack = (plan, id, change) => ({ ...plan, racks: plan.racks.map((rack) => (rack.id === id ? change(rack) : rack)) });

/**
 * Plan sans l'équipement visé. `hit` : { id, where, u?, x?, z? } (la donnée de visée de room.mjs : `where` est
 * l'identifiant de la baie, de l'étagère murale ou 'floor' ; `ceiling` et une tablette qui porte des boîtiers ne se prennent pas).
 * @returns {{ plan: object, id: string }|null}
 */
export function takeFromPlan(plan, hit) {
  if ((plan.catalog || []).some((unit) => unit.id === hit.where)) return { id: hit.id, plan, copy: true }; // l'étagère du catalogue ne se vide pas
  if (hit.where === 'floor') {
    const index = plan.floor.findIndex((item) => item.id === hit.id && (hit.x === undefined || (item.x === hit.x && item.z === hit.z)));
    return index < 0 ? null : { id: hit.id, plan: { ...plan, floor: plan.floor.filter((unused, i) => i !== index) } };
  }
  const rack = plan.racks.find((r) => r.id === hit.where);
  if (rack) {
    const index = rack.items.findIndex((item) => item.u === hit.u && item.id === hit.id);
    if (index >= 0) {
      if (rack.items[index].on && rack.items[index].on.length) return null; // vider la tablette d'abord
      return { id: hit.id, plan: withRack(plan, rack.id, (r) => ({ ...r, items: r.items.filter((unused, i) => i !== index) })) };
    }
    const shelf = rack.items.findIndex((item) => item.u === hit.u && item.on && item.on.includes(hit.id));
    if (shelf < 0) return null;
    return { id: hit.id, plan: withRack(plan, rack.id, (r) => ({ ...r, items: r.items.map((item, i) => {
      if (i !== shelf) return item;
      const at = item.on.indexOf(hit.id);
      return { ...item, on: item.on.filter((unused, j) => j !== at) };
    }) })) };
  }
  const unit = plan.shelving.find((s) => s.id === hit.where);
  if (!unit) return null;
  const board = unit.boards.findIndex((b) => (b.items || []).includes(hit.id));
  if (board < 0) return null;
  return { id: hit.id, plan: { ...plan, shelving: plan.shelving.map((s) => (s !== unit ? s : { ...s, boards: s.boards.map((b, i) => {
    if (i !== board) return b;
    const at = b.items.indexOf(hit.id);
    return { ...b, items: b.items.filter((unused, j) => j !== at) };
  }) })) } };
}

/**
 * Plan avec `id` posé à l'endroit visé, ou null si cela ne tient pas. `spot` :
 *   { kind: 'rack', rack, u }  équipement de baie (au U libre le plus proche, à deux U près), ou boîtier posé sur la tablette de ce U ;
 *   { kind: 'floor', x, z }    équipement au sol.
 * Le plan obtenu est toujours contrôlé par validatePlan : un dégagement, une profondeur ou un U qui ne vont pas l'écartent.
 */
export function placeInPlan(plan, id, spot) {
  const spec = equipmentOf(id);
  const mount = mountOf(spec);
  const valid = (candidate) => validatePlan(candidate).ok;
  if (spot.kind === 'floor') {
    if (mount !== 'floor') return null;
    const candidate = { ...plan, floor: [...plan.floor, { id, x: Math.round(spot.x * 20) / 20, z: Math.round(spot.z * 20) / 20, rot: 0 }] };
    return valid(candidate) ? candidate : null;
  }
  const rack = plan.racks.find((r) => r.id === spot.rack);
  if (!rack || spot.kind !== 'rack') return null;
  if (mount === 'rack') {
    const span = unitsOfEquipment(id);
    const order = [];
    for (let d = 0; d <= 2; d += 1) for (const u of d === 0 ? [spot.u] : [spot.u - d, spot.u + d]) order.push(u);
    for (let k = 1; k < span; k += 1) order.push(spot.u - k); // un équipement de plusieurs U se pose par son bas ou son haut
    for (const u of order) {
      if (!canPlaceInRack(rack, id, u).ok) continue;
      const candidate = withRack(plan, rack.id, (r) => ({ ...r, items: [...r.items, { id, u }] }));
      if (valid(candidate)) return candidate;
    }
    return null;
  }
  if (mount === 'shelf') {
    const index = rack.items.findIndex((item) => item.on && spot.u >= item.u && spot.u < item.u + unitsOfEquipment(item.id));
    if (index < 0) return null;
    const candidate = withRack(plan, rack.id, (r) => ({ ...r, items: r.items.map((item, i) => (i === index ? { ...item, on: [...item.on, id] } : item)) }));
    return valid(candidate) ? candidate : null;
  }
  return null;
}
