// Mode VR (WebXR) — point d'entrée appelé par main.mjs.
//
// Ce fichier vérifie si une session « immersive-vr » est possible (vrai casque ou
// extension Immersive Web Emulator) puis confie le bouton et la session à session.mjs.

import { isVRSupported } from './support.mjs';
import { initVRSession } from './session.mjs';
import { recallCapabilities } from './features.mjs';

export async function initXR(app) {
  const slot = document.getElementById('xr-slot');
  // observed : ce qu'a fourni la dernière session VR, gardé d'une visite à l'autre (panneau « Technologies »).
  app.xr = { supported: false, session: null, observed: recallCapabilities() };
  // La VR fonctionne avec les deux moteurs, WebGPU compris (src/scripts/xr/gpuBridge.mjs).
  app.xr.supported = await isVRSupported();
  initVRSession(app, slot);
}
