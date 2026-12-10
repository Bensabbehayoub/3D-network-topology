// Mode RÉALITÉ AUGMENTÉE : la maquette de la topologie posée sur une vraie table (session `immersive-ar`).
//
// Le bouton « Entrer en AR » apparaît à côté de « Entrer en VR » quand l'appareil sait ouvrir une session AR (téléphone
// Android avec ARCore, casque à « passthrough » comme le Meta Quest 3, ou l'émulateur IWER). Toutes les fonctions de
// réalité augmentée de la WebXR Device API sont demandées en facultatif (arFeatures.mjs) et utilisées si elles sont là :
//
//   Hit Test        un réticule se pose sur les surfaces réelles, là où l'on regarde (espace `viewer`), où vise une
//                   manette (XRRay le long de son rayon) ou là où le doigt touche l'écran (source transitoire) ;
//   Anchors         la maquette est accrochée au réel (XRHitTestResult.createAnchor, sinon XRFrame.createAnchor) et suit
//                   les corrections du suivi ; sur un casque qui sait les garder, l'ancre est PERSISTANTE
//                   (requestPersistentHandle) : à la visite suivante, la maquette revient à la même place ;
//   Plane / Mesh    les plans (tables, sols, murs) et le maillage de la pièce sont dessinés en filigrane ;
//   Lighting        la lumière de la pièce (direction, couleur, harmoniques sphériques) éclaire la maquette ;
//   Depth Sensing   la distance au réel au centre de la vue ; une maquette cachée derrière un objet réel est signalée ;
//   DOM Overlay     sur un téléphone, les boutons HTML (poser, tourner, agrandir, plans, quitter) restent par-dessus ;
//   Image Tracking  la maquette se pose d'elle-même sur un repère imprimé (bouton ▦ à côté de « Entrer en AR ») ;
//   environmentBlendMode / interactionMode  fond transparent pour laisser voir le réel ; consignes à l'écran ou en 3D ;
//   select, squeezestart / squeezeend, visibilitychange, profils des manettes : voir sessionExtras.mjs.
//
// La simulation continue pendant l'AR : les paquets circulent sur la maquette posée sur la table.

import * as THREE from 'three';
import { el } from '../ui/dom.mjs';
import { onLangChange, registerStrings, t } from '../ui/i18n.mjs';
import { toast } from '../ui/toast.mjs';
import { openVR } from './gpuBridge.mjs';
import { attachSessionExtras } from './sessionExtras.mjs';
import {
  AR_OPTIONAL_FEATURES, AR_SPACES, MODEL_WIDTH, MARKER_WIDTH, HIT_ENTITIES, arSessionInit, hitStrategy, poseOf, isHorizontal,
  placementFacing, resizeWidth, planeStyle, planeOutline, meshEdges, lightFromEstimate, occluded, markerPattern, arCapabilities,
} from './arFeatures.mjs';

registerStrings({
  fr: {
    'ar.enter': 'Entrer en AR', 'ar.exit': 'Quitter l\'AR',
    'ar.enter.tip': 'Réalité augmentée : poser la maquette du réseau sur une vraie table (téléphone ARCore, casque à passthrough, émulateur IWER)',
    'ar.marker.tip': 'Repère à imprimer (18 cm) : en AR, la maquette se pose d\'elle-même dessus',
    'ar.failed': 'Impossible d\'ouvrir la session AR : {message}',
    'ar.find': 'Visez une table ou le sol…',
    'ar.tap': 'Touchez l\'écran (ou gâchette, pincement) pour poser la maquette',
    'ar.placed': 'Maquette posée · poignée : la tourner · « Poser » : la déplacer',
    'ar.hidden': 'Un objet réel cache la maquette ({real} m devant elle)',
    'ar.paused': 'En pause (menu du casque)',
    'ar.restored': 'Maquette retrouvée à sa place (ancre persistante)',
    'ar.image': 'Repère imprimé détecté : maquette posée dessus',
    'ar.place': 'Poser', 'ar.left': '↺', 'ar.right': '↻', 'ar.smaller': '−', 'ar.bigger': '+',
    'ar.planes': 'Plans', 'ar.forget': 'Oublier la place', 'ar.quit': 'Quitter',
    'ar.depth': 'réel à {d} m',
    'ar.mode.native': 'AR WebGPU (directe)', 'ar.mode.bridge': 'AR WebGPU (pont pour émulateur)',
  },
  en: {
    'ar.enter': 'Enter AR', 'ar.exit': 'Exit AR',
    'ar.enter.tip': 'Augmented reality: put the network model on a real table (ARCore phone, passthrough headset, IWER emulator)',
    'ar.marker.tip': 'Marker to print (18 cm): in AR, the model places itself on it',
    'ar.failed': 'Could not open the AR session: {message}',
    'ar.find': 'Aim at a table or the floor…',
    'ar.tap': 'Tap the screen (or trigger, pinch) to place the model',
    'ar.placed': 'Model placed · grip: rotate it · "Place": move it',
    'ar.hidden': 'A real object hides the model ({real} m in front of it)',
    'ar.paused': 'Paused (headset menu)',
    'ar.restored': 'Model found at its place (persistent anchor)',
    'ar.image': 'Printed marker detected: model placed on it',
    'ar.place': 'Place', 'ar.left': '↺', 'ar.right': '↻', 'ar.smaller': '−', 'ar.bigger': '+',
    'ar.planes': 'Planes', 'ar.forget': 'Forget place', 'ar.quit': 'Exit',
    'ar.depth': 'real at {d} m',
    'ar.mode.native': 'WebGPU AR (direct)', 'ar.mode.bridge': 'WebGPU AR (emulator bridge)',
  },
});

const STORE_KEY = '3dnt.ar.place'; // { uuid, yaw, width } : l'ancre persistante et le réglage de la maquette

/** La réalité augmentée est-elle possible ici ? */
export async function isARSupported() {
  if (!window.isSecureContext || !navigator.xr || !navigator.xr.isSessionSupported) return false;
  try { return await navigator.xr.isSessionSupported('immersive-ar'); } catch { return false; }
}

/** Canevas du repère à imprimer (Image Tracking). */
export function markerCanvas(size = 512) {
  const grid = markerPattern(8);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, size, size);
  const cell = size / (grid.length + 2);
  grid.forEach((row, y) => row.forEach((black, x) => {
    if (!black) return;
    g.fillStyle = '#000000';
    g.fillRect((x + 1) * cell, (y + 1) * cell, cell + 0.5, cell + 0.5);
  }));
  return canvas;
}

function printMarker() {
  const url = markerCanvas(1024).toDataURL('image/png');
  const page = window.open('', '_blank');
  if (!page) return;
  page.document.title = '3D Network Topology — AR';
  const img = page.document.createElement('img');
  img.src = url;
  img.style.width = `${MARKER_WIDTH * 100}cm`;
  img.style.margin = '2cm auto';
  img.style.display = 'block';
  page.document.body.append(img);
}

function readPlace() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || null; } catch { return null; }
}
function writePlace(place) {
  try { if (place) localStorage.setItem(STORE_KEY, JSON.stringify(place)); else localStorage.removeItem(STORE_KEY); } catch { /* stockage indisponible */ }
}

/** Boîte des objets visibles de la topologie, sans transformation du groupe (repère de la topologie). */
function topologyBox(world) {
  const box = new THREE.Box3();
  const saved = { p: world.position.clone(), q: world.quaternion.clone(), s: world.scale.clone() };
  world.position.set(0, 0, 0); world.quaternion.identity(); world.scale.setScalar(1);
  world.updateMatrixWorld(true);
  world.traverseVisible((object) => {
    if (!(object.isMesh || object.isSprite) || !object.geometry) return;
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    box.union(object.geometry.boundingBox.clone().applyMatrix4(object.matrixWorld));
  });
  world.position.copy(saved.p); world.quaternion.copy(saved.q); world.scale.copy(saved.s);
  world.updateMatrixWorld(true);
  if (box.isEmpty()) box.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 1, 1));
  return box;
}

/**
 * Bouton « Entrer en AR » et toute la session AR.
 * @param {Object} app
 * @param {Element} slot  la barre où se trouve déjà « Entrer en VR »
 */
export function initAR(app, slot) {
  const { render } = app;
  const { renderer, scene } = render;
  const button = el('button', { type: 'button', class: 'btn btn-vr btn-ar', id: 'ar-button', hidden: true });
  const markerButton = el('button', { type: 'button', class: 'btn btn-ar-marker', id: 'ar-marker', hidden: true, onclick: printMarker }, '▦');
  slot.append(button, markerButton);

  // DOM Overlay : boutons et consignes par-dessus la vue AR d'un téléphone.
  const status = el('div', { class: 'ar-status', 'aria-live': 'polite' });
  const depthText = el('span', { class: 'ar-depth' });
  const tools = {};
  const tool = (key, fn) => (tools[key] = el('button', { type: 'button', class: 'btn', onclick: (event) => { event.stopPropagation(); fn(); } }));
  const bar = el('div', { class: 'ar-bar' },
    tool('place', () => { moving = true; refreshStatus(); }), tool('left', () => turn(-1)), tool('right', () => turn(1)),
    tool('smaller', () => resize(-1)), tool('bigger', () => resize(1)), tool('planes', () => togglePlanes()),
    tool('forget', () => forget()), tool('quit', () => session && session.end()));
  const overlay = el('div', { id: 'ar-overlay', class: 'ar-overlay', hidden: true }, el('div', { class: 'ar-top' }, status, depthText), bar);
  // Un toucher sur un bouton ne doit pas AUSSI poser la maquette (évènement beforexrselect du DOM Overlay).
  overlay.addEventListener('beforexrselect', (event) => event.preventDefault());
  document.body.append(overlay);

  let supported = false;
  let session = null;
  let opened = null;
  let extras = null;
  let saved = null;
  let space = null; // espace de référence de la scène (unbounded, local-floor ou local)
  let viewerSpace = null;
  let viewerHits = null;
  const rayHits = new Map(); // XRInputSource → XRHitTestSource le long de son rayon (XRRay)
  const transientHits = new Map(); // profil → XRTransientInputHitTestSource
  let lastHit = null; // { result, matrix, source }
  let anchor = null;
  let anchorPose = null; // { position, yaw } du point d'accroche
  let fixedPose = null; // sans ancres : la place donnée une fois
  let yawOffset = 0; // rotation de la maquette par rapport à son ancre
  let width = MODEL_WIDTH.initial;
  let moving = true; // en attente d'un « poser »
  let rotating = null; // { source, start, base }
  let placedBy = null; // 'hit' | 'image' | 'restore'
  let probe = null;
  let box = null;
  let showPlanes = true;
  let message = 'ar.find';
  let pendingFacing = null; // cap voulu, appliqué quand l'ancre donne sa première pose
  let stopFrame = null;
  const seen = { hits: 0, planes: 0, meshes: 0, anchors: 0, persistent: false, light: false, depthRead: false, image: false, space: null };

  // --- Objets de la scène AR
  const arRoot = new THREE.Group();
  arRoot.name = 'realite-augmentee';
  const reticle = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.08, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x5eead4, toneMapped: false }));
  reticle.matrixAutoUpdate = false;
  reticle.visible = false;
  const planesGroup = new THREE.Group();
  const meshesGroup = new THREE.Group();
  arRoot.add(reticle, planesGroup, meshesGroup);
  const planeViews = new Map(); // XRPlane → { line, changed }
  const meshViews = new Map(); // XRMesh → { lines, changed }
  const probeLight = new THREE.LightProbe();
  probeLight.intensity = 0;
  arRoot.add(probeLight);
  // Consigne en 3D pour les casques sans DOM Overlay (mode d'interaction « world-space ») : refaite quand le texte change.
  let hint = null;
  let hintText = '';

  function refresh() {
    button.hidden = !supported;
    markerButton.hidden = !supported;
    button.textContent = t(session ? 'ar.exit' : 'ar.enter');
    button.title = t('ar.enter.tip');
    markerButton.title = t('ar.marker.tip');
    for (const [key, node] of Object.entries(tools)) node.textContent = t(`ar.${key}`);
    tools.planes.classList.toggle('is-active', showPlanes);
    refreshStatus();
  }

  function setMessage(key) { if (message !== key) { message = key; refreshStatus(); } }
  function refreshStatus() {
    status.textContent = t(message);
    if (hintText === t(message) || !render.makeLabel) return;
    hintText = t(message);
    const visible = hint ? hint.visible : false;
    if (hint) {
      arRoot.remove(hint);
      if (hint.material) { if (hint.material.map) hint.material.map.dispose(); hint.material.dispose(); }
    }
    hint = render.makeLabel([hintText], { size: 0.14, background: 'rgba(15, 23, 42, 0.85)' });
    if (hint) { hint.visible = visible; arRoot.add(hint); }
  }

  // --- Lumière : le soleil et le ciel de la scène prennent la lumière de la pièce (Lighting Estimation).
  const sun = scene.children.find((child) => child.isDirectionalLight) || null;
  const sky = scene.children.find((child) => child.isHemisphereLight) || null;

  function applyLight(estimate) {
    const light = lightFromEstimate(estimate);
    if (!light) return;
    seen.light = true;
    if (sun) {
      sun.position.set(light.direction[0] * 10, Math.max(0.5, light.direction[1]) * 10, light.direction[2] * 10);
      sun.color.setRGB(light.color[0], light.color[1], light.color[2]);
      sun.intensity = 0.6 + light.intensity * 1.6;
    }
    if (light.sh) {
      probeLight.sh.fromArray(light.sh);
      probeLight.intensity = 1;
      if (sky) sky.intensity = 0.1;
    }
  }

  // --- Plans et maillages détectés : un contour (plans), un fil de fer (maillage), suivis image après image.
  function updatePlanes(frame) {
    const planes = frame.detectedPlanes;
    if (!planes) return;
    for (const [plane, view] of planeViews) {
      if (!planes.has(plane)) { planesGroup.remove(view.line); view.line.geometry.dispose(); planeViews.delete(plane); }
    }
    for (const plane of planes) {
      let view = planeViews.get(plane);
      if (!view || view.changed !== plane.lastChangedTime) {
        if (view) { planesGroup.remove(view.line); view.line.geometry.dispose(); }
        const style = planeStyle(plane);
        const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(planeOutline(plane.polygon), 3));
        const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: style.color, transparent: true, opacity: 0.7, toneMapped: false }));
        line.matrixAutoUpdate = false;
        planesGroup.add(line);
        view = { line, changed: plane.lastChangedTime };
        planeViews.set(plane, view);
      }
      const pose = frame.getPose(plane.planeSpace, space);
      view.line.visible = !!pose;
      if (pose) view.line.matrix.fromArray(pose.transform.matrix);
    }
    seen.planes = Math.max(seen.planes, planes.size);
  }

  function updateMeshes(frame) {
    const meshes = frame.detectedMeshes;
    if (!meshes) return;
    for (const [mesh, view] of meshViews) {
      if (!meshes.has(mesh)) { meshesGroup.remove(view.lines); view.lines.geometry.dispose(); meshViews.delete(mesh); }
    }
    for (const mesh of meshes) {
      let view = meshViews.get(mesh);
      if (!view || view.changed !== mesh.lastChangedTime) {
        if (view) { meshesGroup.remove(view.lines); view.lines.geometry.dispose(); }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(Array.from(mesh.vertices), 3));
        geometry.setIndex(meshEdges(mesh.indices));
        const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.25, toneMapped: false }));
        lines.matrixAutoUpdate = false;
        meshesGroup.add(lines);
        view = { lines, changed: mesh.lastChangedTime };
        meshViews.set(mesh, view);
      }
      const pose = frame.getPose(mesh.meshSpace, space);
      view.lines.visible = !!pose;
      if (pose) view.lines.matrix.fromArray(pose.transform.matrix);
    }
    seen.meshes = Math.max(seen.meshes, meshes.size);
  }

  function togglePlanes() {
    showPlanes = !showPlanes;
    planesGroup.visible = showPlanes;
    meshesGroup.visible = showPlanes;
    refresh();
  }

  // --- La maquette : la topologie (render.world) réduite, posée sur son ancre.
  function placeWorld() {
    const pose = anchorPose || fixedPose;
    const world = render.world;
    if (!pose || !box) { world.visible = false; return; }
    const span = Math.max(box.max.x - box.min.x, box.max.z - box.min.z, 0.5);
    const scale = width / span;
    const yaw = pose.yaw + yawOffset;
    const center = box.getCenter(new THREE.Vector3());
    const offset = new THREE.Vector3(-center.x * scale, -box.min.y * scale, -center.z * scale).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    world.visible = true;
    world.scale.setScalar(scale);
    world.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    world.position.set(pose.position[0] + offset.x, pose.position[1] + offset.y, pose.position[2] + offset.z);
  }

  function turn(steps) { yawOffset += (steps * Math.PI) / 12; remember(); }
  function resize(steps) { width = resizeWidth(width, steps); remember(); }
  function remember() {
    const stored = readPlace();
    writePlace({ uuid: stored && stored.uuid ? stored.uuid : null, yaw: yawOffset, width });
  }

  async function forget() {
    const stored = readPlace();
    if (stored && stored.uuid && session && session.deletePersistentAnchor) {
      try { await session.deletePersistentAnchor(stored.uuid); } catch { /* déjà oubliée */ }
    }
    writePlace(null);
    if (anchor && anchor.delete) anchor.delete();
    anchor = null; anchorPose = null; fixedPose = null; moving = true; placedBy = null;
    yawOffset = 0; width = MODEL_WIDTH.initial;
    setMessage('ar.find');
  }

  /**
   * Accroche la maquette : à l'impact (ancre du Hit Test), sinon à une pose donnée (ancre libre), sinon fixe.
   * Tout ce qui lit l'image XR (`frame`, `result`) se fait AVANT le premier await : une image n'est valable que pendant
   * le rappel qui l'a donnée.
   */
  async function attach({ result = null, matrix, frame, by }) {
    const { position } = poseOf(matrix);
    const head = headPosition(frame);
    const facing = head ? placementFacing(position, head) : { position, yaw: 0 };
    if (anchor && anchor.delete) anchor.delete();
    anchor = null;
    fixedPose = { position: facing.position, yaw: facing.yaw };
    yawOffset = 0;
    placedBy = by;
    moving = false;
    setMessage(by === 'image' ? 'ar.image' : 'ar.placed');
    let pending = null;
    try {
      if (result && typeof result.createAnchor === 'function') pending = result.createAnchor();
      else if (frame && typeof frame.createAnchor === 'function' && typeof XRRigidTransform !== 'undefined') {
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), facing.yaw);
        pending = frame.createAnchor(new XRRigidTransform({ x: position[0], y: position[1], z: position[2] }, { x: q.x, y: q.y, z: q.z, w: q.w }), space);
      }
    } catch { pending = null; }
    let made = null;
    try { made = pending ? await pending : null; } catch { made = null; }
    if (!made) return;
    anchor = made;
    seen.anchors += 1;
    // L'ancre a l'orientation de la surface touchée : on garde l'écart pour que la maquette reste tournée vers l'utilisateur.
    anchorPose = null;
    pendingFacing = facing.yaw;
    if (typeof anchor.requestPersistentHandle === 'function') {
      try {
        const old = readPlace();
        if (old && old.uuid && session.deletePersistentAnchor) await session.deletePersistentAnchor(old.uuid).catch(() => {});
        const uuid = await anchor.requestPersistentHandle();
        writePlace({ uuid, yaw: 0, width });
        seen.persistent = true;
      } catch { /* l'appareil ne garde pas les ancres */ }
    }
  }
  function headPosition(frame) {
    const pose = frame && space ? frame.getViewerPose(space) : null;
    if (!pose) return null;
    const m = pose.transform.matrix;
    return [m[12], m[13], m[14]];
  }

  // --- Sources d'impact
  async function requestHits(make) {
    try { return await make(HIT_ENTITIES); } catch { /* entityTypes non pris en charge : sans */ }
    try { return await make(undefined); } catch { return null; }
  }

  async function prepareSources() {
    if (!session.requestHitTestSource) return;
    try { viewerSpace = await session.requestReferenceSpace('viewer'); } catch { viewerSpace = null; }
    if (viewerSpace) viewerHits = await requestHits((entityTypes) => session.requestHitTestSource({ space: viewerSpace, ...(entityTypes ? { entityTypes } : {}) }));
    await refreshInputSources();
  }

  async function refreshInputSources() {
    if (!session || !session.requestHitTestSource) return;
    for (const source of session.inputSources) {
      const strategy = hitStrategy(source.targetRayMode);
      if (strategy.kind === 'ray' && !rayHits.has(source)) {
        rayHits.set(source, null);
        const offsetRay = typeof XRRay !== 'undefined' ? new XRRay() : undefined; // le long du rayon de la manette (-z)
        const made = await requestHits((entityTypes) => session.requestHitTestSource({ space: source.targetRaySpace, ...(offsetRay ? { offsetRay } : {}), ...(entityTypes ? { entityTypes } : {}) }));
        rayHits.set(source, made);
      }
      if (strategy.kind === 'transient' && !transientHits.has(strategy.profile) && session.requestHitTestSourceForTransientInput) {
        transientHits.set(strategy.profile, null);
        const made = await requestHits((entityTypes) => session.requestHitTestSourceForTransientInput({ profile: strategy.profile, ...(entityTypes ? { entityTypes } : {}) }));
        transientHits.set(strategy.profile, made);
      }
    }
    for (const source of [...rayHits.keys()]) {
      if (![...session.inputSources].includes(source)) { const s = rayHits.get(source); if (s) s.cancel(); rayHits.delete(source); }
    }
  }

  function bestHit(frame) {
    // D'abord une manette qui vise (son rayon), sinon le regard.
    for (const [source, hitSource] of rayHits) {
      if (!hitSource) continue;
      const results = frame.getHitTestResults(hitSource);
      if (results.length) return { result: results[0], source };
    }
    if (viewerHits) {
      const results = frame.getHitTestResults(viewerHits);
      if (results.length) return { result: results[0], source: null };
    }
    return null;
  }

  // --- Gestes : poser (select), tourner (squeezestart → squeezeend)
  async function onSelect(event) {
    if (extras && !extras.visible) return;
    if (!moving && placedBy) {
      // Téléphone : le bouton « Poser » d'abord (pas de déplacement par erreur) ; casque sans DOM Overlay : un clic la reprend.
      if (!session.domOverlayState) { moving = true; setMessage('ar.find'); }
      return;
    }
    let picked = null;
    const strategy = hitStrategy(event.inputSource.targetRayMode);
    if (strategy.kind === 'transient') {
      const hitSource = transientHits.get(strategy.profile);
      if (hitSource && event.frame.getHitTestResultsForTransientInput) {
        for (const entry of event.frame.getHitTestResultsForTransientInput(hitSource)) {
          if (entry.inputSource === event.inputSource && entry.results.length) { picked = entry.results[0]; break; }
        }
      }
    }
    if (!picked) {
      // Manette ou regard : les impacts de CETTE image (ceux de l'image précédente ne sont plus valables).
      const sources = [rayHits.get(event.inputSource), viewerHits].filter(Boolean);
      for (const hitSource of sources) {
        const results = event.frame.getHitTestResults(hitSource);
        if (results.length) { picked = results[0]; break; }
      }
    }
    if (!picked) return;
    const pose = picked.getPose(space);
    if (!pose) return;
    seen.hits += 1;
    await attach({ result: picked, matrix: pose.transform.matrix, frame: event.frame, by: 'hit' });
  }

  function yawOfSource(frame, source) {
    const pose = frame.getPose(source.gripSpace || source.targetRaySpace, space);
    return pose ? poseOf(pose.transform.matrix).yaw : null;
  }
  function onSqueezeStart(event) {
    const yaw = yawOfSource(event.frame, event.inputSource);
    if (yaw !== null) rotating = { source: event.inputSource, start: yaw, base: yawOffset };
  }
  function onSqueezeEnd() { if (rotating) { rotating = null; remember(); } }

  // --- Une image AR
  function onFrame() {
    const frame = opened.mode === 'native' ? renderer.xr.getFrame() : opened.rig.frame;
    if (!frame || !space) return;
    if (extras && !extras.visible) { setMessage('ar.paused'); return; }

    // Impact sous le regard ou la manette : le réticule.
    const hit = moving ? bestHit(frame) : null;
    lastHit = null;
    reticle.visible = false;
    if (hit) {
      const pose = hit.result.getPose(space);
      if (pose) {
        lastHit = { ...hit, matrix: pose.transform.matrix };
        reticle.matrix.fromArray(pose.transform.matrix);
        reticle.visible = true;
        const horizontal = isHorizontal(poseOf(pose.transform.matrix).up);
        reticle.material.color.set(horizontal ? 0x5eead4 : 0xfbbf24);
        setMessage('ar.tap');
      }
    } else if (moving) setMessage('ar.find');

    // L'ancre suit le réel (corrections du suivi) ; l'image repérée pose la maquette.
    if (anchor && frame.trackedAnchors && frame.trackedAnchors.has(anchor)) {
      const pose = frame.getPose(anchor.anchorSpace, space);
      if (pose) {
        const read = poseOf(pose.transform.matrix);
        if (pendingFacing !== null) { yawOffset += pendingFacing - read.yaw; pendingFacing = null; remember(); }
        anchorPose = { position: read.position, yaw: read.yaw };
      }
    }
    if (frame.getImageTrackingResults && (moving || placedBy === 'image')) {
      for (const result of frame.getImageTrackingResults()) {
        if (result.index !== 0 || result.trackingState !== 'tracked') continue;
        const pose = frame.getPose(result.imageSpace, space);
        if (!pose) continue;
        seen.image = true;
        if (placedBy !== 'image') attach({ matrix: pose.transform.matrix, frame, by: 'image' });
      }
    }
    if (rotating) {
      const yaw = yawOfSource(frame, rotating.source);
      if (yaw !== null) yawOffset = rotating.base + (yaw - rotating.start);
    }
    placeWorld();

    if (showPlanes) { updatePlanes(frame); updateMeshes(frame); }
    if (probe && frame.getLightEstimate) applyLight(frame.getLightEstimate(probe));
    readDepth(frame);

    // Consigne 3D sous le regard (casques : pas de DOM Overlay).
    if (hint) {
      const head = headPosition(frame);
      // Une fois la maquette posée, la consigne s'efface (elle la masquerait).
      hint.visible = !session.domOverlayState && !!head && message !== 'ar.placed' && message !== 'ar.restored' && message !== 'ar.image';
      if (hint.visible) {
        const pose = frame.getViewerPose(space);
        const m = new THREE.Matrix4().fromArray(pose.transform.matrix);
        hint.position.set(0, 0.12, -0.9).applyMatrix4(m);
      }
    }
  }

  /** Profondeur réelle au centre de la vue (Depth Sensing) : distance affichée ; maquette cachée signalée. */
  function readDepth(frame) {
    if (!session.depthUsage) return;
    const pose = frame.getViewerPose(space);
    if (!pose || !pose.views.length) return;
    let real = null;
    try {
      if (session.depthUsage === 'cpu-optimized') {
        const info = frame.getDepthInformation(pose.views[0]);
        if (info) real = info.getDepthInMeters(0.5, 0.5);
      } else if (opened.mode === 'native' && renderer.xr.getWebGPUBinding) {
        const binding = renderer.xr.getWebGPUBinding();
        if (binding && binding.getDepthInformation && binding.getDepthInformation(pose.views[0])) seen.depthRead = true;
      }
    } catch { real = null; }
    if (!(real > 0)) { depthText.textContent = ''; return; }
    seen.depthRead = true;
    depthText.textContent = t('ar.depth', { d: real.toFixed(2) });
    const target = anchorPose || fixedPose;
    if (target && !moving) {
      const head = headPosition(frame);
      const distance = head ? Math.hypot(head[0] - target.position[0], head[1] - target.position[1], head[2] - target.position[2]) : 0;
      if (occluded(real, distance)) {
        setMessage('ar.hidden');
        status.textContent = t('ar.hidden', { real: (distance - real).toFixed(2) });
      } else if (message === 'ar.hidden') setMessage('ar.placed');
    }
  }

  // --- Entrée et sortie
  async function start() {
    const images = [];
    if (typeof createImageBitmap === 'function') {
      try { images.push({ image: await createImageBitmap(markerCanvas(512)), widthInMeters: MARKER_WIDTH }); } catch { /* sans repère */ }
    }
    opened = await openVR(render, {
      onEnd: () => { opened = null; stop(); },
      beforeViews: (views, frame) => extras && extras.beforeViews(views, frame),
    }, { sessionMode: 'immersive-ar', optionalFeatures: AR_OPTIONAL_FEATURES, init: arSessionInit({ overlay, images }), spaces: AR_SPACES });
    session = opened.session;
    app.xr.ar = { session, mode: opened.mode };
    extras = attachSessionExtras(opened, { app, render, onInputs: () => refreshInputSources() });
    space = opened.baseSpace;
    seen.space = opened.spaceType;
    if (opened.mode === 'native' && opened.setSpace) opened.setSpace(space); // la scène et les ancres dans le même espace

    // La scène devient une maquette sur fond transparent : le réel se voit derrière (environmentBlendMode).
    saved = {
      background: scene.background, fog: scene.fog, clearAlpha: renderer.getClearAlpha(), clearColor: renderer.getClearColor(new THREE.Color()),
      lab: !!(render.lab && render.lab.active), sun: sun ? { p: sun.position.clone(), c: sun.color.clone(), i: sun.intensity } : null,
      sky: sky ? sky.intensity : null, environmentIntensity: scene.environmentIntensity,
    };
    if (saved.lab) render.lab.exit();
    render.setVRMode(true);
    box = topologyBox(render.world);
    scene.background = null;
    scene.fog = null;
    renderer.setClearColor(0x000000, 0);
    render.controls.enabled = false;
    scene.add(arRoot);
    overlay.hidden = false;

    const stored = readPlace();
    if (stored) { yawOffset = stored.yaw || 0; width = stored.width || MODEL_WIDTH.initial; }
    moving = true;
    placedBy = null;
    render.world.visible = false;

    session.addEventListener('select', onSelect);
    session.addEventListener('squeezestart', onSqueezeStart);
    session.addEventListener('squeezeend', onSqueezeEnd);
    stopFrame = render.onFrame(onFrame);
    await prepareSources();
    if (session.enabledFeatures && session.enabledFeatures.includes('light-estimation') && session.requestLightProbe) {
      try {
        probe = await session.requestLightProbe({ reflectionFormat: session.preferredReflectionFormat || 'srgba8' });
        probe.addEventListener('reflectionchange', () => { seen.light = true; });
      } catch { probe = null; }
    }
    // Ancre persistante : la maquette revient là où on l'avait laissée.
    if (stored && stored.uuid && session.persistentAnchors && session.restorePersistentAnchor && [...session.persistentAnchors].includes(stored.uuid)) {
      try {
        anchor = await session.restorePersistentAnchor(stored.uuid);
        moving = false; placedBy = 'restore'; seen.persistent = true;
        setMessage('ar.restored');
      } catch { anchor = null; }
    }
    if (session.getTrackedImageScores) session.getTrackedImageScores().catch(() => {});
    refresh();
    toast(t(`ar.mode.${opened.mode}`));
  }
  function stop() {
    if (session) {
      session.removeEventListener('select', onSelect);
      session.removeEventListener('squeezestart', onSqueezeStart);
      session.removeEventListener('squeezeend', onSqueezeEnd);
      app.xr.arObserved = arCapabilities(session, seen);
      try { localStorage.setItem('3dnt.ar.observed', JSON.stringify(app.xr.arObserved)); } catch { /* tant pis */ }
    }
    session = null;
    app.xr.ar = null;
    if (stopFrame) stopFrame();
    stopFrame = null;
    if (extras) extras.dispose();
    extras = null;
    for (const source of rayHits.values()) if (source) source.cancel();
    for (const source of transientHits.values()) if (source) source.cancel();
    if (viewerHits) viewerHits.cancel();
    rayHits.clear(); transientHits.clear(); viewerHits = null; viewerSpace = null; lastHit = null;
    anchor = null; anchorPose = null; fixedPose = null; probe = null; rotating = null; pendingFacing = null;
    for (const view of planeViews.values()) { planesGroup.remove(view.line); view.line.geometry.dispose(); }
    for (const view of meshViews.values()) { meshesGroup.remove(view.lines); view.lines.geometry.dispose(); }
    planeViews.clear(); meshViews.clear();
    scene.remove(arRoot);
    overlay.hidden = true;
    if (saved) {
      scene.background = saved.background;
      scene.fog = saved.fog;
      renderer.setClearColor(saved.clearColor, saved.clearAlpha);
      if (sun && saved.sun) { sun.position.copy(saved.sun.p); sun.color.copy(saved.sun.c); sun.intensity = saved.sun.i; }
      if (sky && saved.sky !== null) sky.intensity = saved.sky;
      probeLight.intensity = 0;
      render.world.quaternion.identity();
      render.world.visible = true;
      render.setVRMode(false);
      render.controls.enabled = true;
      render.controls.update();
      render.resize();
      if (saved.lab && render.lab) render.lab.enter();
    }
    saved = null;
    refresh();
  }

  button.addEventListener('click', async () => {
    if (session) { session.end(); return; }
    if (app.xr && app.xr.session) return; // déjà en VR
    try {
      await start();
    } catch (error) {
      session = null;
      opened = null;
      toast(error.key ? t(error.key) : t('ar.failed', { message: error.message }), { kind: 'error' });
      refresh();
    }
  });

  async function check() {
    supported = await isARSupported();
    refresh();
  }
  if (navigator.xr && navigator.xr.addEventListener) navigator.xr.addEventListener('devicechange', check);
  onLangChange(refresh);
  check();
  return { button, get session() { return session; }, get seen() { return seen; }, get placed() { return !!(anchorPose || fixedPose); } };
}
