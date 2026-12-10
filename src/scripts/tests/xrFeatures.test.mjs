// Fonctions WebXR demandées et réellement fournies (src/scripts/xr/features.mjs), sans navigateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OPTIONAL_FEATURES, HAND_JOINTS, FEELS, vibrate, bestFrameRate, apiSupport, canVibrate, sessionCapabilities, mergeCapabilities, watchSession, rememberCapabilities, recallCapabilities } from '../xr/features.mjs';

/** Fausse session WebXR : sources d'entrée modifiables et évènement « inputsourceschange ». */
function fakeSession({ features = null, sources = [] } = {}) {
  const listeners = new Set();
  return {
    enabledFeatures: features,
    inputSources: sources,
    addEventListener: (type, fn) => { if (type === 'inputsourceschange') listeners.add(fn); },
    removeEventListener: (type, fn) => { if (type === 'inputsourceschange') listeners.delete(fn); },
    change(next) { this.inputSources = next; for (const fn of listeners) fn(); },
    get listening() { return listeners.size; },
  };
}
const controller = (vibrates = true) => ({ gamepad: { hapticActuators: vibrates ? [{ pulse() {} }] : [] } });
const hand = () => ({ hand: new Map(), gamepad: null });

test('XR : la session demande le suivi des mains, en facultatif, et aucune fonction de réalité augmentée', () => {
  assert.ok(OPTIONAL_FEATURES.includes('hand-tracking'));
  assert.ok(OPTIONAL_FEATURES.includes('local-floor'));
  for (const ar of ['depth-sensing', 'image-tracking', 'hit-test', 'anchors', 'plane-detection']) assert.ok(!OPTIONAL_FEATURES.includes(ar), ar);
  assert.equal(HAND_JOINTS, 25);
});

test('XR : API connues du navigateur, avant toute session', () => {
  assert.deepEqual(apiSupport({}), { handApi: false, hapticApi: false });
  assert.deepEqual(apiSupport({ XRHand: class {}, GamepadHapticActuator: class {} }), { handApi: true, hapticApi: true });
});

test('XR : une manette vibre par hapticActuators ou par vibrationActuator', () => {
  assert.equal(canVibrate(null), false);
  assert.equal(canVibrate({ hapticActuators: [] }), false);
  assert.equal(canVibrate({ hapticActuators: [{}] }), true);
  assert.equal(canVibrate({ vibrationActuator: { playEffect() {} } }), true);
});

test('XR : ce que fournit une session (mains, manettes, vibration, fonctions accordées)', () => {
  const session = fakeSession({ features: ['webgpu', 'local-floor', 'hand-tracking'], sources: [hand(), hand()] });
  assert.deepEqual(sessionCapabilities(session, 'native'), {
    mode: 'native', features: ['hand-tracking', 'local-floor', 'webgpu'], hands: 2, handFeature: true, controllers: 0, haptics: false,
    frameRate: null, bestFrameRate: null,
  });
  const emulator = sessionCapabilities(fakeSession({ sources: [controller(false), controller(false)] }), 'bridge');
  assert.deepEqual([emulator.features, emulator.controllers, emulator.haptics, emulator.handFeature], [null, 2, false, false]);
});

test('XR : le suivi garde le maximum vu pendant la session (manettes puis mains)', () => {
  const session = fakeSession({ features: ['hand-tracking'], sources: [controller(), controller()] });
  const seen = [];
  const stop = watchSession(session, 'native', (caps) => seen.push(caps));
  assert.equal(seen.length, 1);
  assert.deepEqual([seen[0].controllers, seen[0].hands, seen[0].haptics], [2, 0, true]);
  session.change([hand(), hand()]); // l'utilisateur pose les manettes
  assert.deepEqual([seen[1].controllers, seen[1].hands, seen[1].haptics], [2, 2, true]);
  stop();
  assert.equal(session.listening, 0, 'le suivi s\'arrête avec la session');
  assert.deepEqual(mergeCapabilities(null, seen[0]), seen[0]);
});

test('XR : la dernière session est gardée d\'une visite à l\'autre', () => {
  const data = new Map();
  const storage = { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
  assert.equal(recallCapabilities(storage), null);
  const seen = { mode: 'bridge', features: null, hands: 2, handFeature: true, controllers: 0, haptics: false };
  rememberCapabilities(seen, storage);
  assert.deepEqual(recallCapabilities(storage), seen);
  // Valeur abîmée ou stockage interdit (navigation privée) : rien, sans erreur.
  data.set('3dnt.xr.observed', '{pas du json');
  assert.equal(recallCapabilities(storage), null);
  const refused = { getItem() { throw new Error('refusé'); }, setItem() { throw new Error('refusé'); } };
  assert.doesNotThrow(() => rememberCapabilities(seen, refused));
  assert.equal(recallCapabilities(refused), null);
});

test('vibration : butée, vis serrée et clic font vibrer les manettes qui le peuvent', () => {
  const pulses = [];
  const effects = [];
  const sources = [
    { handedness: 'right', gamepad: { hapticActuators: [{ pulse: (strength, ms) => pulses.push([strength, ms]) }] } },
    { handedness: 'left', gamepad: { vibrationActuator: { playEffect: (type, o) => effects.push([type, o.strongMagnitude, o.duration]) } } },
    { handedness: 'none', hand: {} }, // une main suivie ne vibre pas
  ];
  assert.equal(vibrate({ inputSources: sources }, 'stop'), 2);
  assert.deepEqual(pulses, [[FEELS.stop.strength, FEELS.stop.ms]]);
  assert.deepEqual(effects, [['dual-rumble', FEELS.stop.strength, FEELS.stop.ms]]);
  assert.equal(vibrate({ inputSources: sources }, 'click', 'right'), 1, 'seulement la main droite');
  assert.ok(FEELS.stop.strength > FEELS.click.strength && FEELS.click.strength > FEELS.snug.strength, 'la butée se sent plus que le clic, le clic plus qu\'une vis');
  // Sans session, effet inconnu, manette qui refuse : rien ne casse.
  assert.equal(vibrate(null, 'stop'), 0);
  assert.equal(vibrate({ inputSources: sources }, 'inconnu'), 0);
  assert.equal(vibrate({ inputSources: [{ gamepad: { hapticActuators: [{ pulse: () => { throw new Error('non'); } }] } }] }, 'snug'), 0);
});

test('XR : la cadence d\'images la plus haute que propose le casque (updateTargetFrameRate)', () => {
  assert.equal(bestFrameRate(new Float32Array([72, 90, 120])), 120);
  assert.equal(bestFrameRate([72, 80]), 80);
  assert.equal(bestFrameRate(undefined), null, 'sans supportedFrameRates : la cadence par défaut');
  assert.equal(bestFrameRate([]), null);
  const caps = sessionCapabilities({ inputSources: [], frameRate: 89.9, supportedFrameRates: [72, 90] }, 'native');
  assert.deepEqual([caps.frameRate, caps.bestFrameRate], [90, 90]);
});
