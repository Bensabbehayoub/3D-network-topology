// La salle des équipements « vivante » : sa construction (room.mjs), son plan modifiable et ce que Steve
// y tient en main. lab.mjs ne connaît que ce module (chargé à la première visite).
//
//   - Le plan (rackPlan.mjs) est la seule source de vérité. Prendre un équipement le retire du plan, le
//     poser l'y ajoute ; la salle est ensuite reconstruite d'après le nouveau plan. Un plan refusé par
//     validatePlan (U pris, trop profond, passage bloqué…) n'est jamais construit : le geste est refusé.
//   - L'équipement pris est tenu dans les mains de Steve (labHands.mjs : `hands.setHeld`) ; reposer le met à la
//     place visée, `putBack` le remet où il était. Un exemplaire pris sur l'étagère du catalogue ne vide pas l'étagère.
//   - Il suit Steve d'une salle à l'autre : s'il reprend un modèle de la simulation (`ref`), `takeForLab` le rend
//     pour que le labo le mette en main comme ceux de l'étagère « Équipements ».
//
// Cet état est local à la salle : il n'est pas relié à la simulation.

import * as THREE from 'three';
import { LAB_SCALE } from '../labLayout.mjs';
import { createEquipmentRoom } from './room.mjs';
import { buildEquipment } from './models.mjs';
import { equipmentOf, labModelOf, CABLE_REELS } from './catalog.mjs';
import { cablePlug } from '../links.mjs';
import { cableColor } from '../cableRoute.mjs';
import { CABLES } from '../../sim/catalog.mjs';
import { EQUIPMENT_ROOM_PLAN, takeFromPlan, placeInPlan, uAt } from './rackPlan.mjs';

/** Donnée de visée (`userData.kind`) portée par un objet ou l'un de ses parents. */
function dataOf(hit) {
  for (let object = hit.object; object; object = object.parent) if (object.userData && object.userData.kind) return object.userData;
  return null;
}

/**
 * @param {{ scene: THREE.Scene, hands: object, shadowRoots?: Set, notify?: (code: string, detail?: object) => void }} options
 *   hands : les mains de Steve (labHands.mjs).
 *   notify : 'fixed' (ne se prend pas), 'full' (tablette chargée), 'nofit' (ne tient pas là), 'nowhere'.
 */
export function createAnnex({ scene, hands, shadowRoots = null, notify = () => {} }) {
  let plan = EQUIPMENT_ROOM_PLAN;
  let current = createEquipmentRoom({ plan });
  current.group.visible = false;
  scene.add(current.group);
  if (shadowRoots) shadowRoots.add(current.group);
  let held = null; // { id, from: plan, reel?: true } : un équipement, ou une bobine de câble (`reel`)
  let pose = { x: 0, z: 0 }; // position de la salle dans le repère du labo (tournée de -90° autour de y)
  const applyPose = (group) => { group.position.set(pose.x, 0, pose.z); group.rotation.y = -Math.PI / 2; };

  /** Reconstruit la salle d'après `next` (même parent, même visibilité). */
  function rebuild(next) {
    const old = current;
    const parent = old.group.parent || scene;
    plan = next;
    current = createEquipmentRoom({ plan });
    current.group.visible = old.group.visible;
    applyPose(current.group);
    parent.add(current.group);
    if (shadowRoots) { shadowRoots.delete(old.group); shadowRoots.add(current.group); }
    parent.remove(old.group);
    old.dispose();
  }

  /** Met l'équipement `id` dans les mains de Steve (à sa taille dans la salle : les mains le réduisent pour le tenir). */
  function hold(id, from) {
    const model = buildEquipment(id);
    const holder = new THREE.Group();
    holder.scale.setScalar(LAB_SCALE);
    holder.add(model);
    holder.traverse((child) => { child.raycast = () => {}; });
    hands.setHeld(holder, { from });
    hands.reach();
  }

  /** Met une bobine de câble dans les mains de Steve : un rouleau, puis la fiche au bout (comme les câbles de l'étagère du labo). */
  function holdReel(id) {
    const reel = CABLE_REELS[id];
    const color = reel.color !== null && reel.color !== undefined ? reel.color : cableColor(id);
    const plug = cablePlug(color, !!reel.fibre);
    plug.scale.setScalar(0.55);
    hands.setCable(color, plug, null);
    hands.reach();
  }

  function release() {
    if (!held) return;
    if (held.reel) hands.setCable(null); else hands.setHeld(null);
    held = null;
  }

  function putBackReel() { release(); }

  const api = {
    get group() { return current.group; },
    get pickables() { return current.pickables; },
    get bounds() { return current.bounds; },
    get obstacles() { return current.obstacles; },
    get entry() { return current.entry; },
    get stats() { return current.stats; },
    /** Ouverture du vantail de cette salle (0 à 1). */
    setDoorOpen(amount) { current.setDoorOpen(amount); },
    /**
     * Place la salle pour que sa porte (mur +x) coïncide avec la porte du labo en `door` ({ x, z } du labo, m) : la salle est tournée
     * d'un quart de tour et s'étend derrière le mur du fond du labo (vers -z). Les deux salles partagent alors un seul repère.
     */
    setPose(door) {
      pose = { x: door.x + plan.door.z, z: door.z - plan.room.maxX };
      applyPose(current.group);
    },
    /** Limites et obstacles de la salle dans le repère du labo (rectangles { minX, maxX, minZ, maxZ }). */
    worldRects() {
      const rect = (r) => ({ minX: pose.x - r.maxZ, maxX: pose.x - r.minZ, minZ: pose.z + r.minX, maxZ: pose.z + r.maxX });
      return { bounds: rect(current.bounds), obstacles: current.obstacles.map(rect) };
    },
    get plan() { return plan; },
    /** Équipement tenu en main : { id } ou null. */
    get held() { return held ? { id: held.id, reel: !!held.reel } : null; },

    /** Prend l'équipement visé (donnée de visée { id, where, u, x, z }). */
    take(hit) {
      if (held) return false;
      if (hit.kind === 'reel') { // une bobine : on en prend un bout, la bobine reste sur le rack
        held = { id: hit.id, from: plan, reel: true };
        holdReel(hit.id);
        return true;
      }
      if (hit.where === 'ceiling') { notify('fixed', { id: hit.id }); return false; }
      const taken = takeFromPlan(plan, hit);
      if (!taken) { notify('full', { id: hit.id }); return false; }
      held = { id: taken.id, from: plan };
      hold(taken.id, null);
      if (!taken.copy) rebuild(taken.plan);
      return true;
    },

    /**
     * Steve quitte la salle avec ce qu'il tient. Un modèle de la simulation est rendu (l'identifiant du modèle) pour que le
     * labo le prenne en main ; les autres équipements restent dans ses mains, pour être reposés dans la salle.
     * @returns {{ ref: string }|{ cable: string }|null} le modèle ou le câble de la simulation à reprendre dans le labo, ou null
     */
    takeForLab() {
      if (!held) return null;
      if (held.reel) { // un câble de la simulation se branche ensuite dans le labo ; les autres restent dans les mains
        if (!CABLES[held.id]) return null;
        const cable = held.id;
        release();
        return { cable };
      }
      const ref = labModelOf(held.id);
      if (!ref) return null;
      release();
      return { ref };
    },

    /** Pose l'équipement tenu à `spot` ({ kind: 'rack', rack, u } ou { kind: 'floor', x, z }). */
    place(spot) {
      if (!held) return false;
      if (held.reel) { putBackReel(); return true; } // une bobine retourne sur son rack
      const next = placeInPlan(plan, held.id, spot);
      if (!next) { notify('nofit', { id: held.id }); return false; }
      release();
      rebuild(next);
      return true;
    },

    /** Remet l'équipement tenu à l'endroit où il a été pris (une bobine retourne sur son rack). */
    putBack() {
      if (!held) return;
      const from = held.from;
      release();
      if (from !== plan) rebuild(from);
    },

    /**
     * Ce que montre le rayon, d'après ses intersections (triées par distance).
     * Mains vides : l'équipement visé (ou la porte). Mains pleines : le U de baie ou le point du sol visé,
     * avec `fits` (l'équipement tient-il là ?) et `spot` (pour `place`).
     * @param {Array} hits intersections du rayon avec la salle
     * @param {{ reach: number, toLocal: (point: THREE.Vector3) => number[], toRoom: (point: THREE.Vector3) => THREE.Vector3 }} options
     *   toLocal : point du monde → repère de cette salle ; toRoom : point du monde → repère du labo (téléportation en VR)
     */
    aim(hits, { reach, toLocal, toRoom }) {
      const list = hits.filter((hit) => hit.distance <= reach).map((hit) => ({ hit, data: dataOf(hit) })).filter((entry) => entry.data);
      if (held && held.reel) return null; // une bobine ne se pose nulle part : clic ou F la remet
      if (held) {
        const target = list.find((entry) => entry.data.kind === 'rackBay' || entry.data.kind === 'annexFloor');
        if (!target) return null;
        const point = toLocal(target.hit.point);
        const bay = target.data.kind === 'rackBay';
        const spot = bay ? { kind: 'rack', rack: target.data.rack, u: uAt(point[1]) } : { kind: 'floor', x: point[0], z: point[2] };
        return { kind: bay ? 'rackBay' : 'annexFloor', rack: target.data.rack, u: spot.u, id: held.id, point, distance: target.hit.distance, spot, fits: placeInPlan(plan, held.id, spot) !== null };
      }
      const first = list[0];
      if (!first) return null;
      let { hit, data } = first;
      if (data.kind === 'rackBay') {
        // Le volume de la baie enveloppe son contenu : on vise l'équipement de CETTE baie qui est derrière.
        const inside = list.find((entry) => entry.data.kind === 'equipment' && entry.data.rack === data.rack);
        if (!inside) return null;
        ({ hit, data } = inside);
      }
      const point = toLocal(hit.point);
      if (data.kind === 'annexDoor') return { kind: 'annexDoor', distance: hit.distance };
      if (data.kind === 'floor') return { kind: 'floor', point: toRoom(hit.point), distance: hit.distance }; // VR : se téléporter
      if (data.kind === 'reel') return { kind: 'reel', id: data.id, where: data.where, point, distance: hit.distance };
      if (data.kind === 'equipment') return { kind: 'equipment', id: data.id, where: data.where, rack: data.rack, u: data.u, x: data.x, z: data.z, point, distance: hit.distance };
      return null;
    },

    dispose() {
      release();
      current.dispose();
    },
  };
  return api;
}
