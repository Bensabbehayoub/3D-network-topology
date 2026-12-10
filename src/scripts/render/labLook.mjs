// Matériel de marque de l'aile des équipements (render/equipment/, Khalil) installé dans le laboratoire.
//
// Un équipement du labo peut garder l'APPARENCE d'un matériel de marque : son champ `look` est l'identifiant de la
// fiche (render/equipment/catalog.mjs, par exemple « cisco-isr4331 »). La simulation, elle, fait tourner son
// ÉQUIVALENT (champ `model` : un modèle de src/scripts/sim/catalog.mjs) ; le rendu dessine le modèle de marque
// (lookModel.mjs) et le plan de la salle l'installe là où il va vraiment :
//
//   matériel de baie (1U, 2U…)            → une baie ;
//   boîtier de bureau (routeur d'agence,   → une table, ou une tablette de baie ;
//     modem, petit pare-feu, contrôleur)
//   portable, téléphone IP                 → un bureau ou une table ;
//   tour (serveur, ordinateur)             → un bureau ;
//   point d'accès Wi-Fi (de plafond)       → une table (le labo n'a pas de faux plafond où le fixer).
//
// Ce qui n'a pas d'équivalent dans la fiche de Khalil (`carry`) en reçoit un qui fonctionne en réseau
// (labEquivalentOf). Les ACCESSOIRES passifs (panneau de brassage, onduleur, multiprise, passe-câbles, KVM)
// n'ont pas de place dans la simulation : ils s'installent quand même en baie, comme élément du plan de la
// salle (`lab.fixtures`, labLayout.mjs) — ils occupent leurs U, sans être des équipements du réseau.
//
// Module pur (pas de Three.js) : testé dans src/scripts/tests/labLook.test.mjs.

import { EQUIPMENT, equipmentOf, labModelOf } from './equipment/catalog.mjs';
import { equipmentLayout, mountOf } from './equipment/layout.mjs';
import { LAB_SCALE, RACK_UNIT } from './labUnits.mjs';

/** Le matériel de marque d'un équipement ({ look }), ou null. */
export const lookOf = (def) => (def && typeof def.look === 'string' && EQUIPMENT[def.look] ? def.look : null);

/**
 * Équivalent dans la simulation d'un matériel de marque, pour l'installer comme équipement du réseau : la fiche
 * de Khalil (`carry`) d'abord ; à défaut, d'après ce qu'il fait. null : un accessoire passif.
 */
export function labEquivalentOf(look) {
  const spec = equipmentOf(look);
  const carry = labModelOf(look);
  if (carry) return carry;
  if (spec.category === 'wireless') {
    // Un point d'accès (ou son contrôleur) relie les clients sans fil au réseau filaire, comme un switch de niveau 2.
    return mountOf(spec) === 'rack' ? 'sw-24m' : 'sw-8g';
  }
  if (spec.category === 'modem') return 'rt-2g'; // modem, terminal fibre, routeur 4G/5G : il route vers l'opérateur
  if (spec.family === 'phone') return 'pc-std'; // téléphone IP : un terminal avec une adresse IP
  return null;
}

/** Un accessoire passif qui s'installe en baie (sans équivalent dans la simulation). */
export const isFixture = (look) => !!EQUIPMENT[look] && labEquivalentOf(look) === null && mountOf(equipmentOf(look)) === 'rack';

/** Meubles du labo qui conviennent (le premier est le meuble habituel). */
export function lookKinds(look) {
  const spec = equipmentOf(look);
  const mount = mountOf(spec);
  if (mount === 'rack') return ['rack'];
  if (spec.family === 'desktop') return ['table', 'rack'];
  if (spec.family === 'laptop' || spec.family === 'phone') return ['desk', 'table'];
  if (mount === 'floor') return ['desk'];
  if (mount === 'ceiling') return ['table'];
  return []; // multiprise verticale 0U : elle se fixe au fond de la baie, pas sur un emplacement
}

/** Dimensions (unités de la scène : 1 = 50 cm) du modèle de marque. */
export function lookDims(look) {
  const layout = equipmentLayout(look);
  return { width: layout.width, height: layout.height, depth: layout.depth };
}

/** U occupés en baie : ceux de la fiche ; un boîtier posé sur une tablette, d'après sa hauteur (tablette comprise). */
export function lookUnits(look) {
  const spec = equipmentOf(look);
  if (mountOf(spec) === 'rack') return Math.max(1, spec.units || 1);
  return Math.max(1, Math.ceil((lookDims(look).height * LAB_SCALE + 0.012) / RACK_UNIT));
}

/** Dans une baie, il est posé sur une tablette (il n'a pas d'oreilles pour se visser aux rails). */
export const lookOnTray = (look) => mountOf(equipmentOf(look)) !== 'rack';

/** Nom affiché (fiche de Khalil) : marque et modèle. */
export function lookName(look, lang = 'fr') {
  const spec = equipmentOf(look);
  const name = spec.name && (spec.name[lang] || spec.name.fr);
  return name || look;
}
