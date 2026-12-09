import * as THREE from 'three';
import { roundedBox } from '../deviceModels.mjs';
import { mergeStatic } from '../mergeStatic.mjs';

/** Console murale peu profonde : aucune emprise au sol, loin de la porte et de la fenêtre. */
export function createMonitoringStation() {
  const root = new THREE.Group(); root.name = 'surveillance-station'; root.userData.keep = true;
  const geometries = new Set(); const materials = new Set();
  const material = (color, extra = {}) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: .55, metalness: .25, ...extra }); materials.add(m); return m;
  };
  const dark = material(0x20262e), metal = material(0x68727a, { metalness: .7 }), light = material(0xabb5bd);
  function box(size, at, mat = dark) {
    const geometry = roundedBox(...size, .004).clone().translate(0, -size[1] / 2, 0); geometries.add(geometry);
    const mesh = new THREE.Mesh(geometry, mat); mesh.position.set(...at); root.add(mesh); return mesh;
  }
  box([.22, .25, .025], [0, -.03, .0125], metal); // dos à z=0, contre le mur
  box([.055, .09, .025], [0, -.235, .035], metal); // pied, sous le cadre et derrière l'écran
  box([.99, .59, .045], [0, .09, .065]); // écran 43 pouces, bordure fine
  const canvas = document.createElement('canvas'); canvas.width = 960; canvas.height = 540;
  const context = canvas.getContext('2d');
  const idle = new THREE.CanvasTexture(canvas); idle.colorSpace = THREE.SRGBColorSpace;
  const screenMaterial = new THREE.MeshBasicMaterial({ map: idle, toneMapped: false }); materials.add(screenMaterial);
  const plane = new THREE.PlaneGeometry(.947, .533); geometries.add(plane);
  const screen = new THREE.Mesh(plane, screenMaterial); screen.position.set(0, .09, .089); root.add(screen);
  screen.userData.kind = 'surveillance';
  box([.84, .025, .18], [0, -.28, .09], light); // tablette rabattable
  box([.42, .018, .13], [-.1, -.258, .09]);
  for (let row = 0; row < 3; row++) for (let col = 0; col < 12; col++) {
    box([.026, .003, .023], [-.274 + col * .032, -.247, .048 + row * .034], metal);
  }
  box([.048, .023, .074], [.29, -.25, .085]);
  box([.009, .006, .003], [.45, -.174, .09], material(0x43c48b, { emissive: 0x257a55 }));
  box([.011, .19, .012], [0, -.39, .018]); // goulotte
  const updateLanguage = (lang) => {
    const en = lang === 'en';
    context.fillStyle = '#101619'; context.fillRect(0, 0, 960, 540);
    context.strokeStyle = '#2d3b3f'; context.lineWidth = 2;
    for (const [x, y] of [[32, 145], [493, 145], [32, 317], [493, 317]]) context.strokeRect(x, y, 435, 145);
    context.fillStyle = '#5cd39c'; context.font = 'bold 28px monospace';
    context.fillText(en ? 'SURVEILLANCE STATION' : 'POSTE DE VIDÉOSURVEILLANCE', 32, 55);
    context.fillStyle = '#d1dcdd'; context.font = '20px monospace';
    context.fillText(en ? 'LOCAL • VIRTUAL CCTV' : 'LOCAL • CCTV VIRTUEL', 32, 100);
    context.fillStyle = '#8ca29a';
    context.fillText(en ? '[F] Open surveillance' : '[F] Ouvrir la vidéosurveillance', 32, 510);
    idle.needsUpdate = true;
  };
  updateLanguage('fr');
  for (const m of mergeStatic(root)) geometries.add(m.geometry);
  return {
    root, screen, updateLanguage,
    place(bounds) {
      // L'huisserie d'entrée mesure 1,22 m : garder le moniteur à sa gauche, même dans un labo de 4 m.
      const beforeDoor = (bounds.minX + bounds.maxX) / 2 - .61 - .495 - .15;
      root.position.set(Math.min(bounds.minX + 1.15, beforeDoor), 1.63, bounds.maxZ);
      root.rotation.y = Math.PI;
    },
    setFeed(texture) {
      const map = texture || idle;
      if (screenMaterial.map !== map) { screenMaterial.map = map; screenMaterial.toneMapped = !!texture; screenMaterial.needsUpdate = true; }
    },
    dispose() { root.removeFromParent(); idle.dispose(); for (const g of geometries) g.dispose(); for (const m of materials) m.dispose(); },
  };
}
