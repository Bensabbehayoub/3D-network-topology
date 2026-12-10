// Éclairage stable : un nombre FIXE de lampes ponctuelles, quelle que soit la salle.
//
// Avec Three.js, la liste des lumières visibles fait partie du programme de dessin de chaque matériau
// éclairé. Le labo (2 lampes), le couloir (3) et chaque salle de l'aile (2) portaient leurs propres
// PointLight : selon l'endroit où se trouvait Steve, 2 à 9 lampes étaient visibles, et chaque
// combinaison obligeait la carte graphique à préparer de nouveau les programmes de TOUS les matériaux
// (gels en entrant dans une salle, et même en revenant au labo).
//
// Le décor ne porte plus de lumières mais des REPÈRES de lampe (lampAnchor) ; la scène porte
// LAMP_SLOTS vraies lampes, toujours visibles, placées à chaque image sur les repères visibles les plus
// proches de la caméra (les lampes en trop restent allumées à intensité nulle). Changer la position, la
// couleur ou l'intensité d'une lampe ne change pas les programmes : rien n'est recompilé.

import * as THREE from 'three';

/** Nombre de lampes ponctuelles de la scène (en plus du ciel et du soleil). */
export const LAMP_SLOTS = 4;
/** Une lampe déjà allumée garde sa place tant qu'une autre n'est pas plus proche d'au moins cette distance (m) : pas de clignotement en marchant. */
export const LAMP_HYSTERESIS = 1.5;

const anchors = new Set();

/**
 * Repère d'une lampe du décor (à la place d'une PointLight) : mêmes réglages que THREE.PointLight.
 * @returns {THREE.Object3D}
 */
export function lampAnchor(color, intensity = 1, distance = 0, decay = 2) {
  const anchor = new THREE.Object3D();
  anchor.name = 'repère de lampe';
  anchor.userData.lamp = { color: new THREE.Color(color), intensity, distance, decay };
  anchors.add(anchor);
  return anchor;
}

/**
 * Choisit les lampes à allumer : les `slots` repères les plus proches de `viewer`, un repère déjà allumé
 * (`current`) comptant `hysteresis` mètres de moins. Fonction pure.
 * @param {Array<{ id: *, x: number, y: number, z: number }>} candidates
 * @returns {Array<*>} identifiants choisis, du plus proche au plus lointain
 */
export function pickLamps(candidates, viewer, slots = LAMP_SLOTS, current = new Set(), hysteresis = LAMP_HYSTERESIS) {
  return candidates
    .map((c) => ({ id: c.id, d: Math.hypot(c.x - viewer.x, c.y - viewer.y, c.z - viewer.z) - (current.has(c.id) ? hysteresis : 0) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, slots)
    .map((c) => c.id);
}

/** Vrai si `object` est dans `scene` et visible avec tous ses parents. */
function shownIn(object, scene) {
  for (let node = object; node; node = node.parent) {
    if (!node.visible) return false;
    if (node === scene) return true;
  }
  return false;
}

/**
 * Pose les LAMP_SLOTS lampes dans `scene`. update(viewer) à chaque image, avant le dessin.
 * @returns {{ lights: THREE.PointLight[], update: (viewer: THREE.Vector3) => void, readonly lit: number }}
 */
export function createLightRig(scene, slots = LAMP_SLOTS) {
  const lights = Array.from({ length: slots }, (unused, index) => {
    const light = new THREE.PointLight(0xffffff, 0, 1, 2);
    light.name = `lampe ${index + 1}`;
    scene.add(light);
    return light;
  });
  let current = new Set();
  let lit = 0;
  const point = new THREE.Vector3();
  const positions = new Map();
  return {
    lights,
    get lit() { return lit; },
    update(viewer) {
      const candidates = [];
      positions.clear();
      for (const anchor of anchors) {
        if (!shownIn(anchor, scene)) {
          // Repère qui a été dans la scène puis en a été retiré (salle reconstruite, labo refait) : oublié.
          // Un repère pas encore posé dans la scène (salle en construction) est gardé.
          if (anchor.userData.seen && !isAttached(anchor, scene)) anchors.delete(anchor);
          else if (isAttached(anchor, scene)) anchor.userData.seen = true;
          continue;
        }
        anchor.userData.seen = true;
        // Lecture seule de la matrice monde (pas de getWorldPosition : il recalculerait les parents à chaque
        // image, et effacerait l'indicateur « à mettre à jour » des groupes figés, staticMatrices.mjs).
        point.setFromMatrixPosition(anchor.matrixWorld);
        positions.set(anchor, point.clone());
        candidates.push({ id: anchor, x: point.x, y: point.y, z: point.z });
      }
      const chosen = pickLamps(candidates, viewer, slots, current);
      // Une lampe qui reste allumée garde la même PointLight (pas de saut d'une lampe à l'autre).
      const byAnchor = new Map();
      for (const light of lights) if (light.userData.anchor && chosen.includes(light.userData.anchor)) byAnchor.set(light.userData.anchor, light);
      const free = lights.filter((light) => !byAnchor.has(light.userData.anchor));
      for (const anchor of chosen) if (!byAnchor.has(anchor)) byAnchor.set(anchor, free.shift());
      for (const light of lights) light.userData.anchor = null;
      for (const [anchor, light] of byAnchor) {
        const lamp = anchor.userData.lamp;
        light.userData.anchor = anchor;
        light.position.copy(positions.get(anchor));
        light.color.copy(lamp.color);
        light.intensity = lamp.intensity;
        light.distance = lamp.distance;
        light.decay = lamp.decay;
      }
      for (const light of lights) if (!light.userData.anchor) light.intensity = 0;
      current = new Set(chosen);
      lit = chosen.length;
    },
  };
}

function isAttached(object, scene) {
  for (let node = object; node; node = node.parent) if (node === scene) return true;
  return false;
}
