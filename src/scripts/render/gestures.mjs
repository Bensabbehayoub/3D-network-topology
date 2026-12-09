// Gestes de Steve en images clés : prendre, porter, poser un objet comme le ferait une personne.
//
// Avant, un objet glissait en une seule fois de A à B (0,3 s, un seul ralenti) : il semblait
// téléporté. Ici, chaque geste est une SUITE D'ÉTAPES, chacune avec sa durée, sa courbe
// d'accélération et ce que font les mains (« repère » : tendre la main, serrer, relâcher) :
//
//   prendre : saisie (la main se tend, les doigts se ferment, l'objet ne bouge pas encore)
//             → soulèvement (il décolle de son support) → transport (en arc jusqu'aux mains)
//             → stabilisation (il s'enfonce à peine dans les mains puis se stabilise) ;
//   poser   : décollage (il quitte les mains) → approche (jusqu'au point d'approche, déjà
//             orienté comme à l'arrivée) → alignement (un temps d'arrêt, comme on vise)
//             → descente (lente, droit dans l'axe d'approche) → relâchement (les mains s'ouvrent).
//
//   brancher : approche (la fiche devant la prise, dans son axe) → alignement (la pointe à
//             l'embouchure, un temps d'arrêt) → insertion (lente) → clic (le loquet s'enclenche)
//             → vérification (on tire un peu dessus) → relâchement ;
//   débrancher : approche → saisie → appui (sur le loquet) → retrait → transport (vers Steve) ;
//   visser (baie) : outil (le tournevis sort de la poche) → pour chaque vis : approche → engagement
//             (la pointe dans l'empreinte) → vissage (quarts de tour du poignet, la vis avance ; entre
//             deux, le poignet revient sans la vis) → retrait ; → rangement (le tournevis retourne en poche).
//
// Le point d'approche est un décalage depuis la place finale : au-dessus pour une table ; l'étape
// des baies (montage le long des rails) donnera un axe horizontal, devant la baie.
//
// Les durées s'allongent avec la distance et avec le poids de l'objet (sa taille sert d'indice) :
// un serveur se porte plus lentement qu'un petit routeur. Pour prendre, la saisie dure le temps que
// les MAINS mettent à aller jusqu'à l'objet (labHands.mjs les y amène) ; ensuite elles ne le lâchent
// plus : l'objet et les mains bougent ensemble.
//
// solveArm() calcule le coude d'un bras (épaule, coude, poignet) : la main tendue entraîne tout le bras.
// bodyBend() dit quand le corps se penche (pas, flexion, accroupissement) pendant le geste, et
// carryShare() quelle part du chemin vers les mains est faite (les mains bougent avec le corps).
//
// Module pur (positions [x, y, z] et quaternions [x, y, z, w], pas de Three.js) : testé dans
// src/scripts/tests/gestures.test.mjs. labHands.mjs l'applique aux objets 3D.

/** Courbes d'accélération : t de 0 à 1 → avancement de 0 à 1. */
export const EASE = Object.freeze({
  linear: (t) => t,
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) ** 2,
  inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  // Démarrage et arrêt très doux : pour un geste précis (descente, insertion).
  gentle: (t) => t * t * (3 - 2 * t),
});

/** Classe de poids d'après la plus grande dimension (mètres) : 'light', 'medium' ou 'heavy'. */
export function weightClass(size = [0, 0, 0]) {
  const largest = Math.max(...size.map((v) => Math.abs(v) || 0));
  if (largest < 0.25) return 'light';
  if (largest < 0.5) return 'medium';
  return 'heavy';
}
const SLOWER = { light: 1, medium: 1.2, heavy: 1.45 };

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const length = (a) => Math.hypot(a[0], a[1], a[2]);
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Interpolation sphérique de deux quaternions [x, y, z, w] (chemin le plus court, résultat normé). */
export function slerp(a, b, t) {
  let [bx, by, bz, bw] = b;
  let cos = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
  if (cos < 0) { cos = -cos; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  let k0 = 1 - t;
  let k1 = t;
  if (cos < 0.9995) {
    const angle = Math.acos(cos);
    const sin = Math.sin(angle);
    k0 = Math.sin((1 - t) * angle) / sin;
    k1 = Math.sin(t * angle) / sin;
  }
  const q = [a[0] * k0 + bx * k1, a[1] * k0 + by * k1, a[2] * k0 + bz * k1, a[3] * k0 + bw * k1];
  const n = Math.hypot(...q) || 1;
  return q.map((v) => v / n);
}

/**
 * Construit un plan à partir de ses images clés : la première est le départ (durée 0), chacune des
 * suivantes dit en combien de temps on l'atteint depuis la précédente.
 * @returns {{ duration: number, keys: { at: number, p: number[], q: number[], ease: string, phase: string, cue: string }[] }}
 */
function plan(start, steps) {
  const keys = [{ at: 0, p: start.p, q: start.q, ease: 'linear', phase: steps[0].phase, cue: steps[0].cue }];
  let at = 0;
  for (const step of steps) {
    at += Math.max(1, Math.round(step.ms));
    const key = { at, p: step.p, q: step.q, ease: step.ease || 'inOut', phase: step.phase, cue: step.cue || 'none' };
    if (step.screw !== undefined) key.screw = step.screw;
    keys.push(key);
  }
  return { duration: at, keys };
}

/**
 * Prendre : l'objet va de sa place (`from`) aux mains (`to`), dans le repère des mains.
 * @param {{ from: { p: number[], q: number[] }, to: { p: number[], q: number[] }, size?: number[], up?: number[], reach?: number }} o
 *   size : taille réelle de l'objet (m) ; up : la verticale dans ce repère (par défaut +y) ;
 *   reach : distance que les mains parcourent jusqu'à l'objet (m)
 */
export function planPick({ from, to, size = [0.3, 0.1, 0.3], up = [0, 1, 0], reach = 0.4 }) {
  const slow = SLOWER[weightClass(size)];
  const lift = clamp(size[1] * 0.4, 0.035, 0.08);
  const lifted = add(from.p, scale(up, lift));
  const distance = length(sub(to.p, lifted));
  // L'arc passe au-dessus de la ligne droite : on porte l'objet, on ne le fait pas glisser.
  const middle = add(lerp(lifted, to.p, 0.5), scale(up, Math.min(0.12, distance * 0.18)));
  const halfQ = slerp(from.q, to.q, 0.45);
  const carry = clamp(220 + 420 * distance, 280, 820) * slow;
  const settle = sub(to.p, scale(up, 0.008));
  return plan(from, [
    { phase: 'saisie', cue: 'reach', p: from.p, q: from.q, ms: clamp(220 + 650 * reach, 280, 800) * slow, ease: 'linear' },
    { phase: 'saisie', cue: 'grip', p: from.p, q: from.q, ms: 140, ease: 'linear' },
    { phase: 'soulèvement', cue: 'grip', p: lifted, q: from.q, ms: 190 * slow, ease: 'out' },
    { phase: 'transport', cue: 'hold', p: middle, q: halfQ, ms: carry * 0.5, ease: 'in' },
    { phase: 'transport', cue: 'hold', p: settle, q: to.q, ms: carry * 0.5, ease: 'out' },
    { phase: 'stabilisation', cue: 'hold', p: to.p, q: to.q, ms: 130, ease: 'gentle' },
  ]);
}

/**
 * Poser : l'objet quitte les mains (`from`, repère du monde) pour sa place (`to`). Il rejoint
 * d'abord le point d'approche (`to` + `approach`) déjà orienté, marque un temps d'arrêt, puis
 * descend lentement dans l'axe d'approche.
 * @param {{ from: { p: number[], q: number[] }, to: { p: number[], q: number[] }, size?: number[], approach?: number[], up?: number[] }} o
 *   approach : décalage du point d'approche depuis la place (m) ; par défaut au-dessus, selon la hauteur
 */
export function planPlace({ from, to, size = [0.3, 0.1, 0.3], approach = null, up = [0, 1, 0] }) {
  const slow = SLOWER[weightClass(size)];
  const offset = approach || scale(up, clamp(size[1] * 0.6 + 0.04, 0.06, 0.16));
  const raised = add(from.p, scale(up, 0.025));
  const above = add(to.p, offset);
  const travel = length(sub(above, raised));
  const insert = length(offset);
  return plan(from, [
    { phase: 'décollage', cue: 'reach', p: raised, q: from.q, ms: 110, ease: 'out' },
    { phase: 'approche', cue: 'reach', p: above, q: to.q, ms: clamp(240 + 380 * travel, 280, 900) * slow, ease: 'inOut' },
    { phase: 'alignement', cue: 'reach', p: above, q: to.q, ms: 110 * slow, ease: 'linear' },
    { phase: 'descente', cue: 'push', p: to.p, q: to.q, ms: clamp(160 + 1500 * insert, 200, 520) * slow, ease: 'gentle' },
    { phase: 'relâchement', cue: 'release', p: to.p, q: to.q, ms: 140, ease: 'linear' },
  ]);
}

/**
 * Brancher une fiche (RJ45, LC) : la main l'amène devant la prise, déjà dans son axe (approche),
 * la présente à l'entrée et marque un temps d'arrêt, la pointe au bord de l'embouchure
 * (alignement), l'enfonce lentement (insertion) jusqu'au CLIC du loquet (elle va un peu trop
 * loin, puis le loquet la retient), tire légèrement dessus pour vérifier qu'elle tient
 * (vérification), puis la lâche (relâchement). Les positions sont celles de la FICHE (son origine
 * est au point de branchement quand elle est enfoncée).
 * @param {{ port: number[], out: number[], q: number[], reach?: number }} o
 *   port : point de branchement ; out : direction de sortie de la prise (normée) ; q : orientation
 *   de la fiche branchée ; reach : distance que la main parcourt jusqu'à la prise (m)
 */
export function planPlug({ port, out, q, reach = 0.4 }) {
  const at = (d) => add(port, scale(out, d));
  return plan({ p: at(0.07), q }, [
    { phase: 'approche', cue: 'reach', p: at(0.07), q, ms: clamp(280 + 650 * reach, 360, 900), ease: 'linear' },
    { phase: 'alignement', cue: 'reach', p: at(0.022), q, ms: 240, ease: 'gentle' },
    { phase: 'alignement', cue: 'reach', p: at(0.02), q, ms: 120, ease: 'linear' },
    { phase: 'insertion', cue: 'push', p: at(0.003), q, ms: 300, ease: 'gentle' },
    { phase: 'clic', cue: 'push', p: at(-0.002), q, ms: 55, ease: 'in' },
    { phase: 'clic', cue: 'push', p: port, q, ms: 70, ease: 'out' },
    { phase: 'vérification', cue: 'tug', p: at(0.0025), q, ms: 110, ease: 'inOut' },
    { phase: 'vérification', cue: 'tug', p: port, q, ms: 100, ease: 'inOut' },
    { phase: 'relâchement', cue: 'release', p: port, q, ms: 180, ease: 'linear' },
  ]);
}

/**
 * Débrancher : la main va pincer la fiche dans sa prise (approche, saisie), enfonce le loquet
 * (appui : la fiche s'enfonce d'un rien), la tire (retrait : elle résiste un instant puis vient),
 * puis la rapporte (transport : la main reprend sa place, la fiche entre les doigts).
 * Mêmes paramètres que planPlug.
 */
export function planUnplug({ port, out, q, reach = 0.4 }) {
  const at = (d) => add(port, scale(out, d));
  return plan({ p: port, q }, [
    { phase: 'approche', cue: 'reach', p: port, q, ms: clamp(280 + 650 * reach, 360, 900), ease: 'linear' },
    { phase: 'saisie', cue: 'grip', p: port, q, ms: 140, ease: 'linear' },
    { phase: 'appui', cue: 'press', p: at(-0.0015), q, ms: 120, ease: 'out' },
    { phase: 'retrait', cue: 'press', p: at(0.01), q, ms: 170, ease: 'in' },
    { phase: 'retrait', cue: 'grip', p: at(0.08), q, ms: 230, ease: 'out' },
    { phase: 'transport', cue: 'hold', p: at(0.08), q, ms: 420, ease: 'linear' },
  ]);
}

/** Produit de deux quaternions [x, y, z, w] (a puis b, dans le repère de a). */
function multiply(a, b) {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}
/** Rotation d'angle `a` autour de l'axe z (celui du tournevis). */
const aroundZ = (a) => [0, 0, Math.sin(a / 2), Math.cos(a / 2)];

/** Une vis sort de cette longueur (m) avant d'être serrée. */
export const SCREW_TRAVEL = 0.005;
/** Tours de poignet pour serrer une vis (un quart de tour chacun). */
export const SCREW_TWISTS = 2;
// Un tour de poignet : un quart de tour (la vis tourne d'autant). Au total un demi-tour : l'empreinte
// cruciforme finit dans la même position que sur l'équipement installé.
const TWIST = Math.PI / 2;
const REGRIP = -0.3; // le poignet revient un peu en arrière (sans la vis) avant le tour suivant

/**
 * Visser un équipement dans sa baie, vis après vis. Les positions sont celles de la POINTE du
 * tournevis ; `q` l'oriente vers les vis (son axe z sort de la vis, comme `out`), le tour de
 * poignet tourne autour de cet axe. Chaque vis dépasse de SCREW_TRAVEL au départ et rentre à
 * chaque tour de poignet ; la pointe la suit.
 * @param {{ screws: number[][], out: number[], q: number[] }} o
 *   screws : têtes des vis une fois serrées (dans l'ordre du vissage) ; out : direction de sortie
 */
export function planScrews({ screws, out, q }) {
  const at = (p, d) => add(p, scale(out, d));
  // Angle compté dans le sens des aiguilles d'une montre, vu de face (le sens qui serre) : autour de -z.
  const turned = (a) => multiply(q, aroundZ(-a));
  const first = screws[0];
  const steps = [{ phase: 'outil', cue: 'tool', p: at(first, 0.05), q: turned(REGRIP), ms: 420, ease: 'linear' }];
  screws.forEach((head, screw) => {
    const travel = screw === 0 ? 0 : length(sub(head, screws[screw - 1]));
    steps.push({ phase: 'approche', cue: 'hold', p: at(head, 0.03), q: turned(REGRIP), ms: screw === 0 ? 200 : clamp(180 + 700 * travel, 220, 440), screw });
    steps.push({ phase: 'engagement', cue: 'hold', p: at(head, SCREW_TRAVEL), q: turned(REGRIP), ms: 130, ease: 'gentle', screw });
    for (let k = 1; k <= SCREW_TWISTS; k += 1) {
      const depth = SCREW_TRAVEL * (1 - k / SCREW_TWISTS);
      steps.push({ phase: 'vissage', cue: 'twist', p: at(head, depth), q: turned(REGRIP + TWIST), ms: 180, ease: 'inOut', screw });
      if (k < SCREW_TWISTS) steps.push({ phase: 'vissage', cue: 'regrip', p: at(head, depth), q: turned(REGRIP), ms: 90, ease: 'inOut', screw });
    }
    steps.push({ phase: 'retrait', cue: 'hold', p: at(head, 0.03), q: turned(REGRIP), ms: 110, ease: 'out', screw });
  });
  steps.push({ phase: 'rangement', cue: 'tool', p: at(screws[screws.length - 1], 0.03), q: turned(REGRIP), ms: 420, ease: 'linear' });
  return plan({ p: at(first, 0.05), q: turned(REGRIP) }, steps);
}

/**
 * Vis numéro `screw` : part serrée (0 … 1) et angle dont elle a tourné (rad), au temps `ms`.
 * Elle ne tourne que pendant les tours de poignet (pas quand le poignet revient).
 */
export function screwState({ keys }, ms, screw) {
  let done = 0;
  let total = 0;
  for (let i = 1; i < keys.length; i += 1) {
    const key = keys[i];
    if (key.screw !== screw || key.cue !== 'twist') continue;
    const span = key.at - keys[i - 1].at;
    total += span;
    done += span * EASE.inOut(clamp((ms - keys[i - 1].at) / span, 0, 1));
  }
  const share = total ? done / total : 0;
  return { share, angle: share * SCREW_TWISTS * TWIST };
}

/**
 * Le tournevis dans le geste de vissage : 0 en poche … 1 en main, devant les vis. Il sort pendant
 * l'outil, rentre pendant le rangement (labHands.mjs fait passer la main par la poche).
 */
export function toolShare(plan, ms) {
  const out = progress(span(plan, (k) => k.phase === 'outil'), ms);
  const back = progress(span(plan, (k) => k.phase === 'rangement'), ms);
  return { out, back };
}

/**
 * Où en est le geste au temps `ms` (depuis son début). `step` : avancement (0 … 1) dans l'image
 * clé en cours, avant la courbe d'accélération (les mains s'en servent pour aller vers l'objet).
 * @returns {{ p: number[], q: number[], phase: string, cue: string, step: number, done: boolean }}
 */
export function samplePlan({ duration, keys }, ms) {
  if (ms <= 0) return { p: keys[0].p, q: keys[0].q, phase: keys[1].phase, cue: keys[1].cue, step: 0, done: false };
  if (ms >= duration) {
    const last = keys[keys.length - 1];
    return { p: last.p, q: last.q, phase: last.phase, cue: last.cue, step: 1, done: true };
  }
  let i = 1;
  while (keys[i].at < ms) i += 1;
  const a = keys[i - 1];
  const b = keys[i];
  const step = (ms - a.at) / (b.at - a.at);
  const k = (EASE[b.ease] || EASE.linear)(step);
  return { p: lerp(a.p, b.p, k), q: slerp(a.q, b.q, k), phase: b.phase, cue: b.cue, step, done: false };
}

/** Début et fin (ms) des images clés qui vérifient `test`, ou null. */
function span({ keys }, test) {
  let start = null;
  let end = null;
  for (let i = 1; i < keys.length; i += 1) {
    if (!test(keys[i])) continue;
    if (start === null) start = keys[i - 1].at;
    end = keys[i].at;
  }
  return start === null ? null : [start, end];
}
const progress = (range, ms) => (range ? clamp((ms - range[0]) / Math.max(1, range[1] - range[0]), 0, 1) : 0);

/**
 * Le corps dans le geste (0 debout … 1 penché vers l'objet). Une personne ne tend pas seulement
 * les bras : elle fait un pas, se penche, s'accroupit vers ce qu'elle prend ou pose.
 *   prendre : il se penche pendant que les mains vont à l'objet, reste penché pour saisir et
 *             soulever, puis se redresse pendant le transport ;
 *   poser   : il se penche pendant l'approche et le reste jusqu'au relâchement (labHands.mjs le
 *             redresse ensuite, quand les mains reviennent).
 */
export function bodyBend(plan, ms) {
  const down = span(plan, (k) => k.cue === 'reach' && k.phase !== 'décollage');
  const up = span(plan, (k) => k.phase === 'transport');
  return EASE.inOut(progress(down, ms)) * (1 - EASE.inOut(progress(up, ms)));
}

/**
 * Part du trajet vers les mains déjà faite (0 … 1), pendant le transport et la stabilisation :
 * les mains bougent avec Steve (il se redresse, se tourne), l'objet doit les rejoindre là où
 * elles SONT, pas là où elles étaient au début du geste.
 */
export function carryShare(plan, ms) {
  return EASE.inOut(progress(span(plan, (k) => k.phase === 'transport' || k.phase === 'stabilisation'), ms));
}

/** Part de la descente (insertion) déjà faite (0 … 1) : Steve avance avec l'équipement qu'il pousse. */
export function insertShare(plan, ms) {
  return EASE.gentle(progress(span(plan, (k) => k.phase === 'descente'), ms));
}

/**
 * Part de la main qui suit le geste (0 : sa pose de base … 1 : sur la fiche) : elle y va pendant
 * l'approche et revient pendant le transport (brancher, débrancher).
 */
export function handShare(plan, ms) {
  const going = EASE.inOut(progress(span(plan, (k) => k.phase === 'approche'), ms));
  const back = EASE.inOut(progress(span(plan, (k) => k.phase === 'transport'), ms));
  return going * (1 - back);
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const normalize = (a) => scale(a, 1 / (length(a) || 1));

/**
 * Bras à deux segments (épaule → coude → poignet) : où mettre le coude pour que le poignet
 * atteigne `wrist`. Le coude se plie du côté de `pole` (vers le bas et l'extérieur, comme un bras
 * humain). Hors de portée, le bras se tend au maximum dans la direction voulue : `wrist` rendu
 * est alors le point atteint, et `short` dit de combien il manque.
 * @returns {{ elbow: number[], wrist: number[], short: number }}
 */
export function solveArm(shoulder, wrist, upper, fore, pole) {
  const toWrist = sub(wrist, shoulder);
  const wanted = length(toWrist);
  const dir = wanted > 1e-6 ? scale(toWrist, 1 / wanted) : [0, 0, -1];
  const reach = (upper + fore) * 0.999;
  const d = clamp(wanted, Math.abs(upper - fore) + 1e-3, reach);
  const reached = add(shoulder, scale(dir, d));
  const along = (upper * upper - fore * fore + d * d) / (2 * d);
  const height = Math.sqrt(Math.max(0, upper * upper - along * along));
  let bend = sub(pole, scale(dir, dot(pole, dir)));
  if (length(bend) < 1e-6) bend = [0, -1, 0];
  const elbow = add(add(shoulder, scale(dir, along)), scale(normalize(bend), height));
  return { elbow, wrist: reached, short: Math.max(0, wanted - reach) };
}
