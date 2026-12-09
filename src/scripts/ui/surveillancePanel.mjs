import * as THREE from 'three';
import { el } from './dom.mjs';
import { getLang, localize, onLangChange, registerStrings, t } from './i18n.mjs';
import { withRendererState } from '../render/surveillance/renderScope.mjs';

registerStrings({
  fr: {
    'cctv.title': 'Vidéosurveillance', 'cctv.open': '[F] Ouvrir la vidéosurveillance',
    'cctv.available': '{online} / {total} caméras disponibles', 'cctv.close': 'Fermer',
    'cctv.grid': 'Vue multiple', 'cctv.single': 'Plein écran', 'cctv.previous': 'Précédent', 'cctv.next': 'Suivant',
    'cctv.camera': 'Choisir une caméra', 'cctv.configured': 'En attente du premier rendu',
    'cctv.loading': 'Chargement de la salle', 'cctv.online': 'En ligne', 'cctv.offline': 'Signal perdu',
    'cctv.error': 'Erreur de rendu', 'cctv.unsupported': 'Surveillance disponible sur ordinateur, hors VR',
    'cctv.page': 'Page {page} / {pages}', 'cctv.keys': '← → Naviguer · Entrée Agrandir · Échap Retour / Fermer',
    'cctv.local': 'Système local · Environnement virtuel', 'cctv.noFrame': 'Aucune image reçue',
    'cctv.gpuError': 'Rendu interrompu. Rechargez l’application.',
  },
  en: {
    'cctv.title': 'Surveillance', 'cctv.open': '[F] Open surveillance',
    'cctv.available': '{online} / {total} cameras available', 'cctv.close': 'Close',
    'cctv.grid': 'Grid view', 'cctv.single': 'Fullscreen', 'cctv.previous': 'Previous', 'cctv.next': 'Next',
    'cctv.camera': 'Choose a camera', 'cctv.configured': 'Awaiting first render',
    'cctv.loading': 'Loading room', 'cctv.online': 'Online', 'cctv.offline': 'Signal lost',
    'cctv.error': 'Rendering error', 'cctv.unsupported': 'Surveillance is available on desktop, outside VR',
    'cctv.page': 'Page {page} / {pages}', 'cctv.keys': '← → Navigate · Enter Enlarge · Esc Back / Close',
    'cctv.local': 'Local system · Virtual environment', 'cctv.noFrame': 'No frame received',
    'cctv.gpuError': 'Rendering stopped. Reload the application.',
  },
});

export function initSurveillancePanel(app) {
  const { render } = app; const system = render?.surveillance;
  if (!system) return null;
  if (system.panel) return system.panel;
  const { registry, feeds, station } = system; const lab = render.lab;
  const host = render.domElement.parentElement;
  const sheet = el('link', { rel: 'stylesheet', href: new URL('../../styles/surveillance.css', import.meta.url).href });
  document.head.append(sheet);
  const root = el('section', { class: 'cctv-panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'cctv-title', hidden: true });
  const hint = el('button', { type: 'button', class: 'cctv-hint', hidden: true, onclick: () => open() });
  host.append(root, hint);
  const overlay = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -10, 10);
  const geometry = new THREE.PlaneGeometry(1, 1);
  const background = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0x101619, depthTest: false, depthWrite: false, toneMapped: false }));
  background.renderOrder = -1; overlay.add(background);
  const quads = Array.from({ length: 4 }, () => {
    const quad = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false }));
    quad.visible = false; overlay.add(quad); return quad;
  });
  let isOpen = false; let disposed = false; let mode = 'grid'; let page = 0; let selected = 0;
  let windows = []; let restoreInput = null; let previousControls = false; let previousFocus = null;
  let inertState = [];
  let wasLocked = false; let paintAt = 0; let count = null; let clock = null;
  const list = () => registry.list();
  const active = () => mode === 'single' ? [list()[selected]] : list().slice(page * 4, page * 4 + 4);
  const canOpen = () => lab.active && lab.mode === 'walk' && !lab.inVR && !render.isPresenting()
    && !lab.inputPaused && !app.labHud?.build?.held && !app.labHud?.build?.busy && !lab.heldEquipment && !lab.hands.heldObject;
  const button = (key, fn, extra = {}) => el('button', { type: 'button', class: 'cctv-button', 'data-cctv-focus': key, onclick: fn, ...extra }, t(key));
  const timeText = (date) => new Date(date).toLocaleTimeString(getLang() === 'en' ? 'en-GB' : 'fr-FR', { hour12: false });
  function paintStatus() {
    if (!isOpen) return;
    root.classList.toggle('cctv-render-error', !!feeds.renderingFailure);
    count.textContent = t('cctv.available', { online: list().filter((e) => e.online).length, total: list().length });
    clock.textContent = timeText(Date.now());
    for (const item of windows) {
      const e = registry.get(item.id); const state = e.status;
      item.status.textContent = t(`cctv.${state}`); item.status.dataset.status = state;
      const hasFrame = !!feeds.texture(e.id);
      item.message.hidden = hasFrame;
      item.message.textContent = feeds.renderingFailure ? t('cctv.gpuError') : t(`cctv.${state}`);
      item.timestamp.textContent = e.lastFrameAt && hasFrame ? timeText(e.lastFrameAt) : t('cctv.noFrame');
    }
  }
  function paint() {
    const focused = root.contains(document.activeElement) ? document.activeElement.dataset.cctvFocus : null;
    windows = [];
    const all = list();
    const picker = el('select', { 'aria-label': t('cctv.camera'), class: 'cctv-picker', 'data-cctv-focus': 'picker', onchange: () => {
      selected = all.findIndex((e) => e.id === picker.value); mode = 'single'; paint();
    } }, ...all.map((e, i) => el('option', { value: e.id, selected: i === selected }, `${e.id} · ${localize(e.name)}`)));
    count = el('span', { class: 'cctv-count' }); clock = el('time', { class: 'cctv-clock' });
    const header = el('header', { class: 'cctv-header' },
      el('div', {}, el('h2', { id: 'cctv-title' }, t('cctv.title')), el('small', {}, t('cctv.local'))),
      el('div', { class: 'cctv-summary' }, count, clock), button('cctv.close', () => close(), { 'aria-label': t('cctv.close') }));
    const toolbar = el('nav', { class: 'cctv-toolbar', 'aria-label': t('cctv.camera') }, picker,
      button('cctv.previous', () => navigate(-1)), button('cctv.next', () => navigate(1)),
      button(mode === 'single' ? 'cctv.grid' : 'cctv.single', () => { mode = mode === 'single' ? 'grid' : 'single'; page = Math.floor(selected / 4); paint(); }));
    const grid = el('div', { class: `cctv-grid ${mode === 'single' ? 'cctv-single' : ''}` });
    for (const entry of active()) {
      const status = el('span', { class: 'cctv-status' });
      const timestamp = el('time', { class: 'cctv-timestamp' });
      const message = el('span', { class: 'cctv-message', role: 'status' });
      const viewport = el('div', { class: 'cctv-viewport', 'aria-label': `${entry.id} · ${localize(entry.name)}` }, message);
      const tile = el('article', { class: 'cctv-tile' },
        el('div', { class: 'cctv-tile-head' }, el('strong', {}, entry.id), el('span', {}, localize(entry.name)), status),
        el('div', { class: 'cctv-picture' }, viewport),
        el('div', { class: 'cctv-tile-foot' }, timestamp, button('cctv.single', () => {
          selected = all.indexOf(entry); mode = 'single'; paint();
        }, { 'aria-label': `${t('cctv.single')} · ${entry.id}`, 'data-cctv-focus': `single:${entry.id}` })));
      grid.append(tile); windows.push({ id: entry.id, viewport, status, timestamp, message });
    }
    const footer = el('footer', { class: 'cctv-footer' }, el('span', {}, t('cctv.keys')),
      el('span', {}, mode === 'single' ? `${selected + 1} / ${all.length}` : t('cctv.page', { page: page + 1, pages: Math.ceil(all.length / 4) })));
    root.replaceChildren(header, toolbar, grid, footer);
    for (const q of quads) { q.visible = false; q.material.map = null; }
    feeds.select(active().map((e) => e.id), mode); paintStatus();
    if (focused) ([...root.querySelectorAll('[data-cctv-focus]')].find((e) => e.dataset.cctvFocus === focused) || picker).focus({ preventScroll: true });
  }
  function navigate(delta) {
    if (mode === 'single') selected = (selected + delta + list().length) % list().length;
    else { const pages = Math.ceil(list().length / 4); page = (page + delta + pages) % pages; selected = page * 4; }
    paint();
  }
  function open(target = lab.target) {
    if (disposed || isOpen || !canOpen() || target?.kind !== 'surveillance') return false;
    previousFocus = document.activeElement; wasLocked = document.pointerLockElement === render.domElement;
    previousControls = render.controls.enabled; restoreInput = lab.suspendInput(); render.controls.enabled = false;
    inertState = [...document.querySelectorAll('.side, #controls, #scenario-slot')].map((element) => [element, element.inert]);
    for (const [element] of inertState) element.inert = true;
    if (document.pointerLockElement) document.exitPointerLock();
    isOpen = true; root.hidden = false; hint.hidden = true; host.classList.add('cctv-open');
    mode = 'grid'; page = 0; selected = 0; paint(); root.querySelector('button').focus(); return true;
  }
  function close({ restorePointer = true } = {}) {
    if (!isOpen) return;
    isOpen = false; root.hidden = true; host.classList.remove('cctv-open');
    for (const q of quads) { q.visible = false; q.material.map = null; }
    station.setFeed(null); feeds.close(); restoreInput?.(); restoreInput = null;
    for (const [element, previous] of inertState) element.inert = previous;
    inertState = [];
    if (lab.active && lab.mode === 'walk' && !render.isPresenting()) render.controls.enabled = previousControls;
    previousFocus?.focus?.({ preventScroll: true });
    // Seulement dans le geste de fermeture ; un refus remet simplement l'aide « cliquer pour regarder ».
    if (restorePointer && wasLocked && lab.active && !render.isPresenting()) {
      try { render.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch { /* geste requis par le navigateur */ }
    }
  }
  function keydown(event) {
    if (!isOpen) {
      const tag = event.target?.tagName;
      if (event.code === 'KeyF' && !event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey
          && !['INPUT', 'SELECT', 'TEXTAREA'].includes(tag) && !event.target?.isContentEditable
          && lab.target?.kind === 'surveillance' && open()) { event.preventDefault(); event.stopImmediatePropagation(); }
      return;
    }
    // La capture bloque les raccourcis de construction et de navigation derrière la fenêtre.
    event.stopImmediatePropagation();
    if (event.code === 'Escape') { event.preventDefault(); if (mode === 'single') { mode = 'grid'; page = Math.floor(selected / 4); paint(); } else close(); }
    else if (event.target?.tagName !== 'SELECT' && (event.code === 'ArrowLeft' || event.code === 'ArrowRight')) {
      event.preventDefault(); navigate(event.code === 'ArrowLeft' ? -1 : 1);
    } else if (event.code === 'Enter' && event.target?.tagName !== 'BUTTON' && event.target?.tagName !== 'SELECT') {
      event.preventDefault(); mode = 'single'; paint();
    } else if (event.code === 'Tab') {
      const focusable = [...root.querySelectorAll('button, select')]; const i = focusable.indexOf(document.activeElement);
      event.preventDefault();
      const next = i < 0 ? (event.shiftKey ? focusable.length - 1 : 0) : (i + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
      focusable[next]?.focus();
    }
  }
  const offTarget = lab.onTarget(() => { hint.hidden = isOpen || !canOpen() || lab.target?.kind !== 'surveillance'; });
  const offMode = lab.onMode(() => { if (isOpen) close({ restorePointer: false }); hint.hidden = true; });
  const offLanguage = onLangChange(() => {
    hint.textContent = t('cctv.open'); station.updateLanguage(getLang()); if (isOpen) paint();
  });
  hint.textContent = t('cctv.open'); station.updateLanguage(getLang());
  window.addEventListener('keydown', keydown, true);
  const api = {
    open, close, refreshStatus: paintStatus, get isOpen() { return isOpen; }, get mode() { return mode; },
    get coversScene() { return isOpen && !disposed && !!sheet.sheet && !document.hidden && !render.isPresenting(); },
    suspendXR() { close({ restorePointer: false }); hint.textContent = t('cctv.unsupported'); },
    draw() {
      if (!isOpen || disposed || render.isPresenting() || document.hidden) return;
      if (performance.now() >= paintAt) { paintAt = performance.now() + 250; paintStatus(); }
      if (feeds.renderingFailure) return; // Les états d'erreur restent en HTML, sans soumission GPU supplémentaire.
      const canvasRect = render.domElement.getBoundingClientRect();
      const width = canvasRect.width; const height = canvasRect.height;
      if (!width || !height) return;
      camera.right = width; camera.top = height; camera.updateProjectionMatrix();
      background.position.set(width / 2, height / 2, -1); background.scale.set(width, height, 1);
      windows.forEach((item, i) => {
        const q = quads[i]; const texture = feeds.texture(item.id); q.visible = !!texture;
        if (!texture) return;
        if (q.material.map !== texture) { q.material.map = texture; q.material.needsUpdate = true; }
        const rect = item.viewport.getBoundingClientRect();
        q.position.set(rect.left - canvasRect.left + rect.width / 2, height - (rect.top - canvasRect.top + rect.height / 2), 0);
        q.scale.set(rect.width, rect.height, 1);
      });
      withRendererState(render.renderer, () => {
        const r = render.renderer; r.setRenderTarget(null); r.setViewport(0, 0, width, height);
        r.setScissorTest(false); r.autoClear = true; r.render(overlay, camera);
      });
    },
    dispose() {
      if (disposed) return; close({ restorePointer: false }); disposed = true;
      window.removeEventListener('keydown', keydown, true); offTarget(); offMode(); offLanguage();
      geometry.dispose(); background.material.dispose(); for (const q of quads) q.material.dispose();
      root.remove(); hint.remove(); sheet.remove(); system.setPanel(null);
    },
  };
  system.setPanel(api); return api;
}
