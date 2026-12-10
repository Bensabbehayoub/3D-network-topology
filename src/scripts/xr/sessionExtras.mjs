// Fonctions de la WebXR Device API communes à la VR et à l'AR, qui ne relèvent ni des mouvements ni des mains
// (xrOrigin.mjs, vrHands.mjs) : branchées sur une session ouverte par session.mjs (VR) ou ar.mjs (AR).
//
//   - Visibilité (XRSession.visibilityState, évènement `visibilitychange`) : quand le casque affiche son menu système
//     (`visible-blurred`) ou retire l'image (`hidden`), la simulation se met en pause et les gestes sont ignorés ; elle
//     reprend d'elle-même au retour (`visible`), si c'est elle qui l'avait suspendue.
//   - Sources d'entrée (XRInputSource.profiles, targetRayMode, handedness, évènement `inputsourceschange`) : le nom de
//     chaque manette (« meta-quest-touch-plus », « generic-hand »…) et sa façon de viser sont relevés ; l'AR en déduit
//     sa façon de toucher le réel (arFeatures.mjs, hitStrategy).
//   - Fovéation fixe (XRProjectionLayer.fixedFoveation / XRWebGLLayer.fixedFoveation, renderer.xr.setFoveation) : le
//     bord de l'image est rendu moins finement que le centre, et davantage quand les images arrivent en retard.
//   - Résolution dynamique (XRView.recommendedViewportScale, requestViewportScale) : sur la voie « pont », chaque vue
//     prend l'échelle que recommande le casque ; sinon, l'échelle baisse quand les images sont trop lentes.
//   - Clavier système (XRSession.isSystemKeyboardSupported) : relevé ; la console VR s'en sert si le casque l'offre.
//
// La partie pure (décisions) est testée dans src/scripts/tests/sessionExtras.test.mjs.

/** Fovéation selon la charge : 0 (aucune) … 1 (maximale). `frameMs` : durée moyenne d'une image ; `budgetMs` : 1000 / cadence. */
export function foveationFor(frameMs, budgetMs) {
  if (!(frameMs > 0) || !(budgetMs > 0)) return 0.5;
  const load = frameMs / budgetMs;
  if (load < 0.8) return 0.3;
  if (load < 1.0) return 0.6;
  return 1;
}

/**
 * Échelle de rendu d'une vue (0,5 … 1) : celle que recommande le casque s'il en donne une, sinon d'après la charge
 * (on baisse par paliers quand une image dépasse son budget, on remonte doucement quand elle a de la marge).
 */
export function viewportScaleFor({ recommended = null, current = 1, frameMs = 0, budgetMs = 0 }) {
  if (Number.isFinite(recommended) && recommended > 0) return Math.min(1, Math.max(0.5, recommended));
  if (!(frameMs > 0) || !(budgetMs > 0)) return current;
  const load = frameMs / budgetMs;
  if (load > 1.1) return Math.max(0.5, current - 0.1);
  if (load < 0.7) return Math.min(1, current + 0.05);
  return current;
}

/** Que faire de la simulation quand la visibilité change ? 'pause', 'resume' ou null. */
export function visibilityAction(state, { playing, pausedByUs }) {
  if (state === 'visible') return pausedByUs ? 'resume' : null;
  if ((state === 'visible-blurred' || state === 'hidden') && playing) return 'pause';
  return null;
}

/** Résumé des sources d'entrée vues : [{ handedness, mode, profile, hand, gamepad }]. */
export function describeInputs(sources) {
  return Array.from(sources || []).map((source) => ({
    handedness: source.handedness || 'none',
    mode: source.targetRayMode || 'tracked-pointer',
    profile: (source.profiles && source.profiles[0]) || null,
    hand: !!source.hand,
    gamepad: !!source.gamepad,
  }));
}

/** Fusionne les profils vus pendant une session (une manette peut être posée puis reprise). */
export function mergeInputs(before = [], now = []) {
  const key = (item) => `${item.handedness}|${item.mode}|${item.profile}`;
  const all = new Map(before.map((item) => [key(item), item]));
  for (const item of now) all.set(key(item), item);
  return [...all.values()];
}

/**
 * Branche ces fonctions sur une session ouverte.
 * @param {{ session: XRSession, mode: 'native'|'bridge', layer?: XRWebGLLayer }} opened  résultat de openVR (gpuBridge.mjs)
 * @param {{ app: Object, render: Object, onInputs?: Function, onVisibility?: Function }} o
 * @returns {{ beforeViews: Function, get visible(): boolean, get inputs(): Array, dispose(): void }}
 */
export function attachSessionExtras(opened, { app, render, onInputs = () => {}, onVisibility = () => {} }) {
  const { session } = opened;
  let pausedByUs = false;
  let visible = session.visibilityState ? session.visibilityState === 'visible' : true;
  let inputs = [];
  let frameMs = 0;
  let last = 0;
  let scale = 1;
  let foveation = -1;

  const onVisibilityChange = () => {
    const state = session.visibilityState;
    visible = state === 'visible';
    const sim = app.sim;
    const playing = !!(sim && sim.can && sim.can('pause'));
    const action = visibilityAction(state, { playing, pausedByUs });
    if (action === 'pause') { sim.execute('pause'); pausedByUs = true; }
    if (action === 'resume') { if (sim.can('play')) sim.execute('play'); pausedByUs = false; }
    if (state === 'visible') pausedByUs = false;
    if (app.xr) app.xr.visibility = state;
    onVisibility(state);
  };
  const onSources = () => {
    inputs = mergeInputs(inputs, describeInputs(session.inputSources));
    if (app.xr) app.xr.inputs = inputs;
    onInputs(inputs);
  };
  session.addEventListener('visibilitychange', onVisibilityChange);
  session.addEventListener('inputsourceschange', onSources);
  onSources();
  if (app.xr) {
    app.xr.visibility = session.visibilityState || 'visible';
    app.xr.keyboard = typeof session.isSystemKeyboardSupported === 'boolean' ? session.isSystemKeyboardSupported : null;
  }

  /** Fovéation fixe : sur la couche de projection (voie directe, Three.js) ou la couche du pont. */
  function applyFoveation(level) {
    if (Math.abs(level - foveation) < 0.05) return;
    foveation = level;
    try {
      if (opened.mode === 'native' && render.renderer.xr.setFoveation) render.renderer.xr.setFoveation(level);
      else if (opened.layer && 'fixedFoveation' in opened.layer) opened.layer.fixedFoveation = level;
    } catch { /* couche sans fovéation : tant pis */ }
    if (app.xr) app.xr.foveation = level;
  }
  applyFoveation(0.5);

  /** À chaque image (voie « pont ») : durée des images, fovéation, échelle de chaque vue. */
  function beforeViews(views, frame) {
    const now = frame && frame.predictedDisplayTime ? frame.predictedDisplayTime : performance.now();
    if (last) frameMs = frameMs ? frameMs * 0.9 + (now - last) * 0.1 : now - last;
    last = now;
    const budget = 1000 / (session.frameRate || 72);
    applyFoveation(foveationFor(frameMs, budget));
    for (const view of views) {
      if (typeof view.requestViewportScale !== 'function') continue;
      scale = viewportScaleFor({ recommended: view.recommendedViewportScale, current: scale, frameMs, budgetMs: budget });
      view.requestViewportScale(scale);
    }
    if (app.xr) app.xr.viewportScale = Math.round(scale * 100) / 100;
  }

  // Voie directe : pas de boucle à nous, la fovéation suit la durée des images de la boucle de rendu.
  let stopFrames = null;
  if (opened.mode === 'native' && render.onFrame) {
    stopFrames = render.onFrame((dt) => {
      if (dt > 0) frameMs = frameMs ? frameMs * 0.9 + dt * 0.1 : dt;
      applyFoveation(foveationFor(frameMs, 1000 / (session.frameRate || 72)));
    });
  }

  return {
    beforeViews,
    get visible() { return visible; },
    get inputs() { return inputs; },
    dispose() {
      session.removeEventListener('visibilitychange', onVisibilityChange);
      session.removeEventListener('inputsourceschange', onSources);
      if (stopFrames) stopFrames();
      if (pausedByUs && app.sim && app.sim.can('play')) app.sim.execute('play');
    },
  };
}
