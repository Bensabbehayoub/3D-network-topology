// Un câble souple : une corde de points reliés (intégration de Verlet), qui pend sous son poids,
// se tend quand on tire dessus et se pose au sol quand elle a du mou.
//
// Utilisée pour le câble que Steve a en main (labHands.mjs) : le cordon entre le rouleau et la fiche,
// et, une fois le premier bout branché, le câble qui part de la prise et revient au rouleau. Ce
// dernier se DÉROULE : quand Steve s'éloigne et que la corde est tendue, le rouleau en donne ; quand
// il revient, le câble déroulé traîne au sol, et Steve réenroule doucement ce qui dépasse d'un mou
// raisonnable (comme on le fait en tirant le câble vers soi).
//
// Chaque bout est tenu (la fiche dans la prise, la fiche entre les doigts, le rouleau) ; on peut aussi
// donner la DIRECTION dans laquelle le câble sort d'un bout (une fiche le laisse partir dans son axe,
// pas à angle droit) : le point suivant est alors tenu dans cette direction.
//
// Module pur (positions [x, y, z] en mètres, temps en secondes, pas de Three.js) : testé dans
// src/scripts/tests/rope.test.mjs.

const GRAVITY = 9.81;
const DAMPING = 0.985; // la corde perd un peu de sa vitesse à chaque pas (frottement de l'air)
const FLOOR_FRICTION = 0.6; // posée au sol, elle glisse mal
const MAX_STEP = 1 / 60; // pas d'intégration (s) : au-delà, on découpe
const ITERATIONS = 32; // passes de contraintes de longueur par pas (plus : plus raide)
const TAUT = 0.985; // la corde se déroule quand les bouts sont à plus de 98,5 % de sa longueur
const REWIND = 0.8; // m/s : le mou en trop revient sur le rouleau
/** Mou qu'on laisse à un câble qui se déroule : 15 % de la distance et 50 cm. */
export const slackFor = (span) => span * 1.15 + 0.5;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const along = (p, dir, d) => [p[0] + dir[0] * d, p[1] + dir[1] * d, p[2] + dir[2] * d];

/**
 * Nouvelle corde, droite, de `from` à `to`.
 * @param {{ from: number[], to: number[], length?: number, segments?: number, radius?: number, payout?: boolean, floor?: number }} o
 *   length : longueur (par défaut : la distance, un peu de mou en plus) ; payout : elle se déroule
 *   quand on l'étire (sinon sa longueur est fixe) ; radius : rayon du câble (il repose sur le sol par son bord)
 */
export function createRope({ from, to, length = null, segments = 24, radius = 0.004, payout = false, floor = 0 }) {
  const rope = { segments, radius, payout, floor, length: 0, points: [], previous: [] };
  rope.length = Math.max(length || dist(from, to) * 1.1, 0.05);
  straighten(rope, from, to);
  return rope;
}

/**
 * Remet la corde entre ses bouts (au départ, ou après un saut : téléportation), en arc pendant dont
 * la longueur est à peu près la sienne (une parabole de flèche f mesure environ d + 8f²/3d) : elle
 * n'a pas à se plier en zigzag pour caser sa longueur.
 */
function straighten(rope, from, to) {
  const span = Math.max(dist(from, to), 1e-3);
  const sag = Math.sqrt(Math.max(0, (3 * span * (rope.length - span)) / 8));
  const ground = rope.floor + rope.radius;
  rope.points = [];
  for (let i = 0; i <= rope.segments; i += 1) {
    const t = i / rope.segments;
    const y = from[1] + (to[1] - from[1]) * t - sag * 4 * t * (1 - t);
    rope.points.push([from[0] + (to[0] - from[0]) * t, Math.max(ground, y), from[2] + (to[2] - from[2]) * t]);
  }
  rope.previous = rope.points.map((p) => p.slice());
}

/**
 * Avance la corde de `dt` secondes. `from` et `to` : ses bouts (tenus) ; `fromDir`, `toDir` : direction
 * (normée) dans laquelle elle sort de chaque bout, ou null.
 */
export function stepRope(rope, { from, to, fromDir = null, toDir = null, dt }) {
  const n = rope.segments;
  // Un bout a sauté (téléportation, nouvelle prise) : on repart d'une corde droite, qui retombe.
  const span = dist(from, to);
  if (dist(rope.points[0], from) > 0.5 || dist(rope.points[n], to) > 0.5) {
    if (rope.payout) rope.length = Math.max(span / TAUT, Math.min(rope.length, slackFor(span)));
    straighten(rope, from, to);
  }
  // Tendue, elle se déroule (le rouleau en donne) ; trop de mou, Steve en réenroule un peu.
  if (rope.payout && span > rope.length * TAUT) rope.length = span / TAUT;
  else if (rope.payout && rope.length > slackFor(span)) rope.length = Math.max(slackFor(span), rope.length - REWIND * Math.min(dt, 0.1));
  const rest = rope.length / n;
  const steps = Math.max(1, Math.ceil(Math.min(dt, 0.1) / MAX_STEP));
  const h = Math.min(dt, 0.1) / steps;
  const ground = rope.floor + rope.radius;
  for (let s = 0; s < steps; s += 1) {
    // Verlet : chaque point garde sa vitesse (amortie) et tombe.
    for (let i = 1; i < n; i += 1) {
      const p = rope.points[i];
      const q = rope.previous[i];
      const onFloor = p[1] <= ground + 1e-4;
      const keep = onFloor ? DAMPING * (1 - FLOOR_FRICTION) : DAMPING;
      const v = [(p[0] - q[0]) * keep, (p[1] - q[1]) * DAMPING, (p[2] - q[2]) * keep];
      rope.previous[i] = p.slice();
      p[0] += v[0];
      p[1] += v[1] - GRAVITY * h * h;
      p[2] += v[2];
    }
    // Bouts tenus, et le point suivant dans l'axe de la fiche.
    const pins = pinned(rope, from, to, fromDir, toDir, rest);
    for (let k = 0; k < ITERATIONS; k += 1) {
      for (const [i, p] of pins) rope.points[i] = p.slice();
      for (let i = 0; i < n; i += 1) {
        const a = rope.points[i];
        const b = rope.points[i + 1];
        const d = sub(b, a);
        const l = Math.hypot(d[0], d[1], d[2]) || 1e-9;
        const error = (l - rest) / l;
        const fixedA = pins.has(i);
        const fixedB = pins.has(i + 1);
        if (fixedA && fixedB) continue;
        const wa = fixedA ? 0 : fixedB ? 1 : 0.5;
        const wb = fixedB ? 0 : fixedA ? 1 : 0.5;
        for (let c = 0; c < 3; c += 1) { a[c] += d[c] * error * wa; b[c] -= d[c] * error * wb; }
      }
      // Le sol : la corde s'y pose, ne passe jamais dessous.
      for (let i = 1; i < n; i += 1) if (rope.points[i][1] < ground) rope.points[i][1] = ground;
    }
    for (const [i, p] of pins) rope.points[i] = p.slice();
  }
  return rope.points;
}

/** Points tenus : les deux bouts, et le point voisin dans la direction de sortie s'il y en a une. */
function pinned(rope, from, to, fromDir, toDir, rest) {
  const n = rope.segments;
  const pins = new Map([[0, from], [n, to]]);
  if (fromDir && n > 2) pins.set(1, along(from, fromDir, rest));
  if (toDir && n > 2) pins.set(n - 1, along(to, toDir, rest));
  return pins;
}

/** Longueur réelle de la corde dessinée (somme de ses segments). */
export function ropeLength(rope) {
  let total = 0;
  for (let i = 0; i < rope.segments; i += 1) total += dist(rope.points[i], rope.points[i + 1]);
  return total;
}
