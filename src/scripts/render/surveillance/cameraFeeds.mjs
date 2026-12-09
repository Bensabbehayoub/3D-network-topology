import * as THREE from 'three';
import { withRendererState, withVisibility } from './renderScope.mjs';

export function feedPreset(mode, quality) {
  if (quality === 'low') return { width: 320, height: 180, fps: 5 };
  return mode === 'single' ? { width: 960, height: 540, fps: 15 } : { width: 480, height: 270, fps: 8 };
}

/** Un seul rendu au plus par image principale ; pas de rattrapage du temps perdu. */
export function createFeedScheduler() {
  let ids = []; let cursor = 0; let next = 0;
  return {
    select(selected) { ids = [...new Set(selected)].slice(0, 4); cursor = 0; next = 0; },
    due(now, fps, eligible = () => true) {
      if (!ids.length || now < next) return null;
      next = now + 1000 / (fps * ids.length);
      for (let i = 0; i < ids.length; i++) {
        const id = ids[cursor++ % ids.length]; if (eligible(id)) return id;
      }
      return null;
    },
    get ids() { return [...ids]; },
  };
}

/** Capture sur le renderer de l'application ; les quatre slots réemploient leurs cibles GPU. */
export function createCameraFeeds({ render, registry, prepare, remoteView, exclusions = () => [],
  allocate = (w, h) => new THREE.RenderTarget(w, h, { depthBuffer: true, stencilBuffer: false, samples: 0,
    type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace }), onError = console.warn }) {
  const scheduler = createFeedScheduler(); const slots = []; const pending = new Map(); const prepared = new Map();
  let open = false; let disposed = false; let mode = 'grid'; let quality = 'high'; let generation = 0;
  let renderingFailure = null;
  const stats = { renders: 0, failures: 0, allocations: 0, cpuMs: 0 };
  const clearSlots = () => { for (const slot of slots) { slot.id = null; slot.ready = false; } };
  function select(ids, nextMode = 'grid') {
    if (disposed) return;
    generation++; mode = nextMode; open = ids.length > 0;
    scheduler.select(mode === 'single' ? ids.slice(0, 1) : ids); clearSlots();
    const selected = scheduler.ids;
    selected.forEach((id, i) => {
      if (!slots[i]) slots[i] = { id: null, target: null, ready: false };
      slots[i].id = id;
      if (renderingFailure) registry.setStatus(id, 'error', renderingFailure);
    });
  }
  function ensure(id) {
    const entry = registry.get(id);
    if (!entry || !entry.online || pending.has(id)) return;
    const token = generation;
    registry.setStatus(id, 'loading');
    // La construction asynchrone est terminée AVANT d'entrer dans le scope de visibilité.
    const promise = Promise.resolve().then(() => {
      if (!disposed && open && token === generation) return prepare(entry);
    }).then(() => {
      if (!disposed && open && token === generation && entry.model) {
        prepared.set(id, entry.model);
        if (token === generation) registry.setStatus(id, 'configured');
      }
    }).catch((error) => {
      if (!disposed && token === generation) { registry.setStatus(id, 'error', String(error.message || error)); onError(error); }
    }).finally(() => {
      pending.delete(id);
      if (!disposed && entry.status === 'loading' && (!open || token !== generation)) registry.setStatus(id, 'configured');
    });
    pending.set(id, promise);
  }
  function tick(now, { hidden = false, xr = false, quality: nextQuality = 'high' } = {}) {
    if (!open || disposed || renderingFailure) return;
    quality = nextQuality;
    if (hidden || xr) {
      // La prochaine image reprendra au rythme normal, sans dette.
      scheduler.select(scheduler.ids);
      if (xr) for (const id of scheduler.ids) registry.setStatus(id, 'unsupported');
      return;
    }
    const preset = feedPreset(mode, quality);
    const id = scheduler.due(now, preset.fps, (candidate) => {
      const e = registry.get(candidate); return e?.online && e.status !== 'error'
        && (e.lastRenderTime === null || now - e.lastRenderTime >= 1000 / preset.fps);
    });
    if (!id) return;
    const entry = registry.get(id);
    if (!entry.model || prepared.get(id) !== entry.model) { ensure(id); return; }
    const slot = slots.find((s) => s.id === id);
    const start = performance.now();
    try {
      if (!slot.target) {
        slot.target = allocate(preset.width, preset.height); stats.allocations++;
        // WebGPU stocke le haut de la capture à v=0 ; les plans Three utilisent v=1 en haut.
        // Transformation d'échantillonnage GPU, sans copie ni lecture CPU.
        slot.target.texture.repeat?.set(1, -1); slot.target.texture.offset?.set(0, 1);
      }
      else if (slot.target.width !== preset.width || slot.target.height !== preset.height) slot.target.setSize(preset.width, preset.height);
      const camera = registry.viewpoint(id, (e) => new THREE.PerspectiveCamera(e.fov || 72, 16 / 9, e.near || .04, e.far || 65));
      const pose = entry.model.opticalPose(); camera.position.copy(pose.position); camera.up.copy(pose.up);
      camera.lookAt(pose.position.clone().add(pose.forward)); camera.updateMatrixWorld();
      remoteView(entry, () => withVisibility({ hide: [entry.model.root, ...exclusions()] }, () =>
        withRendererState(render.renderer, () => {
          const r = render.renderer;
          r.setRenderTarget(slot.target); r.autoClear = true; r.autoClearColor = true; r.autoClearDepth = true;
          // Les ombres de contact restent ; ne jamais recalculer/écraser la carte d'ombre du joueur.
          r.shadowMap.enabled = false;
          r.render(render.scene, camera);
        })));
      slot.ready = true; entry.lastRenderTime = now; entry.lastFrameAt = Date.now();
      registry.setStatus(id, 'online'); stats.renders++;
    } catch (error) {
      slot.ready = false; stats.failures++; registry.setStatus(id, 'error', String(error.message || error)); onError(error);
    } finally { stats.cpuMs += performance.now() - start; }
  }
  return {
    select, tick,
    get activeIds() { return scheduler.ids; },
    get renderingFailure() { return renderingFailure; },
    failRendering(error) {
      if (disposed || renderingFailure) return;
      renderingFailure = String(error?.message || error || 'GPU rendering unavailable');
      generation++; stats.failures++;
      for (const id of scheduler.ids) registry.setStatus(id, 'error', renderingFailure);
      for (const slot of slots) { slot.ready = false; slot.target?.dispose(); slot.target = null; }
    },
    texture(id) { const e = registry.get(id); const s = slots.find((slot) => slot.id === id); return e?.online && e.status === 'online' && s?.ready ? s.target.texture : null; },
    get stats() {
      return { ...stats, active: open && !renderingFailure ? scheduler.ids.length : 0, targets: slots.filter((s) => s.target).length,
        dimensions: slots.filter((s) => s.target).map((s) => [s.target.width, s.target.height]),
        estimatedBytes: slots.reduce((sum, s) => sum + (s.target ? s.target.width * s.target.height * 12 : 0), 0) };
    },
    async whenReady() { await Promise.all([...pending.values()]); },
    close() {
      select([]); prepared.clear();
      // Fermeture libère la VRAM ; les changements de page réemploient les quatre mêmes slots.
      for (const slot of slots) slot.target?.dispose(); slots.length = 0;
      for (const e of registry.list()) e.camera = null;
    },
    dispose() { if (disposed) return; this.close(); disposed = true; pending.clear(); },
  };
}
