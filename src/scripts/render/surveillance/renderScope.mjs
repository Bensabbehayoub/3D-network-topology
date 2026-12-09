import * as THREE from 'three';

/** Scope SYNCHRONE : ne jamais attendre une promesse avec une visibilité temporaire. */
export function withVisibility({ show = [], hide = [] }, callback) {
  const previous = new Map();
  const set = (o, value) => { if (!o) return; if (!previous.has(o)) previous.set(o, o.visible); o.visible = value; };
  try {
    for (const root of show) for (let o = root; o; o = o.parent) set(o, true);
    for (const o of hide) set(o, false);
    const result = callback();
    if (result?.then) throw new TypeError('Remote visibility callback must be synchronous');
    return result;
  } finally { for (const [o, value] of previous) o.visible = value; }
}

/** APIs vérifiées dans le Renderer WebGPU r187 local ; aucune propriété WebGL privée. */
export function withRendererState(renderer, callback) {
  const target = renderer.getRenderTarget();
  const face = renderer.getActiveCubeFace(); const mip = renderer.getActiveMipmapLevel();
  const viewport = renderer.getViewport(new THREE.Vector4()); const scissor = renderer.getScissor(new THREE.Vector4());
  const scissorTest = renderer.getScissorTest();
  const color = renderer.getClearColor(new THREE.Color()); const alpha = renderer.getClearAlpha();
  const properties = ['autoClear', 'autoClearColor', 'autoClearDepth', 'autoClearStencil', 'toneMapping', 'toneMappingExposure', 'outputColorSpace'];
  const values = properties.map((key) => renderer[key]);
  const shadows = renderer.shadowMap.enabled;
  try { return callback(); }
  finally {
    renderer.setRenderTarget(target, face, mip);
    renderer.setViewport(viewport); renderer.setScissor(scissor); renderer.setScissorTest(scissorTest);
    renderer.setClearColor(color, alpha);
    properties.forEach((key, i) => { renderer[key] = values[i]; });
    renderer.shadowMap.enabled = shadows;
  }
}
