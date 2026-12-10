// Calcul pur de l'espace de référence décalé (xrOrigin.mjs) : où mettre l'origine de l'aire de jeu dans la salle.
// Sans Three.js : testé dans src/scripts/tests/xrOrigin.test.mjs.

/**
 * Décalage à donner à getOffsetReferenceSpace pour que l'origine de l'aire de jeu soit en (x, 0, z) de la salle,
 * tournée de `yaw` (radians, autour de la verticale). WebXR exprime une pose de l'espace décalé comme
 * inverse(décalage) × pose dans la base : le décalage est donc l'INVERSE de la pose voulue.
 * @returns {{ position: { x, y, z, w }, orientation: { x, y, z, w } }} de quoi construire un XRRigidTransform
 */
export function offsetFor(x, z, yaw) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return {
    position: { x: -x * c + z * s, y: 0, z: -x * s - z * c, w: 1 },
    orientation: { x: 0, y: Math.sin(-yaw / 2), z: 0, w: Math.cos(-yaw / 2) },
  };
}

/**
 * Nouvelle pose de l'aire de jeu pour que la tête, aujourd'hui en `head` (monde), arrive en (tx, tz) en tournant
 * l'aire de jeu de `turn` (radians) autour d'elle. La tête n'est pas au centre de l'aire de jeu : on la déplace,
 * pas son origine. @returns {{ x, z, yaw }}
 */
export function poseToBringHead(current, head, tx, tz, turn = 0) {
  // La tête dans le repère de l'aire de jeu…
  const c = Math.cos(current.yaw);
  const s = Math.sin(current.yaw);
  const dx = head.x - current.x;
  const dz = head.z - current.z;
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  // … et l'origine qui la met au point voulu, une fois l'aire tournée.
  const yaw = current.yaw + turn;
  const c2 = Math.cos(yaw);
  const s2 = Math.sin(yaw);
  return { x: tx - (lx * c2 + lz * s2), z: tz - (-lx * s2 + lz * c2), yaw };
}
