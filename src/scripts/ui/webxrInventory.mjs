// Panneau « Technologies » : la WebXR Device API fonction par fonction (xr/webxrCatalog.mjs), avec ce que le navigateur
// connaît, et les mesures de la réalité augmentée et de la session inline (techReport.mjs, xrExtraRows).

import { el } from './dom.mjs';
import { getLang, registerStrings, t } from './i18n.mjs';
import { WEBXR_FEATURES, knownByBrowser, inventorySummary } from '../xr/webxrCatalog.mjs';
import { checkInlineSession } from '../xr/inlineCheck.mjs';

registerStrings({
  fr: {
    'tech.row.immersiveAR': 'Session AR',
    'tech.row.inline': 'Session inline (WebXR)',
    'tech.row.arSession': 'Dernière session AR',
    'tech.row.inputs': 'Manettes vues (profils)',
    'tech.row.xrApi': 'WebXR Device API',
    'tech.v.arSupported': 'possible : bouton « Entrer en AR »',
    'tech.v.arNone': 'pas de réalité augmentée sur cet appareil',
    'tech.tip.ar': 'Téléphone Android avec ARCore (Chrome), casque à passthrough (Meta Quest 3), ou l\'Immersive Web Emulator réglé sur un Quest 3.',
    'tech.v.inline': 'ouverte et refermée : espace viewer, champ de vision {fov}°',
    'tech.v.inlineRefused': 'refusée : {text}',
    'tech.v.arSession': 'mélange {blend} · overlay {overlay} · espace {space} · accordé : {features} · vu : {seen}',
    'tech.v.xrApi': '{used} fonctions utilisées sur {total} répertoriées (détail ci-dessous)',
    'xrinv.title': 'Fonctions de la WebXR Device API',
    'xrinv.known': 'connue du navigateur',
    'xrinv.unknown': 'inconnue de ce navigateur',
    'xrinv.unused': 'non utilisée',
    'xrinv.use.vr': 'VR', 'xrinv.use.ar': 'AR', 'xrinv.use.both': 'VR + AR', 'xrinv.use.page': 'page',
  },
  en: {
    'tech.row.immersiveAR': 'AR session',
    'tech.row.inline': 'Inline session (WebXR)',
    'tech.row.arSession': 'Last AR session',
    'tech.row.inputs': 'Controllers seen (profiles)',
    'tech.row.xrApi': 'WebXR Device API',
    'tech.v.arSupported': 'possible: "Enter AR" button',
    'tech.v.arNone': 'no augmented reality on this device',
    'tech.tip.ar': 'Android phone with ARCore (Chrome), passthrough headset (Meta Quest 3), or the Immersive Web Emulator set to a Quest 3.',
    'tech.v.inline': 'opened and closed: viewer space, field of view {fov}°',
    'tech.v.inlineRefused': 'refused: {text}',
    'tech.v.arSession': 'blend {blend} · overlay {overlay} · space {space} · granted: {features} · seen: {seen}',
    'tech.v.xrApi': '{used} features used out of {total} listed (details below)',
    'xrinv.title': 'WebXR Device API features',
    'xrinv.known': 'known to the browser',
    'xrinv.unknown': 'unknown to this browser',
    'xrinv.unused': 'not used',
    'xrinv.use.vr': 'VR', 'xrinv.use.ar': 'AR', 'xrinv.use.both': 'VR + AR', 'xrinv.use.page': 'page',
  },
});

/** Ce dont xrExtraRows a besoin, mesuré maintenant (ouvre et referme une session inline). */
export async function webxrFacts(app) {
  const facts = {
    immersiveAR: false,
    inline: null,
    arObserved: (app.xr && app.xr.arObserved) || recallAR(),
    inputs: (app.xr && app.xr.inputs) || null,
    xrInventory: inventorySummary(),
  };
  if (!navigator.xr || !window.isSecureContext) return facts;
  const tasks = [];
  if (navigator.xr.isSessionSupported) tasks.push(navigator.xr.isSessionSupported('immersive-ar').then((ok) => { facts.immersiveAR = !!ok; }).catch(() => {}));
  // Pas de session inline pendant une session immersive (elle n'aurait pas d'image).
  if (!(app.xr && (app.xr.session || app.xr.ar))) {
    const fov = app.render && app.render.camera ? app.render.camera.fov : 50;
    tasks.push(checkInlineSession({ fovDegrees: fov }).then((result) => { facts.inline = result; }));
  }
  await Promise.all(tasks);
  return facts;
}

function recallAR() {
  try { return JSON.parse(localStorage.getItem('3dnt.ar.observed')) || null; } catch { return null; }
}

/** Liste dépliable : chaque fonction, son usage dans le projet, et si ce navigateur la connaît. */
export function inventoryDetails() {
  const lang = getLang() === 'en' ? 'en' : 'fr';
  const known = knownByBrowser(globalThis);
  const items = WEBXR_FEATURES.map((feature) => el('li', { class: feature.use ? 'xrinv-used' : 'xrinv-unused' },
    el('code', {}, feature.api.join(', ')),
    el('span', { class: 'xrinv-use' }, feature.use ? t(`xrinv.use.${feature.use}`) : t('xrinv.unused')),
    el('span', {}, ` — ${feature.use ? feature.what[lang] : feature.why[lang]}`),
    feature.use ? el('small', { class: known[feature.id] ? 'tech-ok' : 'tech-na' }, ` (${t(known[feature.id] ? 'xrinv.known' : 'xrinv.unknown')})`) : null));
  return el('details', { class: 'xrinv' }, el('summary', {}, t('xrinv.title')), el('ul', {}, items));
}
