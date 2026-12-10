// Session VR : le bouton « Entrer en VR » et tout ce qui se passe à l'entrée et à la
// sortie du mode immersif.
//
// À l'entrée : la navigation à la souris est suspendue, la scène passe en mode VR et un
// panneau de contrôle 3D apparaît (le HTML n'est pas visible dans le casque).
// À la sortie : tout est remis exactement comme avant.

import { el } from '../ui/dom.mjs';
import { onLangChange, registerStrings, t } from '../ui/i18n.mjs';
import { toast } from '../ui/toast.mjs';
import { createVRPanel } from './vrPanel.mjs';
import { initControllers } from './controllers.mjs';
import { initVRHands } from './vrHands.mjs';
import { initDirectHands } from './directHands.mjs';
import { createXROrigin } from './xrOrigin.mjs';
import { isVRSupported } from './support.mjs';
import { openVR } from './gpuBridge.mjs';
import { combinePanels, createVRInfoPanel } from './vrInfoPanel.mjs';
import { createVRConsole } from './vrConsole.mjs';
import { watchSession, rememberCapabilities } from './features.mjs';
import { attachSessionExtras } from './sessionExtras.mjs';

registerStrings({
  fr: {
    'xr.enter': 'Entrer en VR', 'xr.exit': 'Quitter la VR',
    'xr.enter.tip': 'Explorer la topologie en réalité virtuelle (casque ou Immersive Web Emulator)',
    'xr.failed': 'Impossible d\'ouvrir la session VR : {message}',
    'xr.unavailable': 'VR indisponible',
    'xr.unavailable.tip': 'Aucun casque ni émulateur WebXR détecté. L\'application reste entièrement utilisable à l\'écran. Pour essayer la VR sur PC : installez l\'extension Immersive Web Emulator dans Chrome puis rechargez la page.',
    'xr.fallback': 'La VR n\'est pas disponible sur cet appareil : vous restez à l\'écran.',
    'xr.needWebGPUXR': 'Ce casque ne sait pas encore afficher du WebGPU en VR (il lui manque XRGPUBinding). Activez « WebXR WebGPU » dans les réglages expérimentaux du navigateur du casque, puis rechargez la page.',
    'xr.mode.native': 'VR WebGPU (directe)', 'xr.mode.bridge': 'VR WebGPU (pont pour émulateur)',
  },
  en: {
    'xr.enter': 'Enter VR', 'xr.exit': 'Exit VR',
    'xr.enter.tip': 'Explore the topology in virtual reality (headset or Immersive Web Emulator)',
    'xr.failed': 'Could not open the VR session: {message}',
    'xr.unavailable': 'VR unavailable',
    'xr.unavailable.tip': 'No WebXR headset or emulator detected. The app remains fully usable on screen. To try VR on a PC: install the Immersive Web Emulator extension in Chrome, then reload the page.',
    'xr.fallback': 'VR is not available on this device: you stay on screen.',
    'xr.needWebGPUXR': 'This headset cannot display WebGPU in VR yet (it lacks XRGPUBinding). Enable "WebXR WebGPU" in the headset browser\'s experimental settings, then reload the page.',
    'xr.mode.native': 'WebGPU VR (direct)', 'xr.mode.bridge': 'WebGPU VR (emulator bridge)',
  },
});

export function initVRSession(app, slot) {
  const { render } = app;
  const xr = render.renderer ? render.renderer.xr : null;
  const button = el('button', { type: 'button', class: 'btn btn-vr', id: 'vr-button' });
  slot.replaceChildren(button);

  let session = null;
  let panel = null;
  let saved = null; // position de la caméra avant l'entrée en VR
  let controllers = null;
  let vrHands = null;
  let direct = null;
  let origin = null; // espace de référence décalé : où est l'utilisateur dans la salle (xrOrigin.mjs)

  function refresh() {
    const usable = !!xr && app.xr.supported;
    // Sans WebXR, le bouton reste visible mais grisé, avec l'explication en infobulle :
    // l'utilisateur comprend pourquoi et sait que l'application fonctionne à l'écran.
    button.textContent = usable ? t(session ? 'xr.exit' : 'xr.enter') : t('xr.unavailable');
    button.title = usable ? t('xr.enter.tip') : t('xr.unavailable.tip');
    // Grisé mais pas désactivé : sans VR, un clic ouvre le panneau « Technologies » (ce qui manque).
    button.classList.toggle('is-disabled', !usable);
  }

  let opened = null; // { session, mode, rig, end }
  let stopWatching = null; // suivi des fonctions WebXR réellement fournies (panneau « Technologies »)
  let extras = null; // visibilité, profils des manettes, fovéation, résolution dynamique (sessionExtras.mjs)
  let infoPanel = null;
  let vrConsole = null;
  function onStart() {
    saved = { position: render.camera.position.clone(), quaternion: render.camera.quaternion.clone() };
    // Ce que le casque fournit vraiment (mains suivies, vibration…) : gardé après la sortie de VR.
    stopWatching = watchSession(opened.session, opened.mode, (seen) => {
      const withSpace = { ...seen, space: opened.spaceType || null, handData: (app.xr.observed && app.xr.observed.handData) || null };
      app.xr.observed = withSpace;
      rememberCapabilities(withSpace);
    });
    // La cadence change quand le casque accepte updateTargetFrameRate : on la relève.
    opened.session.addEventListener('frameratechange', () => {
      if (app.xr.observed) { app.xr.observed = { ...app.xr.observed, frameRate: Math.round(opened.session.frameRate) }; rememberCapabilities(app.xr.observed); }
    });
    render.controls.enabled = false;
    // Où est l'utilisateur : un espace de référence WebXR décalé (getOffsetReferenceSpace), pas la salle déplacée.
    if (opened.baseSpace && opened.setSpace) {
      origin = createXROrigin({ session: opened.session, baseSpace: opened.baseSpace, setSpace: opened.setSpace, scene: render.scene });
      render.xrOrigin = origin;
      app.xr.space = opened.spaceType;
    }
    // En VR, Steve est dans le laboratoire, à l'échelle réelle (src/scripts/render/lab.mjs).
    if (render.lab) render.lab.enterVR();
    else render.setVRMode(true);
    panel = createVRPanel(app, () => session && session.end());
    const follow = origin ? origin.player : render.scene; // les panneaux accompagnent l'utilisateur dans la salle
    follow.add(panel.object);
    // Second panneau (étape, fiche technique, diagnostic) à droite ; les manettes visent les deux.
    infoPanel = createVRInfoPanel(app);
    follow.add(infoPanel.object);
    // Troisième panneau devant Steve : la console de l'équipement choisi et son clavier 3D.
    vrConsole = createVRConsole(app);
    follow.add(vrConsole.object);
    controllers = initControllers(app, combinePanels([panel, infoPanel, vrConsole]), opened.rig);
    // Les mains de Steve suivent les mains de l'utilisateur, ou se posent sur les manettes.
    // Et elles agissent directement : saisir, pousser en baie, visser, brancher (directHands.mjs).
    direct = initDirectHands(app);
    vrHands = initVRHands(app, opened.rig, { grab: (handedness) => controllers && controllers.squeeze(handedness), onState: direct.onState });
    app.xr.panels = { controls: panel, info: infoPanel, console: vrConsole }; // utile aux tests de bout en bout
    refresh();
  }

  function onEnd() {
    session = null;
    app.xr.session = null;
    if (stopWatching) stopWatching();
    stopWatching = null;
    if (extras) extras.dispose();
    extras = null;
    if (vrHands) vrHands.dispose();
    vrHands = null;
    if (direct) direct.dispose();
    direct = null;
    if (controllers) controllers.dispose();
    controllers = null;
    if (panel) {
      panel.object.removeFromParent();
      panel.dispose();
      panel = null;
    }
    if (infoPanel) {
      infoPanel.object.removeFromParent();
      infoPanel.dispose();
      infoPanel = null;
    }
    if (vrConsole) { vrConsole.object.removeFromParent(); vrConsole.dispose(); vrConsole = null; }
    if (render.lab && render.lab.inVR) render.lab.exitVR();
    else render.setVRMode(false);
    if (origin) { origin.dispose(); origin = null; }
    render.xrOrigin = null;
    if (saved) {
      render.camera.position.copy(saved.position);
      render.camera.quaternion.copy(saved.quaternion);
    }
    render.controls.enabled = true;
    render.controls.update();
    render.resize();
    refresh();
  }

  // Entrée et sortie passent par openVR (src/scripts/xr/gpuBridge.mjs) : la même logique pour les
  // deux voies, toutes deux en WebGPU (directe, ou pont pour émulateur).
  button.addEventListener('click', async () => {
    if (session) {
      session.end();
      return;
    }
    if (app.xr.ar) return; // déjà en réalité augmentée (xr/ar.mjs)
    if (!xr || !app.xr.supported) {
      // Le panneau « Technologies » montre ce qui manque (WebXR, casque, WebGPU…) ; sinon, un message.
      if (app.techPanel) app.techPanel.open();
      else toast(t('xr.fallback'));
      return;
    }
    try {
      opened = await openVR(render, { onEnd: () => { opened = null; onEnd(); }, beforeViews: (views, frame) => extras && extras.beforeViews(views, frame) });
      extras = attachSessionExtras(opened, { app, render });
      session = opened.session;
      app.xr.session = session;
      app.xr.mode = opened.mode;
      onStart();
      toast(t('xr.mode.' + opened.mode));
    } catch (error) {
      session = null;
      opened = null;
      app.xr.session = null;
      toast(error.key ? t(error.key) : t('xr.failed', { message: error.message }), { kind: 'error' });
      refresh();
    }
  });

  // Un casque branché ou un émulateur activé après le chargement de la page : on revérifie.
  if (navigator.xr && navigator.xr.addEventListener) {
    navigator.xr.addEventListener('devicechange', async () => {
      app.xr.supported = await isVRSupported();
      refresh();
    });
  }

  onLangChange(refresh);
  refresh();
  return { button };
}
