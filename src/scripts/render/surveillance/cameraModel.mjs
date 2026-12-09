import * as THREE from 'three';
import { roundedBox } from '../deviceModels.mjs';
import { mergeStatic } from '../mergeStatic.mjs';

const Z = new THREE.Vector3(0, 0, 1);

/** Une fabrique par système ; aucun singleton et aucun matériau par caméra. */
export function createCameraModelFactory() {
  const geometries = new Set(); const materials = new Set(); const textures = new Set(); const cache = new Map();
  let disposed = false;
  const geometry = (key, make) => {
    if (!cache.has(key)) { const value = make(); cache.set(key, value); geometries.add(value); }
    return cache.get(key);
  };
  const material = (color, extra = {}) => {
    const value = new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.08, ...extra });
    materials.add(value); return value;
  };
  const white = material(0xe3e6e4), metal = material(0x87929a, { metalness: 0.8, roughness: 0.32 });
  const charcoal = material(0x171c22), rubber = material(0x080c11, { roughness: 0.9 });
  const glass = material(0x102c48, { metalness: 0.45, roughness: 0.11 });
  const ledOn = new THREE.MeshBasicMaterial({ color: 0x44d58c, toneMapped: false });
  const ledOff = new THREE.MeshBasicMaterial({ color: 0x64292b, toneMapped: false });
  materials.add(ledOn); materials.add(ledOff);
  const cyl = (radius, depth, segments = 24) => geometry(`c:${radius}:${depth}:${segments}`,
    () => new THREE.CylinderGeometry(radius, radius, depth, segments).rotateX(Math.PI / 2));
  const box = (w, h, d, r = 0.006) => geometry(`b:${w}:${h}:${d}:${r}`,
    () => roundedBox(w, h, d, r).clone().translate(0, -h / 2, 0));
  function mesh(parent, geom, mat, at) {
    const object = new THREE.Mesh(geom, mat); object.position.set(...at); parent.add(object); return object;
  }
  function merge(group) { for (const m of mergeStatic(group)) geometries.add(m.geometry); }
  const baseTemplate = new THREE.Group();
  mesh(baseTemplate, cyl(0.046, 0.012), white, [0, 0, 0.006]);
  mesh(baseTemplate, cyl(0.023, 0.018), metal, [0, 0, 0.02]);
  mesh(baseTemplate, cyl(0.012, 0.084, 16), white, [0, 0, 0.065]);
  mesh(baseTemplate, geometry('sphere', () => new THREE.SphereGeometry(0.023, 16, 12)), metal, [0, 0, 0.112]);
  for (const [x, y] of [[-.025, -.025], [.025, -.025], [-.025, .025], [.025, .025]]) {
    mesh(baseTemplate, cyl(.0035, .002, 12), metal, [x, y, .013]);
    mesh(baseTemplate, box(.004, .0008, .001, .0002), rubber, [x, y, .0145]);
  }
  // Presse-étoupe et conduit court contre le mur.
  mesh(baseTemplate, cyl(.006, .025, 12), charcoal, [0, -.039, .015]);
  const conduit = mesh(baseTemplate, cyl(.004, .075, 12), white, [0, -.079, .007]); conduit.rotation.x = Math.PI / 2;
  merge(baseTemplate);

  const headTemplate = new THREE.Group();
  const housing = geometry('housing', () => new THREE.CapsuleGeometry(.046, .084, 8, 32).rotateX(Math.PI / 2).scale(1, .90, 1));
  mesh(headTemplate, housing, white, [0, 0, 0]);
  // Pare-soleil arrondi, joint, façade et optique en retrait.
  mesh(headTemplate, box(.103, .013, .185, .004), white, [0, .044, .008]);
  mesh(headTemplate, cyl(.039, .006), rubber, [0, 0, .088]);
  mesh(headTemplate, cyl(.0365, .007), charcoal, [0, 0, .092]);
  mesh(headTemplate, cyl(.025, .005), metal, [0, 0, .097]);
  mesh(headTemplate, cyl(.0215, .006), rubber, [0, 0, .100]);
  mesh(headTemplate, cyl(.016, .002), glass, [0, 0, .103]);
  mesh(headTemplate, cyl(.009, .001), charcoal, [0, 0, .1045]);
  const optic = geometry('optic', () => new THREE.SphereGeometry(.007, 24, 12).scale(1, 1, .32));
  mesh(headTemplate, optic, glass, [0, 0, .1045]);
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    mesh(headTemplate, cyl(.0027, .002, 10), glass, [Math.cos(angle) * .031, Math.sin(angle) * .031, .0965]);
  }
  for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
    mesh(headTemplate, box(.001, .014, .003, .0002), charcoal, [side * .047, -.01, -.045 + i * .008]);
  }
  mesh(headTemplate, box(.024, .008, .001, .001), metal, [0, -.026, -.088]);
  merge(headTemplate);

  function labelMaterial(id) {
    const key = `label:${id}`;
    if (!cache.has(key)) {
      const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 48;
      const context = canvas.getContext('2d');
      context.fillStyle = '#cbd2d3'; context.fillRect(0, 0, 256, 48);
      context.fillStyle = '#263039'; context.font = 'bold 34px monospace'; context.textAlign = 'center'; context.textBaseline = 'middle';
      context.fillText(id, 128, 25);
      const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; textures.add(texture);
      const mat = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }); materials.add(mat); cache.set(key, mat);
    }
    return cache.get(key);
  }

  return {
    create(id, placement) {
      if (disposed) throw new Error('Camera factory disposed');
      const root = new THREE.Group(); root.name = id; root.userData.keep = true; root.userData.cameraId = id;
      root.position.set(...placement.position);
      root.quaternion.setFromUnitVectors(Z, new THREE.Vector3(...placement.normal));
      root.add(baseTemplate.clone(true));
      const head = headTemplate.clone(true); head.position.set(0, 0, .14); root.add(head);
      // Le pivot s'oriente vers la cible dans le repère du support : le corps et le point optique suivent ensemble.
      const target = new THREE.Vector3(...placement.target).sub(root.position).applyQuaternion(root.quaternion.clone().invert());
      head.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(target, head.position, new THREE.Vector3(0, 1, 0)));
      const lens = new THREE.Object3D(); lens.name = `${id}:optical`; lens.position.z = .108; head.add(lens);
      const led = mesh(head, cyl(.0018, .002, 10), ledOn, [.025, -.020, .098]);
      const label = mesh(head, geometry('label', () => new THREE.PlaneGeometry(.032, .006)), labelMaterial(id), [0, .051, .025]);
      label.rotation.x = -Math.PI / 2;
      root.traverse((o) => { o.raycast = () => {}; });
      return {
        root, head, lens, led, id,
        setOnline(online) { led.material = online ? ledOn : ledOff; },
        opticalPose() {
          lens.updateWorldMatrix(true, false);
          return { position: lens.getWorldPosition(new THREE.Vector3()),
            forward: Z.clone().transformDirection(lens.matrixWorld), up: new THREE.Vector3(0, 1, 0).transformDirection(lens.matrixWorld) };
        },
        dispose() { root.removeFromParent(); }, // ressources partagées, libérées seulement par la fabrique
      };
    },
    dispose() {
      if (disposed) return; disposed = true;
      for (const g of geometries) g.dispose(); for (const m of materials) m.dispose(); for (const t of textures) t.dispose();
      geometries.clear(); materials.clear(); textures.clear(); cache.clear();
    },
  };
}
