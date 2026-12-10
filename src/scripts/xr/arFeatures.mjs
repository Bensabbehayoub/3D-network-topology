// Réalité augmentée : ce que la session `immersive-ar` demande, et les calculs qui transforment ce que fournit
// l'appareil (impacts, plans, maillages, lumière, profondeur, image repérée) en décisions pour la scène.
//
// Module pur (positions [x, y, z], matrices en tableaux de 16 nombres, aucun accès au navigateur ni à Three.js) :
// testé dans src/scripts/tests/arFeatures.test.mjs. La partie qui touche la session et la scène est dans ar.mjs.
//
// Une seule règle : chaque fonction de la WebXR Device API qui a un sens en réalité augmentée est demandée en
// FACULTATIF. Un appareil qui ne la fournit pas ouvre quand même la session, et l'application fait sans.

/**
 * Fonctions facultatives de la session AR (ordre sans importance).
 *   hit-test           Hit Test Module : où le regard, une manette ou un doigt touche une surface réelle ;
 *   anchors            Anchors Module : la maquette accrochée au réel (et retrouvée d'une visite à l'autre) ;
 *   plane-detection    Plane Detection : tables, sols et murs détectés, dessinés en filigrane ;
 *   mesh-detection     Mesh Detection : la pièce en maillage (meubles, objets), dessinée en fil de fer ;
 *   light-estimation   Lighting Estimation : la lumière de la pièce éclaire la maquette ;
 *   depth-sensing      Depth Sensing : distance au réel, une maquette cachée derrière un objet le signale ;
 *   dom-overlay        DOM Overlays : sur un téléphone, les boutons HTML restent par-dessus la vue AR ;
 *   image-tracking     Image Tracking : poser la maquette sur un repère imprimé ;
 *   hand-tracking      Hand Input : pincer pour poser, comme en VR ;
 *   local-floor, unbounded  espaces de référence (grands espaces, niveau du sol).
 */
export const AR_OPTIONAL_FEATURES = Object.freeze([
  'local-floor', 'unbounded', 'hit-test', 'anchors', 'plane-detection', 'mesh-detection', 'light-estimation',
  'depth-sensing', 'dom-overlay', 'image-tracking', 'hand-tracking',
]);

/** Espaces de référence de base en AR, du préféré au repli : `unbounded` (marcher dans un grand espace), puis le sol. */
export const AR_SPACES = Object.freeze(['unbounded', 'local-floor', 'local']);

/** Largeur de la maquette posée sur une table (m) et bornes du réglage. */
export const MODEL_WIDTH = Object.freeze({ initial: 0.6, min: 0.2, max: 3 });

/** Largeur réelle du repère imprimé (m) : une feuille A4, repère de 18 cm. */
export const MARKER_WIDTH = 0.18;

/**
 * Le reste de XRSessionInit pour l'AR : la racine du DOM Overlay, les préférences de Depth Sensing (CPU d'abord : on lit
 * des distances ; les deux formats de données), les images à repérer.
 * @param {{ overlay?: Element|null, images?: { image: ImageBitmap, widthInMeters: number }[] }} o
 */
export function arSessionInit({ overlay = null, images = [] } = {}) {
  const init = {
    depthSensing: {
      usagePreference: ['cpu-optimized', 'gpu-optimized'],
      dataFormatPreference: ['luminance-alpha', 'float32', 'unsigned-short'],
    },
  };
  if (overlay) init.domOverlay = { root: overlay };
  if (images.length) init.trackedImages = images;
  return init;
}

/**
 * Stratégie d'impact (hit-test) pour une source d'entrée, d'après XRInputSource.targetRayMode :
 *   'screen'           un doigt sur l'écran (téléphone) : source transitoire (requestHitTestSourceForTransientInput) ;
 *   'transient-pointer' regard + pincement (Vision Pro…) : idem, profil générique ;
 *   'tracked-pointer'  une manette ou une main suivie : rayon de la manette (XRRay le long de -z) ;
 *   'gaze'             le casque seul : rayon du regard (espace `viewer`).
 */
export function hitStrategy(targetRayMode) {
  if (targetRayMode === 'screen') return { kind: 'transient', profile: 'generic-touchscreen' };
  if (targetRayMode === 'transient-pointer') return { kind: 'transient', profile: 'generic-transient-pointer' };
  if (targetRayMode === 'tracked-pointer') return { kind: 'ray' };
  return { kind: 'viewer' };
}

/** Types d'entités que l'impact peut toucher (Hit Test Module) : plans, points et maillages détectés. */
export const HIT_ENTITIES = Object.freeze(['plane', 'point', 'mesh']);

// ------------------------------------------------------------------ poser la maquette

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);

/** Position et orientation d'une matrice de pose WebXR (colonnes, 16 nombres) : { position, yaw, up }. */
export function poseOf(matrix) {
  const m = matrix;
  const position = [m[12], m[13], m[14]];
  const up = [m[4], m[5], m[6]]; // axe y local : la normale de la surface touchée
  const forward = [-m[8], -m[9], -m[10]];
  return { position, up, yaw: Math.atan2(-forward[0], -forward[2]) };
}

/** Une surface est-elle assez horizontale pour y poser la maquette (normale à moins de `degrees` de la verticale) ? */
export function isHorizontal(up, degrees = 25) {
  const l = len(up) || 1;
  return up[1] / l >= Math.cos((degrees * Math.PI) / 180);
}

/**
 * Où et comment poser la maquette : sur l'impact, tournée vers l'utilisateur (cap de la tête vers le point).
 * @param {number[]} hit  position de l'impact
 * @param {number[]} head position de la tête
 * @returns {{ position: number[], yaw: number }}
 */
export function placementFacing(hit, head) {
  const toHead = sub(head, hit);
  return { position: [...hit], yaw: Math.atan2(toHead[0], toHead[2]) };
}

/** Échelle de la maquette : la topologie (largeur `span` en unités de la scène) tient dans `width` mètres. */
export const modelScale = (span, width = MODEL_WIDTH.initial) => width / Math.max(span, 1e-6);

/** Nouvelle largeur après un réglage (×1,25 ou ÷1,25), bornée. */
export function resizeWidth(width, steps) {
  const next = width * 1.25 ** steps;
  return Math.min(MODEL_WIDTH.max, Math.max(MODEL_WIDTH.min, next));
}

// ------------------------------------------------------------------ plans et maillages détectés

/** Couleur d'un plan détecté d'après son orientation et son étiquette (XRPlane.orientation, semanticLabel). */
export function planeStyle(plane) {
  const label = plane.semanticLabel || '';
  if (/table|desk/i.test(label)) return { color: 0x34d399, label };
  if (plane.orientation === 'vertical' || /wall|door|window/i.test(label)) return { color: 0x60a5fa, label };
  if (/floor/i.test(label)) return { color: 0xfbbf24, label };
  return { color: 0xa78bfa, label };
}

/** Contour d'un plan (XRPlane.polygon, points dans le plan y = 0) en liste [x, y, z, …] fermée. */
export function planeOutline(polygon) {
  const points = Array.from(polygon || []);
  if (points.length < 3) return [];
  const out = [];
  for (const p of [...points, points[0]]) out.push(p.x, p.y || 0, p.z);
  return out;
}

/** Surface d'un plan (m²) d'après son contour (formule du lacet dans le plan xz). */
export function planeArea(polygon) {
  const points = Array.from(polygon || []);
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.z - b.x * a.z;
  }
  return Math.abs(area) / 2;
}

/** Arêtes uniques d'un maillage détecté (XRMesh.indices, triangles) : paires d'indices, pour un fil de fer léger. */
export function meshEdges(indices) {
  const seen = new Set();
  const edges = [];
  const list = Array.from(indices || []);
  for (let i = 0; i + 2 < list.length; i += 3) {
    const tri = [list[i], list[i + 1], list[i + 2]];
    for (let k = 0; k < 3; k += 1) {
      const a = tri[k];
      const b = tri[(k + 1) % 3];
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push(a, b);
    }
  }
  return edges;
}

// ------------------------------------------------------------------ lumière de la pièce

/**
 * Lumière principale estimée (XRLightEstimate) → réglages d'une lumière directionnelle.
 *   primaryLightDirection : direction VERS la lumière ; primaryLightIntensity : couleur × intensité (RVB linéaire).
 * @returns {{ direction: number[], color: number[], intensity: number, sh: number[]|null }|null}
 */
export function lightFromEstimate(estimate) {
  if (!estimate || !estimate.primaryLightDirection || !estimate.primaryLightIntensity) return null;
  const d = estimate.primaryLightDirection;
  const i = estimate.primaryLightIntensity;
  const direction = [d.x, d.y, d.z];
  const l = len(direction) || 1;
  const rgb = [Math.max(0, i.x), Math.max(0, i.y), Math.max(0, i.z)];
  const peak = Math.max(...rgb);
  const sh = estimate.sphericalHarmonicsCoefficients && estimate.sphericalHarmonicsCoefficients.length >= 27
    ? Array.from(estimate.sphericalHarmonicsCoefficients).slice(0, 27) : null;
  return {
    direction: direction.map((v) => v / l),
    color: peak > 0 ? rgb.map((v) => v / peak) : [1, 1, 1],
    // Luminance relative (Rec. 709), ramenée à l'échelle des lumières de la scène (le soleil vaut 2,4 en vue classique).
    intensity: Math.min(6, 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]),
    sh,
  };
}

// ------------------------------------------------------------------ profondeur

/**
 * La maquette est-elle cachée par un objet réel ? Vrai si le réel (Depth Sensing, au centre de la vue) est plus proche
 * que la maquette, avec une marge.
 */
export function occluded(realDepth, modelDistance, margin = 0.05) {
  if (!(realDepth > 0) || !(modelDistance > 0)) return false;
  return realDepth + margin < modelDistance;
}

// ------------------------------------------------------------------ repère imprimé

/**
 * Motif du repère à imprimer (Image Tracking) : une grille de `n` × `n` cases noires et blanches, asymétrique (le
 * navigateur doit pouvoir l'orienter) et riche en coins. Déterministe : le même repère à chaque visite.
 * @returns {boolean[][]} vrai = case noire
 */
export function markerPattern(n = 8) {
  const grid = [];
  let seed = 0x3d17;
  for (let y = 0; y < n; y += 1) {
    const row = [];
    for (let x = 0; x < n; x += 1) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const border = x === 0 || y === 0 || x === n - 1 || y === n - 1;
      row.push(border || (seed >> 16) % 2 === 1);
    }
    grid.push(row);
  }
  // Coin d'orientation : un bloc blanc en haut à gauche, à l'intérieur du cadre.
  grid[1][1] = false; grid[1][2] = false; grid[2][1] = false;
  return grid;
}

// ------------------------------------------------------------------ bilan de la session

/**
 * Ce que la session AR a réellement fourni (panneau « Technologies ») : fonctions accordées, mode de mélange avec le réel,
 * mode d'interaction, DOM Overlay, profondeur, et ce qui a été vu (impacts, plans, maillages, ancres, lumière, image).
 */
export function arCapabilities(session, seen = {}) {
  const features = Array.isArray(session.enabledFeatures) ? [...session.enabledFeatures].sort() : null;
  return {
    features,
    blend: session.environmentBlendMode || null,
    interaction: session.interactionMode || null,
    overlay: session.domOverlayState ? session.domOverlayState.type : null,
    depth: session.depthUsage ? { usage: session.depthUsage, format: session.depthDataFormat || null } : null,
    keyboard: typeof session.isSystemKeyboardSupported === 'boolean' ? session.isSystemKeyboardSupported : null,
    hits: seen.hits || 0,
    planes: seen.planes || 0,
    meshes: seen.meshes || 0,
    anchors: seen.anchors || 0,
    persistent: !!seen.persistent,
    light: !!seen.light,
    depthRead: !!seen.depthRead,
    image: !!seen.image,
    space: seen.space || null,
  };
}
