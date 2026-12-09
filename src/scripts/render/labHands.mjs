// Les mains de Steve dans le laboratoire (vue à la première personne, à l'écran).
//
// Deux mains humaines au bout de deux bras : paume arrondie, quatre doigts de trois phalanges (de
// longueurs différentes, l'auriculaire plus court), pouce opposable, ongles, poignet, avant-bras et
// bras dans la manche de la blouse. Le coude se calcule à chaque image (gestures.mjs, solveArm) :
// une main tendue entraîne tout le bras.
//
// Les bras tiennent au CORPS, pas à l'écran : le corps suit Steve et son cap, et ne s'incline qu'à
// moitié quand il lève ou baisse la tête (en regardant à ses pieds, il voit ses mains et ce qu'il
// porte ; en levant les yeux, ils sortent du champ). Un objet porté reste horizontal.
// Pour prendre ou poser, le corps bouge aussi (posture) : Steve fait un pas vers l'objet, se penche,
// s'accroupit devant une étagère basse, puis se redresse. La caméra (ses yeux) suit ce mouvement :
// les mains arrivent VRAIMENT sur l'objet, au lieu de se refermer dans le vide.
// Elles suivent ce que fait Steve :
//   - au repos, détendues, elles se balancent un peu au rythme de la marche ;
//   - PRENDRE : les deux mains partent vers l'objet là où il est (étagère, meuble), s'ouvrent, se
//     posent sur ses flancs, se referment, puis le rapportent sans le lâcher (soulèvement, transport
//     en arc, stabilisation : gestures.mjs). Steve fait un pas, se penche ou s'accroupit (posture) ;
//   - un équipement porté est tenu PAR LES CÔTÉS : paumes contre ses flancs, doigts repliés dessous ;
//   - POSER : les mains l'accompagnent jusqu'à sa place (approche, alignement, descente lente),
//     s'ouvrent, puis reviennent ;
//   - en marchant, l'objet porté suit les mains avec un léger retard et s'incline à peine ;
//   - un meuble se pousse : paumes ouvertes vers l'avant (setPushing) ;
//   - un câble : le rouleau dans la main gauche, la fiche pincée entre le pouce et l'index de la
//     droite, pointe vers l'avant ; une fois le premier bout branché, sa fiche reste dans la prise
//     et le câble pend de là jusqu'au rouleau (setCable) ;
//   - BRANCHER (plug) : Steve s'approche de la prise (un pas, penché, accroupi), présente la fiche
//     dans l'axe, marque un temps d'arrêt, l'enfonce jusqu'au clic, tire un peu pour vérifier
//     qu'elle tient, la lâche ; DÉBRANCHER : il la pince, appuie sur le loquet et la retire
//     (gestures.mjs, planPlug et planUnplug). La main est placée pour que la fiche qu'elle pince
//     suive exactement le geste.
// En VR (les manettes servent de mains) et en survol, elles sont masquées.

import * as THREE from 'three';
import { planPick, planPlace, planPlug, planUnplug, samplePlan, solveArm, bodyBend, carryShare, insertShare, handShare } from './gestures.mjs';

const shared = new Map();
const once = (key, make) => { if (!shared.has(key)) shared.set(key, make()); return shared.get(key); };
const material = (key, color, extra = {}) => once(key, () => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...extra }));
const SKIN = () => material('m:skin', 0xc8906c, { roughness: 0.58 });
const NAIL = () => material('m:nail', 0xe9c9bb, { roughness: 0.3 });
const SLEEVE = () => material('m:labcoat', 0xc9d1da, { roughness: 0.92 });
const CUFF = () => material('m:labcoatCuff', 0xb9c2cc, { roughness: 0.9 });

/** Capsule couchée le long de -z, de longueur totale `length` (de z = 0 à z = -length). */
function segmentGeometry(radius, length) {
  return once(`g:seg:${radius}:${length}`, () => {
    const g = new THREE.CapsuleGeometry(radius, Math.max(0.001, length + 0.004 - 2 * radius), 6, 12);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, -length / 2 + 0.002);
    return g;
  });
}

// Doigts, du côté du pouce vers l'auriculaire : écart (m), longueurs des trois phalanges, rayon.
const FINGERS = [
  { x: 0.0255, lengths: [0.042, 0.026, 0.021], radius: 0.0096, base: -0.086 },
  { x: 0.0085, lengths: [0.046, 0.029, 0.022], radius: 0.0098, base: -0.09 },
  { x: -0.0085, lengths: [0.043, 0.027, 0.021], radius: 0.0093, base: -0.087 },
  { x: -0.0245, lengths: [0.034, 0.021, 0.018], radius: 0.0083, base: -0.08 },
];
/** Ongle : un ovale bombé, à moitié enfoncé dans le bout du doigt (pas une plaquette posée dessus). */
const nailGeometry = () => once('g:nailOval', () => new THREE.SphereGeometry(1, 14, 8));

/**
 * Une main humaine (repère : paume vers -y, doigts vers -z, poignet en z = 0). L'avant-bras et le
 * bras sont à part (buildArm). side : -1 main gauche, 1 main droite (le pouce est du côté -x pour la droite).
 */
function buildHand(side) {
  const hand = new THREE.Group();
  // Paume : capsule aplatie, plus large côté doigts.
  const palm = new THREE.Mesh(once('g:palm', () => {
    const g = new THREE.CapsuleGeometry(0.03, 0.034, 6, 14);
    g.rotateX(Math.PI / 2);
    g.scale(1.38, 0.5, 1.12);
    return g;
  }), SKIN());
  palm.position.set(0, 0, -0.048);
  hand.add(palm);
  // Poignet : un court cylindre de peau qui rejoint l'avant-bras (buildArm).
  const wrist = new THREE.Mesh(once('g:wristStub', () => new THREE.CylinderGeometry(0.024, 0.026, 0.05, 14).rotateX(Math.PI / 2)), SKIN());
  wrist.position.set(0, 0.002, 0.012);
  wrist.scale.set(1.15, 0.85, 1);
  hand.add(wrist);
  // Doigts : trois phalanges articulées, un ongle au bout.
  const fingers = FINGERS.map((spec) => {
    const joints = [];
    let parent = new THREE.Group();
    parent.position.set(-side * spec.x, 0.002, spec.base);
    hand.add(parent);
    spec.lengths.forEach((length, i) => {
      const joint = i === 0 ? parent : new THREE.Group();
      if (i > 0) { joint.position.z = -spec.lengths[i - 1]; parent.add(joint); }
      const radius = spec.radius * (1 - i * 0.08);
      joint.add(new THREE.Mesh(segmentGeometry(radius, length), SKIN()));
      if (i === 2) {
        const nail = new THREE.Mesh(nailGeometry(), NAIL());
        nail.scale.set(radius * 0.72, radius * 0.22, radius * 0.95);
        nail.position.set(0, radius * 0.8, -length + radius * 1.15);
        joint.add(nail);
      }
      joints.push(joint);
      parent = joint;
    });
    return joints;
  });
  // Pouce : métacarpe et deux phalanges, sur le côté, tourné vers les doigts.
  const thumbBase = new THREE.Group();
  thumbBase.position.set(-side * 0.036, -0.006, -0.03);
  thumbBase.rotation.set(-0.25, -side * 0.75, side * 0.45);
  hand.add(thumbBase);
  const thumb = [];
  let parent = thumbBase;
  [0.034, 0.03, 0.024].forEach((length, i) => {
    const joint = i === 0 ? thumbBase : new THREE.Group();
    if (i > 0) { joint.position.z = -[0.034, 0.03][i - 1]; parent.add(joint); }
    const radius = 0.0115 - i * 0.0008;
    joint.add(new THREE.Mesh(segmentGeometry(radius, length), SKIN()));
    if (i === 2) {
      const nail = new THREE.Mesh(nailGeometry(), NAIL());
      nail.scale.set(radius * 0.72, radius * 0.22, radius * 0.95);
      nail.position.set(0, radius * 0.8, -length + radius * 1.15);
      joint.add(nail);
    }
    thumb.push(joint);
    parent = joint;
  });
  hand.traverse((child) => { if (child.isMesh) { child.castShadow = false; child.renderOrder = 10; } });
  return { hand, fingers, thumb, side };
}

/**
 * Avant-bras (du poignet au coude : peau, revers, manche, coude arrondi) et bras (du coude à l'épaule,
 * dans la manche). Chacun est construit le long de +z depuis son origine ; createHands les oriente.
 */
function buildArm() {
  const fore = new THREE.Group();
  const skin = new THREE.Mesh(once('g:forearmSkin', () => new THREE.CylinderGeometry(0.023, 0.027, 0.09, 14).rotateX(Math.PI / 2).translate(0, 0, 0.045)), SKIN());
  skin.scale.set(1.15, 0.85, 1);
  const cuff = new THREE.Mesh(once('g:cuff', () => new THREE.TorusGeometry(0.037, 0.0055, 8, 20)), CUFF());
  cuff.position.z = 0.083;
  cuff.scale.set(1.08, 0.9, 1);
  // Manche : un peu ovale (comme un avant-bras), plus large vers le coude.
  const sleeve = new THREE.Mesh(once('g:foreSleeve', () => new THREE.CylinderGeometry(0.035, 0.041, FORE - 0.07, 16, 1).rotateX(Math.PI / 2).translate(0, 0, (FORE - 0.07) / 2 + 0.078)), SLEEVE());
  sleeve.scale.set(1.08, 0.92, 1);
  const elbow = new THREE.Mesh(once('g:elbow', () => new THREE.SphereGeometry(0.041, 16, 12)), SLEEVE());
  elbow.position.z = FORE;
  fore.add(skin, cuff, sleeve, elbow);
  // Bras (coude → épaule) : il remonte vers l'épaule, souvent hors du champ de vision.
  const upper = new THREE.Group();
  upper.add(new THREE.Mesh(once('g:upperSleeve', () => new THREE.CylinderGeometry(0.041, 0.047, UPPER, 16, 1).rotateX(Math.PI / 2).translate(0, 0, UPPER / 2)), SLEEVE()));
  for (const part of [fore, upper]) part.traverse((child) => { if (child.isMesh) { child.castShadow = false; child.renderOrder = 10; if (child.material === SLEEVE()) child.material.side = THREE.DoubleSide; } });
  return { fore, upper };
}

/** Plie les doigts : `curl` (0 ouvert … 1 fermé) par doigt, `thumb` (0 … 1). */
function bend(data, curls, thumbCurl, k) {
  data.fingers.forEach((joints, f) => {
    const curl = Array.isArray(curls) ? curls[f] : curls;
    joints.forEach((joint, i) => {
      const target = -curl * (i === 0 ? 1.05 : i === 1 ? 1.25 : 0.9);
      joint.rotation.x += (target - joint.rotation.x) * k;
    });
  });
  data.thumb.forEach((joint, i) => {
    if (i === 0) return;
    const target = -thumbCurl * (i === 1 ? 0.7 : 0.8);
    joint.rotation.x += (target - joint.rotation.x) * k;
  });
}

/** Poses fixes (repère du corps) : position, rotation, doigts, pouce. */
// Repère d'une main : doigts vers -z, avant-bras vers +z. Une rotation x positive relève les doigts
// et fait descendre l'avant-bras vers le bas de l'écran (le bras vient d'en bas, comme dans la réalité) ;
// y : la main gauche tournée vers le centre (négatif), la droite (positif) ; z : la paume vers l'intérieur.
const POSES = {
  // Au repos : main détendue dans le prolongement de l'avant-bras, doigts vers l'avant, dos de
  // la main vers le haut (on voit le dos et les ongles, pas la paume).
  idle: {
    left: { p: [-0.22, -0.27, -0.42], r: [0.2, -0.16, 0.26], curl: 0.3, thumb: 0.2 },
    right: { p: [0.22, -0.27, -0.42], r: [0.2, 0.16, -0.26], curl: 0.3, thumb: 0.2 },
  },
  push: {
    left: { p: [-0.2, -0.215, -0.44], r: [0.42, -0.26, 0.3], curl: 0.26, thumb: 0.2 },
    right: { p: [0.2, -0.215, -0.44], r: [0.42, 0.26, -0.3], curl: 0.26, thumb: 0.2 },
  },
  cable: {
    left: { p: [-0.2, -0.23, -0.42], r: [0.4, -0.3, 1.0], curl: 0.85, thumb: 0.6 },
    right: { p: [0.18, -0.2, -0.44], r: [0.45, 0.25, -0.55], curl: [0.55, 0.85, 0.95, 0.95], thumb: 0.55 },
  },
};

const ease = (t) => 1 - (1 - t) ** 3;
/** Mélange de deux réglages de doigts (un nombre pour tous, ou un par doigt). */
const curlOf = (c, i) => (Array.isArray(c) ? c[i] : c);
const mixCurl = (a, b, k) => (Array.isArray(a) || Array.isArray(b) ? [0, 1, 2, 3].map((i) => curlOf(a, i) + (curlOf(b, i) - curlOf(a, i)) * k) : a + (b - a) * k);
const inOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
/** { p, q, s } (Three.js) → { p, q } en tableaux, pour gestures.mjs. */
const plain = (pose) => ({ p: pose.p.toArray(), q: [pose.q.x, pose.q.y, pose.q.z, pose.q.w] });

// Bras (repère du corps, mètres, depuis les yeux) : épaules sous les yeux, un peu en arrière.
const SHOULDER = { [-1]: [-0.2, -0.4, 0.09], [1]: [0.2, -0.4, 0.09] };
const UPPER = 0.31; // épaule → coude
const FORE = 0.29; // coude → poignet
const WRIST = new THREE.Vector3(0, 0.002, 0.02); // point du poignet, dans le repère de la main
const MAX_LEAN = 0.16; // au bout des bras, les épaules avancent encore un peu
const GRIP = { curl: 0.72, thumb: 0.35 }; // doigts qui épousent le flanc, le bout replié dessous
// Le corps suit un tiers de l'inclinaison de la tête (on baisse les yeux plus que le buste).
const BODY_PITCH = 0.35;
// Posture pour prendre ou poser : où se tenir par rapport à l'objet (m).
const COMFORT = 0.64; // à l'horizontale, l'objet à 64 cm devant les yeux (au bout des bras)
const MAX_STEP = 0.6; // un pas au plus
const DROP = 0.7; // les yeux à 70 cm au-dessus de l'objet (penché, accroupi)
const MAX_CROUCH = 0.85; // accroupi : les yeux à 80 cm du sol au plus bas
// Plus grand qu'un équipement 19 pouces : on le porte à sa vraie taille. Au-delà (un poste de
// travail entier), il est un peu réduit pour rester entre les mains.
const MAX_HELD = 0.62;
const OPEN = { curl: 0.2, thumb: 0.1 }; // main ouverte qui approche, ou qui lâche
// Fiche pincée dans la main droite (repère de la main) : son manchon entre le bout de l'index (dessus)
// et le pouce (sur le côté), la pointe dépasse devant les doigts.
const PINCH = { p: new THREE.Vector3(-0.03, -0.034, -0.158), r: new THREE.Euler(0, 0, 0.6) }; // main tournée, pouce vers le haut
const PINCH_FINGERS = {
  hold: { curl: [0.5, 0.72, 0.85, 0.9], thumb: 0.55 }, // index replié sur la fiche, pouce contre elle
  press: { curl: [0.6, 0.75, 0.85, 0.9], thumb: 0.7 }, // l'index enfonce le loquet
  open: { curl: [0.15, 0.4, 0.55, 0.6], thumb: 0.08 }, // pouce et index s'écartent
};
// Pendant le branchement, la main gauche (le rouleau) descend et s'écarte : on voit la prise.
const COIL_ASIDE = new THREE.Vector3(-0.07, -0.13, 0.08);
const PLUG_COMFORT = 0.5; // pour brancher, Steve se tient plus près (un seul bras, geste précis)
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const RIGHT = new THREE.Vector3(1, 0, 0);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * @param {THREE.Camera} camera
 * @param {THREE.Scene} scene
 */
export function createHands(camera, scene) {
  // Le corps de Steve : aux yeux, tourné comme lui, à moitié incliné comme sa tête (placeBody).
  const body = new THREE.Group();
  body.name = 'corps';
  body.visible = false;
  scene.add(body);
  const rig = new THREE.Group(); // les bras (décalé quand les épaules avancent : lean)
  rig.name = 'mains';
  body.add(rig);
  const left = buildHand(-1);
  const right = buildHand(1);
  for (const data of [left, right]) {
    data.arm = buildArm();
    data.shoulder = new THREE.Vector3(...SHOULDER[data.side]);
    rig.add(data.hand, data.arm.fore, data.arm.upper);
  }
  const heldSlot = new THREE.Group(); // ce que Steve porte, devant lui, toujours horizontal
  const HELD_AT = new THREE.Vector3(0, -0.25, -0.55);
  heldSlot.position.copy(HELD_AT);
  body.add(heldSlot);
  // Posture (lab.mjs l'ajoute à la caméra) : décalage des yeux (monde) et inclinaison de la tête
  // en plus du regard, pour garder l'objet au même endroit de l'écran pendant qu'on s'en approche.
  const posture = { offset: new THREE.Vector3(), pitch: 0 };
  // { offset: Vector3, pitch, push: Vector3 } : la posture complète du geste en cours ; `push` :
  // le pas qui accompagne l'insertion (on pousse un équipement dans une baie en avançant avec lui).
  let stance = null;
  let bendNow = 0; // 0 debout … 1 dans la posture du geste
  let insertNow = 0; // 0 … 1 : part de l'insertion faite
  const eye = new THREE.Vector3();
  const headQuat = new THREE.Quaternion();
  const headEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const bodyInverse = new THREE.Matrix4();
  let bodyPitch = 0;
  // held : { object, size (Vector3, à l'image), y, anim: { plan, elapsed, from, to (échelles), rest } | null, settle }
  let held = null;
  let lag = 0; // retard de l'objet porté sur les mains, en marchant
  const lean = new THREE.Vector3(); // au bout des bras, les épaules avancent vers ce qu'il saisit (repère du corps)
  // Câble : rouleau dans la paume gauche, fiche pincée dans la droite.
  // Câble en main : un rouleau de plusieurs spires accroché à la main gauche (tourné vers Steve), la
  // fiche pincée dans la main droite, et entre les deux le câble lui-même, continu : un bout de câble
  // sort du rouleau et va jusqu'à la fiche. Une fois le premier bout branché, le câble part de la
  // prise et revient au rouleau (on le déroule en marchant), et l'autre bout est la fiche en main.
  const coil = new THREE.Group();
  const coilGeometry = once('g:coilTurn', () => new THREE.TorusGeometry(0.058, 0.0075, 8, 32));
  const turns = [0, 1, 2, 3].map((i) => {
    const turn = new THREE.Mesh(coilGeometry, material('m:coilDefault', 0x4a8af4));
    turn.position.set(i * 0.004 - 0.006, -i * 0.006, i * 0.007);
    turn.rotation.z = i * 0.5;
    turn.renderOrder = 10;
    coil.add(turn);
    return turn;
  });
  coil.position.set(0.0, -0.075, -0.05); // pendu sous la paume, retenu par les doigts
  coil.visible = false;
  left.hand.add(coil);
  const plug = new THREE.Group();
  const pinchMatrix = new THREE.Matrix4().compose(PINCH.p, new THREE.Quaternion().setFromEuler(PINCH.r), new THREE.Vector3(1, 1, 1));
  const pinchInverse = pinchMatrix.clone().invert();
  /** La fiche revient entre les doigts de la main droite. */
  function pinchPlug() {
    right.hand.add(plug);
    plug.position.copy(PINCH.p);
    plug.rotation.copy(PINCH.r);
  }
  pinchPlug();
  plug.visible = false;
  let anchor = null; // fiche du premier bout, restée dans sa prise (monde)
  // Fiches lâchées dans leur prise, gardées le temps que la salle dessine le câble : { object, ms }
  const lingering = [];
  let cableColor = null;
  let hanging = null; // câble branché par un bout : { mesh, from: Vector3 (monde) } — de la fiche branchée au rouleau
  let lead = null; // du rouleau à la fiche en main droite
  const plugTail = new THREE.Vector3();
  const coilOut = new THREE.Vector3();
  const coilIn = new THREE.Vector3();
  const faceCamera = new THREE.Quaternion();
  const handQuat = new THREE.Quaternion();
  /** Tube souple entre deux points (monde), qui pend un peu entre eux. */
  function drape(mesh, from, to, sag) {
    const mid = from.clone().lerp(to, 0.5);
    mid.y -= Math.min(0.5, from.distanceTo(to) * sag);
    const curve = new THREE.CatmullRomCurve3([from.clone(), from.clone().lerp(mid, 0.55), mid, to.clone().lerp(mid, 0.45), to.clone()]);
    const old = mesh.geometry;
    mesh.geometry = new THREE.TubeGeometry(curve, 28, 0.0075, 7, false);
    old.dispose();
  }

  let pose = 'idle';
  let reach = 0; // 0 … 1 : main droite tendue (gestes sans objet : câble, meuble)
  let bob = 0;
  let enabled = false;
  const dropping = []; // objets en route vers leur place : { object, plan, elapsed, from, to (échelles), cue, resolve }
  let returning = null; // mains qui reviennent après avoir lâché : { targets: { côté: cible }, t }
  // Brancher ou débrancher : { plan, elapsed, unplug, at (instant du geste), weight, resolve }
  let plugging = null;

  /** Place le corps aux yeux de Steve : même cap, la moitié de l'inclinaison de la tête. */
  function placeBody() {
    camera.updateMatrixWorld(true);
    camera.matrixWorld.decompose(eye, headQuat, new THREE.Vector3());
    headEuler.setFromQuaternion(headQuat, 'YXZ');
    bodyPitch = clamp(headEuler.x * BODY_PITCH, -0.6, 0.18);
    body.position.copy(eye);
    body.rotation.set(bodyPitch, headEuler.y, 0, 'YXZ');
    heldSlot.rotation.set(-bodyPitch, 0, 0); // l'objet porté reste horizontal
    body.updateMatrixWorld(true);
    bodyInverse.copy(body.matrixWorld).invert();
  }

  /**
   * Posture pour atteindre le point `at` (monde) : un pas vers lui s'il est loin, penché ou
   * accroupi s'il est bas. `pitch` garde le point au même endroit de l'écran (on le regarde).
   */
  function stanceFor(at, push = null, comfort = COMFORT) {
    const base = eye.clone().sub(posture.offset); // les yeux, Steve debout
    const dx = at.x - base.x; const dz = at.z - base.z;
    const flat = Math.hypot(dx, dz) || 1e-6;
    // Un pas en avant s'il est loin, un petit pas en arrière s'il est trop près.
    const step = clamp(flat - comfort, -0.25, MAX_STEP);
    const crouch = clamp(base.y - at.y - DROP, 0, MAX_CROUCH);
    const before = Math.atan2(at.y - base.y, flat);
    const after = Math.atan2(at.y - (base.y - crouch), flat - step);
    return { offset: new THREE.Vector3((dx / flat) * step, -crouch, (dz / flat) * step), pitch: after - before, push: push ? push.clone().setY(0) : new THREE.Vector3() };
  }

  /** Avance la posture : `bend` (0 … 1) donné par le geste en cours, sinon Steve se redresse. */
  function updatePosture(dt, bend, insert) {
    if (bend === null) bendNow = Math.max(0, bendNow - dt / 520);
    else { bendNow = bend; insertNow = insert; }
    if (!stance || bendNow <= 0) { if (bend === null && bendNow <= 0) { stance = null; insertNow = 0; } posture.offset.set(0, 0, 0); posture.pitch = 0; return; }
    const k = Math.min(1, dt / 50);
    const w = bend === null ? inOut(bendNow) : bendNow;
    posture.offset.lerp(stance.offset.clone().addScaledVector(stance.push, insertNow).multiplyScalar(w), k);
    posture.pitch += (stance.pitch * w - posture.pitch) * k;
  }

  const decompose = (matrix) => {
    const p = new THREE.Vector3(); const q = new THREE.Quaternion(); const s = new THREE.Vector3();
    matrix.decompose(p, q, s);
    return { p, q, s };
  };

  /** Boîte d'un objet dans son propre repère (unités du modèle) : où le saisir. */
  function measureGrip(object) {
    object.updateMatrixWorld(true);
    // Boîtes dans le repère de l'objet : l'ensemble, et ses pièces pleines (un poste de travail,
    // c'est un écran, une tour et un clavier : chaque main prend une vraie pièce, pas le vide).
    const toLocal = object.matrixWorld.clone().invert();
    const whole = new THREE.Box3();
    const parts = [];
    object.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
      const box = child.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toLocal, child.matrixWorld));
      whole.union(box);
      parts.push(box);
    });
    const volume = (b) => { const v = b.getSize(new THREE.Vector3()); return v.x * v.y * v.z; };
    const biggest = Math.max(0, ...parts.map(volume));
    const plain = (b) => ({ center: b.getCenter(new THREE.Vector3()), size: b.getSize(new THREE.Vector3()) });
    object.userData.grip = { ...plain(whole), parts: parts.filter((b) => volume(b) >= biggest * 0.12).map(plain) };
  }

  /**
   * Où poser la main `side` (-1 gauche, 1 droite) pour tenir `object` par le côté que Steve voit à
   * sa gauche ou à sa droite : position et orientation dans le repère du corps. La paume est
   * contre le flanc, un peu sous le milieu, les doigts vers l'avant et repliés dessous.
   */
  function gripTarget(object, side) {
    const g = object.userData.grip;
    const m = new THREE.Matrix4().multiplyMatrices(bodyInverse, object.matrixWorld);
    const { p: origin, q: turn, s } = decompose(m);
    const k = s.x;
    const axis = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(turn);
    const ax = axis(1, 0, 0); const ay = axis(0, 1, 0); const az = axis(0, 0, 1);
    // On saisit par les flancs gauche et droit tels que Steve les voit : l'axe le plus en travers.
    const across = Math.abs(ax.dot(RIGHT)) >= Math.abs(az.dot(RIGHT));
    const sign = side * Math.sign((across ? ax : az).dot(RIGHT) || 1);
    const outward = (across ? ax : az).clone().multiplyScalar(sign);
    // La pièce qui dépasse le plus de ce côté (l'objet entier s'il est d'un seul bloc).
    const key = across ? 'x' : 'z';
    const reachOf = (part) => sign * part.center[key] + part.size[key] / 2;
    const piece = (g.parts && g.parts.length ? g.parts : [g]).reduce((best, part) => (reachOf(part) > reachOf(best) ? part : best));
    const center = piece.center.clone().multiplyScalar(k).applyQuaternion(turn).add(origin);
    const half = piece.size.clone().multiplyScalar(k / 2);
    const width = across ? half.x : half.z;
    const forward = (across ? az : ax).clone();
    if (forward.dot(center) < 0) forward.negate(); // vers le fond, loin de Steve
    const depth = across ? half.z : half.x;
    // Comme on prend un carton ou un appareil par les côtés : la paume à plat contre le flanc, les
    // doigts vers l'avant et vers le bas, leur bout replié sous l'arête du dessous. Un objet plat
    // (1U) se tient presque par en dessous ; un objet haut, plus bas que son milieu.
    const fingers = forward.clone().multiplyScalar(0.62).addScaledVector(ay, -0.78).normalize();
    const knuckle = center.clone()
      .addScaledVector(outward, width + 0.016)
      .addScaledVector(ay, -Math.min(half.y - 0.01, 0.07))
      .addScaledVector(forward, -depth * 0.2);
    const p = knuckle.addScaledVector(fingers, -0.088);
    // Repère de la main : dos (+y) vers l'extérieur, doigts (-z) vers l'avant et le bas.
    const zAxis = fingers.clone().negate();
    const xAxis = new THREE.Vector3().crossVectors(outward, zAxis).normalize();
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, outward, zAxis));
    return { p, q };
  }

  /** Pose de base (repère du corps), sans objet : repos, poussée, câble. */
  function baseTargets(moving, dt) {
    const p = POSES[pose] || POSES.idle;
    bob += moving ? dt * 0.009 : dt * 0.0015;
    const sway = Math.sin(bob) * (moving ? 0.011 : 0.003);
    const lift = Math.abs(Math.cos(bob)) * (moving ? 0.009 : 0.002);
    const out = {};
    for (const data of [left, right]) {
      const target = p[data.side < 0 ? 'left' : 'right'];
      const extra = data.side > 0 ? reach : 0;
      out[data.side] = {
        p: new THREE.Vector3(target.p[0] + sway * data.side, target.p[1] + lift + extra * 0.05, target.p[2] - extra * 0.15),
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler(...target.r)),
        curl: target.curl,
        thumb: target.thumb,
      };
    }
    // L'objet porté suit les mains (balancement de la marche), avec un peu de retard : il a du poids.
    lag += (sway - lag) * Math.min(1, dt / 150);
    heldSlot.position.set(HELD_AT.x + lag, (held ? held.y : HELD_AT.y) + lift, HELD_AT.z);
    heldSlot.rotation.z = Math.max(-0.04, Math.min(0.04, (lag - sway) * 3));
    reach = Math.max(0, reach - dt / 260);
    return out;
  }

  /** Ce que les mains tiennent ou vont chercher, et à quel point (0 : pose de base, 1 : sur l'objet). */
  function gripSource() {
    if (dropping.length) {
      const drop = dropping[dropping.length - 1];
      return { object: drop.object, weight: 1, fingers: drop.cue === 'release' ? OPEN : GRIP };
    }
    if (held && held.object.userData.grip) {
      const anim = held.anim;
      if (anim && anim.cue === 'reach') return { object: held.object, weight: inOut(anim.step), fingers: OPEN };
      return { object: held.object, weight: 1, fingers: GRIP };
    }
    return null;
  }

  function applyPose(dt, moving) {
    const targets = baseTargets(moving, dt);
    const source = plugging ? null : gripSource();
    if (plugging && plugging.at) {
      // La main droite suit la fiche : là où le geste met la fiche, la main est placée pour la pincer.
      const at = plugging.at;
      const world = new THREE.Matrix4().compose(new THREE.Vector3(...at.p), new THREE.Quaternion(...at.q), new THREE.Vector3(1, 1, 1));
      const hand = decompose(new THREE.Matrix4().multiplyMatrices(bodyInverse, world).multiply(pinchInverse));
      const t = targets[1];
      const w = plugging.weight;
      const fingers = PINCH_FINGERS[{ release: 'open', press: 'press' }[at.cue] || (plugging.unplug && at.cue === 'reach' ? 'open' : 'hold')];
      t.p.lerp(hand.p, w);
      t.q.slerp(hand.q, w);
      t.curl = mixCurl(t.curl, fingers.curl, w);
      t.thumb = t.thumb + (fingers.thumb - t.thumb) * w;
      t.locked = w > 0.98;
      targets[-1].p.addScaledVector(COIL_ASIDE, w);
      // Après avoir lâché la fiche, la main recule de la prise vers Steve (sauf en débranchant : elle revient déjà).
      returning = plugging.unplug ? null : { targets: { 1: { ...t, p: t.p.clone(), q: t.q.clone() } }, t: 0, pull: new THREE.Vector3(0.03, -0.05, 0.12) };
    } else if (source) {
      source.object.updateMatrixWorld(true);
      for (const side of [-1, 1]) {
        const g = gripTarget(source.object, side);
        const t = targets[side];
        t.p.lerp(g.p, source.weight);
        t.q.slerp(g.q, source.weight);
        t.curl = t.curl + (source.fingers.curl - t.curl) * source.weight;
        t.thumb = t.thumb + (source.fingers.thumb - t.thumb) * source.weight;
        t.locked = source.weight > 0.98;
      }
      returning = { targets: { [-1]: { ...targets[-1], p: targets[-1].p.clone(), q: targets[-1].q.clone() }, [1]: { ...targets[1], p: targets[1].p.clone(), q: targets[1].q.clone() } }, t: 0 };
    } else if (returning) {
      // Les mains viennent de lâcher : elles s'écartent de l'objet (vers l'extérieur, vers Steve)
      // et les bras retombent, sous le champ de vision ; puis les mains remontent, détendues.
      returning.t = Math.min(1, returning.t + dt / 750);
      const away = inOut(Math.min(1, returning.t / 0.45));
      const back = inOut(Math.max(0, (returning.t - 0.4) / 0.6));
      for (const side of Object.keys(returning.targets).map(Number)) {
        const from = returning.targets[side];
        const t = targets[side];
        const pulled = from.p.clone().add((returning.pull ? returning.pull.clone() : new THREE.Vector3(side * 0.06, -0.2, 0.1)).multiplyScalar(away));
        t.p.copy(pulled.lerp(t.p, back));
        t.q.copy(from.q.clone().slerp(t.q, back));
        t.curl = mixCurl(from.curl, t.curl, back);
        t.thumb = from.thumb + (t.thumb - from.thumb) * back;
      }
      if (returning.t >= 1) returning = null;
    }

    // Encore un peu loin pour les bras : les épaules avancent (au plus MAX_LEAN).
    let short = 0;
    const toward = new THREE.Vector3();
    for (const data of [left, right]) {
      const t = targets[data.side];
      const wrist = WRIST.clone().applyQuaternion(t.q).add(t.p);
      const gap = wrist.distanceTo(data.shoulder) - (UPPER + FORE) * 0.97;
      if (gap > short) short = gap;
      toward.add(wrist.sub(data.shoulder));
    }
    const wantLean = short > 0 ? toward.normalize().multiplyScalar(Math.min(MAX_LEAN, short)) : new THREE.Vector3();
    lean.lerp(wantLean, Math.min(1, dt / 120));
    rig.position.copy(lean);

    for (const data of [left, right]) {
      const t = targets[data.side];
      const goal = t.p.clone().sub(lean); // repère des mains (rig) = corps − épaules avancées
      const k = t.locked ? Math.min(1, dt / 22) : Math.min(1, dt / 85);
      data.hand.position.lerp(goal, k);
      data.hand.quaternion.slerp(t.q, k);
      bend(data, t.curl, t.thumb, Math.min(1, dt / 70));
      // Le bras suit la main : coude calculé, avant-bras du poignet au coude, bras du coude à l'épaule.
      const wrist = WRIST.clone().applyQuaternion(data.hand.quaternion).add(data.hand.position);
      // Coude vers le bas et l'extérieur : l'avant-bras arrive du coin bas de l'écran, comme vu de ses propres yeux.
      const arm = solveArm(data.shoulder.toArray(), wrist.toArray(), UPPER, FORE, [data.side * 1.0, -0.8, 0.2]);
      const reached = new THREE.Vector3(...arm.wrist);
      if (arm.short > 0) data.hand.position.add(reached.clone().sub(wrist)); // la main reste au bout du bras
      const elbow = new THREE.Vector3(...arm.elbow);
      data.arm.fore.position.copy(reached);
      data.arm.fore.quaternion.setFromUnitVectors(Z_AXIS, elbow.clone().sub(reached).normalize());
      data.arm.upper.position.copy(elbow);
      data.arm.upper.quaternion.setFromUnitVectors(Z_AXIS, data.shoulder.clone().sub(elbow).normalize());
    }
  }

  /** Applique un instant d'un geste à un objet (position, orientation, échelle de `from` à `to`). */
  function applyGesture(object, anim) {
    const at = samplePlan(anim.plan, anim.elapsed);
    object.position.fromArray(at.p);
    object.quaternion.fromArray(at.q);
    object.scale.lerpVectors(anim.from, anim.to, ease(Math.min(1, anim.elapsed / anim.plan.duration)));
    anim.cue = at.cue;
    anim.step = at.step;
    return at;
  }

  function animateHeld(dt) {
    if (!held) return;
    const anim = held.anim;
    if (anim) {
      anim.elapsed += dt;
      const at = applyGesture(held.object, anim);
      // Les mains ont bougé avec Steve depuis le début du geste (il s'est penché puis redressé, a
      // tourné la tête) : l'objet rejoint les mains là où elles sont maintenant.
      const share = carryShare(anim.plan, anim.elapsed);
      if (share > 0) {
        const now = decompose(new THREE.Matrix4().multiplyMatrices(heldSlot.matrixWorld, new THREE.Matrix4().compose(held.rest.p, held.rest.q, held.rest.s)));
        held.object.position.addScaledVector(now.p.sub(anim.planned.p), share);
        const turn = now.q.multiply(anim.planned.q.clone().invert());
        held.object.quaternion.premultiply(new THREE.Quaternion().slerp(turn, share));
      }
      if (at.done) {
        // Arrivé dans les mains : il passe dans le repère de Steve et finit de se caler.
        heldSlot.attach(held.object);
        held.anim = null;
        held.settle = { from: decompose(held.object.matrix), t: 0 };
      }
      return;
    }
    if (held.settle) {
      const { settle } = held;
      settle.t = Math.min(1, settle.t + dt / 180);
      const k = inOut(settle.t);
      const rest = held.rest;
      held.object.position.lerpVectors(settle.from.p, rest.p, k);
      held.object.quaternion.slerpQuaternions(settle.from.q, rest.q, k);
      held.object.scale.lerpVectors(settle.from.s, rest.s, k);
      if (settle.t >= 1) held.settle = null;
    }
  }

  function animateDrops(dt) {
    for (let i = dropping.length - 1; i >= 0; i -= 1) {
      const drop = dropping[i];
      drop.elapsed += dt;
      applyGesture(drop.object, drop);
      if (drop.elapsed >= drop.plan.duration) {
        drop.object.removeFromParent();
        dropping.splice(i, 1);
        drop.resolve();
      }
    }
  }

  /** Avance le geste de branchement : la fiche quitte les doigts au relâchement, les rejoint à la saisie. */
  function animatePlug(dt) {
    if (plug.parent === right.hand && !(plugging && plugging.unplug && plugging.at && plugging.at.cue === 'reach')) {
      // Fiche reprise entre les doigts (débrancher) : elle s'y cale.
      const k = Math.min(1, dt / 90);
      plug.position.lerp(PINCH.p, k);
      plug.quaternion.slerp(new THREE.Quaternion().setFromEuler(PINCH.r), k);
    }
    if (!plugging) return;
    plugging.elapsed += dt;
    const at = samplePlan(plugging.plan, plugging.elapsed);
    plugging.at = at;
    plugging.weight = handShare(plugging.plan, plugging.elapsed);
    if (plugging.unplug && at.cue !== 'reach' && plug.parent !== right.hand) {
      right.hand.attach(plug); // pincée : elle suit maintenant la main
    }
    if (plug.parent !== right.hand) {
      // Dans la prise (avant d'être saisie, ou une fois lâchée) : elle est exactement où dit le geste.
      plug.position.fromArray(at.p);
      plug.quaternion.fromArray(at.q);
    } else if (!plugging.unplug && at.cue === 'release') {
      scene.attach(plug); // lâchée : elle reste dans la prise, la main s'en va
      plug.position.fromArray(at.p);
      plug.quaternion.fromArray(at.q);
    }
    if (at.done) endPlug();
  }
  /** Fin du geste (ou interrompu) : la promesse de plug() est tenue. */
  function endPlug() {
    if (!plugging) return;
    const { resolve } = plugging;
    plugging = null;
    resolve();
  }
  /** Orientation d'une fiche branchée dans une prise qui sort selon `out` (pointe vers la prise, loquet en haut). */
  function plugQuat(out) {
    const z = out.clone().normalize();
    let x = new THREE.Vector3(0, 1, 0).cross(z);
    if (x.lengthSq() < 1e-6) x = new THREE.Vector3(1, 0, 0);
    x.normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z));
  }

  /** Le geste en cours dit où en est le corps (0 … 1), ou null s'il n'y en a pas. */
  function gestureBend() {
    if (plugging) return [bodyBend(plugging.plan, plugging.elapsed), 0];
    if (dropping.length) { const drop = dropping[dropping.length - 1]; return [bodyBend(drop.plan, drop.elapsed), insertShare(drop.plan, drop.elapsed)]; }
    if (held && held.anim) return [bodyBend(held.anim.plan, held.anim.elapsed), 0];
    return [null, 0];
  }

  return {
    /**
     * À chaque image (lab.mjs), APRÈS avoir placé la caméra : `moving` quand Steve marche.
     * La posture calculée ici (pas, penché, accroupi) s'applique à la caméra de l'image suivante.
     */
    update(dt, { moving = false } = {}) {
      placeBody();
      for (let i = lingering.length - 1; i >= 0; i -= 1) {
        lingering[i].ms -= dt;
        if (lingering[i].ms <= 0) { lingering[i].object.removeFromParent(); lingering.splice(i, 1); }
      }
      animateDrops(dt);
      body.visible = enabled;
      if (!enabled) {
        stance = null;
        bendNow = 0;
        insertNow = 0;
        posture.offset.set(0, 0, 0);
        posture.pitch = 0;
        // Mains masquées (VR, survol) : une prise en cours se termine tout de suite, l'objet passe dans
        // le repère de Steve (sinon il resterait affiché à sa place d'origine).
        if (held && (held.anim || held.settle)) {
          if (held.object.parent !== heldSlot) heldSlot.add(held.object);
          held.object.position.copy(held.rest.p);
          held.object.quaternion.copy(held.rest.q);
          held.object.scale.copy(held.rest.s);
          held.anim = null;
          held.settle = null;
        }
        returning = null;
        if (plugging) { pinchPlug(); endPlug(); } // VR, survol : le branchement se fait sans geste
        if (hanging) hanging.mesh.visible = false;
        if (lead) lead.visible = false;
        if (anchor) anchor.visible = false;
        return;
      }
      animateHeld(dt);
      animatePlug(dt);
      updatePosture(dt, ...gestureBend());
      applyPose(dt, moving);
      if (cableColor) {
        // Le rouleau reste tourné vers Steve (on voit ses spires, pas leur tranche).
        rig.updateMatrixWorld(true);
        camera.getWorldQuaternion(faceCamera);
        left.hand.getWorldQuaternion(handQuat);
        coil.quaternion.copy(handQuat.invert().multiply(faceCamera)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.35, 0.25, 0)));
        coil.updateMatrixWorld(true);
        // Le câble sort du bas du rouleau vers la fiche ; celui qui vient de la prise y entre par le haut.
        coil.localToWorld(coilOut.set(0.05, -0.04, 0.012));
        coil.localToWorld(coilIn.set(-0.05, -0.035, 0.012));
        plug.localToWorld(plugTail.set(0, 0, 0.055)); // le manchon de la fiche, côté câble
        if (lead) { lead.visible = true; drape(lead, coilOut, plugTail, 0.35); }
        if (hanging) { hanging.mesh.visible = true; drape(hanging.mesh, hanging.from, coilIn, 0.25); }
        if (anchor) anchor.visible = true;
      }
    },
    /**
     * Posture du corps pendant un geste : `offset` (Vector3, monde) à ajouter à la position des
     * yeux, `pitch` (radians) à ajouter au regard. Nuls quand Steve est debout.
     */
    posture,
    /** Mains visibles (vue à la première personne) ou non (survol, VR). */
    setEnabled(on) { enabled = !!on; },
    get enabled() { return enabled; },
    /** La main droite se tend (gestes sans objet à saisir : câble, meuble). */
    reach() { reach = 1; },
    /**
     * Objet porté à deux mains (déjà à sa taille dans la salle), ou null. Il garde sa vraie taille
     * (réduit seulement au-delà de MAX_HELD de large) et se tient centré devant Steve, un peu bas, horizontal.
     * `from` (Matrix4, monde) : là où il était (étagère, meuble). Les mains vont alors le chercher
     * là, le saisissent par ses flancs et le rapportent (gestures.mjs, planPick).
     */
    setHeld(object, { from = null } = {}) {
      if (held && held.object.parent === scene) held.object.removeFromParent(); // prise interrompue
      while (heldSlot.children.length) heldSlot.remove(heldSlot.children[0]);
      held = null;
      if (!object) { if (pose === 'hold') pose = 'idle'; return; }
      placeBody();
      measureGrip(object);
      let box = new THREE.Box3().setFromObject(object);
      const size = box.getSize(new THREE.Vector3());
      const realSize = size.toArray(); // taille réelle (m) : indice du poids pour le geste
      object.scale.multiplyScalar(Math.min(1, MAX_HELD / Math.max(size.x, size.z, 0.01)));
      object.updateMatrixWorld(true);
      box = new THREE.Box3().setFromObject(object);
      object.position.sub(box.getCenter(new THREE.Vector3()));
      const fitted = box.getSize(new THREE.Vector3());
      const rest = { p: object.position.clone(), q: object.quaternion.clone(), s: object.scale.clone() };
      // Un objet haut (la tour d'un PC) est tenu un peu plus haut : les mains restent à l'écran.
      held = { object, size: fitted, y: HELD_AT.y + fitted.y * 0.25, anim: null, settle: null, rest };
      heldSlot.position.y = held.y;
      pose = 'hold';
      coil.visible = false;
      plug.visible = false;
      if (!from) { heldSlot.add(object); return; }
      // Les mains vont le chercher : il reste à sa place (repère du monde) jusqu'à ce qu'elles le tiennent.
      heldSlot.updateMatrixWorld(true);
      const to = decompose(new THREE.Matrix4().multiplyMatrices(heldSlot.matrixWorld, new THREE.Matrix4().compose(rest.p, rest.q, rest.s)));
      const start = decompose(from);
      scene.add(object);
      object.position.copy(start.p);
      object.quaternion.copy(start.q);
      object.scale.copy(start.s);
      object.updateMatrixWorld(true);
      // Steve fait un pas, se penche ou s'accroupit vers l'objet (là où les mains le saisiront).
      const grip = object.userData.grip.center.clone().multiplyScalar(start.s.x).applyQuaternion(start.q).add(start.p);
      stance = stanceFor(grip);
      const hand = right.hand.getWorldPosition(new THREE.Vector3());
      const distance = Math.max(0.2, hand.distanceTo(grip) - stance.offset.length());
      held.anim = { plan: planPick({ from: plain(start), to: plain(to), size: realSize, reach: distance }), planned: to, elapsed: 0, from: start.s, to: to.s, cue: 'reach', step: 0 };
    },
    /**
     * Pose l'objet porté : les mains l'accompagnent jusqu'à `to` (Matrix4, monde : sa place) par un
     * geste en plusieurs étapes (gestures.mjs, planPlace), l'y lâchent puis reviennent. `approach` :
     * décalage (monde, m) du point d'où il arrive à sa place, par défaut au-dessus. Retourne une
     * promesse résolue à l'arrivée (l'objet est alors retiré).
     */
    dropTo(to, { approach = null } = {}) {
      if (!held) return Promise.resolve();
      const { object } = held;
      held = null;
      pose = 'idle';
      object.updateMatrixWorld(true);
      scene.attach(object); // garde sa place à l'écran en quittant les mains
      const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3()).toArray();
      const from = decompose(object.matrix);
      const target = decompose(to);
      const gesture = planPlace({ from: plain(from), to: plain(target), size, approach });
      // Steve s'approche de là où l'objet arrive (le point d'approche : devant la baie, au-dessus
      // de la table), se penche ou s'accroupit, et se redresse quand ses mains ont lâché.
      placeBody();
      const arrive = target.p.clone();
      const inward = approach ? new THREE.Vector3(...approach) : null;
      if (inward) arrive.add(inward);
      stance = stanceFor(arrive, inward && inward.negate());
      return new Promise((resolve) => {
        dropping.push({ object, plan: gesture, elapsed: 0, from: from.s, to: target.s, cue: 'reach', step: 0, resolve });
      });
    },
    /** L'objet porté, ou null. */
    get heldObject() { return held ? held.object : null; },
    /** Steve pousse un meuble (aperçu au sol devant lui). */
    setPushing(on) {
      if (on) pose = 'push';
      else if (pose === 'push') pose = 'idle';
    },
    /**
     * Brancher la fiche en main dans la prise `frame` ({ point, out } : Vector3, monde ; `out` : la
     * direction de sortie de la prise), ou la débrancher (`unplug` : la fiche part de la prise et
     * revient entre les doigts). Steve s'approche, la main fait le geste (planPlug, planUnplug).
     * Retourne une promesse tenue à la fin du geste (tout de suite sans mains : VR, survol).
     */
    plug(frame, { unplug = false } = {}) {
      endPlug();
      if (!enabled || !cableColor || !frame) return Promise.resolve();
      placeBody();
      const q = plugQuat(frame.out);
      const out = frame.out.clone().normalize();
      stance = stanceFor(frame.point, null, PLUG_COMFORT);
      const hand = right.hand.getWorldPosition(new THREE.Vector3());
      const distance = Math.max(0.15, hand.distanceTo(frame.point) - stance.offset.length());
      const make = unplug ? planUnplug : planPlug;
      const plan = make({ port: frame.point.toArray(), out: out.toArray(), q: [q.x, q.y, q.z, q.w], reach: distance });
      if (unplug) {
        // La fiche est encore dans la prise : la main va l'y chercher.
        scene.add(plug);
        plug.position.copy(frame.point);
        plug.quaternion.copy(q);
      }
      returning = null;
      return new Promise((resolve) => {
        plugging = { plan, elapsed: 0, unplug, at: null, weight: 0, resolve };
      });
    },
    /** Un branchement est en cours. */
    get plugging() { return !!plugging; },
    /**
     * Câble en main : `color` de la gaine (null : rien en main), `plugModel` (fiche 3D de ce type
     * de câble, déjà mise à l'échelle), `from` : point (monde) de la prise où le premier bout est
     * branché (null : aucun bout branché), `out` : direction de sortie de cette prise (sa fiche y
     * reste alors branchée, le câble part de son manchon).
     */
    setCable(color, plugModel = null, from = null, out = null) {
      endPlug();
      if (!color && plug.parent === scene && plug.children.length) {
        // Second bout tout juste branché : sa fiche reste dans la prise jusqu'à ce que le câble soit dessiné.
        const left = new THREE.Group();
        left.position.copy(plug.position);
        left.quaternion.copy(plug.quaternion);
        for (const child of plug.children) left.add(child.clone());
        scene.add(left);
        lingering.push({ object: left, ms: 900 });
      }
      pinchPlug();
      while (plug.children.length) plug.remove(plug.children[0]);
      if (hanging) { hanging.mesh.removeFromParent(); hanging.mesh.geometry.dispose(); hanging = null; }
      if (lead) { lead.removeFromParent(); lead.geometry.dispose(); lead = null; }
      if (anchor) { anchor.removeFromParent(); anchor = null; }
      cableColor = color || null;
      if (!color) {
        coil.visible = false;
        plug.visible = false;
        if (pose === 'cable') pose = 'idle';
        return;
      }
      pose = 'cable';
      const jacket = material(`m:coil:${color}`, color, { roughness: 0.5 });
      for (const turn of turns) turn.material = jacket;
      coil.visible = true;
      plug.visible = true;
      if (plugModel) plug.add(plugModel);
      const cord = () => {
        const mesh = new THREE.Mesh(new THREE.BufferGeometry(), jacket);
        mesh.frustumCulled = false;
        mesh.renderOrder = 10;
        scene.add(mesh);
        return mesh;
      };
      lead = cord();
      if (from && out && plugModel) {
        anchor = new THREE.Group();
        anchor.add(plugModel.clone());
        anchor.position.copy(from);
        anchor.quaternion.copy(plugQuat(out));
        scene.add(anchor);
      }
      // Le câble part du manchon de la fiche branchée (ou de la prise, sans fiche).
      if (from) hanging = { mesh: cord(), from: out ? from.clone().addScaledVector(out.clone().normalize(), 0.055) : from.clone() };
    },
    /** Rien en main. */
    clear() {
      this.setHeld(null);
      this.setCable(null);
      this.setPushing(false);
      pose = 'idle';
    },
  };
}
