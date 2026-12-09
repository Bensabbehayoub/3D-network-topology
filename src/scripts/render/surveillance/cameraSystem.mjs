import { cameraInventory, laboratoryPlacement } from './cameraLayout.mjs';
import { createCameraModelFactory } from './cameraModel.mjs';
import { createCameraRegistry } from './cameraRegistry.mjs';
import { createCameraFeeds } from './cameraFeeds.mjs';
import { createMonitoringStation } from './monitoringStation.mjs';
import { withVisibility } from './renderScope.mjs';

export function createCameraSystem(render) {
  const lab = render.lab;
  const registry = createCameraRegistry(cameraInventory());
  const factory = createCameraModelFactory(); const station = createMonitoringStation();
  let disposed = false; let panel = null;
  const exclusions = () => {
    const hidden = [station.screen, ...lab.surveillanceExclusions];
    render.scene.traverse((o) => { if (o.userData.cctvExclude || o.isHelper) hidden.push(o); });
    return hidden;
  };
  function install(id, parent, placement) {
    if (disposed) return;
    const entry = registry.get(id);
    if (!entry) return;
    if (entry.model?.root.parent === parent) return;
    Object.assign(entry, placement);
    const model = factory.create(id, entry); parent.add(model.root); registry.bind(id, model);
  }
  function installLab() {
    if (disposed) return;
    registry.unbind('CAM-01');
    install('CAM-01', lab.room, laboratoryPlacement(lab.bounds, lab.height));
    station.place(lab.bounds); lab.room.add(station.root);
  }
  const feeds = createCameraFeeds({
    render, registry, exclusions,
    async prepare(entry) {
      if (entry.roomId === 'lab') { if (!entry.model) installLab(); return; }
      const annex = await lab.ensureAnnexForRemoteView();
      if (disposed) return;
      attachAnnex(annex);
      if (entry.roomId !== 'corridor') annex.ensureRoomForRemoteView(entry.roomId);
    },
    remoteView(entry, callback) {
      if (entry.roomId === 'lab') return withVisibility({ show: [lab.room, render.world] }, callback);
      const annex = lab.equipmentRoom;
      if (entry.roomId === 'corridor') return withVisibility({ show: [annex.corridorGroup] }, callback);
      return annex.withRemoteRoomVisibility(entry.roomId, callback);
    },
  });
  // Les erreurs WebGPU arrivent après render() : ne pas annoncer « en ligne » après un échec de soumission.
  // Conserver les diagnostics/comportements du renderer et rétablir ses callbacks à la destruction.
  const renderer = render.renderer;
  const previousError = renderer?.onError; const previousLost = renderer?.onDeviceLost;
  const failGPU = (info) => {
    feeds.failRendering(info?.message || info?.type || 'GPU unavailable');
    station.setFeed(null); panel?.refreshStatus();
  };
  const onError = function (info) { failGPU(info); previousError?.call(this, info); };
  const onDeviceLost = function (info) { failGPU(info); previousLost?.call(this, info); };
  if (renderer) { renderer.onError = onError; renderer.onDeviceLost = onDeviceLost; }
  function installRoom(id, made) {
    for (const entry of registry.byRoom(id)) install(entry.id, made.group, entry);
  }
  function attachAnnex(annex) {
    for (const entry of registry.byRoom('corridor')) install(entry.id, annex.corridorGroup, entry);
    for (const [id, made] of Object.entries(annex.built)) installRoom(id, made);
  }
  const offBuild = lab.onBuild(installLab);
  const offFrame = render.onAfterFrame(() => {
    if (disposed) return;
    const xr = render.isPresenting();
    if (xr && panel?.isOpen) panel.suspendXR();
    if (!lab.active && panel?.isOpen) panel.close();
    feeds.tick(performance.now(), { hidden: document.hidden, xr, quality: render.quality.level });
    station.setFeed(feeds.texture(feeds.activeIds[0]));
    panel?.draw();
  });
  if (lab.room.children.length > 3) installLab();
  const api = {
    registry, feeds, station, installRoom, attachAnnex,
    get panel() { return panel; },
    unbindRoom(id) { if (!disposed) for (const e of registry.byRoom(id)) registry.unbind(e.id); },
    setPanel(value) { panel = value; },
    setCameraOnline: registry.setCameraOnline,
    get stats() { return { configured: registry.list().length, ...feeds.stats }; },
    dispose() {
      if (disposed) return;
      disposed = true; panel?.dispose(); offFrame(); offBuild();
      station.setFeed(null); feeds.dispose(); registry.dispose(); station.dispose(); factory.dispose();
      if (renderer?.onError === onError) renderer.onError = previousError;
      if (renderer?.onDeviceLost === onDeviceLost) renderer.onDeviceLost = previousLost;
      if (render.surveillance === api) render.surveillance = null;
    },
  };
  return api;
}
