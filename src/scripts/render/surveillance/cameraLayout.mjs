// Implantation pure, en mètres dans le repère du support (jamais celui de world, à l'échelle 0,5).
import { ROOMS, ROOM_PLANS, CORRIDOR, corridorRect } from '../equipment/rooms.mjs';
import { obstaclesOf, rackHeight } from '../equipment/rackPlan.mjs';
import { EMPTY_ROOM } from '../labLayout.mjs';

// Réservés une fois : ajouter/réordonner une salle ne renumérote pas les caméras existantes.
const IDS = Object.freeze(Object.fromEntries(['routers', 'switches', 'firewalls', 'wireless', 'internet',
  'furniture', 'cables', 'servers', 'power', 'endpoints'].map((id, i) => [id, `CAM-${String(i + 2).padStart(2, '0')}`])));

/** Montage de coin choisi d'après les obstacles ; miroir géométrique, sans échelle négative. */
export function roomCameraPlacement(plan) {
  const box = plan.room;
  const height = box.height;
  if (![box.minX, box.maxX, box.minZ, box.maxZ, height].every(Number.isFinite)
      || box.minX >= box.maxX || box.minZ >= box.maxZ || height < 1.8) throw new TypeError('Invalid camera room bounds');
  // Au-delà des vitrines murales, sous le faux plafond, hors des chemins de câbles des baies.
  // Si un point d'accès occupe un coin, choisir l'autre ; aucun objet de simulation n'est déplacé.
  const normal = plan.mirrored ? [-1, 0, 0] : [1, 0, 0];
  const x = plan.mirrored ? box.maxX : box.minX;
  const candidates = [box.maxZ - 0.32, box.minZ + 0.32].map((z) => ({ x, z, normal }));
  if (plan.racks?.length) for (const z of [box.maxZ - .32, box.minZ + .32]) {
    candidates.push({ x: plan.mirrored ? box.minX : box.maxX, z, normal: normal.map((v) => -v) });
  }
  // Tester les lignes de vue au-dessus des volumes du plan ; aucune construction 3D pour l'inventaire.
  const obstacles = plan.racks?.length ? obstaclesOf(plan) : [];
  const obstructionHeight = plan.racks?.length ? rackHeight(Math.max(...plan.racks.map((r) => r.units))) : 0;
  const points = (plan.racks || []).map((r) => [r.x, r.z]);
  const score = (c) => {
    let value = Math.min(2, ...(plan.ceiling || []).map((p) => Math.hypot(p.x - c.x, p.z - c.z)));
    for (const [tx, tz] of points) {
      let blocked = false;
      for (let i = 1; i <= 14; i++) {
        const t = i / 20; const sx = c.x + (tx - c.x) * t; const sz = c.z + (tz - c.z) * t;
        const sy = height - .3 + (1.15 - (height - .3)) * t;
        if (sy < obstructionHeight && obstacles.some((o) => sx > o.minX && sx < o.maxX && sz > o.minZ && sz < o.maxZ)) { blocked = true; break; }
      }
      if (!blocked) value += 10;
    }
    return value;
  };
  candidates.sort((a, b) => score(b) - score(a));
  const chosen = candidates[0];
  return {
    position: [chosen.x, height - 0.3, chosen.z], normal: chosen.normal,
    target: [(box.minX + box.maxX) / 2, 1.15, (box.minZ + box.maxZ) / 2],
    fov: 72, near: 0.04, far: 40,
  };
}

export function laboratoryPlacement(bounds, height = 3.2) {
  return roomCameraPlacement({ room: { ...bounds, height }, mirrored: false });
}

export function corridorPlacements(rect = corridorRect()) {
  // Linteau d'entrée et mur du fond : évite qu'un mur latéral occupe la moitié du champ.
  const inset = Math.min(.85, (rect.maxX - rect.minX) / 3);
  return [rect.maxZ - .001, rect.minZ].map((z, i) => ({
    position: [i ? -inset : inset, CORRIDOR.height - 0.25, z], normal: [0, 0, i ? 1 : -1],
    target: [0, 1.3, i ? rect.maxZ - 1 : rect.minZ + 1], fov: 68, near: 0.04, far: 65,
  }));
}

export function cameraInventory({ rooms = ROOMS, plans = ROOM_PLANS } = {}) {
  const entries = [{ id: 'CAM-01', roomId: 'lab', name: { fr: 'Laboratoire', en: 'Laboratory' }, type: 'indoor',
    ...laboratoryPlacement(EMPTY_ROOM) }];
  for (const room of rooms) {
    const plan = plans[room.id];
    if (!plan) throw new Error(`Camera plan missing: ${room.id}`);
    entries.push({ id: room.cameraId || IDS[room.id] || `CAM-ROOM-${room.id}`, roomId: room.id,
      name: { ...room.title }, type: 'indoor', ...roomCameraPlacement(plan) });
  }
  corridorPlacements().forEach((placement, i) => entries.push({ id: `CAM-${12 + i}`, roomId: 'corridor',
    name: i ? { fr: 'Couloir · fond', en: 'Corridor · end' } : { fr: 'Couloir · entrée', en: 'Corridor · entrance' },
    type: 'corridor', ...placement }));
  return entries;
}
