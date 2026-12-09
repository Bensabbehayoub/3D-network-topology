import { THREE } from './three-env.mjs';
export function fakeRenderer() {
  let target = { name: 'original target' }; let face = 2; let mip = 1;
  const viewport = new THREE.Vector4(4, 5, 600, 400); const scissor = new THREE.Vector4(6, 7, 100, 80);
  let scissorTest = true; const color = new THREE.Color(0x123456); let alpha = .7;
  return {
    autoClear: false, autoClearColor: false, autoClearDepth: false, autoClearStencil: false,
    toneMapping: THREE.NeutralToneMapping, toneMappingExposure: .8, outputColorSpace: THREE.SRGBColorSpace,
    shadowMap: { enabled: true }, calls: [], fail: false,
    getRenderTarget: () => target, getActiveCubeFace: () => face, getActiveMipmapLevel: () => mip,
    setRenderTarget(t, f = 0, m = 0) { target = t; face = f; mip = m; },
    getViewport: (v) => v.copy(viewport), setViewport: (v) => viewport.copy(v),
    getScissor: (v) => v.copy(scissor), setScissor: (v) => scissor.copy(v),
    getScissorTest: () => scissorTest, setScissorTest: (v) => { scissorTest = v; },
    getClearColor: (v) => v.copy(color), getClearAlpha: () => alpha,
    setClearColor: (v, a) => { color.set(v); alpha = a; },
    render(scene, camera) { this.calls.push({ scene, camera, target }); this.inspect?.(); if (this.fail) throw new Error('Controlled render failure'); },
  };
}

export function rendererSnapshot(r) {
  return { target: r.getRenderTarget(), face: r.getActiveCubeFace(), mip: r.getActiveMipmapLevel(),
    viewport: r.getViewport(new THREE.Vector4()).toArray(), scissor: r.getScissor(new THREE.Vector4()).toArray(),
    test: r.getScissorTest(), color: r.getClearColor(new THREE.Color()).getHex(), alpha: r.getClearAlpha(),
    auto: [r.autoClear, r.autoClearColor, r.autoClearDepth, r.autoClearStencil],
    tone: r.toneMapping, exposure: r.toneMappingExposure, colorSpace: r.outputColorSpace, shadows: r.shadowMap.enabled };
}
