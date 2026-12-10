// Réalité augmentée et fonctions de session communes : calculs purs (xr/arFeatures.mjs, xr/sessionExtras.mjs), et
// inventaire de la WebXR Device API (xr/webxrCatalog.mjs), sans navigateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  AR_OPTIONAL_FEATURES, AR_SPACES, MODEL_WIDTH, arSessionInit, hitStrategy, poseOf, isHorizontal, placementFacing, modelScale,
  resizeWidth, planeStyle, planeOutline, planeArea, meshEdges, lightFromEstimate, occluded, markerPattern, arCapabilities,
} from '../xr/arFeatures.mjs';
import { foveationFor, viewportScaleFor, visibilityAction, describeInputs, mergeInputs, attachSessionExtras } from '../xr/sessionExtras.mjs';
import { WEBXR_FEATURES, knownByBrowser, inventorySummary } from '../xr/webxrCatalog.mjs';
import { OPTIONAL_FEATURES } from '../xr/features.mjs';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

test('AR : toutes les fonctions de réalité augmentée sont demandées, en facultatif', () => {
  for (const feature of ['hit-test', 'anchors', 'plane-detection', 'mesh-detection', 'light-estimation', 'depth-sensing', 'dom-overlay', 'image-tracking', 'hand-tracking', 'unbounded', 'local-floor']) {
    assert.ok(AR_OPTIONAL_FEATURES.includes(feature), feature);
  }
  assert.deepEqual([...AR_SPACES], ['unbounded', 'local-floor', 'local']);
  const overlay = { id: 'ar-overlay' };
  const init = arSessionInit({ overlay, images: [{ image: 'bitmap', widthInMeters: 0.18 }] });
  assert.equal(init.domOverlay.root, overlay);
  assert.deepEqual(init.depthSensing.usagePreference, ['cpu-optimized', 'gpu-optimized']);
  assert.equal(init.trackedImages.length, 1);
  assert.equal(arSessionInit().domOverlay, undefined, 'pas de DOM Overlay sans racine');
  // La VR demande aussi les vues secondaires.
  assert.ok(OPTIONAL_FEATURES.includes('secondary-views'));
});

test('AR : la façon de viser décide de la façon de toucher le réel', () => {
  assert.deepEqual(hitStrategy('screen'), { kind: 'transient', profile: 'generic-touchscreen' });
  assert.equal(hitStrategy('transient-pointer').kind, 'transient');
  assert.deepEqual(hitStrategy('tracked-pointer'), { kind: 'ray' });
  assert.deepEqual(hitStrategy('gaze'), { kind: 'viewer' });
});

test('AR : pose d\'un impact, surface horizontale, maquette tournée vers l\'utilisateur', () => {
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2, 0.75, -1, 1];
  const pose = poseOf(identity);
  assert.deepEqual(pose.position, [2, 0.75, -1]);
  assert.deepEqual(pose.up, [0, 1, 0]);
  assert.ok(isHorizontal(pose.up));
  assert.ok(!isHorizontal([1, 0, 0]), 'un mur n\'est pas horizontal');
  assert.ok(isHorizontal([0.2, 1, 0]), 'une table un peu penchée l\'est');
  const facing = placementFacing([0, 0.75, -1], [0, 1.6, 0]);
  close(facing.yaw, 0); // l'utilisateur est vers +z : pas de rotation
  close(placementFacing([0, 0, 0], [1, 0, 0]).yaw, Math.PI / 2);
  close(modelScale(12, 0.6), 0.05);
  assert.equal(resizeWidth(MODEL_WIDTH.max, 3), MODEL_WIDTH.max);
  assert.equal(resizeWidth(MODEL_WIDTH.min, -3), MODEL_WIDTH.min);
  close(resizeWidth(0.6, 1), 0.75);
});

test('AR : plans et maillages détectés', () => {
  const square = [{ x: -1, y: 0, z: -1 }, { x: 1, y: 0, z: -1 }, { x: 1, y: 0, z: 1 }, { x: -1, y: 0, z: 1 }];
  const outline = planeOutline(square);
  assert.equal(outline.length, 15, 'contour fermé : 4 points + le premier');
  assert.deepEqual(outline.slice(-3), [-1, 0, -1]);
  assert.deepEqual(planeOutline([{ x: 0, z: 0 }]), []);
  close(planeArea(square), 4);
  assert.equal(planeStyle({ orientation: 'horizontal', semanticLabel: 'table' }).color, 0x34d399);
  assert.equal(planeStyle({ orientation: 'vertical' }).color, 0x60a5fa);
  assert.equal(planeStyle({ orientation: 'horizontal', semanticLabel: 'floor' }).color, 0xfbbf24);
  // Deux triangles qui partagent une arête : 5 arêtes uniques.
  assert.equal(meshEdges([0, 1, 2, 2, 1, 3]).length / 2, 5);
});

test('AR : lumière de la pièce, profondeur, repère imprimé', () => {
  const light = lightFromEstimate({
    primaryLightDirection: { x: 0, y: 2, z: 0 },
    primaryLightIntensity: { x: 2, y: 1, z: 1 },
    sphericalHarmonicsCoefficients: new Float32Array(27).fill(0.1),
  });
  assert.deepEqual(light.direction, [0, 1, 0]);
  assert.deepEqual(light.color, [1, 0.5, 0.5]);
  assert.ok(light.intensity > 0 && light.intensity <= 6);
  assert.equal(light.sh.length, 27);
  assert.equal(lightFromEstimate(null), null);
  assert.equal(lightFromEstimate({ primaryLightDirection: { x: 0, y: 1, z: 0 }, primaryLightIntensity: { x: 0, y: 0, z: 0 } }).sh, null);
  assert.ok(occluded(0.8, 1.2), 'un objet réel à 80 cm devant une maquette à 1,2 m');
  assert.ok(!occluded(1.19, 1.2), 'marge');
  assert.ok(!occluded(0, 1.2), 'pas de mesure');
  const grid = markerPattern(8);
  assert.equal(grid.length, 8);
  assert.ok(grid[0].every(Boolean), 'cadre noir');
  assert.equal(grid[1][1], false, 'coin d\'orientation');
  assert.deepEqual(markerPattern(8), grid, 'déterministe');
});

test('AR : bilan de la session', () => {
  const caps = arCapabilities({ enabledFeatures: ['hit-test', 'anchors'], environmentBlendMode: 'alpha-blend', interactionMode: 'screen-space', domOverlayState: { type: 'screen' }, depthUsage: 'cpu-optimized', depthDataFormat: 'luminance-alpha', isSystemKeyboardSupported: false }, { hits: 3, anchors: 1, planes: 2, light: true, space: 'local-floor' });
  assert.deepEqual(caps.features, ['anchors', 'hit-test']);
  assert.equal(caps.blend, 'alpha-blend');
  assert.equal(caps.overlay, 'screen');
  assert.deepEqual(caps.depth, { usage: 'cpu-optimized', format: 'luminance-alpha' });
  assert.equal(caps.keyboard, false);
  assert.equal(caps.hits, 3);
  assert.equal(arCapabilities({}).features, null);
});

test('session : fovéation et résolution dynamique selon la charge', () => {
  assert.equal(foveationFor(5, 11.1), 0.3);
  assert.equal(foveationFor(10, 11.1), 0.6);
  assert.equal(foveationFor(14, 11.1), 1);
  assert.equal(foveationFor(0, 11.1), 0.5);
  assert.equal(viewportScaleFor({ recommended: 0.7 }), 0.7, 'le casque recommande');
  assert.equal(viewportScaleFor({ recommended: 0.2 }), 0.5, 'jamais sous la moitié');
  close(viewportScaleFor({ current: 1, frameMs: 15, budgetMs: 11.1 }), 0.9);
  close(viewportScaleFor({ current: 0.8, frameMs: 5, budgetMs: 11.1 }), 0.85);
  assert.equal(viewportScaleFor({ current: 0.8 }), 0.8);
});

test('session : visibilité — pause pendant le menu du casque, reprise au retour', () => {
  assert.equal(visibilityAction('visible-blurred', { playing: true, pausedByUs: false }), 'pause');
  assert.equal(visibilityAction('hidden', { playing: true, pausedByUs: false }), 'pause');
  assert.equal(visibilityAction('hidden', { playing: false, pausedByUs: false }), null, 'déjà en pause : on n\'y touche pas');
  assert.equal(visibilityAction('visible', { playing: false, pausedByUs: true }), 'resume');
  assert.equal(visibilityAction('visible', { playing: false, pausedByUs: false }), null);

  // Sur une fausse session : la simulation se met en pause puis reprend.
  const listeners = {};
  const session = {
    visibilityState: 'visible', inputSources: [{ handedness: 'right', targetRayMode: 'tracked-pointer', profiles: ['meta-quest-touch-plus', 'generic-trigger'], gamepad: {} }],
    frameRate: 90, isSystemKeyboardSupported: true,
    addEventListener: (type, fn) => { listeners[type] = fn; }, removeEventListener: (type) => { delete listeners[type]; },
  };
  let state = 'playing';
  const sim = { can: (name) => (name === 'pause' ? state === 'playing' : state === 'paused'), execute: (name) => { state = name === 'pause' ? 'paused' : 'playing'; } };
  const app = { sim, xr: {} };
  const layer = { fixedFoveation: 0 };
  const extras = attachSessionExtras({ session, mode: 'bridge', layer }, { app, render: {} });
  assert.equal(app.xr.inputs[0].profile, 'meta-quest-touch-plus');
  assert.equal(app.xr.keyboard, true);
  assert.equal(layer.fixedFoveation, 0.5);
  session.visibilityState = 'visible-blurred';
  listeners.visibilitychange();
  assert.equal(state, 'paused');
  assert.equal(extras.visible, false);
  session.visibilityState = 'visible';
  listeners.visibilitychange();
  assert.equal(state, 'playing');
  // Résolution dynamique : chaque vue reçoit l'échelle recommandée par le casque.
  const asked = [];
  extras.beforeViews([{ recommendedViewportScale: 0.8, requestViewportScale: (s) => asked.push(s) }], { predictedDisplayTime: 1000 });
  assert.deepEqual(asked, [0.8]);
  extras.dispose();
  assert.equal(listeners.visibilitychange, undefined);
});

test('session : sources d\'entrée décrites et fusionnées', () => {
  const now = describeInputs([{ handedness: 'left', targetRayMode: 'tracked-pointer', profiles: ['generic-hand'], hand: {} }]);
  assert.deepEqual(now, [{ handedness: 'left', mode: 'tracked-pointer', profile: 'generic-hand', hand: true, gamepad: false }]);
  const merged = mergeInputs(now, describeInputs([{ handedness: 'none', targetRayMode: 'screen', profiles: [] }]));
  assert.equal(merged.length, 2);
});

test('inventaire WebXR : chaque fonction utilisée est citée dans les fichiers indiqués', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const ids = new Set();
  for (const feature of WEBXR_FEATURES) {
    assert.ok(!ids.has(feature.id), `${feature.id} en double`);
    ids.add(feature.id);
    assert.ok(feature.what && feature.what.fr && feature.what.en, feature.id);
    if (!feature.use) { assert.ok(feature.why && feature.why.fr, `${feature.id} : pourquoi non utilisée`); continue; }
    assert.ok(feature.files.length, feature.id);
    const text = feature.files.map((file) => {
      assert.ok(existsSync(root + file), `${feature.id} : ${file} existe`);
      return readFileSync(root + file, 'utf8');
    }).join('\n');
    for (const name of feature.api) assert.ok(text.includes(name.replace(/^'|'$/g, '')) || text.includes(name), `${feature.id} : « ${name} » dans ${feature.files.join(', ')}`);
  }
  const summary = inventorySummary();
  assert.equal(summary.total, WEBXR_FEATURES.length);
  assert.ok(summary.used >= 40, `${summary.used} fonctions utilisées`);
  assert.deepEqual(summary.unused, ['quad-layers', 'media-layers', 'camera-access', 'reflection-cube']);
  const known = knownByBrowser({ XRSession: function XRSession() {}, XRHand: function XRHand() {} });
  assert.equal(known.select, true);
  assert.equal(known['hand-input'], true);
  assert.equal(known.anchors, false);
});
