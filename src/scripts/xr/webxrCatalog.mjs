// Inventaire de la WebXR Device API et de ses modules : chaque fonction, et où le projet s'en sert.
//
// Règle du projet (exigence de l'encadrant) : quand la WebXR Device API fournit une fonction, on l'utilise. Cet
// inventaire le montre fonction par fonction ; le panneau « Technologies » l'affiche avec ce que le navigateur connaît
// (présence des interfaces), et docs/webxr-fonctions.md le reprend. Une fonction non utilisée a sa raison écrite.
//
// Module pur : testé dans src/scripts/tests/webxrCatalog.test.mjs (chaque fichier cité existe et mentionne la fonction).

const t = (fr, en) => ({ fr, en });

/**
 * { id, module, api (noms dans le code), use: 'vr' | 'ar' | 'both' | 'page' | null, files, what, why? }
 * `use` null : non utilisée, `why` dit pourquoi.
 */
export const WEBXR_FEATURES = Object.freeze([
  // --- Cœur : détection, sessions, espaces
  { id: 'support', module: 'core', api: ['navigator.xr', 'isSessionSupported'], use: 'page', files: ['xr/support.mjs', 'xr/ar.mjs'], what: t('savoir si VR et AR sont possibles (boutons actifs ou grisés)', 'knowing whether VR and AR are possible (buttons enabled or greyed out)') },
  { id: 'devicechange', module: 'core', api: ['devicechange'], use: 'page', files: ['xr/session.mjs', 'xr/ar.mjs'], what: t('un casque branché après le chargement est reconnu', 'a headset plugged in after loading is detected') },
  { id: 'immersive-vr', module: 'core', api: ['immersive-vr'], use: 'vr', files: ['xr/gpuBridge.mjs'], what: t('le laboratoire en VR', 'the laboratory in VR') },
  { id: 'immersive-ar', module: 'ar', api: ['immersive-ar'], use: 'ar', files: ['xr/ar.mjs', 'xr/gpuBridge.mjs'], what: t('la maquette du réseau sur une vraie table', 'the network model on a real table') },
  { id: 'inline', module: 'core', api: ['inline', 'inlineVerticalFieldOfView'], use: 'page', files: ['xr/inlineCheck.mjs'], what: t('session à l\'écran : vérifiée par le panneau « Technologies » (espace viewer, champ de vision de la caméra)', 'on-screen session: checked by the Technologies panel (viewer space, camera field of view)') },
  { id: 'enabledFeatures', module: 'core', api: ['enabledFeatures'], use: 'both', files: ['xr/features.mjs', 'xr/arFeatures.mjs'], what: t('fonctions réellement accordées, montrées dans le panneau', 'features actually granted, shown in the panel') },
  { id: 'space-viewer', module: 'core', api: ["'viewer'"], use: 'both', files: ['xr/ar.mjs', 'xr/inlineCheck.mjs'], what: t('impact sous le regard (AR), session inline', 'hit under the gaze (AR), inline session') },
  { id: 'space-local', module: 'core', api: ['local-floor', "'local'"], use: 'both', files: ['xr/gpuBridge.mjs'], what: t('niveau du sol, repli', 'floor level, fallback') },
  { id: 'space-bounded', module: 'core', api: ['bounded-floor', 'boundsGeometry'], use: 'vr', files: ['xr/gpuBridge.mjs', 'xr/xrOrigin.mjs'], what: t('aire de jeu délimitée, contour dessiné au sol', 'bounded play area, outline drawn on the floor') },
  { id: 'space-unbounded', module: 'core', api: ['unbounded'], use: 'ar', files: ['xr/arFeatures.mjs'], what: t('AR dans un grand espace', 'AR in a large space') },
  { id: 'offset-space', module: 'core', api: ['getOffsetReferenceSpace', 'XRRigidTransform'], use: 'vr', files: ['xr/xrOrigin.mjs'], what: t('téléportation et rotation par crans', 'teleport and snap turn') },
  { id: 'reset', module: 'core', api: ["'reset'"], use: 'vr', files: ['xr/xrOrigin.mjs'], what: t('recentrage de la vue', 'view recentering') },
  { id: 'frame-loop', module: 'core', api: ['requestAnimationFrame', 'predictedDisplayTime'], use: 'both', files: ['xr/gpuBridge.mjs'], what: t('boucle d\'images, horloge des animations à l\'instant d\'affichage', 'frame loop, animation clock at display time') },
  { id: 'viewer-pose', module: 'core', api: ['getViewerPose', 'projectionMatrix'], use: 'both', files: ['xr/gpuBridge.mjs', 'xr/ar.mjs'], what: t('une caméra par œil ; la tête', 'one camera per eye; the head') },
  { id: 'pose', module: 'core', api: ['getPose', 'emulatedPosition', 'linearVelocity', 'angularVelocity'], use: 'both', files: ['xr/vrHands.mjs', 'xr/ar.mjs'], what: t('manettes, ancres, plans ; inertie et bras estimé', 'controllers, anchors, planes; inertia and estimated arm') },
  { id: 'render-state', module: 'core', api: ['updateRenderState', 'depthNear', 'baseLayer'], use: 'both', files: ['xr/gpuBridge.mjs'], what: t('plans de coupe, calque du pont', 'clipping planes, bridge layer') },
  { id: 'frame-rate', module: 'core', api: ['supportedFrameRates', 'updateTargetFrameRate', 'frameratechange'], use: 'both', files: ['xr/gpuBridge.mjs', 'xr/session.mjs'], what: t('la cadence la plus haute du casque', 'the highest headset frame rate') },
  { id: 'visibility', module: 'core', api: ['visibilityState', 'visibilitychange'], use: 'both', files: ['xr/sessionExtras.mjs'], what: t('menu du casque ouvert : simulation en pause, gestes ignorés', 'headset menu open: simulation paused, gestures ignored') },
  { id: 'input-sources', module: 'core', api: ['inputSources', 'inputsourceschange', 'handedness', 'targetRaySpace', 'gripSpace'], use: 'both', files: ['xr/gpuBridge.mjs', 'xr/sessionExtras.mjs', 'xr/ar.mjs'], what: t('manettes et mains, gauche et droite', 'controllers and hands, left and right') },
  { id: 'profiles', module: 'core', api: ['profiles', 'targetRayMode'], use: 'both', files: ['xr/sessionExtras.mjs', 'xr/arFeatures.mjs'], what: t('nom des manettes relevé ; façon de viser → façon de toucher le réel en AR', 'controller names recorded; pointing mode → how to hit the real world in AR') },
  { id: 'transient-pointer', module: 'core', api: ['transient-pointer', "'screen'"], use: 'ar', files: ['xr/arFeatures.mjs', 'xr/ar.mjs'], what: t('toucher l\'écran du téléphone, regard + pincement', 'touching the phone screen, gaze + pinch') },
  { id: 'select', module: 'core', api: ['select', 'selectstart', 'selectend'], use: 'both', files: ['xr/gpuBridge.mjs', 'xr/ar.mjs'], what: t('viser et cliquer ; poser la maquette', 'aim and click; place the model') },
  { id: 'squeeze', module: 'core', api: ['squeeze', 'squeezestart', 'squeezeend'], use: 'both', files: ['xr/gpuBridge.mjs', 'xr/ar.mjs'], what: t('saisir ; tourner la maquette tant que la poignée est serrée', 'grab; rotate the model while the grip is held') },
  { id: 'foveation', module: 'core', api: ['fixedFoveation', 'setFoveation'], use: 'both', files: ['xr/sessionExtras.mjs'], what: t('bords de l\'image moins fins quand les images sont lentes', 'coarser image edges when frames are slow') },
  { id: 'viewport-scale', module: 'core', api: ['recommendedViewportScale', 'requestViewportScale'], use: 'both', files: ['xr/sessionExtras.mjs', 'xr/gpuBridge.mjs'], what: t('résolution dynamique de chaque vue', 'dynamic resolution of each view') },
  { id: 'secondary-views', module: 'core', api: ['secondary-views'], use: 'vr', files: ['xr/features.mjs'], what: t('vues supplémentaires (écran d\'observation) dessinées comme les yeux', 'extra views (spectator screen) drawn like the eyes') },
  { id: 'system-keyboard', module: 'core', api: ['isSystemKeyboardSupported'], use: 'both', files: ['xr/sessionExtras.mjs', 'xr/arFeatures.mjs'], what: t('relevé et montré dans le panneau', 'recorded and shown in the panel') },
  // --- Modules
  { id: 'gamepads', module: 'gamepads', api: ['gamepad.buttons', 'gamepad.axes'], use: 'vr', files: ['xr/controllers.mjs', 'xr/handPose.mjs'], what: t('joystick (déplacement), doigts sur la gâchette et la poignée', 'thumbstick (movement), fingers on trigger and grip') },
  { id: 'haptics', module: 'gamepads', api: ['hapticActuators', 'pulse'], use: 'vr', files: ['xr/features.mjs'], what: t('vibration : butée, vis serrée, clic d\'une fiche', 'vibration: end stop, tightened screw, plug click') },
  { id: 'hand-input', module: 'hand-input', api: ['hand-tracking', 'fillPoses', 'fillJointRadii', 'getJointPose'], use: 'both', files: ['xr/vrHands.mjs', 'xr/handPose.mjs'], what: t('les mains de Steve copient celles de l\'utilisateur ; pincer pour poser en AR', 'Steve\'s hands copy the user\'s; pinch to place in AR') },
  { id: 'body-tracking', module: 'body-tracking', api: ['body-tracking'], use: 'vr', files: ['xr/features.mjs'], what: t('épaules et coudes suivis', 'tracked shoulders and elbows') },
  { id: 'webgpu-binding', module: 'webgpu-binding', api: ['XRGPUBinding', 'webgpu'], use: 'both', files: ['xr/gpuBridge.mjs'], what: t('rendu WebGPU direct dans le casque', 'direct WebGPU rendering in the headset') },
  { id: 'projection-layer', module: 'layers', api: ['createProjectionLayer'], use: 'both', files: ['three/three.webgpu.mjs'], what: t('couche de projection (voie directe, par Three.js)', 'projection layer (direct path, through Three.js)') },
  { id: 'hit-test', module: 'hit-test', api: ['requestHitTestSource', 'requestHitTestSourceForTransientInput', 'getHitTestResults', 'XRRay', 'entityTypes'], use: 'ar', files: ['xr/ar.mjs'], what: t('réticule sur les surfaces réelles (regard, manette, doigt)', 'reticle on real surfaces (gaze, controller, finger)') },
  { id: 'anchors', module: 'anchors', api: ['createAnchor', 'trackedAnchors', 'anchorSpace', 'requestPersistentHandle', 'restorePersistentAnchor', 'deletePersistentAnchor'], use: 'ar', files: ['xr/ar.mjs'], what: t('maquette accrochée au réel, retrouvée à la visite suivante', 'model anchored to the real world, found again next visit') },
  { id: 'planes', module: 'plane-detection', api: ['detectedPlanes', 'polygon', 'semanticLabel'], use: 'ar', files: ['xr/ar.mjs', 'xr/arFeatures.mjs'], what: t('tables, sols et murs dessinés', 'tables, floors and walls drawn') },
  { id: 'meshes', module: 'mesh-detection', api: ['detectedMeshes', 'vertices', 'indices'], use: 'ar', files: ['xr/ar.mjs'], what: t('maillage de la pièce en fil de fer', 'room mesh as wireframe') },
  { id: 'lighting', module: 'lighting-estimation', api: ['requestLightProbe', 'getLightEstimate', 'primaryLightDirection', 'sphericalHarmonicsCoefficients', 'reflectionchange'], use: 'ar', files: ['xr/ar.mjs', 'xr/arFeatures.mjs'], what: t('la lumière de la pièce éclaire la maquette', 'room lighting lights the model') },
  { id: 'depth', module: 'depth-sensing', api: ['depthSensing', 'getDepthInformation', 'getDepthInMeters', 'depthUsage'], use: 'ar', files: ['xr/ar.mjs', 'xr/arFeatures.mjs'], what: t('distance au réel ; maquette cachée signalée', 'distance to the real world; hidden model reported') },
  { id: 'dom-overlay', module: 'dom-overlays', api: ['domOverlay', 'domOverlayState', 'beforexrselect'], use: 'ar', files: ['xr/ar.mjs', 'xr/arFeatures.mjs'], what: t('boutons HTML par-dessus la vue AR du téléphone', 'HTML buttons over the phone AR view') },
  { id: 'blend-mode', module: 'ar', api: ['environmentBlendMode', 'interactionMode'], use: 'ar', files: ['xr/arFeatures.mjs', 'three/three.webgpu.mjs'], what: t('fond transparent ; consignes à l\'écran ou en 3D', 'transparent background; instructions on screen or in 3D') },
  { id: 'image-tracking', module: 'image-tracking', api: ['trackedImages', 'getImageTrackingResults', 'getTrackedImageScores'], use: 'ar', files: ['xr/ar.mjs', 'xr/arFeatures.mjs'], what: t('maquette posée sur un repère imprimé', 'model placed on a printed marker') },
  // --- Non utilisées : la raison
  { id: 'quad-layers', module: 'layers', api: ['createQuadLayer', 'createCylinderLayer', 'createEquirectLayer', 'createCubeLayer'], use: null, files: [], what: t('panneaux en couches du compositeur', 'compositor layer panels'), why: t('Three.js r187 ne les crée qu\'avec XRWebGLBinding (WebGL) ; l\'application est 100 % WebGPU', 'Three.js r187 only creates them with XRWebGLBinding (WebGL); the app is 100% WebGPU') },
  { id: 'media-layers', module: 'layers', api: ['XRMediaBinding'], use: null, files: [], what: t('vidéo dans une couche', 'video in a layer'), why: t('aucune vidéo dans le projet', 'no video in the project') },
  { id: 'camera-access', module: 'raw-camera-access', api: ['camera-access', 'getCameraImage'], use: null, files: [], what: t('image brute de la caméra', 'raw camera image'), why: t('ne se lit qu\'avec XRWebGLBinding (WebGL) ; et demande une autorisation sans usage ici', 'only readable through XRWebGLBinding (WebGL); and asks a permission with no use here') },
  { id: 'reflection-cube', module: 'lighting-estimation', api: ['getReflectionCubeMap'], use: null, files: [], what: t('reflets de la pièce', 'room reflections'), why: t('ne se lit qu\'avec XRWebGLBinding (WebGL)', 'only readable through XRWebGLBinding (WebGL)') },
]);

/** Interfaces dont la présence dit que le navigateur connaît un module (sans ouvrir de session). */
const INTERFACES = Object.freeze({
  core: 'XRSession', ar: 'XRSession', gamepads: 'XRInputSource', 'hand-input': 'XRHand', 'body-tracking': 'XRBody',
  'webgpu-binding': 'XRGPUBinding', layers: 'XRProjectionLayer', 'hit-test': 'XRHitTestSource', anchors: 'XRAnchor',
  'plane-detection': 'XRPlane', 'mesh-detection': 'XRMesh', 'lighting-estimation': 'XRLightProbe',
  'depth-sensing': 'XRDepthInformation', 'dom-overlays': 'XRSession', 'image-tracking': 'XRImageTrackingResult',
  'raw-camera-access': 'XRCamera',
});

/** Le navigateur connaît-il le module de chaque fonction ? { id → vrai/faux }. */
export function knownByBrowser(scope = globalThis) {
  const known = {};
  for (const feature of WEBXR_FEATURES) known[feature.id] = typeof scope[INTERFACES[feature.module]] !== 'undefined';
  return known;
}

/** Bilan : { used, total, vr, ar, page, unused: [ids] }. */
export function inventorySummary(features = WEBXR_FEATURES) {
  const used = features.filter((f) => f.use);
  return {
    used: used.length,
    total: features.length,
    vr: used.filter((f) => f.use === 'vr' || f.use === 'both').length,
    ar: used.filter((f) => f.use === 'ar' || f.use === 'both').length,
    page: used.filter((f) => f.use === 'page').length,
    unused: features.filter((f) => !f.use).map((f) => f.id),
  };
}
