// Métadonnées persistantes ; les cibles GPU restent exclusivement la propriété de cameraFeeds.
export const CAMERA_STATUSES = Object.freeze(['configured', 'loading', 'online', 'offline', 'error', 'unsupported']);
export function createCameraRegistry(definitions = []) {
  const entries = new Map(); const listeners = new Set(); let disposed = false;
  const emit = (entry) => { for (const fn of listeners) fn(entry); };
  const requireEntry = (id) => {
    if (disposed) throw new Error('Camera registry disposed');
    const entry = entries.get(id); if (!entry) throw new Error(`Unknown camera: ${id}`); return entry;
  };
  const api = {
    register(def) {
      if (disposed) throw new Error('Camera registry disposed');
      if (!def.id || !def.roomId || entries.has(def.id)) throw new Error(`Invalid or duplicate camera: ${def.id}`);
      const entry = { ...def, name: { ...def.name }, online: true, status: 'configured', model: null,
        camera: null, lastRenderTime: null, lastFrameAt: null, error: null };
      entries.set(def.id, entry); return entry;
    },
    list: () => [...entries.values()],
    get: (id) => entries.get(id) || null,
    byRoom: (roomId) => [...entries.values()].filter((e) => e.roomId === roomId),
    setCameraOnline(id, online) {
      const entry = requireEntry(id); entry.online = !!online; entry.status = online ? 'configured' : 'offline';
      entry.error = null; entry.lastRenderTime = null; entry.lastFrameAt = null;
      entry.model?.setOnline(entry.online); emit(entry);
    },
    setStatus(id, status, error = null) {
      if (!CAMERA_STATUSES.includes(status)) throw new TypeError(`Invalid camera status: ${status}`);
      const entry = requireEntry(id); entry.status = entry.online ? status : 'offline'; entry.error = error; emit(entry);
    },
    bind(id, model) {
      const entry = requireEntry(id);
      if (entry.model !== model) entry.model?.dispose();
      entry.model = model; entry.camera = null; entry.lastRenderTime = null; entry.lastFrameAt = null;
      model.setOnline(entry.online); entry.status = entry.online ? 'configured' : 'offline'; emit(entry); return entry;
    },
    unbind(id, model = null) {
      const entry = requireEntry(id); if (model && entry.model !== model) return false;
      entry.model?.dispose(); entry.model = null; entry.camera = null;
      entry.status = entry.online ? 'configured' : 'offline'; entry.lastRenderTime = null; entry.lastFrameAt = null; emit(entry); return true;
    },
    viewpoint(id, create) {
      const entry = requireEntry(id); if (!entry.model) throw new Error(`Camera model not loaded: ${id}`);
      return (entry.camera ||= create(entry));
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    dispose() {
      if (disposed) return; for (const entry of entries.values()) entry.model?.dispose();
      disposed = true; entries.clear(); listeners.clear();
    },
  };
  for (const def of definitions) api.register(def);
  return api;
}
