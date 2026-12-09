// Les mains de Steve en VR : ce que font les doigts de l'utilisateur, lu sur le casque.
//
//   - MAINS SUIVIES (hand-tracking) : le casque donne les 25 articulations de chaque main (WebXR
//     Hand Input). On en tire l'angle de chaque phalange (flexion vers la paume), celui du pouce,
//     l'écart entre le pouce et l'index (pincer) et la fermeture de la main (poing).
//   - MANETTES : pas d'articulations, mais les boutons disent où sont les doigts : l'index sur la
//     gâchette, les trois autres doigts sur la poignée, le pouce sur les boutons.
//
// Le résultat a la forme qu'attendent les mains dessinées (labHands.mjs, track) : trois angles par
// doigt (de l'index à l'auriculaire), deux pour le pouce, en radians, positifs vers la paume.
//
// Module pur (positions [x, y, z], pas de Three.js) : testé dans src/scripts/tests/handPose.test.mjs.

/** Les 25 articulations d'une main WebXR, dans l'ordre de la spécification. */
export const JOINTS = Object.freeze([
  'wrist',
  'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip',
  ...['index', 'middle', 'ring', 'pinky'].flatMap((finger) => ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((bone) => `${finger}-finger-${bone}`)),
]);
const FINGERS = ['index', 'middle', 'ring', 'pinky'];

/** Angles des trois phalanges pour une main fermée de `curl` (0 … 1) : la même règle que l'écran (labHands.mjs, bend). */
export const CURL_ANGLES = Object.freeze([1.05, 1.25, 0.9]);
export const THUMB_ANGLES = Object.freeze([0.7, 0.8]);
const FULL = CURL_ANGLES.reduce((a, b) => a + b, 0);

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a) => Math.hypot(a[0], a[1], a[2]);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Flexion de l'os `b` par rapport à l'os `a` (radians), positive vers la paume. `side` : l'axe x du
 * poignet (WebXR : -z le long des doigts, +y le dos de la main ; une flexion tourne autour de -x).
 */
function flexion(a, b, side) {
  const c = cross(a, b);
  const angle = Math.atan2(length(c), dot(a, b));
  return -dot(c, side) >= 0 ? angle : -angle;
}

/**
 * Lit une main suivie. `joints` : position de chaque articulation (nom WebXR → [x, y, z]) ; `side` :
 * l'axe x du poignet (orientation de l'articulation « wrist »).
 * @returns {{ fingers: number[][], thumb: number[], curl: number[], grip: number, pinch: number }|null}
 *   curl : fermeture de chaque doigt (0 … 1) ; grip : celle du majeur, de l'annulaire et de l'auriculaire ;
 *   pinch : distance du bout du pouce au bout de l'index (m)
 */
export function readHand(joints, side) {
  if (!joints || JOINTS.some((name) => !joints[name])) return null;
  const fingers = FINGERS.map((finger) => {
    const at = (bone) => joints[`${finger}-finger-${bone}`];
    const bones = [
      sub(at('phalanx-proximal'), at('metacarpal')),
      sub(at('phalanx-intermediate'), at('phalanx-proximal')),
      sub(at('phalanx-distal'), at('phalanx-intermediate')),
      sub(at('tip'), at('phalanx-distal')),
    ];
    return [0, 1, 2].map((i) => clamp(flexion(bones[i], bones[i + 1], side), -0.25, 1.8));
  });
  const thumbBones = [
    sub(joints['thumb-phalanx-proximal'], joints['thumb-metacarpal']),
    sub(joints['thumb-phalanx-distal'], joints['thumb-phalanx-proximal']),
    sub(joints['thumb-tip'], joints['thumb-phalanx-distal']),
  ];
  // Le pouce plie autour d'un autre axe que les doigts : on garde l'angle, sans son sens.
  const thumb = [0, 1].map((i) => clamp(Math.atan2(length(cross(thumbBones[i], thumbBones[i + 1])), dot(thumbBones[i], thumbBones[i + 1])), 0, 1.3));
  const curl = fingers.map((angles) => clamp(angles.reduce((a, b) => a + b, 0) / FULL, 0, 1));
  const grip = (curl[1] + curl[2] + curl[3]) / 3;
  const pinch = length(sub(joints['thumb-tip'], joints['index-finger-tip']));
  return { fingers, thumb, curl, grip, pinch };
}

/** Angles des phalanges d'un doigt fermé de `curl`. */
export const anglesOf = (curl) => CURL_ANGLES.map((k) => k * curl);

/**
 * Main posée sur une manette : où sont les doigts d'après les boutons (WebXR « xr-standard » :
 * 0 gâchette, 1 poignée, 3 et plus : joystick et boutons sous le pouce).
 * @param {{ buttons?: Array<{ value?: number, pressed?: boolean, touched?: boolean }> }} gamepad
 */
export function controllerHand(gamepad) {
  const buttons = (gamepad && gamepad.buttons) || [];
  const value = (i) => (buttons[i] ? clamp(Number(buttons[i].value) || (buttons[i].pressed ? 1 : 0), 0, 1) : 0);
  const trigger = value(0);
  const squeeze = value(1);
  const thumbDown = buttons.slice(3).some((b) => b && (b.touched || b.pressed));
  // Au repos, la main tient la manette : doigts enroulés autour de la poignée, index posé sur la gâchette.
  const index = 0.38 + 0.52 * trigger;
  const others = 0.72 + 0.24 * squeeze;
  const thumb = thumbDown ? 0.75 : 0.35;
  return {
    fingers: [anglesOf(index), anglesOf(others), anglesOf(others), anglesOf(others * 1.04)],
    thumb: THUMB_ANGLES.map((k) => k * thumb),
    curl: [index, others, others, others],
    grip: others,
    pinch: Infinity,
  };
}

/** Pincer : le bout du pouce et celui de l'index à moins de 2 cm (on relâche au-delà de 3,5 cm). */
export function nextPinch(pinching, distance) {
  if (!pinching && distance < 0.02) return true;
  if (pinching && distance > 0.035) return false;
  return pinching;
}

/** Fermer la main (poing) : les trois derniers doigts aux trois quarts fermés (on rouvre sous la moitié). */
export function nextFist(closed, grip) {
  if (!closed && grip > 0.72) return true;
  if (closed && grip < 0.45) return false;
  return closed;
}
