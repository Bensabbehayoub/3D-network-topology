// L'aile des équipements « vivante » : le couloir et ses dix salles (rooms.mjs), leurs plans modifiables et ce que
// Steve y tient en main. lab.mjs ne connaît que ce module (chargé peu après l'entrée dans le labo).
//
//   - Chaque salle a son plan (rackPlan.mjs), seule source de vérité. Prendre un équipement le retire du plan, le
//     poser l'y ajoute ; la salle est ensuite reconstruite d'après le nouveau plan. Un plan refusé par validatePlan
//     (U pris, trop profond, passage bloqué…) n'est jamais construit : le geste est refusé.
//   - L'objet pris est tenu dans les mains de Steve (labHands.mjs). Il le suit d'une salle à l'autre : on peut le poser
//     dans une autre salle ; `putBack` le remet où il était. Un exemplaire pris en vitrine ne vide pas la vitrine.
//   - Les GESTES sont ceux du labo : les mains vont chercher l'équipement là où il est (baie, sol, vitrine), le saisissent
//     et le rapportent (labHands.mjs, setHeld avec `from`) ; pour le poser dans une baie, Steve l'aligne devant les
//     rails, le pousse jusqu'à la butée et serre ses quatre vis ; au sol, il le descend à sa place (dropTo). La salle,
//     dont tout ce qui est fixe est fusionné, n'est reconstruite qu'une fois le geste fini (on n'y masque pas un objet).
//   - En revenant au labo, `takeForLab` rend ce qui a un équivalent dans la simulation : un modèle (`ref`), un câble
//     (`cable`) ou un meuble de la salle du mobilier (`furniture`), que le labo met en main comme ceux de ses étagères.
//   - Les salles sont construites à la demande (en arrière-plan, puis dès qu'on en approche) ; seules celles qu'on peut
//     voir sont affichées, et seule celle où est Steve porte des ombres (render.shadowRoots).
//
// Repère : celui de l'aile (rooms.mjs), posé sans rotation au milieu du passage du labo (setPose).
// Cet état est local à l'aile : il n'est pas relié à la simulation.

import * as THREE from 'three';
import { LAB_SCALE } from '../labLayout.mjs';
import { equipmentRoomSteps } from './room.mjs';
import { createCorridor } from './corridor.mjs';
import { buildEquipment } from './models.mjs';
import { simCableOf, CABLE_REELS } from './catalog.mjs';
import { labEquivalentOf, isFixture } from '../labLook.mjs';
import { cablePlug } from '../links.mjs';
import { cableColor } from '../cableRoute.mjs';
import { takeFromPlan, placeInPlan, uAt, slotPose } from './rackPlan.mjs';
import { equipmentLayout } from './layout.mjs';
import { ROOMS, ROOM_BY_ID, ROOM_PLANS, roomOffset, roomCenterZ, roomRect, corridorRect, locate } from './rooms.mjs';
import { DOOR_OPENING } from '../wallOpening.mjs';
import { withVisibility } from '../surveillance/renderScope.mjs';
import { freezeMatrices, moved } from '../staticMatrices.mjs';

/** Pose (Matrix4, monde) du support d'un équipement : bas de l'équipement au centre, à l'échelle de la salle. */
function holderMatrix(parent, ...steps) {
  const matrix = parent.matrixWorld.clone();
  for (const step of steps) matrix.multiply(step);
  return matrix;
}
const placeAt = (x, y, z, rotDeg = 0, scale = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
  new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (rotDeg * Math.PI) / 180), new THREE.Vector3(scale, scale, scale));

/** Pose d'après le volume visé (vitrine, étagère) : son centre au sol de la boîte, tourné comme elle. */
function boxMatrix(box) {
  box.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(box);
  const center = bounds.getCenter(new THREE.Vector3());
  return new THREE.Matrix4().compose(new THREE.Vector3(center.x, bounds.min.y, center.z), box.getWorldQuaternion(new THREE.Quaternion()), new THREE.Vector3(LAB_SCALE, LAB_SCALE, LAB_SCALE));
}

/** Donnée de visée (`userData.kind`) portée par un objet ou l'un de ses parents. */
function dataOf(hit) {
  for (let object = hit.object; object; object = object.parent) if (object.userData && object.userData.kind) return object.userData;
  return null;
}

/** Salle (identifiant) à laquelle appartient un objet visé, ou null (couloir). */
function roomOf(hit) {
  for (let object = hit.object; object; object = object.parent) if (object.userData && object.userData.roomId) return object.userData.roomId;
  return null;
}

/** Construction en arrière-plan : au plus tant de ms d'affilée par tranche de salle (une image dure 11 à 16 ms). */
const BUILD_BUDGET = 6;
/** Ombres de la salle où l'on entre : préparées en autant de lots (une image chacun). */
const SHADOW_STAGES = 8;

/** Taille d'une maquette de meuble tenue en main (m). */
const MODEL_SIZE = 0.45;

/**
 * @param {{ scene: THREE.Scene, hands: object, shadowRoots?: Set, notify?: (code: string, detail?: object) => void,
 *   furnitureModel?: (kind: string) => THREE.Object3D, background?: boolean }} options
 *   hands : les mains de Steve (labHands.mjs).
 *   notify : 'fixed' (ne se prend pas), 'full' (tablette chargée), 'nofit' (ne tient pas là).
 *   furnitureModel : constructeur des meubles du labo (salle du mobilier).
 *   background : construit les salles l'une après l'autre en arrière-plan (sinon, à la demande seulement).
 */
export function createAnnex({ scene, hands, shadowRoots = null, notify = () => {}, furnitureModel = null, background = true,
  onRoomBuilt = () => {}, onRoomDisposed = () => {}, invalidateShadows = () => {} }) {
  const group = new THREE.Group();
  group.name = 'aile-equipements';
  group.visible = false;
  scene.add(group);
  const corridor = createCorridor();
  group.add(corridor.group);
  // L'aile ne bouge pas (sauf setPose) : couloir et salles ont leurs matrices figées (staticMatrices.mjs).
  freezeMatrices(group);
  const pickables = [corridor.pickables];

  const plans = { ...ROOM_PLANS };
  /** Salles construites : id → room.mjs (positionnée dans le repère de l'aile). */
  const built = {};
  let pose = { x: 0, z: 0 };
  let here = { place: 'lab' }; // où est Steve (locate)
  let shadowed = null; // groupe de la salle qui porte des ombres
  let held = null; // { room, from: plan } équipement | { reel, room } bobine | { furniture } meuble
  let queue = null;
  let version = 0; // change à chaque salle construite ou reconstruite (le labo relit alors worldRects)
  let disposed = false;
  let buildTimer = null;
  /** Salles en cours de construction en arrière-plan : id → générateur (room.mjs, equipmentRoomSteps). */
  const pending = new Map();

  function build(id, remote = false, ready = null) {
    if (disposed) throw new Error('Equipment wing disposed');
    if (!ROOM_BY_ID[id]) throw new Error(`Unknown room: ${id}`);
    if (built[id]) {
      if (!remote && built[id].remoteOnly) { built[id].remoteOnly = false; version += 1; showRooms(); }
      return built[id];
    }
    const room = ROOM_BY_ID[id];
    // Commencée en arrière-plan : on termine seulement les tranches qui restent ; sinon, tout d'un coup.
    let made = ready;
    if (!made) {
      const steps = pending.get(id) || equipmentRoomSteps({ plan: plans[id], furnitureModel });
      pending.delete(id);
      let step = steps.next();
      while (!step.done) step = steps.next();
      made = step.value;
    }
    const { dx, dz } = roomOffset(room);
    made.group.position.set(dx, 0, dz);
    made.group.userData.roomId = id;
    made.group.visible = false;
    group.add(made.group);
    freezeMatrices(made.group); // avant onRoomBuilt : une caméra de surveillance posée ensuite reste automatique
    built[id] = made;
    made.remoteOnly = remote;
    onRoomBuilt(id, made, plans[id]);
    if (!remote) { version += 1; showRooms(); }
    return made;
  }

  function refreshPickables() {
    pickables.length = 0;
    pickables.push(corridor.pickables);
    for (const room of ROOMS) if (built[room.id] && built[room.id].group.visible) pickables.push(built[room.id].pickables);
  }

  /** Reconstruit la salle `id` d'après `next`. */
  function rebuild(id, next) {
    plans[id] = next;
    // Une construction en arrière-plan d'après l'ancien plan est abandonnée ; la salle sera refaite d'après le nouveau.
    if (pending.delete(id) && queue && !built[id]) queue.unshift(id);
    const old = built[id];
    if (!old) return;
    delete built[id];
    onRoomDisposed(id, old);
    group.remove(old.group);
    if (shadowRoots && shadowed === old.group) { shadowRoots.delete(old.group); shadowed = null; }
    old.dispose();
    build(id);
  }

  /** Salles à afficher d'après la place de Steve : la sienne ; dans le couloir, celles de son tronçon ; du labo, les premières. */
  function wanted() {
    if (here.place === 'room') return [here.room.id];
    if (here.place === 'lab') return ROOMS.filter((room) => room.index === 0).map((room) => room.id);
    const z = here.z;
    // Les passages voisins : on voit de biais dans les salles proches, pas au-delà.
    return ROOMS.filter((room) => Math.abs(roomCenterZ(room) - z) < 8).map((room) => room.id);
  }

  function showRooms() {
    const show = new Set(group.visible ? wanted() : []);
    for (const id of Object.keys(built)) built[id].group.visible = !built[id].remoteOnly && show.has(id);
    refreshPickables();
    const current = here.place === 'room' && built[here.room.id] ? built[here.room.id].group : null;
    if (shadowRoots && current !== shadowed) {
      if (shadowed) { shadowRoots.delete(shadowed); finishShadows(); }
      if (current) { shadowRoots.add(current); stageShadows(current); }
      shadowed = current;
    }
  }

  // Ombres portées de la salle où Steve entre : la première passe d'ombre qui la contient prépare d'un coup chacun
  // de ses objets (≈ 120 ms mesurés, une image figée au passage de la porte). Les objets se mettent à porter leur
  // ombre par lots, sur SHADOW_STAGES images ; la carte d'ombre est refaite à chaque lot.
  let staging = null; // { casters: Mesh[], next: number }
  function stageShadows(room) {
    const casters = [];
    room.traverse((object) => { if (object.isMesh && object.castShadow) { object.castShadow = false; casters.push(object); } });
    staging = { casters, next: 0 };
  }
  function stepShadows() {
    if (!staging) return;
    const batch = Math.max(1, Math.ceil(staging.casters.length / SHADOW_STAGES));
    for (const object of staging.casters.slice(staging.next, staging.next + batch)) object.castShadow = true;
    staging.next += batch;
    invalidateShadows();
    if (staging.next >= staging.casters.length) staging = null;
  }
  function finishShadows() {
    if (!staging) return;
    for (const object of staging.casters) object.castShadow = true;
    staging = null;
  }

  /**
   * Construit les salles restantes l'une après l'autre, sans bloquer l'image (les plus proches d'abord) : chaque salle
   * avance par tranches (sol, murs, une baie, une étagère, la fusion…) dans les moments où le navigateur n'a rien
   * d'autre à faire (requestIdleCallback), jamais plus de BUILD_BUDGET ms d'affilée.
   */
  function prebuild() {
    if (queue || !background || disposed) return;
    queue = ROOMS.slice().sort((a, b) => a.index - b.index).map((room) => room.id);
    let current = null; // { id, steps }
    const slice = (deadline) => {
      buildTimer = null;
      if (disposed) return;
      const start = performance.now();
      const left = () => (deadline && typeof deadline.timeRemaining === 'function' ? deadline.timeRemaining() : BUILD_BUDGET - (performance.now() - start));
      do {
        if (!current) {
          while (queue.length && built[queue[0]] && !built[queue[0]].remoteOnly) queue.shift();
          if (!queue.length) return;
          const id = queue.shift();
          if (built[id]) { build(id); continue; } // déjà construite pour une caméra (remoteOnly) : elle devient visitable
          current = { id, steps: pending.get(id) || equipmentRoomSteps({ plan: plans[id], furnitureModel }) };
          pending.set(id, current.steps);
        }
        // Salle prise entre-temps (Steve y est entré : build() l'a terminée) ou reconstruite : on passe à la suivante.
        if (pending.get(current.id) !== current.steps) { current = null; continue; }
        const step = current.steps.next();
        if (step.done) {
          pending.delete(current.id);
          if (!built[current.id]) build(current.id, false, step.value);
          current = null;
        }
      } while (left() > 1 && performance.now() - start < BUILD_BUDGET);
      later(slice);
    };
    later(slice);
  }
  /** Prochaine tranche : au prochain moment libre du navigateur (au plus tard après 120 ms), sinon dans une image. */
  function later(fn) {
    if (disposed) return;
    if (typeof requestIdleCallback === 'function') buildTimer = { idle: requestIdleCallback(fn, { timeout: 120 }) };
    else buildTimer = { timer: setTimeout(() => fn(null), 16) };
  }
  function cancelLater() {
    if (!buildTimer) return;
    if (buildTimer.idle !== undefined && typeof cancelIdleCallback === 'function') cancelIdleCallback(buildTimer.idle);
    if (buildTimer.timer !== undefined) clearTimeout(buildTimer.timer);
    buildTimer = null;
  }

  // ------------------------------------------------------------------ ce que Steve tient

  /** Met l'équipement `id` dans les mains ; `from` (Matrix4, monde) : là où il était (les mains vont l'y chercher). */
  function hold(id, from = null) {
    const model = buildEquipment(id, { looseScrews: true }); // ses vis se serrent quand on le pose en baie
    const holder = new THREE.Group();
    holder.scale.setScalar(LAB_SCALE);
    holder.add(model);
    holder.traverse((child) => { child.raycast = () => {}; });
    hands.setHeld(holder, { from });
    hands.reach();
  }

  /**
   * Pose (Matrix4, monde) de l'équipement `id` dans la salle `roomId` d'après le plan `plan` : en baie au U `u`, ou au
   * sol en (x, z). null si la salle n'est pas construite ou s'il n'y est pas.
   */
  function poseIn(roomId, plan, id, spot) {
    const made = built[roomId];
    if (!made || !plan || !spot) return null;
    made.group.updateMatrixWorld(true);
    if (spot.kind === 'rack') {
      const rack = plan.racks.find((r) => r.id === spot.rack);
      const item = rack && rack.items.find((i) => i.id === id && i.u === spot.u);
      if (!item) return null;
      const pose = slotPose(id, item.u);
      return holderMatrix(made.group, placeAt(rack.x, 0, rack.z, rack.rot || 0), placeAt(0, pose.y, pose.z, 0, LAB_SCALE));
    }
    if (spot.kind === 'floor') {
      const item = plan.floor.find((i) => i.id === id && i.x === spot.x && i.z === spot.z);
      return item ? holderMatrix(made.group, placeAt(item.x, 0, item.z, item.rot || 0), placeAt(0, 0, 0, 0, LAB_SCALE)) : null;
    }
    return null;
  }

  /** Où `id` est arrivé dans `next` (et pas dans `before`) : { kind: 'rack', rack, u } ou { kind: 'floor', x, z }. */
  function arrivedIn(before, next, id) {
    for (const rack of next.racks) {
      const old = before.racks.find((r) => r.id === rack.id);
      const item = rack.items.find((i) => i.id === id && !(old && old.items.some((o) => o.id === id && o.u === i.u)));
      if (item) return { kind: 'rack', rack: rack.id, u: item.u };
    }
    const floor = next.floor.find((i) => i.id === id && !before.floor.some((o) => o.id === id && o.x === i.x && o.z === i.z));
    return floor ? { kind: 'floor', x: floor.x, z: floor.z } : null;
  }

  /**
   * Les mains posent l'objet tenu à `to` (Matrix4) : en baie, il arrive par l'avant, glisse jusqu'à la butée et Steve le
   * visse ; puis `after` (reconstruire la salle). Sans pose connue, tout de suite.
   */
  function dropHeldTo(to, rack, after) {
    if (!to || !hands.heldObject) { hands.setHeld(null); after(); return; }
    let approach = null;
    if (rack) {
      const turn = new THREE.Quaternion();
      to.decompose(new THREE.Vector3(), turn, new THREE.Vector3());
      const front = new THREE.Vector3(0, 0, 1).applyQuaternion(turn).setY(0).normalize();
      const depth = new THREE.Box3().setFromObject(hands.heldObject).getSize(new THREE.Vector3()).dot(new THREE.Vector3(Math.abs(front.x), 0, Math.abs(front.z)));
      approach = front.multiplyScalar(depth + 0.06).toArray();
    }
    hands.dropTo(to, { approach, screw: rack }).then(after);
  }

  function holdReel(id) {
    const reel = CABLE_REELS[id];
    const color = reel.color !== null && reel.color !== undefined ? reel.color : cableColor(simCableOf(id) || id);
    const plug = cablePlug(color, !!reel.fibre);
    plug.scale.setScalar(0.55);
    hands.setCable(color, plug, null);
    hands.reach();
  }

  /** Maquette du meuble (réduite pour tenir dans les mains), comme celles de l'ancienne étagère « Mobilier ». */
  function holdFurniture(kind) {
    const model = furnitureModel ? furnitureModel(kind) : new THREE.Group();
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const holder = new THREE.Group();
    holder.scale.setScalar(MODEL_SIZE / Math.max(size.x, size.y, size.z, 0.01));
    holder.add(model);
    holder.traverse((child) => { child.raycast = () => {}; });
    hands.setHeld(holder, { from: null });
    hands.reach();
  }

  function release() {
    if (!held) return;
    if (held.reel) hands.setCable(null); else hands.setHeld(null);
    held = null;
  }

  const toWing = (point) => new THREE.Vector3(point.x - pose.x, point.y, point.z - pose.z);

  const api = {
    group,
    corridorGroup: corridor.group,
    /** Construit depuis le plan courant sans visibilité, collision, visée, ni changement de salle du joueur. */
    ensureRoomForRemoteView(id) { return build(id, true); },
    withRemoteRoomVisibility(id, callback) {
      const made = built[id];
      if (!made) throw new Error(`Remote room not prepared: ${id}`);
      return withVisibility({ show: [made.group, corridor.group] }, callback);
    },
    /** Cibles de la visée sur ordinateur (volumes invisibles des salles affichées). */
    get pickables() { return pickables; },
    /** Cibles de la visée en VR : tout le groupe (le sol se vise pour s'y téléporter). */
    get vrRoots() { return [group]; },
    /** La salle où est Steve (rooms.mjs), ou null. */
    get currentRoom() { return here.place === 'room' ? here.room : null; },
    get plans() { return plans; },
    get built() { return built; },
    /** Change quand une salle est construite ou reconstruite (ses obstacles avec). */
    get version() { return version; },
    get stats() {
      let drawCalls = corridor.stats.drawCalls; let devices = 0;
      for (const made of Object.values(built)) { drawCalls += made.stats.drawCalls; devices += made.stats.devices; }
      return { drawCalls, devices, rooms: Object.keys(built).length };
    },

    /** Pose l'aile : l'entrée du couloir au milieu du passage du labo `door` ({ x, z }, m, repère du labo). */
    setPose(door) {
      pose = { x: door.x, z: door.z };
      group.position.set(pose.x, 0, pose.z);
      moved(group); // groupe figé : ses salles suivent à la prochaine image
    },

    /**
     * Où Steve peut marcher (repère du labo), déjà réduit de `radius` : le couloir, chaque salle construite, et le seuil
     * de chaque passage salle ↔ couloir ; plus les obstacles des salles. Le seuil labo ↔ couloir est celui du labo.
     */
    worldRects(radius = 0.3) {
      const inset = (r) => ({ minX: r.minX + radius, maxX: r.maxX - radius, minZ: r.minZ + radius, maxZ: r.maxZ - radius });
      const move = (r, dx, dz) => ({ minX: r.minX + dx + pose.x, maxX: r.maxX + dx + pose.x, minZ: r.minZ + dz + pose.z, maxZ: r.maxZ + dz + pose.z });
      const c = corridorRect();
      const areas = [inset(move(c, 0, 0))];
      const obstacles = [];
      const half = DOOR_OPENING.width / 2 - radius;
      for (const room of ROOMS) {
        const { dx, dz } = roomOffset(room);
        const plan = plans[room.id];
        areas.push(inset(move(plan.room, dx, dz)));
        const wall = room.side < 0 ? c.minX : c.maxX;
        areas.push(move({ minX: wall - radius - 0.2, maxX: wall + radius + 0.2, minZ: dz - half, maxZ: dz + half }, 0, 0));
        const made = built[room.id];
        if (made && !made.remoteOnly) for (const o of made.obstacles) obstacles.push(move(o, dx, dz));
      }
      const bounds = { minX: Math.min(...areas.map((a) => a.minX)), maxX: Math.max(...areas.map((a) => a.maxX)), minZ: Math.min(...areas.map((a) => a.minZ)), maxZ: 0 + pose.z };
      return { bounds, areas, obstacles };
    },

    /**
     * À chaque image : où est la tête (repère du labo) ? Construit la salle où l'on entre si besoin, n'affiche que ce qui se
     * voit. @returns {{ place: string, room: object|null, labVisible: boolean, changed: boolean }}
     */
    update(head) {
      const x = head.x - pose.x; const z = head.z - pose.z;
      const next = { ...locate(x, z), z };
      const changed = next.place !== here.place || (next.room && next.room.id) !== (here.room && here.room.id);
      here = next;
      group.visible = true;
      if (here.place === 'room') build(here.room.id);
      if (here.place === 'corridor') for (const id of wanted()) if ((built[id] && built[id].remoteOnly) || (!built[id] && queue === null)) build(id);
      if (changed || here.place === 'corridor') showRooms();
      stepShadows();
      if (here.place !== 'lab') prebuild();
      return { place: here.place, room: here.place === 'room' ? here.room : null, labVisible: here.place !== 'room', changed };
    },

    /** Lance la construction en arrière-plan (peu après l'entrée dans le labo). */
    prebuild,

    /** Masque toute l'aile (sortie du labo). */
    hide() { group.visible = false; showRooms(); },

    /**
     * Point d'arrivée devant le passage d'une salle (repère du labo), tourné vers elle : côté couloir, ou juste après le
     * seuil (`inside`). @returns {{ x: number, z: number, yaw: number }}
     */
    doorstep(id, inside = false) {
      const room = ROOM_BY_ID[id];
      const { dz } = roomOffset(room);
      return { x: pose.x + room.side * (inside ? 2.8 : 0.6), z: pose.z + dz, yaw: room.side < 0 ? Math.PI / 2 : -Math.PI / 2 };
    },

    /** Rectangle d'une salle dans le repère du labo (vue de survol). */
    rectOf(id) {
      const r = roomRect(ROOM_BY_ID[id]);
      return { minX: r.minX + pose.x, maxX: r.maxX + pose.x, minZ: r.minZ + pose.z, maxZ: r.maxZ + pose.z };
    },

    /** Rectangle du couloir dans le repère du labo. */
    get corridorRect() {
      const r = corridorRect();
      return { minX: r.minX + pose.x, maxX: r.maxX + pose.x, minZ: r.minZ + pose.z, maxZ: r.maxZ + pose.z };
    },

    /** Objet tenu en main : { id, reel, furniture } ou null. */
    get held() { return held ? { id: held.id || null, reel: !!held.reel, furniture: held.furniture || null } : null; },

    /** Prend ce qui est visé (donnée de visée de `aim`). */
    take(hit) {
      if (held) return false;
      if (hit.kind === 'reel') { held = { id: hit.id, reel: true, room: hit.room }; holdReel(hit.id); return true; }
      if (hit.kind === 'labFurniture') { held = { furniture: hit.furniture }; holdFurniture(hit.furniture); return true; }
      if (hit.where === 'ceiling') { notify('fixed', { id: hit.id }); return false; }
      const plan = plans[hit.room];
      if (!plan) return false;
      const taken = takeFromPlan(plan, hit);
      if (!taken) { notify('full', { id: hit.id }); return false; }
      // Là où il est : d'après le plan (baie, sol), sinon d'après le volume visé (vitrine, étagère).
      const spot = hit.u ? { kind: 'rack', rack: hit.where, u: hit.u } : hit.where === 'floor' ? { kind: 'floor', x: hit.x, z: hit.z } : null;
      const at = poseIn(hit.room, plan, taken.id, spot) || (hit.box ? boxMatrix(hit.box) : null);
      held = { id: taken.id, room: hit.room, from: plan, at, spot };
      hold(taken.id, at);
      if (!taken.copy) rebuild(hit.room, taken.plan);
      return true;
    },

    /**
     * Steve revient au labo avec ce qu'il tient. Ce qui existe dans la simulation lui est rendu pour que le labo le mette en
     * main ; le reste reste dans ses mains, pour être reposé dans l'aile.
     * @returns {{ ref: string, look: string }|{ fixture: string }|{ cable: string }|{ furniture: string }|null}
     */
    takeForLab() {
      if (!held) return null;
      if (held.furniture) { const furniture = held.furniture; release(); return { furniture }; }
      if (held.reel) {
        const cable = simCableOf(held.id);
        if (!cable) return null;
        release();
        return { cable };
      }
      // Il garde son apparence dans le labo (`look`), qui y fait tourner son équivalent de la simulation (labLook.mjs) ;
      // un accessoire passif (panneau de brassage, onduleur…) s'y installe en baie, hors du réseau simulé.
      const look = held.id;
      const ref = labEquivalentOf(look);
      if (ref) { release(); return { ref, look }; }
      if (isFixture(look)) { release(); return { fixture: look }; }
      return null;
    },

    /** Pose l'équipement tenu à `spot` ({ kind: 'rack', rack, u } ou { kind: 'floor', x, z }) dans la salle `room`. */
    place(spot, room) {
      if (!held) return false;
      if (held.reel || held.furniture) { api.putBack(); return true; }
      const plan = plans[room];
      const next = plan && placeInPlan(plan, held.id, spot);
      if (!next) { notify('nofit', { id: held.id }); return false; }
      const { id } = held;
      held = null;
      plans[room] = next; // le plan change tout de suite ; la salle se reconstruit à la fin du geste
      const arrived = arrivedIn(plan, next, id);
      dropHeldTo(poseIn(room, next, id, arrived), arrived && arrived.kind === 'rack', () => { if (plans[room] === next) rebuild(room, next); });
      return true;
    },

    /** Remet l'objet tenu à l'endroit où il a été pris (une bobine retourne sur son étagère, un meuble dans sa salle). */
    putBack() {
      if (!held) return;
      if (held.reel || held.furniture || !held.at) {
        const { room, from } = held;
        release();
        if (from && plans[room] !== from) rebuild(room, from);
        return;
      }
      // Il retourne à sa place, par le même geste qu'une pose (en baie : rails, butée, vis).
      const { room, from, at, spot } = held;
      held = null;
      const back = from && plans[room] !== from;
      if (back) plans[room] = from;
      dropHeldTo(at, !!(spot && spot.kind === 'rack'), () => { if (back && plans[room] === from) rebuild(room, from); });
    },

    /**
     * Ce que montre le rayon, d'après ses intersections (triées par distance).
     * Mains vides : ce qui est visé. Mains pleines (un équipement) : le U de baie ou le point du sol visé, avec `fits` et `spot`.
     * @param {Array} hits intersections du rayon avec l'aile
     * @param {{ reach: number, toRoom: (point: THREE.Vector3) => THREE.Vector3 }} options toRoom : monde → repère du labo
     */
    aim(hits, { reach, toRoom }) {
      const list = hits.filter((hit) => hit.distance <= reach).map((hit) => ({ hit, data: dataOf(hit), room: roomOf(hit) })).filter((entry) => entry.data);
      const local = (entry) => {
        const made = built[entry.room];
        return made ? made.group.worldToLocal(entry.hit.point.clone()).toArray() : toWing(toRoom(entry.hit.point)).toArray();
      };
      if (held && (held.reel || held.furniture)) { // rien à poser dans l'aile : un clic (ou F) le remet
        const floor = list.find((entry) => entry.data.kind === 'floor');
        return floor ? { kind: 'floor', point: toRoom(floor.hit.point), distance: floor.hit.distance } : null;
      }
      if (held) {
        const target = list.find((entry) => entry.data.kind === 'rackBay' || entry.data.kind === 'annexFloor');
        if (!target) return null;
        const point = local(target);
        const bay = target.data.kind === 'rackBay';
        const spot = bay ? { kind: 'rack', rack: target.data.rack, u: uAt(point[1]) } : { kind: 'floor', x: point[0], z: point[2] };
        return { kind: bay ? 'rackBay' : 'annexFloor', room: target.room, rack: target.data.rack, u: spot.u, id: held.id, point, distance: target.hit.distance, spot, fits: placeInPlan(plans[target.room], held.id, spot) !== null };
      }
      let entry = list[0];
      if (!entry) return null;
      if (entry.data.kind === 'rackBay') {
        // Le volume de la baie enveloppe son contenu : on vise l'équipement de CETTE baie qui est derrière.
        entry = list.find((other) => other.data.kind === 'equipment' && other.data.rack === entry.data.rack && other.room === entry.room);
        if (!entry) return null;
      }
      const { hit, data, room } = entry;
      if (data.kind === 'floor') return { kind: 'floor', point: toRoom(hit.point), distance: hit.distance }; // VR : se téléporter
      if (data.kind === 'annexFloor') return null;
      const point = local(entry);
      if (data.kind === 'reel') return { kind: 'reel', id: data.id, room, where: data.where, point, distance: hit.distance };
      if (data.kind === 'labFurniture') return { kind: 'labFurniture', furniture: data.furniture, room, point, distance: hit.distance };
      if (data.kind === 'equipment') return { kind: 'equipment', id: data.id, room, where: data.where, rack: data.rack, u: data.u, x: data.x, z: data.z, point, distance: hit.distance, box: hit.object };
      return null;
    },

    dispose() {
      if (disposed) return;
      disposed = true; cancelLater(); pending.clear(); queue = null;
      release();
      if (shadowRoots && shadowed) shadowRoots.delete(shadowed);
      for (const [id, made] of Object.entries(built)) { onRoomDisposed(id, made); made.dispose(); }
      corridor.dispose();
      scene.remove(group);
    },
  };
  return api;
}
