// Catalogue d'AFFICHAGE des équipements de l'aile des équipements (render/equipment/).
//
// Ce catalogue ne sert qu'au rendu : il ne touche ni à la simulation ni à src/scripts/sim/catalog.mjs.
// Il réunit :
//   - le matériel de MARQUE (brands.mjs) : une salle par type, cinq marques par salle, quatre modèles par
//     marque. Noms réels en texte, formes génériques, aucun logo ;
//   - les ACCESSOIRES de baie, sans marque (ci-dessous) : panneaux de brassage, passe-câbles, tablettes,
//     multiprises. Ils garnissent les baies autour des équipements.
//
// Un équipement est une fiche de données. Pour en ajouter un : une entrée (hauteur en U, ports, voyants,
// finition), éventuellement un nouveau constructeur de famille dans models.mjs, puis une place dans une salle
// (rooms.mjs). Rien d'autre.
//
//   family   forme générale, qui choisit le constructeur 3D :
//              appliance   boîtier de baie à façade de ports (routeur, switch, pare-feu, contrôleur Wi-Fi) ;
//              modular     châssis à cartes (routeur modulaire, switch de cœur) : même constructeur, avec des `plate` ;
//              server      serveur, stockage : baies de disques ;
//              patch       panneau de brassage cuivre ; fiber : panneau ou tiroir de fibre optique ;
//              cable       passe-câbles ; shelf : tablette de baie ; ups, pdu : énergie ;
//              desktop     boîtier posé (routeur d'agence, modem, terminal fibre) ; ap : point d'accès de plafond ;
//              tower       tour posée au sol (serveur, ordinateur de bureau) ;
//              laptop      ordinateur portable ouvert ; phone : téléphone IP de bureau.
//   units    hauteur en U (baie) ; `size` [largeur, hauteur, profondeur] en unités de la scène pour les autres.
//   carry    modèle de la simulation installé dans le labo quand Steve y emporte l'équipement.
//   front    blocs de la façade, de gauche à droite (voir layout.mjs).
//
// Dimensions : unités de la scène (1 unité = 50 cm dans le laboratoire), comme deviceLayout.mjs.

import { BRANDED_EQUIPMENT, BRANDED_REELS } from './brands.mjs';

/** Catégories : couleur repère (liseré de façade) et nom. Les couleurs reprennent celles des types existants. */
export const CATEGORIES = Object.freeze({
  router: { accent: '#f97316', name: { fr: 'Routeurs', en: 'Routers' } },
  switch: { accent: '#10b981', name: { fr: 'Commutateurs', en: 'Switches' } },
  security: { accent: '#dc2626', name: { fr: 'Pare-feu', en: 'Firewalls' } },
  wireless: { accent: '#a855f7', name: { fr: 'Sans fil', en: 'Wireless' } },
  modem: { accent: '#0ea5e9', name: { fr: 'Accès Internet', en: 'Internet access' } },
  server: { accent: '#8b5cf6', name: { fr: 'Serveurs', en: 'Servers' } },
  endpoint: { accent: '#38bdf8', name: { fr: 'Postes et téléphonie', en: 'Endpoints and telephony' } },
  infrastructure: { accent: '#94a3b8', name: { fr: 'Baies et énergie', en: 'Racks and power' } },
});

/** Modules optiques : nom, couleur du levier (bail) et débit. */
export const TRANSCEIVERS = Object.freeze({
  sfp: { name: 'SFP 1G', bail: '#1d4ed8', speed: 1000 },
  'sfp+': { name: 'SFP+ 10G', bail: '#f59e0b', speed: 10000 },
  qsfp: { name: 'QSFP+ 40G', bail: '#16a34a', speed: 40000 },
});

const t = (fr, en) => ({ fr, en });

/** Accessoires de baie sans marque (brand vide : rien n'est imprimé à la place de la marque). */
const ACCESSORIES = {
  'patch-panel-24': {
    category: 'infrastructure', role: 'copper-patch', family: 'patch', units: 1, depth: 0.5, brand: '', label: 'PP-24', finish: 'black', count: 24, accessory: true,
    name: t('Panneau de brassage 24 ports', '24-port patch panel'),
    description: t('Panneau de brassage cuivre : 24 prises numérotées, bandeau d\'étiquetage.', 'Copper patch panel: 24 numbered jacks, labelling strip.'),
  },
  'fiber-panel-24': {
    category: 'infrastructure', role: 'fiber-patch', family: 'fiber', units: 1, depth: 0.9, brand: '', label: 'FP-24', finish: 'black', count: 24, accessory: true,
    name: t('Panneau de brassage fibre 24 fibres', '24-fibre optical patch panel'),
    description: t('Panneau de brassage optique : 12 adaptateurs LC duplex (24 fibres) fermés par des bouchons antipoussière.', 'Optical patch panel: 12 duplex LC adapters (24 fibres) closed with dust caps.'),
  },
  'cable-manager-1u': {
    category: 'infrastructure', role: 'cable-management', family: 'cable', units: 1, depth: 0.5, brand: '', label: 'CM-1U', finish: 'black', accessory: true,
    name: t('Passe-câbles 1U', '1U cable manager'),
    description: t('Panneau passe-câbles horizontal à anneaux : range les cordons de brassage.', 'Horizontal cable management panel with rings: keeps the patch cords tidy.'),
  },
  'shelf-2u': {
    category: 'infrastructure', role: 'shelf', family: 'shelf', units: 2, depth: 1.6, brand: '', label: 'SH-2U', finish: 'dark', accessory: true,
    name: t('Tablette de baie 2U', '2U rack shelf'),
    description: t('Tablette ventilée pour les boîtiers sans oreilles de fixation (routeur d\'agence, pare-feu de bureau, modem).', 'Vented shelf for boxes without mounting ears (branch router, desktop firewall, modem).'),
  },
  'pdu-1u': {
    category: 'infrastructure', role: 'pdu', family: 'pdu', units: 1, depth: 0.5, brand: '', label: 'PD-8', finish: 'black', count: 8, accessory: true,
    name: t('Multiprise de baie 1U', '1U rack PDU'),
    description: t('Unité de distribution électrique 1U : 8 prises C13, disjoncteur et ampèremètre.', '1U power distribution unit: 8 C13 outlets, breaker and ammeter.'),
  },
  'pdu-vertical': {
    category: 'infrastructure', role: 'pdu', family: 'pdu', units: 0, size: [0.12, 1.9, 0.12], depth: 0.12, brand: '', label: 'PV-24', finish: 'black', count: 24, vertical: true, accessory: true,
    name: t('Multiprise verticale 0U', 'Vertical 0U PDU'),
    description: t('Multiprise verticale 0U fixée à l\'arrière de la baie : 24 prises C13 sans prendre d\'emplacement U.', 'Vertical 0U PDU fixed at the back of the rack: 24 C13 outlets that take no U space.'),
  },
};

/** Fiches des équipements. Les clés sont les identifiants utilisés par les plans des salles. */
export const EQUIPMENT = Object.freeze({ ...ACCESSORIES, ...BRANDED_EQUIPMENT });

/**
 * Bobines de câble de la salle des câbles (brands.mjs) : marque, gamme, couleur de la gaine, fibre ou non, et `sim` :
 * le câble de la simulation équivalent (src/scripts/sim/catalog.mjs, CABLES), qu'on branche dans le labo. null : pas d'équivalent.
 */
export const CABLE_REELS = BRANDED_REELS;

/** Câble de la simulation qu'une bobine permet de brancher dans le labo (null si elle n'en a pas). */
export const simCableOf = (reelId) => (CABLE_REELS[reelId] && CABLE_REELS[reelId].sim) || null;

/** Identifiants dans l'ordre du catalogue. */
export const EQUIPMENT_IDS = Object.freeze(Object.keys(EQUIPMENT));

/**
 * Modèle de la simulation que Steve installe dans le labo quand il emporte cet équipement : `carry` (l'équipement garde son
 * apparence, mais le labo en installe l'équivalent simulé). null : pas d'équivalent (point d'accès, modem, téléphone, accessoire).
 */
export function labModelOf(id) {
  const spec = equipmentOf(id);
  return spec.carry || spec.ref || null;
}

/** Fiche d'un équipement (erreur claire si l'identifiant est inconnu). */
export function equipmentOf(id) {
  const spec = EQUIPMENT[id];
  if (!spec) throw new Error(`Équipement inconnu : « ${id} »`);
  return spec;
}

/** Équipements d'une catégorie. */
export function equipmentOfCategory(category) {
  return EQUIPMENT_IDS.filter((id) => EQUIPMENT[id].category === category);
}

/** Équipements d'une salle (brands.mjs) et d'une marque, dans l'ordre du catalogue. */
export function equipmentOfRoom(room, maker = null) {
  return EQUIPMENT_IDS.filter((id) => EQUIPMENT[id].room === room && (maker === null || EQUIPMENT[id].maker === maker));
}
