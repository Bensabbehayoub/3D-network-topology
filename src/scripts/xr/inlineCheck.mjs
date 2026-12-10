// Session `inline` (WebXR Device API) : la session « à l'écran », sans casque, que tout navigateur WebXR doit savoir
// ouvrir. Le panneau « Technologies » s'en sert pour vérifier que WebXR fonctionne vraiment sur la page : il ouvre une
// session inline, lui donne le champ de vision de la caméra de la scène (inlineVerticalFieldOfView), demande l'espace
// `viewer`, attend une image (XRSession.requestAnimationFrame, XRFrame.getViewerPose), puis la referme.
//
// @returns {Promise<{ ok: boolean, fov?: number, views?: number, error?: string }>}

export async function checkInlineSession({ fovDegrees = 50, timeoutMs = 1500 } = {}) {
  if (!navigator.xr || !navigator.xr.requestSession) return { ok: false, error: 'no-webxr' };
  let session = null;
  try {
    session = await navigator.xr.requestSession('inline');
    // Le champ de vision de la caméra de la scène (une session inline n'a pas de casque pour le donner).
    session.updateRenderState({ inlineVerticalFieldOfView: (fovDegrees * Math.PI) / 180 });
    const viewer = await session.requestReferenceSpace('viewer');
    const result = await new Promise((resolve) => {
      // Sans calque de rendu, certains navigateurs ne donnent pas d'image : la session ouverte suffit alors.
      const timer = setTimeout(() => resolve({ ok: true, fov: session.renderState.inlineVerticalFieldOfView, views: 0 }), timeoutMs);
      session.requestAnimationFrame((time, frame) => {
        clearTimeout(timer);
        const pose = frame.getViewerPose(viewer);
        resolve({ ok: true, fov: session.renderState.inlineVerticalFieldOfView, views: pose ? pose.views.length : 0 });
      });
    });
    return result;
  } catch (error) {
    return { ok: false, error: error && error.message ? error.message : String(error) };
  } finally {
    if (session) session.end().catch(() => {});
  }
}
