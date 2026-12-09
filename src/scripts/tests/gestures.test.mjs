// Gestes de Steve en images clés (src/scripts/render/gestures.mjs) : données et calculs purs, sans navigateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EASE, weightClass, slerp, planPick, planPlace, planPlug, planUnplug, planScrews, screwState, toolShare, SCREW_TRAVEL, SCREW_TWISTS, samplePlan, solveArm, bodyBend, carryShare, insertShare, handShare } from '../render/gestures.mjs';

const ID = [0, 0, 0, 1];
const TURN = [0, Math.SQRT1_2, 0, Math.SQRT1_2]; // un quart de tour autour de la verticale
const near = (a, b, eps = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < eps);
const phases = (plan) => [...new Set(plan.keys.slice(1).map((k) => k.phase))];
/** Positions du geste toutes les 10 ms, avec leur étape. */
const track = (plan) => {
  const out = [];
  for (let ms = 0; ms <= plan.duration; ms += 10) out.push(samplePlan(plan, ms));
  return out;
};

const shelf = { p: [0.6, -0.1, -1.4], q: TURN };
const hands = { p: [0, -0.2, -0.56], q: ID };

test('gestes : courbes d\'accélération de 0 à 1, douces aux deux bouts', () => {
  for (const [name, f] of Object.entries(EASE)) {
    assert.ok(Math.abs(f(0)) < 1e-9 && Math.abs(f(1) - 1) < 1e-9, name);
    for (let t = 0; t < 1; t += 0.05) assert.ok(f(t + 0.05) >= f(t) - 1e-9, `${name} ne recule jamais`);
  }
  assert.ok(EASE.gentle(0.05) < 0.01 && EASE.gentle(0.95) > 0.99, 'départ et arrêt très doux');
});

test('gestes : classe de poids d\'après la taille', () => {
  assert.equal(weightClass([0.2, 0.04, 0.15]), 'light');
  assert.equal(weightClass([0.44, 0.044, 0.3]), 'medium'); // routeur 1U
  assert.equal(weightClass([0.44, 0.09, 0.7]), 'heavy'); // serveur 2U, profond
});

test('gestes : interpolation sphérique normée, par le plus court chemin', () => {
  const half = slerp(ID, TURN, 0.5);
  assert.ok(Math.abs(Math.hypot(...half) - 1) < 1e-9);
  assert.ok(near(half, [0, Math.sin(Math.PI / 8), 0, Math.cos(Math.PI / 8)], 1e-9));
  assert.ok(near(slerp(ID, [0, 0, 0, -1], 0.5), ID, 1e-9), 'q et -q sont la même orientation');
});

test('prendre : saisie, soulèvement, transport en arc, stabilisation', () => {
  const plan = planPick({ from: shelf, to: hands, size: [0.44, 0.044, 0.3] });
  assert.deepEqual(phases(plan), ['saisie', 'soulèvement', 'transport', 'stabilisation']);
  const points = track(plan);
  assert.ok(near(points[0].p, shelf.p) && near(points[0].q, shelf.q), 'départ : sur l\'étagère, avec son orientation');
  const end = samplePlan(plan, plan.duration);
  assert.ok(end.done && near(end.p, hands.p) && near(end.q, hands.q), 'arrivée exacte dans les mains');
  // Pendant la saisie, l'objet ne bouge pas : la main se tend puis les doigts se ferment.
  for (const at of points.filter((x) => x.phase === 'saisie')) assert.ok(near(at.p, shelf.p), 'immobile pendant la saisie');
  assert.deepEqual([...new Set(points.filter((x) => x.phase === 'saisie').map((x) => x.cue))], ['reach', 'grip']);
  // Il décolle d'abord vers le haut, puis passe au-dessus de la ligne droite (on le porte).
  const lifted = points.filter((x) => x.phase === 'soulèvement').at(-1).p;
  assert.ok(lifted[1] > shelf.p[1] + 0.03 && near([lifted[0], lifted[2]], [shelf.p[0], shelf.p[2]]), 'soulèvement vertical');
  const mid = samplePlan(plan, plan.keys.find((k) => k.phase === 'transport').at);
  const straight = (lifted[1] + hands.p[1]) / 2;
  assert.ok(mid.p[1] > straight, 'trajet en arc, au-dessus de la ligne droite');
  // Stabilisation : il s'enfonce à peine dans les mains (moins d'un centimètre).
  const lowest = Math.min(...points.filter((x) => x.phase === 'stabilisation').map((x) => x.p[1]));
  assert.ok(lowest < hands.p[1] && hands.p[1] - lowest < 0.01);
});

test('poser : approche déjà orientée, temps d\'arrêt, descente dans l\'axe, relâchement', () => {
  const table = { p: [1.2, 0.76, -2.0], q: TURN };
  const plan = planPlace({ from: { p: [0.3, 1.2, -1.0], q: ID }, to: table, size: [0.3, 0.05, 0.25] });
  assert.deepEqual(phases(plan), ['décollage', 'approche', 'alignement', 'descente', 'relâchement']);
  const approachKey = plan.keys.find((k) => k.phase === 'approche' && k.at === plan.keys.filter((x) => x.phase === 'approche').at(-1).at);
  assert.ok(approachKey.p[1] > table.p[1] + 0.05 && near([approachKey.p[0], approachKey.p[2]], [table.p[0], table.p[2]]), 'point d\'approche au-dessus de la place');
  assert.ok(near(approachKey.q, table.q), 'déjà orienté avant de descendre');
  // Descente : la verticale de la place, sans dériver sur les côtés.
  for (const at of track(plan).filter((x) => x.phase === 'descente')) assert.ok(near([at.p[0], at.p[2]], [table.p[0], table.p[2]], 1e-9));
  const end = samplePlan(plan, plan.duration + 50);
  assert.ok(end.done && near(end.p, table.p) && end.cue === 'release');
});

test('poser dans une baie : l\'approche peut être horizontale, devant l\'emplacement', () => {
  const slot = { p: [0, 1.1, -3], q: ID };
  const plan = planPlace({ from: { p: [0, 1.2, -2.2], q: ID }, to: slot, size: [0.44, 0.044, 0.3], approach: [0, 0, 0.35] });
  for (const at of track(plan).filter((x) => x.phase === 'descente')) {
    assert.ok(near([at.p[0], at.p[1]], [slot.p[0], slot.p[1]], 1e-9), 'il glisse droit le long des rails');
  }
});

test('gestes : plus loin et plus lourd, plus lent ; toujours raisonnable', () => {
  const close = planPick({ from: { p: [0, -0.1, -0.8], q: ID }, to: hands, size: [0.2, 0.04, 0.15] });
  const far = planPick({ from: { p: [1.5, -0.1, -2.5], q: ID }, to: hands, size: [0.2, 0.04, 0.15] });
  const heavy = planPick({ from: { p: [1.5, -0.1, -2.5], q: ID }, to: hands, size: [0.44, 0.09, 0.7] });
  assert.ok(close.duration < far.duration && far.duration < heavy.duration);
  for (const plan of [close, far, heavy]) assert.ok(plan.duration >= 600 && plan.duration <= 2600, `${plan.duration} ms`);
  const place = planPlace({ from: { p: [0, 1.2, -1], q: ID }, to: { p: [2, 0.8, -3], q: ID }, size: [0.44, 0.09, 0.7] });
  assert.ok(place.duration <= 2400, `pose en ${place.duration} ms`);
});

test('prendre : la saisie dure le temps que les mains vont jusqu\'à l\'objet', () => {
  const saisie = (reach) => planPick({ from: shelf, to: hands, reach }).keys.find((k) => k.cue === 'grip').at;
  assert.ok(saisie(0.15) < saisie(0.5) && saisie(0.5) < saisie(0.9));
  const plan = planPick({ from: shelf, to: hands, reach: 0.5 });
  const mid = samplePlan(plan, plan.keys[1].at / 2);
  assert.deepEqual([mid.cue, Math.round(mid.step * 10) / 10], ['reach', 0.5], 'avancement dans l\'étape, pour les mains');
});

test('bras : le coude se plie vers le bas, les segments gardent leur longueur', () => {
  const shoulder = [0.19, -0.4, 0.1];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const arm = solveArm(shoulder, [0.22, -0.27, -0.35], 0.3, 0.28, [0.6, -1, 0.3]);
  assert.ok(Math.abs(dist(shoulder, arm.elbow) - 0.3) < 1e-6 && Math.abs(dist(arm.elbow, arm.wrist) - 0.28) < 1e-6);
  assert.ok(near(arm.wrist, [0.22, -0.27, -0.35]) && arm.short === 0, 'à portée : le poignet est exactement à sa place');
  const straight = [(shoulder[0] + arm.wrist[0]) / 2, (shoulder[1] + arm.wrist[1]) / 2, (shoulder[2] + arm.wrist[2]) / 2];
  assert.ok(arm.elbow[1] < straight[1], 'le coude est sous la ligne épaule-poignet');
  // Trop loin : le bras se tend au maximum, dans la bonne direction, et dit ce qui manque.
  const far = solveArm(shoulder, [0.19, -0.4, -1.0], 0.3, 0.28, [0.6, -1, 0.3]);
  assert.ok(far.short > 0.5 && Math.abs(dist(shoulder, far.wrist) - 0.58) < 0.002 && far.wrist[2] < -0.4);
});

test('corps : se penche pour saisir, se redresse en portant ; reste penché jusqu\'au relâchement', () => {
  const pick = planPick({ from: shelf, to: hands, reach: 0.6 });
  const grip = pick.keys.find((k) => k.cue === 'grip').at;
  const lifted = pick.keys.find((k) => k.phase === 'soulèvement').at;
  assert.equal(bodyBend(pick, 0), 0, 'debout au départ');
  assert.ok(bodyBend(pick, grip / 2) > 0.2 && bodyBend(pick, grip / 2) < 0.8, 'il se penche pendant que les mains vont à l\'objet');
  assert.equal(bodyBend(pick, lifted), 1, 'penché pour saisir et soulever');
  assert.equal(bodyBend(pick, pick.duration), 0, 'redressé avec l\'objet');
  assert.equal(carryShare(pick, lifted), 0);
  assert.equal(carryShare(pick, pick.duration), 1, 'l\'objet a rejoint les mains là où elles sont');
  const place = planPlace({ from: hands, to: { p: [0.5, -0.6, -1], q: ID } });
  assert.equal(bodyBend(place, 50), 0, 'décollage : encore debout');
  assert.equal(bodyBend(place, place.duration), 1, 'encore penché au relâchement');
  assert.equal(carryShare(place, place.duration), 0);
});

test('baie : Steve avance avec l\'équipement pendant qu\'il le pousse dans les rails', () => {
  const place = planPlace({ from: hands, to: { p: [0, -0.6, -1], q: ID }, approach: [0, 0, 0.36] });
  const push = place.keys.find((k) => k.phase === 'descente');
  const before = place.keys[place.keys.indexOf(push) - 1].at;
  assert.equal(insertShare(place, before), 0, 'immobile pendant l\'approche et l\'alignement');
  assert.ok(insertShare(place, (before + push.at) / 2) > 0.3 && insertShare(place, (before + push.at) / 2) < 0.7, 'au rythme de l\'insertion');
  assert.equal(insertShare(place, push.at), 1);
});

// Une prise en façade, qui sort vers Steve (+z).
const PORT = [0.1, -0.5, -0.7];
const OUT = [0, 0, 1];
const along = (p) => (p[2] - PORT[2]); // distance de la fiche au fond de la prise, le long de la sortie

test('brancher : la fiche arrive dans l\'axe, marque un arrêt, s\'enfonce jusqu\'au clic, est vérifiée puis lâchée', () => {
  const plan = planPlug({ port: PORT, out: OUT, q: ID, reach: 0.4 });
  assert.deepEqual(phases(plan), ['approche', 'alignement', 'insertion', 'clic', 'vérification', 'relâchement']);
  // Toujours dans l'axe de la prise : seule la profondeur change, l'orientation jamais.
  for (const at of track(plan)) {
    assert.ok(near([at.p[0], at.p[1]], [PORT[0], PORT[1]]), 'dans l\'axe');
    assert.ok(near(at.q, ID));
  }
  const key = (phase) => plan.keys.filter((k) => k.phase === phase);
  assert.ok(along(key('alignement').at(-1).p) > 0.01, 'alignement : la pointe encore devant l\'embouchure');
  assert.ok(along(key('clic')[0].p) < 0, 'clic : elle va un peu trop loin…');
  assert.equal(along(key('clic').at(-1).p), 0, '… puis le loquet la retient');
  assert.ok(along(key('vérification')[0].p) > 0 && along(key('vérification')[0].p) < 0.005, 'on tire à peine pour vérifier');
  assert.ok(near(samplePlan(plan, plan.duration).p, PORT), 'branchée à la fin');
  // L'insertion est lente : plus longue que le clic.
  const ms = (phase) => { const ks = key(phase); const first = plan.keys[plan.keys.indexOf(ks[0]) - 1].at; return ks.at(-1).at - first; };
  assert.ok(ms('insertion') > 2 * ms('clic'));
  // La main va à la fiche pendant l'approche puis la suit jusqu'au bout ; le corps reste penché.
  assert.equal(handShare(plan, 0), 0);
  assert.equal(handShare(plan, key('approche').at(-1).at), 1);
  assert.equal(handShare(plan, plan.duration), 1);
  assert.equal(bodyBend(plan, plan.duration), 1, 'labHands.mjs redresse Steve une fois la main retirée');
  // Plus loin, la main met plus longtemps à arriver.
  assert.ok(planPlug({ port: PORT, out: OUT, q: ID, reach: 0.7 }).duration > plan.duration);
});

test('débrancher : la main pince la fiche dans la prise, appuie sur le loquet, la retire puis revient', () => {
  const plan = planUnplug({ port: PORT, out: OUT, q: ID, reach: 0.4 });
  assert.deepEqual(phases(plan), ['approche', 'saisie', 'appui', 'retrait', 'transport']);
  assert.ok(near(samplePlan(plan, 0).p, PORT), 'la fiche est encore dans la prise');
  const press = plan.keys.find((k) => k.phase === 'appui');
  assert.ok(along(press.p) < 0, 'en appuyant sur le loquet, elle s\'enfonce d\'un rien');
  assert.ok(along(samplePlan(plan, plan.duration).p) > 0.05, 'retirée de la prise');
  const back = plan.keys.find((k) => k.phase === 'transport');
  const before = plan.keys[plan.keys.indexOf(back) - 1].at;
  assert.equal(handShare(plan, before), 1, 'la main tient la fiche pendant le retrait');
  assert.equal(handShare(plan, plan.duration), 0, 'puis reprend sa place, la fiche entre les doigts');
  assert.equal(bodyBend(plan, plan.duration), 0, 'Steve s\'est redressé');
});

test('visser : le tournevis sort de la poche, serre les quatre vis une à une, puis y retourne', () => {
  const heads = [[0.4, -0.6, -0.7], [0.4, -0.5, -0.7], [-0.4, -0.5, -0.7], [-0.4, -0.6, -0.7]];
  const plan = planScrews({ screws: heads, out: OUT, q: ID });
  assert.deepEqual(phases(plan), ['outil', 'approche', 'engagement', 'vissage', 'retrait', 'rangement']);
  assert.equal(plan.keys.filter((k) => k.phase === 'engagement').length, 4, 'une fois par vis');
  assert.equal(plan.keys.filter((k) => k.cue === 'twist').length, 4 * SCREW_TWISTS);
  assert.equal(toolShare(plan, 0).out, 0);
  assert.equal(toolShare(plan, plan.duration).back, 1);
  heads.forEach((head, i) => {
    const own = plan.keys.filter((k) => k.screw === i);
    const engage = own.find((k) => k.phase === 'engagement');
    assert.ok(Math.abs(engage.p[2] - (head[2] + SCREW_TRAVEL)) < 1e-9, 'la vis dépasse avant d\'être serrée');
    const twists = own.filter((k) => k.cue === 'twist');
    assert.ok(near(twists.at(-1).p, head), 'serrée : la tête au ras de l\'oreille');
    // Elle tourne pendant les tours de poignet, pas quand le poignet revient.
    const firstTwist = twists[0];
    const before = plan.keys[plan.keys.indexOf(firstTwist) - 1].at;
    assert.equal(screwState(plan, before, i).share, 0);
    if (SCREW_TWISTS > 1) {
      const regrip = own.find((k) => k.cue === 'regrip');
      const regripStart = plan.keys[plan.keys.indexOf(regrip) - 1].at;
      assert.equal(screwState(plan, regripStart, i).angle, screwState(plan, regrip.at, i).angle, 'le poignet revient sans la vis');
    }
    const done = screwState(plan, twists.at(-1).at, i);
    assert.equal(done.share, 1);
    // Un demi-tour au total : l'empreinte cruciforme finit comme sur l'équipement installé.
    assert.ok(Math.abs(done.angle % (Math.PI / 2)) < 1e-9 || Math.abs((done.angle % (Math.PI / 2)) - Math.PI / 2) < 1e-9);
  });
  // Les vis se serrent dans l'ordre donné.
  const ends = heads.map((h, i) => plan.keys.filter((k) => k.screw === i).at(-1).at);
  assert.deepEqual([...ends].sort((a, b) => a - b), ends);
  // Toujours dans l'axe des vis : la pointe ne quitte jamais leur plan de plus de 5 cm.
  for (const at of track(plan)) assert.ok(along(at.p) <= 0.05 + 1e-9 && along(at.p) >= -1e-9);
});
