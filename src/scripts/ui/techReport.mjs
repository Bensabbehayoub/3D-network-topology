// Panneau « Technologies » : ce que l'appareil fournit, mesuré en direct (techPanel.mjs), et
// la couleur de chaque ligne. Module pur : testé dans src/scripts/tests/techReport.test.mjs.
//
// Niveaux : 'ok' (vert), 'warn' (orange : marche, avec une réserve), 'bad' (rouge : ne marchera
// pas), 'na' (gris : sans objet sur cet appareil, par exemple pas de casque).
//
// Chaque ligne : { id, level, value: { key, params }, tip } ; `key` et `tip` sont des clés de
// texte (i18n, techPanel.mjs). Un paramètre dont la valeur commence par « tech. » est lui-même
// une clé à traduire.

/** Navigateur d'un casque VR autonome (Meta Quest, Pico, Wolvic) d'après son identifiant. */
export function isHeadsetBrowser(userAgent = '') {
  return /OculusBrowser|Quest|Pico|Wolvic/i.test(String(userAgent));
}

/**
 * Vrai casque autonome ? L'identifiant ne suffit pas : l'Immersive Web Emulator se fait passer pour
 * un Meta Quest 3 (« OculusBrowser ») alors qu'on est sur un PC. Un système de bureau (Windows,
 * macOS) ou une carte graphique de PC (Intel, NVIDIA, AMD, Apple) trahit l'émulateur ; un vrai
 * casque a une puce mobile (Qualcomm Adreno sur Meta Quest et Pico).
 * @param {{ userAgent?: string, platform?: string, gpu?: string }} device  gpu : nom de gpuName()
 */
export function isRealHeadset({ userAgent = '', platform = '', gpu = '' } = {}) {
  if (!isHeadsetBrowser(userAgent)) return false;
  if (/^(win|mac)|windows|macos/i.test(String(platform).trim())) return false;
  return !/\b(intel|nvidia|amd|ati|apple)\b/i.test(String(gpu));
}

/** Nom lisible de la carte graphique d'après GPUAdapterInfo ({ vendor, architecture, description }). */
export function gpuName(info) {
  if (!info) return '';
  const parts = [info.vendor, info.architecture].filter((part) => part && String(part).trim());
  return parts.length ? parts.join(' · ') : String(info.description || '').trim();
}

/**
 * @param {Object} f  faits mesurés :
 *   secure, backend ('webgpu' | 'mock'), threeRevision, gpu (nom ou ''), quality ({ setting, level } ou null),
 *   xr (navigator.xr existe), immersiveVR (session immersive-vr possible), xrgpuBinding (XRGPUBinding existe),
 *   headset (navigateur d'un casque), serviceWorker (actif sur la page), cached (fichiers en cache), standalone,
 *   handApi / hapticApi (le navigateur connaît l'API), observed (ce qu'a fourni la dernière session VR, ou null)
 * @returns {{ id: string, level: 'ok'|'warn'|'bad'|'na', value: { key: string, params?: Object }, tip: string|null }[]}
 */
export function techRows(f) {
  const rows = [];
  const row = (id, level, key, params, tip = null) => rows.push({ id, level, value: { key, params }, tip });
  const webgpu = f.backend === 'webgpu';

  row('secure', f.secure ? 'ok' : 'bad', f.secure ? 'tech.v.yes' : 'tech.v.no', undefined, f.secure ? null : 'tech.tip.secure');
  if (webgpu) row('render', 'ok', 'tech.v.webgpu', { revision: f.threeRevision || '?' });
  else row('render', 'bad', 'tech.v.noWebgpu', undefined, 'tech.tip.webgpu');
  if (webgpu) row('gpu', f.gpu ? 'ok' : 'na', f.gpu ? 'tech.v.raw' : 'tech.v.unknown', f.gpu ? { text: f.gpu } : undefined);
  if (webgpu && f.quality) row('quality', 'ok', 'tech.v.quality', { setting: `tech.q.${f.quality.setting}`, level: `tech.q.${f.quality.level}` });

  // WebXR, puis la VR elle-même.
  row('webxr', f.xr ? 'ok' : 'na', f.xr ? 'tech.v.detected' : 'tech.v.absent', undefined, f.xr ? null : 'tech.tip.webxr');
  if (f.xr) row('immersive', f.immersiveVR ? 'ok' : 'na', f.immersiveVR ? 'tech.v.supported' : 'tech.v.noHeadset', undefined, f.immersiveVR ? null : 'tech.tip.headset');
  if (f.xrgpuBinding) row('binding', 'ok', 'tech.v.native');
  else if (f.immersiveVR && f.headset) row('binding', 'bad', 'tech.v.missingBinding', undefined, 'tech.tip.binding');
  else if (f.immersiveVR) row('binding', 'warn', 'tech.v.bridgeOnly', undefined, 'tech.tip.binding');
  else row('binding', 'na', 'tech.v.absent');

  if (!webgpu) row('vr', 'bad', 'tech.v.vrNoWebgpu');
  else if (!f.xr || !f.immersiveVR) row('vr', 'na', 'tech.v.vrNone'); // le conseil est déjà sur la ligne WebXR ou Session VR
  else if (f.xrgpuBinding) row('vr', 'ok', 'tech.v.vrNative');
  else if (f.headset) row('vr', 'bad', 'tech.v.vrImpossible', undefined, 'tech.tip.binding');
  else row('vr', 'ok', 'tech.v.vrBridge');

  // Gestes réalistes : suivi des mains et vibration des manettes (src/scripts/xr/features.mjs).
  // Avant toute session, on sait seulement si le navigateur connaît l'API ; après une session,
  // on montre ce que le casque a réellement fourni (f.observed).
  const seen = f.observed;
  const vrPossible = webgpu && f.xr && f.immersiveVR;
  if (seen && seen.hands > 0) row('hands', 'ok', 'tech.v.handsSeen', { n: seen.hands });
  else if (seen && seen.handFeature) row('hands', 'warn', 'tech.v.handsGranted', undefined, 'tech.tip.hands');
  else if (seen) row('hands', 'na', 'tech.v.handsNone', undefined, f.handApi ? 'tech.tip.hands' : null);
  else if (!vrPossible) row('hands', 'na', 'tech.v.noVr');
  else if (f.handApi) row('hands', 'warn', 'tech.v.apiKnown', undefined, 'tech.tip.enterVr');
  else row('hands', 'na', 'tech.v.handsNoApi');

  if (seen && seen.haptics) row('haptics', 'ok', 'tech.v.hapticsSeen');
  else if (seen && seen.controllers > 0) row('haptics', 'na', 'tech.v.hapticsNone');
  else if (seen) row('haptics', 'na', 'tech.v.noController');
  else if (!vrPossible) row('haptics', 'na', 'tech.v.noVr');
  else if (f.hapticApi) row('haptics', 'warn', 'tech.v.apiKnown', undefined, 'tech.tip.enterVr');
  else row('haptics', 'na', 'tech.v.hapticsNoApi');

  if (seen) {
    row('session', 'ok', 'tech.v.session', {
      mode: seen.mode === 'native' ? 'tech.v.modeNative' : 'tech.v.modeBridge',
      features: seen.features && seen.features.length ? seen.features.join(', ') : 'tech.v.featuresUnknown',
    });
    // Mouvements : cadence d'images demandée au casque (updateTargetFrameRate) et espace de référence de l'aire de jeu.
    if (seen.frameRate) row('frameRate', 'ok', 'tech.v.frameRate', { rate: String(seen.frameRate), best: String(seen.bestFrameRate || seen.frameRate) });
    if (seen.space) row('space', 'ok', seen.space === 'bounded-floor' ? 'tech.v.spaceBounded' : 'tech.v.spaceFloor');
    // Mains : ce que WebXR a fourni et que l'application a utilisé (vrHands.mjs).
    const data = seen.handData || {};
    const names = [['fillPoses', 'fillPoses'], ['jointRadii', 'fillJointRadii'], ['velocity', 'linearVelocity / angularVelocity'], ['emulated', 'emulatedPosition'], ['body', 'Body Tracking']].filter(([key]) => data[key]).map(([, name]) => name);
    if (names.length) row('handData', 'ok', 'tech.v.handData', { list: names.join(', ') });
    else row('handData', 'na', 'tech.v.handDataNone');
  }

  // Le reste de la WebXR Device API (xr/webxrCatalog.mjs, xr/ar.mjs, xr/sessionExtras.mjs, xr/inlineCheck.mjs).
  xrExtraRows(f, row);

  // Application installable et hors ligne.
  if (f.serviceWorker && f.cached) row('offline', 'ok', 'tech.v.offlineReady');
  else if (f.serviceWorker) row('offline', 'warn', 'tech.v.offlineSoon', undefined, 'tech.tip.reload');
  else row('offline', 'warn', 'tech.v.noServiceWorker', undefined, f.secure ? 'tech.tip.reload' : 'tech.tip.secure');
  row('installed', f.standalone ? 'ok' : 'na', f.standalone ? 'tech.v.installed' : 'tech.v.notInstalled', undefined, f.standalone ? null : 'tech.tip.install');
  return rows;
}

/**
 * Rapport en texte brut (bouton « Copier le rapport »).
 * @param {ReturnType<typeof techRows>} rows
 * @param {(key: string, params?: Object) => string} translate
 * @param {string} [header]  première ligne (titre, date, navigateur)
 */
export function reportText(rows, translate, header = '') {
  const mark = { ok: '✓', warn: '!', bad: '✗', na: '–' };
  const lines = rows.map((item) => `${mark[item.level]} ${translate(`tech.row.${item.id}`)} : ${valueText(item, translate)}`);
  return (header ? [header, ...lines] : lines).join('\n');
}

/** Texte de la valeur d'une ligne (les paramètres « tech.… » sont traduits). */
export function valueText(item, translate) {
  const params = {};
  for (const [name, value] of Object.entries(item.value.params || {})) {
    params[name] = typeof value === 'string' && value.startsWith('tech.') ? translate(value) : value;
  }
  return translate(item.value.key, params);
}

/**
 * Lignes de la réalité augmentée, de la session inline, des manettes vues et de l'inventaire WebXR.
 *   f.immersiveAR : session immersive-ar possible ; f.inline : { ok, fov, views } (inlineCheck.mjs) ;
 *   f.arObserved : ce qu'a fourni la dernière session AR (arFeatures.mjs, arCapabilities) ;
 *   f.inputs : sources d'entrée vues pendant la dernière session (sessionExtras.mjs, describeInputs) ;
 *   f.xrInventory : { used, total } (webxrCatalog.mjs, inventorySummary).
 */
export function xrExtraRows(f, row) {
  if (f.xr) row('immersiveAR', f.immersiveAR ? 'ok' : 'na', f.immersiveAR ? 'tech.v.arSupported' : 'tech.v.arNone', undefined, f.immersiveAR ? null : 'tech.tip.ar');
  if (f.xr && f.inline) {
    if (f.inline.ok) row('inline', 'ok', 'tech.v.inline', { fov: String(Math.round(((f.inline.fov || 0) * 180) / Math.PI)) });
    else row('inline', 'warn', 'tech.v.inlineRefused', { text: f.inline.error || '?' });
  }
  const ar = f.arObserved;
  if (ar) {
    const seen = [
      ar.hits ? `hit-test ×${ar.hits}` : null, ar.anchors ? `anchors ×${ar.anchors}` : null, ar.persistent ? 'persistent anchor' : null,
      ar.planes ? `planes ×${ar.planes}` : null, ar.meshes ? `meshes ×${ar.meshes}` : null, ar.light ? 'light estimate' : null,
      ar.depthRead ? 'depth' : null, ar.image ? 'image tracking' : null,
    ].filter(Boolean);
    row('arSession', 'ok', 'tech.v.arSession', {
      blend: ar.blend || '?', overlay: ar.overlay || '—', space: ar.space || '?',
      features: ar.features && ar.features.length ? ar.features.join(', ') : 'tech.v.featuresUnknown',
      seen: seen.length ? seen.join(', ') : '—',
    });
  }
  if (f.inputs && f.inputs.length) {
    row('inputs', 'ok', 'tech.v.raw', { text: f.inputs.map((item) => `${item.handedness}: ${item.profile || '?'} (${item.mode})`).join(' · ') });
  }
  if (f.xrInventory) row('xrApi', 'ok', 'tech.v.xrApi', { used: String(f.xrInventory.used), total: String(f.xrInventory.total) });
}
