// Fonctions WebXR utiles au laboratoire : ce que la session demande, et ce que l'appareil fournit
// vraiment. Module pur (aucun accès direct au navigateur) : testé dans
// src/scripts/tests/xrFeatures.test.mjs, affiché par le panneau « Technologies ».
//
// Deux temps de mesure :
//   1. AVANT la VR, on ne peut savoir que si le navigateur CONNAÎT une API (l'interface XRHand
//      existe, les manettes savent vibrer). Le casque, lui, n'est interrogé qu'à l'ouverture d'une
//      session ;
//   2. PENDANT la VR, on observe ce qui est réellement là : fonctions accordées par la session
//      (session.enabledFeatures), mains suivies (inputSource.hand), manettes capables de vibrer
//      (gamepad.hapticActuators ou gamepad.vibrationActuator). Le résultat est gardé pour le panneau.
//
// Les fonctions de réalité augmentée (depth-sensing, image-tracking, hit-test, anchors,
// plane-detection) ne sont pas demandées : elles n'ont rien à mesurer dans un laboratoire virtuel.

/**
 * La cadence d'images la plus haute que propose le casque (XRSession.supportedFrameRates), ou null s'il n'en
 * annonce pas (on garde alors sa cadence par défaut).
 */
export function bestFrameRate(rates) {
  const list = Array.from(rates || []).filter((r) => Number.isFinite(r) && r > 0);
  return list.length ? Math.max(...list) : null;
}

/** Fonctions facultatives demandées à l'ouverture d'une session : absentes, la VR marche quand même. */
// secondary-views : vues supplémentaires (écran d'observation, caméra de capture) dessinées comme les yeux (pont : toutes les vues).
export const OPTIONAL_FEATURES = Object.freeze(['local-floor', 'bounded-floor', 'hand-tracking', 'body-tracking', 'secondary-views']);

/** Nombre d'articulations d'une main suivie (WebXR Hand Input). */
export const HAND_JOINTS = 25;

/**
 * Ce que le navigateur connaît, sans session ouverte.
 * @param {Object} scope  l'objet global (window, ou un faux objet dans les tests)
 * @returns {{ handApi: boolean, hapticApi: boolean }}
 */
export function apiSupport(scope = globalThis) {
  return {
    handApi: typeof scope.XRHand !== 'undefined',
    hapticApi: typeof scope.GamepadHapticActuator !== 'undefined',
  };
}

/** Une manette peut-elle vibrer ? (Gamepad Extensions, ou l'API plus récente vibrationActuator.) */
export function canVibrate(gamepad) {
  if (!gamepad) return false;
  if (gamepad.hapticActuators && gamepad.hapticActuators.length > 0) return true;
  return !!(gamepad.vibrationActuator && typeof gamepad.vibrationActuator.playEffect === 'function');
}

/**
 * Ce qui se sent dans les gestes du laboratoire (labHands.mjs, onFeel) : force (0 … 1) et durée (ms).
 *   stop  : l'équipement arrive en butée contre les montants de la baie (choc franc) ;
 *   snug  : une vis serrée (petit à-coup) ;
 *   click : le loquet d'une fiche RJ45 s'enclenche (bref et net).
 */
export const FEELS = Object.freeze({
  stop: Object.freeze({ strength: 0.8, ms: 90 }),
  snug: Object.freeze({ strength: 0.35, ms: 35 }),
  click: Object.freeze({ strength: 0.6, ms: 25 }),
});

/**
 * Fait vibrer les manettes de la session (`handedness` : 'left', 'right', ou toutes si absent).
 * `feel` : un nom de FEELS ou { strength, ms }. Sans session, ou sans manette qui vibre, rien ne se
 * passe. Retourne le nombre de manettes sollicitées.
 */
export function vibrate(session, feel, handedness = null) {
  const { strength, ms } = typeof feel === 'string' ? FEELS[feel] || {} : feel || {};
  if (!session || !(strength > 0) || !(ms > 0)) return 0;
  let count = 0;
  for (const source of session.inputSources || []) {
    if (handedness && source.handedness !== handedness) continue;
    const pad = source.gamepad;
    if (!canVibrate(pad)) continue;
    try {
      if (pad.hapticActuators && pad.hapticActuators.length) pad.hapticActuators[0].pulse(strength, ms);
      else pad.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength });
      count++;
    } catch { /* une manette qui refuse : les autres vibrent quand même */ }
  }
  return count;
}

/**
 * Ce que la session ouverte fournit, d'après ses sources d'entrée.
 * @param {{ enabledFeatures?: string[], inputSources?: Iterable<Object> }} session
 * @param {'native'|'bridge'} mode  voie utilisée (gpuBridge.mjs)
 * @returns {{ mode: string, features: string[]|null, hands: number, handFeature: boolean, controllers: number, haptics: boolean, frameRate: number|null, bestFrameRate: number|null }}
 */
export function sessionCapabilities(session, mode) {
  const features = Array.isArray(session.enabledFeatures) ? [...session.enabledFeatures].sort() : null;
  let hands = 0;
  let controllers = 0;
  let haptics = false;
  for (const source of session.inputSources || []) {
    if (source.hand) hands++;
    else if (source.gamepad) controllers++;
    if (canVibrate(source.gamepad)) haptics = true;
  }
  // Cadence d'images obtenue (XRSession.frameRate) et la plus haute proposée (supportedFrameRates).
  const frameRate = Number.isFinite(session.frameRate) ? Math.round(session.frameRate) : null;
  const best = bestFrameRate(session.supportedFrameRates);
  return { mode, features, hands, handFeature: !!features && features.includes('hand-tracking'), controllers, haptics, frameRate, bestFrameRate: best ? Math.round(best) : null };
}

/**
 * Cumule ce qui a été vu pendant une session : les mains et les manettes peuvent apparaître et
 * disparaître (on pose les manettes, le casque passe aux mains), on garde le maximum observé.
 */
export function mergeCapabilities(before, now) {
  if (!before) return { ...now };
  return {
    mode: now.mode,
    features: now.features || before.features,
    hands: Math.max(before.hands, now.hands),
    handFeature: before.handFeature || now.handFeature,
    controllers: Math.max(before.controllers, now.controllers),
    haptics: before.haptics || now.haptics,
    frameRate: now.frameRate ?? before.frameRate ?? null,
    bestFrameRate: now.bestFrameRate ?? before.bestFrameRate ?? null,
  };
}

/**
 * Suit une session : appelle `onChange(capacités)` à l'ouverture puis à chaque changement de
 * sources d'entrée. Retourne une fonction qui arrête le suivi.
 */
export function watchSession(session, mode, onChange) {
  let seen = null;
  const update = () => {
    seen = mergeCapabilities(seen, sessionCapabilities(session, mode));
    onChange(seen);
  };
  session.addEventListener('inputsourceschange', update);
  update();
  return () => session.removeEventListener('inputsourceschange', update);
}

const STORE_KEY = '3dnt.xr.observed';

/** Garde ce qu'a fourni la dernière session VR (le panneau le montre même après un rechargement). */
export function rememberCapabilities(seen, storage = globalThis.localStorage) {
  try { storage.setItem(STORE_KEY, JSON.stringify(seen)); } catch { /* stockage indisponible : tant pis */ }
}

/** Ce qu'a fourni la dernière session VR, ou null. */
export function recallCapabilities(storage = globalThis.localStorage) {
  try {
    const seen = JSON.parse(storage.getItem(STORE_KEY));
    return seen && typeof seen.mode === 'string' && typeof seen.hands === 'number' ? seen : null;
  } catch {
    return null;
  }
}
