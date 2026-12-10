// Manipulation directe en VR : la géométrie, à partir de ce que WebXR donne des mains (positions, orientations).
// Module pur (tableaux [x, y, z], quaternions [x, y, z, w]) : testé dans src/scripts/tests/directMath.test.mjs.
// Utilisé par directHands.mjs.

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Produit de quaternions a × b, et conjugué (inverse d'un quaternion normé). */
const mul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const conj = (q) => [-q[0], -q[1], -q[2], q[3]];

/**
 * De combien la main a tourné autour de `axis` (normé) entre deux orientations (XRPose de la poignée ou de
 * l'articulation « wrist ») : angle signé, en radians, positif dans le sens direct autour de `axis`.
 * Seule la composante autour de l'axe compte (décomposition « swing-twist »).
 */
export function twistAbout(previous, current, axis) {
  let q = mul(current, conj(previous)); // rotation de l'image précédente à celle-ci (repère du monde)
  if (q[3] < 0) q = q.map((v) => -v); // chemin le plus court
  const along = dot([q[0], q[1], q[2]], axis);
  return 2 * Math.atan2(along, q[3]);
}

/**
 * Serrer une vis vue de face, c'est tourner dans le sens des aiguilles d'une montre en la regardant : autour de
 * -out (out : la direction dans laquelle la vis sort de la façade). Retourne l'angle qui serre (positif) ou desserre.
 */
export const tighteningAbout = (previous, current, out) => -twistAbout(previous, current, out);

/**
 * Guidage sur les rails d'une baie. `local` : le centre de l'équipement tenu, dans le repère de la baie (x en travers,
 * y en haut, z vers l'avant : sa façade) ; `frontZ` : là où s'arrête sa façade une fois installé ; `depth` : sa
 * profondeur (m). Il est guidé s'il est dans l'axe (moins de `tolerance` en travers) et devant l'emplacement (pas
 * plus loin qu'une profondeur et demie). `d` : ce qui reste à pousser (0 : en butée).
 * @returns {{ guided: boolean, d: number }}
 */
export function railGuide(local, frontZ, depth, tolerance = 0.12) {
  const finalZ = frontZ - depth / 2; // centre de l'équipement installé
  const d = local[2] - finalZ;
  const guided = Math.abs(local[0]) < tolerance && d > -0.03 && d < depth * 1.5;
  return { guided, d: clamp(d, 0, depth * 1.5) };
}

/**
 * Guidage d'une fiche dans une prise. `origin` : le point de la fiche qui arrive au fond de la prise une fois
 * branchée ; `axis` : l'axe de la fiche (vers le câble) ; `port`, `out` : le point de branchement et la direction
 * de sortie de la prise. La fiche est guidée si elle est dans l'axe (écart de moins de `lateral`, angle de moins
 * de `maxAngle`) et pas trop loin (`reach`). `depth` : ce qui reste à enfoncer (0 : branchée).
 * @returns {{ guided: boolean, depth: number, offset: number, angle: number }}
 */
export function plugGuide(origin, axis, port, out, { lateral = 0.025, maxAngle = 0.7, reach = 0.06 } = {}) {
  const v = sub(origin, port);
  const depth = dot(v, out);
  const side = sub(v, out.map((c) => c * depth));
  const offset = len(side);
  const angle = Math.acos(clamp(dot(axis, out) / (len(axis) * len(out) || 1), -1, 1));
  const guided = offset < lateral && angle < maxAngle && depth > -0.01 && depth < reach;
  return { guided, depth: Math.max(0, depth), offset, angle };
}

/**
 * Tirer une fiche hors de sa prise : la main, qui pinçait au départ en `start`, est maintenant en `now` ; la fiche
 * vient quand la main s'est éloignée de `pull` (m) dans l'axe de la prise.
 */
export const pulledOut = (start, now, out, pull = 0.04) => dot(sub(now, start), out) > pull;
