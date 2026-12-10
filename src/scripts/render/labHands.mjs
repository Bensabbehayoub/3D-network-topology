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
//     suive exactement le geste ;
//   - VISSER (baie) : l'équipement en butée contre les montants, la main gauche le retient pendant
//     que la droite sort un tournevis de sa poche et serre les quatre vis des oreilles (chaque vis
//     arrive sur la pointe aimantée, s'engage, tourne d'un quart de tour à chaque tour de poignet
//     et rentre) ; deux vis posées, la gauche le lâche ; le tournevis retourne en poche.
// Les moments qui se sentent (butée, vis serrée, clic d'une fiche) sont signalés par `onFeel` :
// en VR, les manettes vibrent (src/scripts/xr/features.mjs, vibrate).
// En survol, elles sont masquées. En VR, ce sont les mêmes mains, pilotées par le casque (track) :
// le poignet suit la main suivie ou la manette, les doigts prennent les angles mesurés (mains suivies)
// ou ceux des boutons (manettes : src/scripts/xr/handPose.mjs) ; les bras partent d'épaules estimées
// sous le casque. Ce que Steve tient suit : un équipement entre les deux mains, le rouleau dans la
// gauche, la fiche dans la droite ; les gestes animés (pas, posture, vissage) laissent la place aux
// vraies mains.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.mjs';
import { createRope, stepRope } from './rope.mjs';
import { planPick, planPlace, planPlug, planUnplug, planScrews, screwState, toolShare, samplePlan, SCREW_TRAVEL, solveArm, bodyBend, carryShare, insertShare, handShare } from './gestures.mjs';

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
  const hand = new THREE.Bone();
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
    let parent = new THREE.Bone();
    parent.position.set(-side * spec.x, 0.002, spec.base);
    hand.add(parent);
    spec.lengths.forEach((length, i) => {
      const joint = i === 0 ? parent : new THREE.Bone();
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
  const thumbBase = new THREE.Bone();
  thumbBase.position.set(-side * 0.036, -0.006, -0.03);
  thumbBase.rotation.set(-0.25, -side * 0.75, side * 0.45);
  hand.add(thumbBase);
  const thumb = [];
  let parent = thumbBase;
  [0.034, 0.03, 0.024].forEach((length, i) => {
    const joint = i === 0 ? thumbBase : new THREE.Bone();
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
  const fore = new THREE.Bone();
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
  const upper = new THREE.Bone();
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
  // Détendues, plus bas et plus près du corps : Steve vise quelque chose qu'il ne peut pas atteindre
  // (il ne tend pas les mains vers un objet hors de portée ; labBuild.mjs, setRelaxed).
  relaxed: {
    left: { p: [-0.24, -0.4, -0.32], r: [-0.45, -0.12, 0.22], curl: 0.42, thumb: 0.25 },
    right: { p: [0.24, -0.4, -0.32], r: [-0.45, 0.12, -0.22], curl: 0.42, thumb: 0.25 },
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
/** Le haut d'un objet porté reste sous la ligne du regard (m, sous les yeux) : un poste de travail complet ne cache plus la salle. */
const HELD_TOP = -0.12;
/**
 * Prise par les flancs : on garde l'axe choisi (la largeur de l'objet, de préférence) tant que l'autre n'est pas
 * nettement plus en travers (écart des alignements avec la droite de Steve) ; de biais, à 45°, les deux se valent et
 * la main sautait d'un flanc à l'autre à chaque image (bras qui se croisent).
 */
const GRIP_SWITCH = 0.35;
/** Le côté tenu par chaque main ne s'inverse que si l'objet est franchement tourné (alignement au-delà de ce seuil). */
const GRIP_SIDE_SWITCH = 0.2;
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
const LEFT_ASIDE = new THREE.Vector3(-0.06, -0.2, 0.12);
// Modèle de bras d'une manette sans suivi de position (XRPose.emulatedPosition) : coude près du corps, avant-bras de 30 cm.
const ARM_MODEL_ELBOW = { [-1]: new THREE.Vector3(-0.19, -0.62, -0.08), [1]: new THREE.Vector3(0.19, -0.62, -0.08) };
const ARM_MODEL_FOREARM = 0.3;
// Ce que Steve tient en VR traîne derrière les mains selon leur vitesse (XRPose.linearVelocity) : il a du poids.
const HELD_LAG = 0.035; // s de retard
const HELD_SWAY = 0.06; // inclinaison (rad) par rad/s de rotation des mains (XRPose.angularVelocity) // main gauche libre pendant le vissage
const GAZE_SHARE = 0.8; // il tourne la tête aux quatre cinquièmes vers ce qu'il fait (les yeux font le reste)
const RACK_COMFORT = 0.48; // en baie, à la fin de l'insertion : les yeux à 48 cm de la façade (pour visser)
// Tournevis tenu à pleine main (repère de la main) : manche dans le poing, tige vers l'avant ; la
// position est celle de sa POINTE (le geste de vissage déplace la pointe).
const DRIVER = { p: new THREE.Vector3(-0.012, -0.03, -0.2), r: new THREE.Euler(0, 0, 0.3) };
const DRIVER_FINGERS = { curl: [0.86, 0.92, 0.95, 0.95], thumb: 0.65 };
const POCKET = { p: new THREE.Vector3(0.3, -0.95, 0.02), r: new THREE.Euler(0.2, 0.16, -0.26) }; // main droite à la poche
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const RIGHT = new THREE.Vector3(1, 0, 0);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Une main, son avant-bras et son bras en UN maillage animé (« skinning » rigide) : chaque pièce
 * (phalange, ongle, paume, manche, revers) est fusionnée avec les autres de même matière, et chacun de
 * ses sommets suit l'os qui la portait. Le dessin passe de 27 appels par côté (une pièce = un appel)
 * à 4 (un par matière) ; les os bougent exactement comme avant (bend, solveArm, track).
 * `parent` : là où le maillage est accroché (le repère des bras), à sa pose de départ.
 */
function skinSide(data, parent) {
  const roots = [data.hand, data.arm.fore, data.arm.upper];
  const bones = [];
  for (const root of roots) root.traverse((child) => { if (child.isBone) bones.push(child); });
  parent.updateMatrixWorld(true);
  const toParent = parent.matrixWorld.clone().invert();
  const byMaterial = new Map();
  const pieces = [];
  for (const root of roots) {
    root.traverse((child) => {
      if (!child.isMesh || !child.parent || !child.parent.isBone) return;
      const source = child.geometry;
      const geometry = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv']) geometry.setAttribute(name, source.attributes[name].clone());
      geometry.setIndex(source.index.clone());
      geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toParent, child.matrixWorld));
      const count = geometry.attributes.position.count;
      const bone = bones.indexOf(child.parent);
      const index = new Uint16Array(count * 4);
      const weight = new Float32Array(count * 4);
      for (let v = 0; v < count; v += 1) { index[v * 4] = bone; weight[v * 4] = 1; }
      geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
      geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
      if (!byMaterial.has(child.material)) byMaterial.set(child.material, []);
      byMaterial.get(child.material).push(geometry);
      pieces.push(child);
    });
  }
  for (const piece of pieces) piece.removeFromParent();
  const materials = [...byMaterial.keys()];
  const perMaterial = materials.map((m) => mergeGeometries(byMaterial.get(m), false));
  const geometry = mergeGeometries(perMaterial, true); // un groupe (un appel de dessin) par matière
  for (const list of byMaterial.values()) for (const g of list) g.dispose();
  for (const g of perMaterial) g.dispose();
  const mesh = new THREE.SkinnedMesh(geometry, materials);
  mesh.name = data.side < 0 ? 'main-gauche' : 'main-droite';
  mesh.frustumCulled = false; // les os bougent : sa boîte d'origine ne dit plus où il est
  mesh.castShadow = false;
  mesh.renderOrder = 10;
  parent.add(mesh);
  mesh.bind(new THREE.Skeleton(bones));
  return mesh;
}

const CABLE_RADIUS = 0.0075; // rayon du câble en main (m)

/** Tube de `segments` tronçons et `radial` côtés, dont on déplace les sommets à chaque image (shapeTube). */
function tubeGeometry(segments, radial) {
  const ring = radial + 1;
  const count = (segments + 1) * ring;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const uv = new Float32Array(count * 2);
  const index = [];
  for (let i = 0; i <= segments; i += 1) {
    for (let j = 0; j <= radial; j += 1) { uv[(i * ring + j) * 2] = i / segments; uv[(i * ring + j) * 2 + 1] = j / radial; }
    if (i === segments) continue;
    for (let j = 0; j < radial; j += 1) {
      const a = i * ring + j; const b = a + ring;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.userData.tube = { segments, radial };
  return geometry;
}

/**
 * Place le tube le long des points de la corde : chaque anneau est perpendiculaire au câble, et
 * tourne le moins possible d'un anneau au suivant (transport parallèle : le tube ne se vrille pas).
 */
function shapeTube(mesh, points, radius = CABLE_RADIUS) {
  const { segments, radial } = mesh.geometry.userData.tube;
  const position = mesh.geometry.attributes.position;
  const normal = mesh.geometry.attributes.normal;
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  const other = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))];
  for (let i = 0; i <= segments; i += 1) {
    const p = at(i);
    const a = at(i - 1); const b = at(i + 1);
    tangent.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    if (i === 0) {
      side.set(0, 1, 0);
      if (Math.abs(side.dot(tangent)) > 0.9) side.set(1, 0, 0);
    }
    side.addScaledVector(tangent, -side.dot(tangent)).normalize();
    other.crossVectors(tangent, side);
    for (let j = 0; j <= radial; j += 1) {
      const angle = (j / radial) * Math.PI * 2;
      dir.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(other, Math.sin(angle));
      const k = i * (radial + 1) + j;
      position.setXYZ(k, p[0] + dir.x * radius, p[1] + dir.y * radius, p[2] + dir.z * radius);
      normal.setXYZ(k, dir.x, dir.y, dir.z);
    }
  }
  position.needsUpdate = true;
  normal.needsUpdate = true;
}

/**
 * @param {THREE.Camera} camera
 * @param {THREE.Scene} scene
 */
export function createHands(camera, scene) {
  // Le corps de Steve : aux yeux, tourné comme lui, à moitié incliné comme sa tête (placeBody).
  const body = new THREE.Group();
  body.userData.cctvExclude = true; // bras, objet porté et outils partagent désormais ce parent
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
    data.skin = skinSide(data, rig);
  }
  const heldSlot = new THREE.Group(); // ce que Steve porte, devant lui, toujours horizontal
  const HELD_AT = new THREE.Vector3(0, -0.25, -0.55);
  heldSlot.position.copy(HELD_AT);
  body.add(heldSlot);
  // Posture (lab.mjs l'ajoute à la caméra) : décalage des yeux (monde) et inclinaison de la tête
  // en plus du regard, pour garder l'objet au même endroit de l'écran pendant qu'on s'en approche.
  const posture = { offset: new THREE.Vector3(), pitch: 0, yaw: 0 };
  // Là où Steve regarde pendant un geste précis (la vis qu'il serre), ou null : il y tourne la tête.
  let gaze = null;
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
  // Quatre spires, un seul maillage (un appel de dessin).
  const turns = new THREE.Mesh(once('g:coil4', () => mergeGeometries([0, 1, 2, 3].map((i) => coilGeometry.clone()
    .rotateZ(i * 0.5).translate(i * 0.004 - 0.006, -i * 0.006, i * 0.007)), false)), material('m:coilDefault', 0x4a8af4));
  turns.renderOrder = 10;
  coil.add(turns);
  coil.position.set(0.0, -0.075, -0.05); // pendu sous la paume, retenu par les doigts
  coil.visible = false;
  left.hand.add(coil);
  const plug = new THREE.Group();
  plug.userData.cctvExclude = true; // peut quitter la main pendant un débranchement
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
  // Tournevis cruciforme : pointe à l'origine, tige puis manche vers +z (vers la main).
  const driver = new THREE.Group();
  {
    const steel = material('m:driverSteel', 0xb8bec6, { metalness: 0.9, roughness: 0.3 });
    const shaft = new THREE.Mesh(once('g:driverShaft', () => new THREE.CylinderGeometry(0.0028, 0.0028, 0.075, 10).rotateX(Math.PI / 2).translate(0, 0, 0.0415)), steel);
    const tip = new THREE.Mesh(once('g:driverTip', () => new THREE.ConeGeometry(0.0028, 0.008, 8).rotateX(-Math.PI / 2).translate(0, 0, 0.004)), steel);
    const handle = new THREE.Mesh(once('g:driverHandle', () => new THREE.CylinderGeometry(0.0125, 0.0145, 0.1, 14).rotateX(Math.PI / 2).translate(0, 0, 0.129)), material('m:driverHandle', 0xf2b705, { roughness: 0.45 }));
    const grip = new THREE.Mesh(once('g:driverGrip', () => new THREE.CylinderGeometry(0.0152, 0.0152, 0.045, 14).rotateX(Math.PI / 2).translate(0, 0, 0.14)), material('m:driverGrip', 0x1d1f22, { roughness: 0.9 }));
    for (const part of [shaft, tip, handle, grip]) { part.renderOrder = 10; driver.add(part); }
  }
  driver.position.copy(DRIVER.p);
  driver.rotation.copy(DRIVER.r);
  driver.visible = false;
  right.hand.add(driver);
  const driverInverse = new THREE.Matrix4().compose(DRIVER.p, new THREE.Quaternion().setFromEuler(DRIVER.r), new THREE.Vector3(1, 1, 1)).invert();
  let onFeel = null;
  let guided = null; // VR : pose imposée à l'objet tenu (sur les rails), ou null
  let plugGuided = false; // VR : la fiche est dans l'axe d'une prise, hors de la main
  /** Un moment qui se sent (butée, vis serrée, clic) : en VR, les manettes vibrent. */
  const feel = (kind) => { if (onFeel) onFeel(kind); };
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
  const plugAxis = new THREE.Vector3();
  /** Avance la corde d'un câble (rope.mjs) et redessine son tube sur place. */
  function swing(cord, from, to, dt, { fromDir = null, toDir = null } = {}) {
    const points = stepRope(cord.rope, { from: from.toArray(), to: to.toArray(), fromDir: fromDir && fromDir.toArray(), toDir: toDir && toDir.toArray(), dt: dt / 1000 });
    shapeTube(cord.mesh, points);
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
    // La tête : vers ce qu'il fait (gaze), sinon elle revient dans l'axe du regard.
    let wantYaw = 0;
    let wantPitch = null;
    if (gaze) {
      const to = gaze.clone().sub(eye);
      const flat = Math.hypot(to.x, to.z) || 1e-6;
      const yaw = Math.atan2(-to.x, -to.z);
      const turn = Math.atan2(Math.sin(yaw - (headEuler.y - posture.yaw)), Math.cos(yaw - (headEuler.y - posture.yaw)));
      wantYaw = clamp(turn, -0.9, 0.9) * GAZE_SHARE;
      wantPitch = (Math.atan2(to.y, flat) - (headEuler.x - posture.pitch)) * GAZE_SHARE;
    }
    posture.yaw += (wantYaw - posture.yaw) * Math.min(1, dt / (gaze ? 260 : 320));
    if (!stance || bendNow <= 0) { if (bend === null && bendNow <= 0) { stance = null; insertNow = 0; } posture.offset.set(0, 0, 0); posture.pitch = 0; return; }
    const k = Math.min(1, dt / 50);
    const w = bend === null ? inOut(bendNow) : bendNow;
    posture.offset.lerp(stance.offset.clone().addScaledVector(stance.push, insertNow).multiplyScalar(w), k);
    if (wantPitch !== null) posture.pitch += (wantPitch - posture.pitch) * Math.min(1, dt / 260);
    else posture.pitch += (stance.pitch * w - posture.pitch) * k;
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
      const matrix = new THREE.Matrix4().multiplyMatrices(toLocal, child.matrixWorld);
      const box = child.geometry.boundingBox.clone().applyMatrix4(matrix);
      whole.union(box);
      parts.push({ box, mesh: child, matrix });
    });
    const volume = (b) => { const v = b.getSize(new THREE.Vector3()); return v.x * v.y * v.z; };
    const biggest = Math.max(0, ...parts.map((part) => volume(part.box)));
    const plain = (b) => ({ center: b.getCenter(new THREE.Vector3()), size: b.getSize(new THREE.Vector3()) });
    object.userData.grip = { ...plain(whole), parts: parts.filter((part) => volume(part.box) >= biggest * 0.12).map((part) => ({ ...plain(part.box), edges: edgesOf(part) })) };
  }

  /**
   * À quelle hauteur une pièce atteint réellement chacun de ses côtés (x+, x-, z+, z-) : le milieu et l'étendue en
   * hauteur de ses sommets les plus au bord. Un écran et son pied ne forment qu'une pièce, dont la boîte descend
   * jusqu'au socle ; mais son bord gauche, c'est la dalle, en haut : la main s'y pose, pas à côté du pied.
   */
  function edgesOf({ box, mesh, matrix }) {
    const position = !mesh.isInstancedMesh && mesh.geometry.attributes.position;
    if (!position) return null;
    const v = new THREE.Vector3();
    const size = box.getSize(new THREE.Vector3());
    const edges = {};
    for (const [key, axis] of [['x', 'x'], ['z', 'z']]) {
      for (const sign of [1, -1]) {
        const band = size[axis] * 0.03; // les sommets les plus au bord seulement
        const limit = sign > 0 ? box.max[axis] - band : box.min[axis] + band;
        const across = axis === 'x' ? 'z' : 'x'; // l'épaisseur du bord : sa profondeur, vue de Steve
        let low = Infinity; let high = -Infinity; let near = Infinity; let far = -Infinity;
        for (let i = 0; i < position.count; i += 1) {
          v.fromBufferAttribute(position, i).applyMatrix4(matrix);
          if (sign > 0 ? v[axis] < limit : v[axis] > limit) continue;
          if (v.y < low) low = v.y;
          if (v.y > high) high = v.y;
          if (v[across] < near) near = v[across];
          if (v[across] > far) far = v[across];
        }
        if (low <= high) edges[`${key}${sign > 0 ? '+' : '-'}`] = { mid: (low + high) / 2, span: high - low, thin: far - near < size[across] * 0.2, depthMid: (near + far) / 2 };
      }
    }
    return edges;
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
    // On saisit par les flancs gauche et droit tels que Steve les voit. L'axe (la largeur x de l'objet de préférence,
    // sa profondeur z s'il est franchement de profil) et le côté de chaque main sont gardés d'une image à l'autre,
    // avec une marge : pas de va-et-vient quand l'objet est de biais, ni pendant qu'il tourne vers les mains.
    const dx = ax.dot(RIGHT); const dz = az.dot(RIGHT);
    const choice = g.choice || (g.choice = { across: Math.abs(dz) <= Math.abs(dx) + GRIP_SWITCH, signs: {} });
    if (choice.across && Math.abs(dz) > Math.abs(dx) + GRIP_SWITCH) choice.across = false;
    else if (!choice.across && Math.abs(dx) > Math.abs(dz) + GRIP_SWITCH) choice.across = true;
    const across = choice.across;
    const along = across ? dx : dz;
    const axisKey = across ? 'x' : 'z';
    const wanted = Math.sign(along || 1);
    if (choice.signs[axisKey] === undefined || (wanted !== choice.signs[axisKey] && Math.abs(along) > GRIP_SIDE_SWITCH)) choice.signs[axisKey] = wanted;
    const sign = side * choice.signs[axisKey];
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
    // Un bord mince (la dalle d'un écran) : la paume contre la tranche, les doigts passent derrière.
    const edgeThin = piece.edges && piece.edges[`${key}${sign > 0 ? '+' : '-'}`] && piece.edges[`${key}${sign > 0 ? '+' : '-'}`].thin;
    const fingers = forward.clone().multiplyScalar(edgeThin ? 0.92 : 0.62).addScaledVector(ay, edgeThin ? -0.38 : -0.78).normalize();
    // Une pièce qui n'atteint ce côté que sur une partie de sa hauteur (l'écran sur son pied) : la main se pose là où
    // elle l'atteint (le bord de la dalle) ; sinon, un peu sous le milieu, comme on porte un boîtier.
    const edge = piece.edges && piece.edges[`${key}${sign > 0 ? '+' : '-'}`];
    const lift = edge && edge.span < piece.size.y * 0.7 ? (edge.mid - piece.center.y) * k : -Math.min(half.y - 0.01, 0.07);
    const knuckle = center.clone()
      .addScaledVector(outward, width + 0.016)
      .addScaledVector(ay, lift);
    // Bord mince : la main est à la profondeur de la dalle (pas au milieu de tout l'ensemble), sinon un peu vers Steve.
    if (edgeThin) knuckle.addScaledVector(across ? az : ax, (edge.depthMid - piece.center[across ? 'z' : 'x']) * k);
    else knuckle.addScaledVector(forward, -depth * 0.2);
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
  const both = (w) => ({ [-1]: w, [1]: w });
  function gripSource() {
    if (dropping.length) {
      const drop = dropping[dropping.length - 1];
      if (drop.screws && (drop.screwing || drop.screwDone)) {
        // Vissage : la droite tient le tournevis ; la gauche retient l'équipement jusqu'à deux vis posées.
        return { object: drop.object, weight: { [-1]: drop.leftFree ? 0 : 1, [1]: 0 }, fingers: GRIP, drop };
      }
      return { object: drop.object, weight: both(1), fingers: drop.cue === 'release' ? OPEN : GRIP, drop };
    }
    if (held && held.object.userData.grip) {
      const anim = held.anim;
      if (anim && anim.cue === 'reach') return { object: held.object, weight: both(inOut(anim.step)), fingers: OPEN };
      return { object: held.object, weight: both(1), fingers: GRIP };
    }
    return null;
  }

  /** Main droite au tournevis : de la poche aux vis, de vis en vis, puis retour en poche. */
  function applyDriver(t, drop) {
    const { screwing } = drop;
    const at = screwing.at;
    const world = new THREE.Matrix4().compose(new THREE.Vector3(...at.p), new THREE.Quaternion(...at.q), new THREE.Vector3(1, 1, 1));
    const onScrew = decompose(new THREE.Matrix4().multiplyMatrices(bodyInverse, world).multiply(driverInverse));
    const pocket = { p: POCKET.p, q: new THREE.Quaternion().setFromEuler(POCKET.r) };
    const base = { p: t.p.clone(), q: t.q.clone() };
    const { out, back } = toolShare(screwing.plan, screwing.elapsed);
    // Aller : la main descend à la poche (tournevis caché), remonte avec lui. Retour : l'inverse.
    let from = onScrew; let to = onScrew; let k = 1; let visible = true;
    if (out < 1) { if (out < 0.5) { from = base; to = pocket; k = inOut(out * 2); visible = false; } else { from = pocket; to = onScrew; k = inOut((out - 0.5) * 2); } }
    else if (back > 0) { if (back < 0.5) { from = onScrew; to = pocket; k = inOut(back * 2); } else { from = pocket; to = base; k = inOut((back - 0.5) * 2); visible = false; } }
    t.p.copy(from.p).lerp(to.p, k);
    t.q.copy(from.q).slerp(to.q, k);
    driver.visible = visible;
    if (visible) { t.curl = DRIVER_FINGERS.curl; t.thumb = DRIVER_FINGERS.thumb; }
    t.locked = visible && out >= 1 && back <= 0;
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
      const snapshot = {};
      for (const side of [-1, 1]) {
        const w = source.weight[side];
        if (w <= 0) continue;
        const g = gripTarget(source.object, side);
        const t = targets[side];
        t.p.lerp(g.p, w);
        t.q.slerp(g.q, w);
        t.curl = mixCurl(t.curl, source.fingers.curl, w);
        t.thumb = t.thumb + (source.fingers.thumb - t.thumb) * w;
        t.locked = w > 0.98;
        snapshot[side] = { ...t, p: t.p.clone(), q: t.q.clone() };
      }
      if (source.drop && source.drop.screwing) {
        applyDriver(targets[1], source.drop);
        // Deux vis posées, la main gauche lâche l'équipement et descend, hors du chemin du tournevis.
        if (source.drop.leftFree) targets[-1].p.add(LEFT_ASIDE);
      }
      // Après un vissage, les mains sont déjà revenues : rien à retirer.
      returning = Object.keys(snapshot).length && !(source.drop && source.drop.screws && (source.drop.screwing || source.drop.screwDone)) ? { targets: snapshot, t: 0 } : null;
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
      placeArm(data, false);
    }
  }

  /**
   * Le bras suit la main : coude calculé, avant-bras du poignet au coude, bras du coude à l'épaule.
   * `follow` : la main ne bouge pas (VR : c'est la vraie main), l'épaule avance s'il le faut ; sinon
   * la main reste au bout du bras.
   */
  function placeArm(data, follow, real = null) {
    const wrist = WRIST.clone().applyQuaternion(data.hand.quaternion).add(data.hand.position);
    if (real) {
      // Bras suivi par le casque (Body Tracking) : épaule et coude réels, l'avant-bras va du poignet au coude.
      data.arm.fore.position.copy(wrist);
      data.arm.fore.quaternion.setFromUnitVectors(Z_AXIS, real.elbow.clone().sub(wrist).normalize());
      data.arm.upper.position.copy(real.elbow);
      data.arm.upper.quaternion.setFromUnitVectors(Z_AXIS, real.shoulder.clone().sub(real.elbow).normalize());
      return;
    }
    const shoulder = data.shoulder.clone();
    if (follow) {
      const gap = wrist.distanceTo(shoulder) - (UPPER + FORE) * 0.98;
      if (gap > 0) shoulder.add(wrist.clone().sub(shoulder).setLength(gap));
    }
    // Coude vers le bas et l'extérieur : l'avant-bras arrive du coin bas de l'écran, comme vu de ses propres yeux.
    const arm = solveArm(shoulder.toArray(), wrist.toArray(), UPPER, FORE, [data.side * 1.0, -0.8, 0.2]);
    const reached = new THREE.Vector3(...arm.wrist);
    if (!follow && arm.short > 0) data.hand.position.add(reached.clone().sub(wrist)); // la main reste au bout du bras
    const elbow = new THREE.Vector3(...arm.elbow);
    data.arm.fore.position.copy(reached);
    data.arm.fore.quaternion.setFromUnitVectors(Z_AXIS, elbow.clone().sub(reached).normalize());
    data.arm.upper.position.copy(elbow);
    data.arm.upper.quaternion.setFromUnitVectors(Z_AXIS, shoulder.sub(elbow).normalize());
  }

  // ------------------------------------------------------------------ VR : les vraies mains
  let vrMode = false;
  // { matrix (Matrix4, monde : le poignet), fingers, thumb, fit?, velocity?, angular?, emulated?, shoulder?, elbow? }
  // (src/scripts/xr/vrHands.mjs : ce que WebXR fournit de la main de l'utilisateur)
  const tracked = { [-1]: null, [1]: null };
  let room = null; // la salle (lab.mjs) : en VR elle se déplace avec Steve, la fiche branchée la suit
  const scratch = new THREE.Vector3();
  /** Mains suivies ou posées sur les manettes : poignet, phalanges, bras. */
  function applyTracked() {
    lean.set(0, 0, 0);
    rig.position.set(0, 0, 0);
    for (const data of [left, right]) {
      const t = tracked[data.side];
      data.hand.visible = data.skin.visible = !!t;
      if (!t) continue;
      new THREE.Matrix4().multiplyMatrices(bodyInverse, t.matrix).decompose(data.hand.position, data.hand.quaternion, scratch);
      // Manette sans suivi de position (XRPose.emulatedPosition) : un modèle de bras la place, depuis le coude,
      // dans la direction où elle pointe (seule son orientation est réelle).
      if (t.emulated) data.hand.position.copy(ARM_MODEL_ELBOW[data.side]).add(new THREE.Vector3(0, 0, -ARM_MODEL_FOREARM).applyQuaternion(data.hand.quaternion));
      data.fingers.forEach((joints, f) => joints.forEach((joint, i) => { joint.rotation.x = -t.fingers[f][i]; }));
      data.thumb.forEach((joint, i) => { if (i > 0) joint.rotation.x = -t.thumb[i - 1]; });
      fitHand(data, t.fit);
      const real = t.shoulder && t.elbow ? { shoulder: toBody(t.shoulder), elbow: toBody(t.elbow) } : null;
      placeArm(data, true, real);
    }
  }
  const toBody = (p) => new THREE.Vector3(...p).applyMatrix4(bodyInverse);
  /**
   * La main dessinée à la taille de la main de l'utilisateur (XRFrame.fillJointRadii et positions des articulations,
   * handPose.mjs) : toute la main à l'échelle de sa paume, chaque doigt allongé et épaissi par son premier os (ses
   * phalanges suivent). Sans mesure (manette, écran), la taille du modèle.
   */
  function fitHand(data, fit) {
    data.hand.scale.setScalar(fit ? fit.palm : 1);
    data.fingers.forEach((joints, f) => {
      const part = fit && fit.fingers[f];
      joints[0].scale.set(part ? part.radius : 1, part ? part.radius : 1, part ? part.length : 1);
    });
    const thumb = fit && fit.thumb;
    data.thumb[0].scale.set(thumb ? thumb.radius : 1, thumb ? thumb.radius : 1, thumb ? thumb.length : 1);
  }
  /** Le creux de la main `side` (monde) : là où se tient un objet. */
  const palmOf = (side) => new THREE.Vector3(0, -0.035, -0.06).applyMatrix4(tracked[side].matrix);
  /**
   * En VR, un équipement se tient entre les deux mains (ou devant celle qui est là), horizontal. Il
   * prend la largeur de l'écart entre les paumes (on ne tient pas 95 cm entre des mains à 30 cm) ; posé,
   * il retrouve sa taille.
   */
  function placeHeldVR() {
    const l = tracked[-1]; const r = tracked[1];
    if (held && guided) {
      // Guidé sur les rails : l'objet est à la pose imposée (le support est placé pour qu'il y soit).
      body.updateMatrixWorld(true);
      const slotWorld = guided.clone().multiply(held.object.matrix.clone().invert());
      new THREE.Matrix4().multiplyMatrices(bodyInverse, slotWorld).decompose(heldSlot.position, heldSlot.quaternion, heldSlot.scale);
      return;
    }
    if (!held || (!l && !r)) return;
    const width = Math.max(held.size.x, 0.01);
    let center; let yaw;
    if (l && r) {
      const a = palmOf(-1); const b = palmOf(1);
      center = a.clone().lerp(b, 0.5);
      yaw = Math.atan2(-(b.z - a.z), b.x - a.x); // son axe x va de la main gauche à la droite
      heldSlot.scale.setScalar(clamp((a.distanceTo(b) - 0.03) / width, 0.2, 1));
    } else {
      heldSlot.scale.setScalar(Math.min(1, 0.35 / width));
      const side = l ? -1 : 1;
      center = palmOf(side).add(new THREE.Vector3(0, 0, -0.18).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, headEuler.y, 0))));
      yaw = headEuler.y;
    }
    // Inertie : l'objet suit les mains avec un léger retard (leur vitesse) et se balance quand elles tournent.
    const speeds = [l, r].filter((t) => t && t.velocity);
    if (speeds.length) {
      const v = speeds.reduce((sum, t) => sum.add(new THREE.Vector3(...t.velocity)), new THREE.Vector3()).divideScalar(speeds.length);
      center.addScaledVector(v, -HELD_LAG);
    }
    const spins = [l, r].filter((t) => t && t.angular);
    const roll = spins.length ? clamp(-spins.reduce((sum, t) => sum + t.angular[2], 0) / spins.length * HELD_SWAY, -0.15, 0.15) : 0;
    heldSlot.position.copy(center.applyMatrix4(bodyInverse));
    const bodyTurn = body.getWorldQuaternion(new THREE.Quaternion()).invert();
    heldSlot.quaternion.copy(bodyTurn.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, roll, 'YXZ'))));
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

  /** Vissage en cours : la pointe du tournevis, les vis (cachées, sur la pointe, puis serrées). */
  function animateScrews(drop, dt) {
    const { screwing } = drop;
    screwing.elapsed += dt;
    const ms = screwing.elapsed;
    screwing.at = samplePlan(screwing.plan, ms);
    const tip = new THREE.Vector3(...screwing.at.p);
    // Il regarde la vis qu'il serre (pas la poche : pendant l'outil et le rangement, la vis suivante).
    gaze = (gaze || tip.clone()).lerp(tip, Math.min(1, dt / 120));
    drop.screws.forEach((screw, i) => {
      const { object, window: [start, end] } = screw;
      object.visible = ms >= start;
      if (!object.visible) return;
      const state = screwState(screwing.plan, ms, i);
      if (ms < end) {
        // Sur la pointe aimantée, puis dans son trou : la tête suit la pointe.
        object.position.copy(object.parent.worldToLocal(tip.clone().addScaledVector(drop.out, -screw.half)));
      } else {
        object.position.copy(screw.rest.p);
        if (!screw.snug) { screw.snug = true; feel('snug'); }
      }
      object.quaternion.copy(screw.rest.q).multiply(new THREE.Quaternion().setFromAxisAngle(Z_AXIS, -state.angle));
    });
    if (screwState(screwing.plan, ms, Math.min(1, drop.screws.length - 1)).share >= 1) drop.leftFree = true;
    if (screwing.at.done) {
      drop.screwing = null;
      drop.screwDone = true;
      driver.visible = false;
      gaze = null;
    }
  }

  function animateDrops(dt) {
    for (let i = dropping.length - 1; i >= 0; i -= 1) {
      const drop = dropping[i];
      if (drop.screwing && drop.manual) { if (!showManualScrews(drop)) continue; }
      else if (drop.screwing) { animateScrews(drop, dt); continue; }
      if (drop.stopAt !== null && !drop.stopped && drop.elapsed + dt >= drop.stopAt) {
        // En butée contre les montants : on le sent, puis on visse.
        drop.stopped = true;
        if (!drop.manual) feel('stop'); // à la main (VR), la butée s'est déjà fait sentir quand on a poussé
        if (drop.screws && !drop.screwDone && drop.manual) {
          drop.elapsed = drop.stopAt;
          applyGesture(drop.object, drop);
          drop.object.updateMatrixWorld(true);
          drop.screwing = { manual: true };
          manualDrop = drop;
          continue;
        }
        if (drop.screws && !drop.screwDone) {
          drop.elapsed = drop.stopAt;
          applyGesture(drop.object, drop);
          drop.object.updateMatrixWorld(true);
          drop.screwing = { plan: drop.screwPlan, elapsed: 0, at: samplePlan(drop.screwPlan, 0) };
          continue;
        }
      }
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
    if (!plugging.unplug && at.phase === 'clic' && !plugging.clicked) { plugging.clicked = true; feel('click'); }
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

  /**
   * Les vis d'un équipement posé en baie (pièces à part : `looseScrews`) et le geste qui les serre :
   * côté droit d'abord (en bas puis en haut), puis côté gauche (en haut puis en bas). `to` : sa place.
   */
  function screwsOf(object, to) {
    object.updateMatrixWorld(true);
    const inverse = object.matrixWorld.clone().invert();
    const final = decompose(to);
    const out = new THREE.Vector3(0, 0, 1).applyQuaternion(final.q).normalize();
    const screws = [];
    object.traverse((child) => {
      if (!child.userData.screw || !child.userData.keep) return;
      const world = new THREE.Matrix4().multiplyMatrices(to, new THREE.Matrix4().multiplyMatrices(inverse, child.matrixWorld));
      const center = new THREE.Vector3().setFromMatrixPosition(world);
      const half = 0.005 * final.s.x; // demi-épaisseur de la tête (GEO.screw : 1 cm, à l'échelle de l'équipement)
      screws.push({ object: child, rest: { p: child.position.clone(), q: child.quaternion.clone() }, half, head: center.clone().addScaledVector(out, half), snug: false });
    });
    if (!screws.length) return {};
    const side = (screw) => screw.head.clone().applyMatrix4(bodyInverse).x;
    const middle = screws.reduce((sum, screw) => sum + side(screw), 0) / screws.length;
    const right = screws.filter((screw) => side(screw) >= middle).sort((a, b) => a.head.y - b.head.y);
    const left = screws.filter((screw) => side(screw) < middle).sort((a, b) => b.head.y - a.head.y);
    const ordered = [...right, ...left];
    const plan = planScrews({ screws: ordered.map((screw) => screw.head.toArray()), out: out.toArray(), q: (() => { const q = plugQuat(out); return [q.x, q.y, q.z, q.w]; })() });
    // Fenêtre de chaque vis : de son approche (elle arrive sur la pointe) à son dernier tour de poignet.
    ordered.forEach((screw, i) => {
      const own = plan.keys.map((key, k) => ({ key, k })).filter(({ key }) => key.screw === i);
      const twists = own.filter(({ key }) => key.cue === 'twist');
      screw.window = [plan.keys[own[0].k - 1].at, twists[twists.length - 1].key.at];
    });
    return { screws: ordered, screwPlan: plan, out, leftFree: false, screwing: null, screwDone: false };
  }

  // ------------------------------------------------------------------ VR : visser à la main
  // Après une pose directe en baie (directHands.mjs), les vis dépassent de leurs oreilles ; l'utilisateur approche la
  // main d'une vis et tourne le poignet (orientation donnée par WebXR) : chaque quart de tour la serre.
  let manualDrop = null;
  /** Vis d'une pose manuelle : elles dépassent d'autant qu'elles restent à serrer. Vrai quand toutes sont serrées. */
  function showManualScrews(drop) {
    let done = true;
    for (const screw of drop.screws) {
      const k = Math.min(1, screw.progress || 0);
      screw.object.visible = true;
      // Dans le repère de l'équipement (unités du modèle) : la vis sort de la façade (+z) d'autant qu'il reste à serrer.
      screw.object.position.copy(screw.rest.p).add(new THREE.Vector3(0, 0, (SCREW_TRAVEL * (1 - k)) / drop.scale));
      screw.object.quaternion.copy(screw.rest.q).multiply(new THREE.Quaternion().setFromAxisAngle(Z_AXIS, -k * Math.PI));
      if (k < 1) done = false;
    }
    if (done) { drop.screwing = null; drop.screwDone = true; manualDrop = null; }
    return done;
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
      const vr = vrMode && !!(tracked[-1] || tracked[1]);
      body.visible = enabled || vr;
      if (!enabled && !vr) {
        stance = null;
        bendNow = 0;
        insertNow = 0;
        posture.offset.set(0, 0, 0);
        posture.pitch = 0;
        posture.yaw = 0;
        gaze = null;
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
        driver.visible = false;
        if (hanging) hanging.mesh.visible = false;
        if (lead) lead.mesh.visible = false;
        if (anchor) anchor.visible = false;
        return;
      }
      animateHeld(dt);
      if (vr) {
        // Les vraies mains : pas de geste animé ni de posture (c'est l'utilisateur qui bouge).
        stance = null; bendNow = 0; insertNow = 0; gaze = null; returning = null;
        posture.offset.set(0, 0, 0); posture.pitch = 0; posture.yaw = 0;
        if (plugging) { pinchPlug(); endPlug(); }
        driver.visible = false;
        applyTracked();
        placeHeldVR();
      } else {
        for (const data of [left, right]) { data.hand.visible = data.skin.visible = true; fitHand(data, null); }
        heldSlot.scale.set(1, 1, 1);
        animatePlug(dt);
        updatePosture(dt, ...gestureBend());
        applyPose(dt, moving);
      }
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
        plugAxis.set(0, 0, 1).transformDirection(plug.matrixWorld); // le câble sort de la fiche dans son axe
        if (lead) { lead.mesh.visible = true; swing(lead, coilOut, plugTail, dt, { toDir: plugAxis }); }
        if (hanging && anchor && anchor.parent !== scene) {
          // La fiche branchée suit la salle (en VR, la salle se déplace avec Steve) : le câble part d'elle.
          anchor.localToWorld(hanging.from.set(0, 0, 0.055));
          hanging.out.set(0, 0, 1).transformDirection(anchor.matrixWorld);
        }
        if (hanging) { hanging.mesh.visible = true; swing(hanging, hanging.from, coilIn, dt, { fromDir: hanging.out }); }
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
    /** VR : les mains sont celles du casque (track) ; sans main suivie ni manette, rien n'est dessiné. */
    setVR(on) {
      vrMode = !!on;
      if (!vrMode) { tracked[-1] = null; tracked[1] = null; }
    },
    get inVR() { return vrMode; },
    /**
     * VR : pose d'une main (`side` : -1 gauche, 1 droite), ou null si elle n'est pas là.
     * `pose` : { matrix: Matrix4 (monde : le poignet, -z vers les doigts, +y le dos de la main),
     * fingers: trois angles par doigt (index … auriculaire), thumb: deux angles } (handPose.mjs).
     */
    track(side, pose) { tracked[side < 0 ? -1 : 1] = pose || null; },
    /** La salle (lab.mjs) : la fiche d'un câble branché y est accrochée, pour la suivre en VR. */
    setRoom(group) { room = group || null; },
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
      object.userData.cctvExclude = true; // clone animé dans la scène avant/après son passage dans les mains
      placeBody();
      measureGrip(object);
      // Un équipement de baie se porte sans ses vis : elles arrivent au montage (dropTo, `screw`).
      object.traverse((child) => { if (child.userData.screw && child.userData.keep) child.visible = false; });
      let box = new THREE.Box3().setFromObject(object);
      const size = box.getSize(new THREE.Vector3());
      const realSize = size.toArray(); // taille réelle (m) : indice du poids pour le geste
      object.scale.multiplyScalar(Math.min(1, MAX_HELD / Math.max(size.x, size.z, 0.01)));
      object.updateMatrixWorld(true);
      box = new THREE.Box3().setFromObject(object);
      object.position.sub(box.getCenter(new THREE.Vector3()));
      const fitted = box.getSize(new THREE.Vector3());
      const rest = { p: object.position.clone(), q: object.quaternion.clone(), s: object.scale.clone() };
      // Un objet haut (un poste de travail complet) est tenu plus bas : son sommet reste sous la ligne du regard,
      // on voit où l'on va. Un objet plat garde la hauteur habituelle (mains bien visibles).
      held = { object, size: fitted, y: Math.min(HELD_AT.y, HELD_TOP - fitted.y / 2), anim: null, settle: null, rest };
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
    dropTo(to, { approach = null, screw = false, direct = false } = {}) {
      if (!held) return Promise.resolve();
      const { object } = held;
      held = null;
      guided = null;
      pose = 'idle';
      object.updateMatrixWorld(true);
      scene.attach(object); // garde sa place à l'écran en quittant les mains
      const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3()).toArray();
      const from = decompose(object.matrix);
      const target = decompose(to);
      if (direct) {
        // VR, manipulation directe : l'utilisateur l'a lui-même amené en butée ; il se cale, puis on visse à la main.
        const plan = { duration: 260, keys: [
          { at: 0, p: plain(from).p, q: plain(from).q, ease: 'linear', phase: 'descente', cue: 'push' },
          { at: 90, p: plain(target).p, q: plain(target).q, ease: 'gentle', phase: 'descente', cue: 'push' },
          { at: 260, p: plain(target).p, q: plain(target).q, ease: 'linear', phase: 'relâchement', cue: 'release' },
        ] };
        const drop = { object, plan, elapsed: 0, from: from.s, to: target.s, cue: 'push', step: 0, resolve: null, stopAt: screw ? 90 : null, screws: null, manual: true };
        if (screw) {
          const found = screwsOf(object, to);
          if (found.screws) Object.assign(drop, found, { scale: target.s.x });
          for (const s of drop.screws || []) s.progress = 0;
        }
        return new Promise((resolve) => { drop.resolve = resolve; dropping.push(drop); });
      }
      const gesture = planPlace({ from: plain(from), to: plain(target), size, approach });
      // Steve s'approche de là où l'objet arrive (le point d'approche : devant la baie, au-dessus
      // de la table), se penche ou s'accroupit, et se redresse quand ses mains ont lâché.
      placeBody();
      const arrive = target.p.clone();
      if (approach) {
        // En baie : Steve se place devant le point d'approche, puis avance avec l'équipement qu'il
        // pousse, jusqu'à avoir sa façade à bout de bras (il va la visser) — pas plus loin.
        const out = new THREE.Vector3(...approach);
        const travel = out.length();
        out.normalize();
        arrive.addScaledVector(out, travel);
        const front = target.p.clone().addScaledVector(out, Math.max(0, travel - 0.06) / 2);
        const before = stanceFor(arrive);
        const after = stanceFor(front, null, RACK_COMFORT);
        const push = after.offset.clone().sub(before.offset).setY(0);
        if (push.dot(out) > 0) push.set(0, 0, 0); // jamais en reculant
        stance = { offset: before.offset, pitch: after.pitch, push };
      } else stance = stanceFor(arrive);
      const drop = { object, plan: gesture, elapsed: 0, from: from.s, to: target.s, cue: 'reach', step: 0, resolve: null, stopAt: null, screws: null };
      if (approach) {
        // En baie : la butée à la fin de la descente (on la sent), puis le vissage.
        const push = gesture.keys.find((k) => k.phase === 'descente');
        drop.stopAt = push ? push.at : null;
        if (screw && !vrMode) Object.assign(drop, screwsOf(object, to)); // en VR, pas de vissage animé
      }
      return new Promise((resolve) => { drop.resolve = resolve; dropping.push(drop); });
    },
    /** L'objet porté, ou null. */
    get heldObject() { return held ? held.object : null; },
    /**
     * VR, manipulation directe : l'objet tenu est GUIDÉ (sur les rails d'une baie) — `matrix` (Matrix4, monde) : sa pose
     * imposée ; null : il suit de nouveau les mains.
     */
    guideHeld(matrix) { guided = matrix ? matrix.clone() : null; },
    /** VR : la fiche en main, dans l'axe d'une prise (`frame` : { point, out }), à `depth` m du fond ; null : dans la main. */
    guidePlug(frame, depth = 0) {
      if (!frame) { if (plugGuided) { plugGuided = false; pinchPlug(); } return; }
      plugGuided = true;
      if (plug.parent !== scene) scene.attach(plug);
      plug.position.copy(frame.point).addScaledVector(frame.out, depth);
      plug.quaternion.copy(plugQuat(frame.out));
    },
    /** La fiche en main : `origin` (point qui arrive au fond de la prise), `axis` (vers le câble), monde ; null sans câble. */
    plugPose() {
      if (!cableColor || plugGuided) return null;
      plug.updateMatrixWorld(true);
      return { origin: plug.getWorldPosition(new THREE.Vector3()), axis: new THREE.Vector3(0, 0, 1).transformDirection(plug.matrixWorld) };
    },
    /** Vissage à la main en cours (VR) : vrai tant qu'une vis reste à serrer. */
    get screwing() { return !!manualDrop; },
    /** La vis à serrer la plus proche de `point` (monde, à moins de `radius` m) : { index, out } ou null. */
    screwNear(point, radius = 0.05) {
      if (!manualDrop) return null;
      let best = null;
      manualDrop.screws.forEach((screw, index) => {
        if ((screw.progress || 0) >= 1) return;
        const d = screw.head.distanceTo(point);
        if (d < radius && (!best || d < best.d)) best = { index, d };
      });
      return best && { index: best.index, out: manualDrop.out.clone() };
    },
    /** Tourne la vis `index` de `angle` rad dans le sens qui serre (un demi-tour la serre) ; vrai quand elle est serrée. */
    turnScrew(index, angle) {
      const screw = manualDrop && manualDrop.screws[index];
      if (!screw || angle <= 0) return false;
      const before = screw.progress || 0;
      screw.progress = Math.min(1, before + angle / Math.PI);
      if (Math.floor(before * 2) < Math.floor(screw.progress * 2)) feel('snug'); // chaque quart de tour se sent
      return screw.progress >= 1;
    },
    /** Toutes les vis serrées d'un coup (la gâchette sur l'équipement : pour qui ne veut pas visser). */
    finishScrews() { if (manualDrop) for (const screw of manualDrop.screws) screw.progress = 1; },
    /** Steve pousse un meuble (aperçu au sol devant lui). */
    /** Les mains se détendent (vers le bas) quand Steve vise ce qu'il ne peut pas atteindre ; elles reviennent ensuite. */
    setRelaxed(on) {
      if (on && pose === 'idle') pose = 'relaxed';
      else if (!on && pose === 'relaxed') pose = 'idle';
    },
    get relaxed() { return pose === 'relaxed'; },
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
      if (!enabled || vrMode || !cableColor || !frame) {
        if (frame && !unplug) feel('click'); // VR : pas de geste, mais le clic se sent
        return Promise.resolve();
      }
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
    /** fn(kind) appelé aux moments qui se sentent : 'stop' (butée en baie), 'snug' (vis serrée), 'click' (fiche enfoncée). */
    set onFeel(fn) { onFeel = typeof fn === 'function' ? fn : null; },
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
        left.userData.cctvExclude = true;
        left.position.copy(plug.position);
        left.quaternion.copy(plug.quaternion);
        for (const child of plug.children) left.add(child.clone());
        scene.add(left);
        lingering.push({ object: left, ms: 900 });
      }
      pinchPlug();
      while (plug.children.length) plug.remove(plug.children[0]);
      if (hanging) { hanging.mesh.removeFromParent(); hanging.mesh.geometry.dispose(); hanging = null; }
      if (lead) { lead.mesh.removeFromParent(); lead.mesh.geometry.dispose(); lead = null; }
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
      turns.material = jacket;
      coil.visible = true;
      plug.visible = true;
      if (plugModel) plug.add(plugModel);
      const cord = (segments) => {
        const mesh = new THREE.Mesh(tubeGeometry(segments, 7), jacket);
        mesh.userData.cctvExclude = true;
        mesh.frustumCulled = false;
        mesh.renderOrder = 10;
        mesh.visible = false;
        scene.add(mesh);
        return mesh;
      };
      // Le cordon du rouleau à la fiche : une longueur fixe, qui pend et se balance.
      rig.updateMatrixWorld(true);
      coil.localToWorld(coilOut.set(0.05, -0.04, 0.012));
      plug.localToWorld(plugTail.set(0, 0, 0.055));
      lead = { mesh: cord(14), rope: createRope({ from: coilOut.toArray(), to: plugTail.toArray(), length: 0.42, segments: 14, radius: CABLE_RADIUS }) };
      if (from && out && plugModel) {
        anchor = new THREE.Group();
        anchor.userData.cctvExclude = true;
        anchor.add(plugModel.clone());
        anchor.position.copy(from);
        anchor.quaternion.copy(plugQuat(out));
        scene.add(anchor);
        if (room) room.attach(anchor); // elle suit la salle (VR : la salle bouge quand Steve se téléporte)
      }
      // Le câble part du manchon de la fiche branchée (ou de la prise, sans fiche), dans son axe, et
      // revient au rouleau : il se déroule quand Steve s'éloigne, traîne au sol quand il revient.
      if (from) {
        const start = out ? from.clone().addScaledVector(out.clone().normalize(), 0.055) : from.clone();
        coil.localToWorld(coilIn.set(-0.05, -0.035, 0.012));
        hanging = {
          mesh: cord(40), from: start, out: out ? out.clone().normalize() : null,
          rope: createRope({ from: start.toArray(), to: coilIn.toArray(), length: start.distanceTo(coilIn) + 0.45, segments: 40, radius: CABLE_RADIUS, payout: true }),
        };
      }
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
