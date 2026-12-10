// Manipulation directe en VR : agir avec ses vraies mains (ou les manettes), pas seulement avec un rayon.
//
// Tout part de ce que WebXR donne des mains à chaque image (vrHands.mjs, état de chaque main : creux de la main, bout
// de l'index et son rayon — XRFrame.fillJointRadii —, orientation de l'articulation « wrist » ou de gripSpace, main
// fermée — articulations, ou poignée de la manette —, pincement — pouce contre index, ou gâchette) :
//
//   - SAISIR : fermer la main sur ce qu'elle touche (un modèle de l'étagère, un rouleau de câble, un équipement
//     installé, un meuble, un équipement de l'aile) le prend. Le rayon reste pour ce qui est loin.
//   - MONTER EN BAIE : l'équipement tenu, amené devant un emplacement libre, se cale sur l'axe des rails ; l'utilisateur
//     le POUSSE (ses mains avancent) jusqu'à la butée, qui se sent (vibration), puis il serre les vis.
//   - VISSER : la main près d'une vis, tourner le poignet dans le sens des aiguilles d'une montre la serre (rotation de
//     l'orientation de la main autour de l'axe de la vis : directMath.mjs, tighteningAbout) ; chaque quart de tour se
//     sent. La gâchette sur l'équipement les serre toutes (pour qui ne veut pas visser).
//   - BRANCHER : la fiche tenue, approchée d'une prise libre dans son axe, s'y aligne ; l'enfoncer (la main avance)
//     jusqu'au fond la branche, avec le clic du loquet (vibration).
//   - DÉBRANCHER : pincer une fiche branchée et tirer la main dans l'axe de la prise.

import * as THREE from 'three';
import { vibrate } from './features.mjs';
import { tighteningAbout, railGuide, plugGuide, pulledOut } from './directMath.mjs';
import { FURNITURE, toLocalPoint, depthOf } from '../render/labLayout.mjs';
import { parseEndpoint } from '../sim/scenario.mjs';

const TOUCH = 0.12; // portée de la main (m) : ce qu'elle touche, au-delà de son propre rayon
const SCREW_REACH = 0.05; // la main près d'une vis (m)
const PULL_REACH = 0.04; // pincer une fiche branchée : à moins de 4 cm

const arr = (q) => [q.x, q.y, q.z, q.w];

export function initDirectHands(app) {
  const { render } = app;
  const prev = { left: null, right: null };
  const touches = { left: null, right: null };
  let pulling = null; // { handedness, id, port, start: [x, y, z], out: [x, y, z] }
  let pushedFor = null; // l'objet déjà posé (une seule pose par objet tenu)
  let pluggedFor = null; // la fiche déjà branchée (un seul branchement par fiche)
  let guiding = false; // une pose ou un branchement guidé est en cours (le rayon ne clique pas)
  let plugGrip = null; // la fiche dans le repère de la main droite : { offset (Vector3), axis (Vector3) }
  let last = {}; // l'état des mains à la dernière image
  let armed = true; // une fiche peut être guidée (pas juste après un branchement, tant qu'elle reste près des prises)
  // Saisie directe récente, par main : l'évènement « squeeze » qui suit (poignée relâchée) ne doit pas la reposer.
  const grabbedAt = { left: -Infinity, right: -Infinity };

  const lab = () => render.lab;
  const build = () => app.labHud && app.labHud.build;
  const feel = (kind, handedness) => vibrate(app.xr && app.xr.session, kind, handedness);

  /**
   * Ce que touche la main : ce qui est dans l'axe des doigts, à portée du creux de la main. Le rayon part 30 cm en
   * arrière : une main déjà entrée dans le volume d'un objet (on le saisit) le touche quand même.
   */
  function touchOf(state) {
    const L = lab();
    if (!L || !L.aimAt) return null;
    const back = 0.3;
    const origin = state.palm.clone().addScaledVector(state.forward, -back);
    const target = L.aimAt(origin, state.forward.clone().normalize());
    return target && typeof target.distance === 'number' && target.distance <= back + TOUCH + state.radius ? target : null;
  }

  /** Fermer la main sur `target` : le prendre. Vrai si quelque chose a été pris. */
  function grab(target) {
    const B = build();
    const L = lab();
    if (!B || !L) return false;
    if (L.inEquipmentRoom) {
      if (L.equipmentRoom && ['equipment', 'reel', 'labFurniture'].includes(target.kind)) return !!L.equipmentRoom.take(target);
      return false;
    }
    B.setVRTarget(target);
    if (target.kind === 'catalog' || target.kind === 'cable') return !!B.click(target);
    if (['device', 'fixture', 'furniture'].includes(target.kind)) { B.grab({ ...target, port: null }); return !!B.held; }
    return false;
  }

  /** La prise câblée la plus proche du point `tip` (à moins de PULL_REACH), ou null. */
  function cabledPortNear(tip) {
    const L = lab();
    let best = null;
    for (const link of (app.sim.scenario && app.sim.scenario.links) || []) {
      for (const end of [link.a, link.b]) {
        const { device, iface } = parseEndpoint(end);
        const frame = L.portFrame(device, iface);
        if (!frame) continue;
        const d = frame.point.distanceTo(tip);
        if (d < PULL_REACH && (!best || d < best.d)) best = { d, id: device, port: iface, frame };
      }
    }
    return best;
  }

  /**
   * La prise LIBRE la plus proche de `point` (à moins de 10 cm), pour y guider une fiche : { id, port, frame } ou null.
   * `except` : l'équipement où est déjà branché le premier bout (on ne relie pas un équipement à lui-même).
   */
  function freePortNear(point, except = null) {
    const L = lab();
    const used = new Set(((app.sim.scenario && app.sim.scenario.links) || []).flatMap((l) => [l.a, l.b]));
    let best = null;
    for (const def of (app.sim.scenario && app.sim.scenario.devices) || []) {
      if (def.id === except) continue;
      const object = render.deviceObject && render.deviceObject(def.id);
      if (!object || !object.userData.ports) continue;
      if (object.getWorldPosition(new THREE.Vector3()).distanceTo(point) > 2) continue;
      for (const port of Object.keys(object.userData.ports)) {
        if (used.has(`${def.id}:${port}`)) continue;
        const frame = L.portFrame(def.id, port);
        const d = frame && frame.point.distanceTo(point);
        if (frame && d < 0.1 && (!best || d < best.d)) best = { d, id: def.id, port, frame };
      }
    }
    return best;
  }

  /** L'équipement tenu, devant un emplacement de baie : guidé sur les rails ; poussé en butée, il se pose. */
  function railStep(states, held) {
    const B = build();
    const L = lab();
    const H = L.hands;
    const palms = ['left', 'right'].map((h) => states[h] && states[h].palm).filter(Boolean);
    if (!palms.length) { H.guideHeld(null); return false; }
    // Là où les mains tiennent l'objet (entre les paumes) : c'est lui qu'on pousse, pas l'objet guidé.
    const hands = palms.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(palms.length);
    const inRoom = L.room.worldToLocal(hands.clone());
    const depth = depthOf(held.def);
    let best = null;
    for (const item of L.layout.furniture) {
      const spec = FURNITURE[item.kind];
      if (spec.kind !== 'rack') continue;
      const local = toLocalPoint(item, inRoom.toArray());
      const guide = railGuide(local, spec.size[1] / 2 - 0.06, depth);
      if (guide.guided && (!best || Math.abs(local[0]) < Math.abs(best.local[0]))) best = { item, local, guide };
    }
    if (!best) { H.guideHeld(null); return false; }
    // Le meuble visé (le rendu calcule l'emplacement et sa silhouette) ; l'équipement va sur la silhouette, reculée
    // de ce qui reste à pousser.
    const target = { kind: 'furniture', id: best.item.id, point: inRoom.toArray() };
    B.setVRTarget(target);
    const spot = B.spot;
    const place = L.ghostMatrix && L.ghostMatrix();
    if (!spot || !spot.ok || spot.furniture !== best.item.id || !place) { H.guideHeld(null); return false; }
    const turn = new THREE.Quaternion();
    place.decompose(new THREE.Vector3(), turn, new THREE.Vector3());
    const out = new THREE.Vector3(0, 0, 1).applyQuaternion(turn).setY(0).normalize();
    H.guideHeld(new THREE.Matrix4().makeTranslation(out.x * best.guide.d, 0, out.z * best.guide.d).multiply(place));
    if (best.guide.d <= 0.004 && pushedFor !== held) {
      pushedFor = held;
      feel('stop');
      H.guideHeld(null);
      B.placeDirect(target);
    }
    return true;
  }

  /** La fiche tenue, près d'une prise libre et dans son axe : guidée ; enfoncée au fond, elle se branche. */
  function plugStep(states, held) {
    const B = build();
    const L = lab();
    const H = L.hands;
    const hand = states.right || states.left;
    if (!hand) { H.guidePlug(null); return false; }
    // La fiche suit la main (son point de pincement) ; quand elle est guidée, on la reconstitue d'après la main.
    const free = H.plugPose();
    const inverse = hand.quat.clone().invert();
    if (free) plugGrip = { offset: free.origin.clone().sub(hand.tip).applyQuaternion(inverse), axis: free.axis.clone().applyQuaternion(inverse) };
    if (!plugGrip) return false;
    const origin = hand.tip.clone().add(plugGrip.offset.clone().applyQuaternion(hand.quat));
    const axis = plugGrip.axis.clone().applyQuaternion(hand.quat);
    const port = freePortNear(origin, held.first ? held.first.device : null);
    // Après un branchement, la fiche suivante doit d'abord s'éloigner des prises (on ne la branche pas par mégarde).
    if (!armed) { if (!port || port.d > 0.1) armed = true; H.guidePlug(null); return false; }
    const guide = port && plugGuide(origin.toArray(), axis.toArray(), port.frame.point.toArray(), port.frame.out.toArray());
    if (!guide || !guide.guided) { H.guidePlug(null); return false; }
    H.guidePlug(port.frame, guide.depth);
    const key = `${held.cable}|${held.first ? `${held.first.device}:${held.first.port}` : '-'}`;
    if (guide.depth <= 0.002 && pluggedFor !== key) {
      pluggedFor = key;
      armed = false;
      H.guidePlug(null);
      const target = { kind: 'device', id: port.id, port: port.port };
      B.setVRTarget(target);
      B.click(target); // le loquet s'enclenche : la vibration du clic part de labHands.mjs (plug, en VR)
      grabbedAt[hand.side < 0 ? 'left' : 'right'] = performance.now();
    }
    return true;
  }

  /** À chaque image (vrHands.mjs) : l'état des deux mains. */
  function onState(states, dt) {
    const L = lab();
    const B = build();
    if (!L || !B || !L.inVR || !L.hands) { touches.left = touches.right = null; prev.left = prev.right = null; guiding = false; return; }
    const H = L.hands;
    const held = B.held;
    for (const h of ['left', 'right']) touches[h] = states[h] && !held ? touchOf(states[h]) : null;
    for (const h of ['left', 'right']) {
      const state = states[h];
      const before = prev[h];
      if (!state || !before) continue;
      // Fermer la main sur ce qu'elle touche : le prendre.
      if (state.closed && !before.closed && !held && touches[h] && grab(touches[h])) { feel('snug', h); grabbedAt[h] = performance.now(); }
      // Pincer une fiche branchée : on va la tirer.
      if (state.pinch && !before.pinch && !held && !pulling) {
        const port = cabledPortNear(state.tip);
        if (port) pulling = { handedness: h, id: port.id, port: port.port, start: state.tip.toArray(), out: port.frame.out.toArray() };
      }
      // Visser : la main près d'une vis, le poignet tourne.
      if (H.screwing) {
        const near = H.screwNear(state.tip, SCREW_REACH);
        if (near) {
          const angle = tighteningAbout(arr(before.quat), arr(state.quat), near.out.toArray());
          if (angle > 0) H.turnScrew(near.index, angle);
        }
      }
    }
    // Tirer la fiche pincée hors de sa prise.
    if (pulling) {
      const state = states[pulling.handedness];
      if (!state || !state.pinch) pulling = null;
      else if (pulledOut(pulling.start, state.tip.toArray(), pulling.out)) {
        const target = { kind: 'device', id: pulling.id, port: pulling.port };
        B.setVRTarget(target);
        B.grab(target); // la fiche vient : le câble reste en main, l'autre bout branché
        feel('click', pulling.handedness);
        grabbedAt[pulling.handedness] = performance.now(); // la gâchette relâchée (« select ») ne vise pas au loin
        pulling = null;
      }
    }
    guiding = false;
    if (held && held.type === 'device' && !B.busy) guiding = railStep(states, held);
    else H.guideHeld(null);
    if (held && held.type === 'cable' && !B.busy) guiding = plugStep(states, held) || guiding;
    else H.guidePlug(null);
    if (!held) { pushedFor = null; plugGrip = null; }
    prev.left = states.left || null;
    prev.right = states.right || null;
    last = states;
    void dt;
  }

  const api = {
    onState,
    /** La main `handedness` touche quelque chose qu'elle peut prendre (le rayon s'efface devant elle). */
    touching(handedness) { return !!touches[handedness] || performance.now() - (grabbedAt[handedness] ?? -Infinity) < 1500; },
    /** L'état des mains à la dernière image (main fermée, pincement, position) : pour le panneau et les tests. */
    get states() { return last; },
    /** Une pose sur les rails ou un branchement guidé est en cours : la gâchette ne vise pas au loin. */
    get guiding() { return guiding; },
    dispose() { app.xr.direct = null; },
  };
  app.xr.direct = api;
  return api;
}
