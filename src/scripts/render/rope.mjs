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

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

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
  const { points, previous } = rope;
  // Points tenus : les deux bouts, et le voisin de chacun dans sa direction de sortie (une fiche laisse
  // partir le câble dans son axe). Tout se calcule sur place : aucune allocation par image (pas de
  // ramasse-miettes en VR, où une pause se voit).
  const fixedNext = !!fromDir && n > 2;
  const fixedPrev = !!toDir && n > 2;
  const pin = () => {
    copy(points[0], from);
    copy(points[n], to);
    if (fixedNext) for (let c = 0; c < 3; c += 1) points[1][c] = from[c] + fromDir[c] * rest;
    if (fixedPrev) for (let c = 0; c < 3; c += 1) points[n - 1][c] = to[c] + toDir[c] * rest;
  };
  const isFixed = (i) => i === 0 || i === n || (fixedNext && i === 1) || (fixedPrev && i === n - 1);
  for (let s = 0; s < steps; s += 1) {
    // Verlet : chaque point garde sa vitesse (amortie) et tombe.
    for (let i = 1; i < n; i += 1) {
      const p = points[i];
      const q = previous[i];
      const keep = p[1] <= ground + 1e-4 ? DAMPING * (1 - FLOOR_FRICTION) : DAMPING;
      const vx = (p[0] - q[0]) * keep;
      const vy = (p[1] - q[1]) * DAMPING;
      const vz = (p[2] - q[2]) * keep;
      copy(q, p);
      p[0] += vx;
      p[1] += vy - GRAVITY * h * h;
      p[2] += vz;
    }
    for (let k = 0; k < ITERATIONS; k += 1) {
      pin();
      for (let i = 0; i < n; i += 1) {
        const fixedA = isFixed(i);
        const fixedB = isFixed(i + 1);
        if (fixedA && fixedB) continue;
        const a = points[i];
        const b = points[i + 1];
        const dx = b[0] - a[0]; const dy = b[1] - a[1]; const dz = b[2] - a[2];
        const l = Math.hypot(dx, dy, dz) || 1e-9;
        const error = (l - rest) / l;
        const wa = fixedA ? 0 : fixedB ? 1 : 0.5;
        const wb = fixedB ? 0 : fixedA ? 1 : 0.5;
        a[0] += dx * error * wa; a[1] += dy * error * wa; a[2] += dz * error * wa;
        b[0] -= dx * error * wb; b[1] -= dy * error * wb; b[2] -= dz * error * wb;
      }
      // Le sol : la corde s'y pose, ne passe jamais dessous.
      for (let i = 1; i < n; i += 1) if (points[i][1] < ground) points[i][1] = ground;
    }
    pin();
  }
  return points;
}

const copy = (target, source) => { target[0] = source[0]; target[1] = source[1]; target[2] = source[2]; };

/** Longueur réelle de la corde dessinée (somme de ses segments). */
export function ropeLength(rope) {
  let total = 0;
  for (let i = 0; i < rope.segments; i += 1) total += dist(rope.points[i], rope.points[i + 1]);
  return total;
}
