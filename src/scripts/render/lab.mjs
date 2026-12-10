// Laboratoire réseau (demande du superviseur, S7) : Steve entre dans une salle où les
// équipements du scénario sont montés dans des baies ou posés sur des postes de travail.
//
// Ce module ne fait que la 3D et la caméra :
//   - la SALLE : faux plancher technique, murs avec plinthes et prises réseau, faux plafond à
//     dalles lumineuses, fenêtre, porte avec panneau « Sortie », tableau blanc et ses feutres,
//     extincteur, horloge, et une ÉTAGÈRE-CATALOGUE avec un exemplaire de chaque modèle (on
//     la vise pour en ajouter un) ;
//   - les MEUBLES, d'après le PLAN DE LA SALLE (labLayout.mjs, champ `lab` du scénario) : baies à
//     emplacements U, postes de travail, tables ; chaque équipement est installé sur son meuble
//     (render.setPlacement). Les meubles neufs se prennent dans la salle du mobilier de l'aile des équipements
//     (equipment/annex.mjs). Prendre, porter, poser et câbler à la main : src/scripts/ui/labBuild.mjs, mains : labHands.mjs ;
//   - les CHEMINS DE CÂBLES suspendus sous le plafond : dans la salle, les câbles y montent au
//     lieu de traverser l'allée (render.setCableRouting, mode « tray ») ;
//   - la VUE À LA PREMIÈRE PERSONNE : ZQSD / WASD ou flèches pour marcher, souris pour
//     regarder (verrouillage du pointeur), Maj pour aller plus vite ; sur écran tactile,
//     on glisse pour regarder et le joystick de l'interface fait avancer ;
//   - la VUE DE SURVOL : la caméra orbitale habituelle, au-dessus de la salle sans plafond.
// L'interface (src/scripts/ui/labHud.mjs) affiche le viseur, la fiche de l'objet visé et ouvre les
// consoles ; en VR, src/scripts/xr/ reprend la même salle à l'échelle réelle.
//
// Les murs et le plafond sont des plans à une seule face tournée vers l'intérieur : vus de
// l'extérieur (survol), ils disparaissent d'eux-mêmes, sans calcul supplémentaire.

import * as THREE from 'three';
import { lampAnchor } from './lightRig.mjs';
import { Topics } from '../sim/events.mjs';
import { MODELS, CABLES, modelsOfType } from '../sim/catalog.mjs';
import { cableColor } from './cableRoute.mjs';
import { addContactShadow, castShadows } from './contactShadow.mjs';
import {
  workstationDesk, rackCabinet, labTable, floorTexture, wallTexture, ceilingTexture, windowUnit, whiteboardFrame,
  extinguisher, exitSign, wallClock, wallOutlet, cableTrays, cableCoil,
} from './labFurniture.mjs';
import { FURNITURE, RACK_UNIT, DESK_TOP, layoutOf, mountPose, contentsOf, unitsOf, footprint, needsTray, occupantOf } from './labLayout.mjs';
import { buildLookModel } from './lookModel.mjs';
import { createHands } from './labHands.mjs';
import { cablePlug, isFibre } from './links.mjs';
import { mergeStatic } from './mergeStatic.mjs';
import { freezeMatrices } from './staticMatrices.mjs';
import { setLabelsDepthTest } from './labels.mjs';
import { wallGeometry, stripSegments, DOOR_OPENING } from './wallOpening.mjs';
import { BOARD, createBoard, drawBoard, pressBoard } from './planBoard.mjs';
import { pictureOf } from './devicePictures.mjs';
import { createTraffic } from './planTraffic.mjs';

/** Échelle de la topologie dans la salle : un PC de la scène (1 unité) fait 50 cm. */
export const LAB_SCALE = 0.5;
/** Hauteur de travail des bureaux et des équipements montés en baie (m). */
export const BENCH_HEIGHT = 0.8;
/** Hauteur des yeux de Steve (m). */
export const EYE_HEIGHT = 1.65;
const ROOM_HEIGHT = 3.2;
/** Hauteur des chemins de câbles (m) et la même en unités de la topologie (repère de `world`). */
const TRAY_HEIGHT = 2.5;
const TRAY_Y = (TRAY_HEIGHT - 0.8) / 0.5;
const WALK_SPEED = 3.0; // m/s (la salle est à deux fois l'échelle réelle : on y marche d'un bon pas)
const RUN_FACTOR = 2.2;
const LOOK_SPEED = 0.0024; // radians par pixel
const REACH = 4; // portée du viseur (m)
/** Les paquets circulent en hauteur (chemins de câbles) : on les vise de plus loin, pour les inspecter. */
const PACKET_REACH = 12;
const BODY_RADIUS = 0.28;
// Champ de vision vertical à la première personne (degrés) : plus large que la vue d'ensemble (50°),
// comme dans un jeu à la première personne, pour que ce que Steve tient à bout de bras ne
// remplisse pas l'écran et qu'il voie ses mains.
const WALK_FOV = 60;
const CATALOG_TYPES = ['host', 'server', 'switch', 'router', 'firewall'];

const shared = new Map();
const mat = (key, make) => { if (!shared.has(key)) shared.set(key, make()); return shared.get(key); };
const standard = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.05, ...extra });

/** Panneau de texte (tableau blanc, enseigne) : canevas → texture → plan. */
function textPanel(width, height, draw, { pixels = 512 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = pixels;
  canvas.height = Math.round(pixels * (height / width));
  draw(canvas.getContext('2d'), canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  mesh.userData.canvas = canvas;
  return mesh;
}

/** Découpe un texte en lignes qui tiennent dans `max` pixels. */
function wrap(g, text, max) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/)) {
    const test = line ? `${line} ${word}` : word;
    if (g.measureText(test).width > max && line) { lines.push(line); line = word; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * @param {Object} render  API de rendu (src/scripts/render/index-render.mjs)
 * @param {Object} sim     simulation
 */
export function createLab(render, sim) {
  const { scene, camera, controls, world } = render;
  const room = new THREE.Group();
  room.name = 'laboratoire';
  room.matrixAutoUpdate = false; // la salle ne bouge jamais (en VR, c'est l'espace de référence qui est décalé)
  room.visible = false;
  scene.add(room);
  // En VR, la salle reste où elle est : c'est l'espace de référence WebXR qui est décalé
  // (getOffsetReferenceSpace, src/scripts/xr/xrOrigin.mjs, render.xrOrigin). `vr` : la pose de
  // l'aire de jeu dans la salle ; la tête, les manettes et les mains y arrivent directement.
  const vr = { on: false, enteredForVR: false, x: 0, z: 0, yaw: 0 };
  const furniture = new THREE.Group();
  const shelf = new THREE.Group();
  // Volumes invisibles des meubles (le viseur les touche) : les meubles eux-mêmes sont fusionnés.
  const furnitureHits = new THREE.Group();
  // Accessoires passifs installés en baie (matériel de marque sans équivalent simulé : labLook.mjs, lab.fixtures).
  const fixtures = new THREE.Group();
  fixtures.name = 'accessoires';
  room.add(furniture, shelf, furnitureHits, fixtures);
  // Aperçu de ce que l'on va poser (silhouette verte ou rouge), et les mains de Steve.
  const ghost = new THREE.Group();
  ghost.name = 'apercu';
  const hands = createHands(camera, scene);
  hands.setRoom(room); // la fiche d'un câble branché suit la salle (en VR, la salle bouge autour de Steve)
  let layout = layoutOf(null);
  // La salle porte et reçoit des ombres : le rendu recadre sa lumière sur elle quand elle est visible.
  if (render.shadowRoots) render.shadowRoots.add(room);

  let active = false;
  let mode = 'walk'; // 'walk' (première personne) | 'overview' (survol)
  let bounds = { minX: -5, maxX: 5, minZ: -5, maxZ: 5 };
  let obstacles = []; // { minX, maxX, minZ, maxZ } et { x, z, r }
  // Aile des équipements (render/equipment/annex.mjs) : un couloir et dix salles, une par type de matériel, chargés en
  // arrière-plan, derrière le mur du fond du labo et reliés par un passage (voir « aile des équipements » plus bas).
  // Tout est dans le repère du labo.
  let annex = null;
  let inAnnex = false;
  let annexDoor = { x: 0, z: 0 };
  let annexArea = null; // { bounds, areas, obstacles } de l'aile dans le repère du labo (annex.worldRects)
  let annexVersion = -1;
  let saved = null;
  let poster = null;
  let posterLines = { title: '', body: '' };
  /** Ce qui se prend dans l'aile des équipements (données de visée de annex.aim). */
  const TAKEABLE = new Set(['equipment', 'reel', 'labFurniture']);
  const listeners = { target: new Set(), mode: new Set(), tap: new Set(), room: new Set(), notice: new Set(), carry: new Set(), plan: new Set() };
  const position = new THREE.Vector3();
  const look = { yaw: 0, pitch: 0 };
  const keys = new Set();
  const move = { x: 0, y: 0 }; // joystick tactile (-1 … 1)
  let target = null;
  let targetClock = 0;
  let inputPaused = false;
  const buildListeners = new Set();
  const raycaster = new THREE.Raycaster();
  raycaster.far = REACH;

  // --------------------------------------------------------------- construction
  function clear(group) { while (group.children.length) group.remove(group.children[0]); }

  let mergedMeshes = []; // maillages fusionnés de la coque de la salle (à libérer)
  // Trois blocs fusionnés à part, pour ne refaire que celui qui change (update) :
  const shell = new THREE.Group(); // murs, sol, plafond, portes, tableau, étagère, table à dessin
  shell.name = 'coque';
  const trays = new THREE.Group(); // chemins de câbles
  trays.name = 'chemins de câbles';
  let furnitureMerged = [];
  let traysMerged = [];
  let roomKey = null; // dimensions de la salle construite
  let furnitureKey = null; // ce que décrivent les meubles construits (plan, baies occupées)
  let fixturesKey = null;
  let traysKey = null;
  let shellObstacles = []; // étagère, table à dessin
  let furnitureObstacles = [];

  let board = null; // état de la table à dessin (planBoard.mjs)
  let boardScreen = null;
  const traffic = createTraffic(sim);
  let boardClock = 0; // les paquets avancent sur la table : redessinée environ 12 fois par seconde
  let boardMoving = false;
  let pingWatch = null; // { from, to } : le ping lancé depuis la table, dont on écrit le résultat

  function paintBoard() {
    if (!boardScreen) return;
    drawBoard(boardScreen.userData.canvas.getContext('2d'), board, { picture: (model) => pictureOf(model, paintBoard), packets: traffic.packets() });
    boardScreen.material.map.needsUpdate = true;
  }

  /**
   * Table à dessin « Plan 2D », dans le coin d'entrée côté étagère (labLayout.mjs réserve ce coin) : un
   * plateau incliné qui porte le plan et ses boutons. On s'en sert au viseur comme en VR.
   */
  function buildPlanTable(scenario) {
    if (!board || board.loaded !== scenario) board = createBoard(scenario, board && board.applied ? 'Plan installé dans la salle.' : '');
    const width = 1.8;
    const depth = (width * BOARD.height) / BOARD.width;
    const table = new THREE.Group();
    table.position.set(bounds.maxX - 1.2, 0, bounds.maxZ - 1.2); // l'autre coin porte l'écran de surveillance
    table.rotation.y = (-3 * Math.PI) / 4; // tournée vers le milieu de la salle
    const body = mat('mat:planFrame', () => standard(0x1f2937, { metalness: 0.4, roughness: 0.4 }));
    const part = (size, position, tilt = 0) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), body);
      mesh.position.set(...position);
      mesh.rotation.x = tilt;
      table.add(mesh);
    };
    const tilt = -0.5; // grand écran un peu incliné (environ 60° de l'horizontale)
    const centre = 1.28;
    part([0.14, 1.2, 0.12], [0, 0.6, -0.16]); // pied
    part([0.9, 0.04, 0.6], [0, 0.02, -0.12]); // socle
    boardScreen = textPanel(width, depth, () => {}, { pixels: BOARD.width });
    boardScreen.userData.keep = true; // redessiné à chaque appui : pas fusionné
    boardScreen.position.set(0, centre, 0);
    boardScreen.rotation.x = tilt;
    boardScreen.translateZ(0.022);
    table.add(boardScreen);
    part([width + 0.06, depth + 0.06, 0.03], [0, centre, 0], tilt); // cadre du plateau
    shell.add(table);
    const hit = new THREE.Mesh(mat('geo:planeHit', () => new THREE.PlaneGeometry(1, 1)), mat('mat:hit', () => new THREE.MeshBasicMaterial({ visible: false })));
    table.updateMatrixWorld(true);
    boardScreen.matrix.decompose(hit.position, hit.quaternion, hit.scale);
    hit.position.applyMatrix4(table.matrix);
    hit.quaternion.premultiply(table.quaternion);
    hit.scale.set(width, depth, 1);
    hit.userData = { kind: 'planBoard' };
    furnitureHits.add(hit);
    shellObstacles.push({ minX: table.position.x - 0.8, maxX: table.position.x + 0.8, minZ: table.position.z - 0.8, maxZ: table.position.z + 0.8 });
    paintBoard();
  }

  /** La table à dessin relit le réseau modifié (sans refaire la table). */
  function refreshBoard(scenario) {
    if (!board || board.loaded !== scenario) board = createBoard(scenario, board && board.applied ? 'Plan installé dans la salle.' : '');
    paintBoard();
  }

  /** Un appui sur la table, à l'endroit visé (`hit.uv` : de 0 à 1, origine en bas à gauche). */
  function pressPlan(hit) {
    if (!hit || !hit.uv || !board) return;
    const result = pressBoard(board, hit.uv[0] * BOARD.width, (1 - hit.uv[1]) * BOARD.height);
    board = result.state;
    hands.reach();
    pingWatch = result.run || (result.apply ? null : pingWatch);
    if (result.apply || result.run) {
      board = { ...board, applied: true };
      for (const fn of listeners.plan) fn(board.loaded, board.plan, result.run || null);
    }
    paintBoard();
  }

  /**
   * Un autre réseau (scenario:loaded), ou une salle aux dimensions changées : tout est reconstruit.
   * La salle est faite de trois blocs fusionnés à part (coque, meubles, chemins de câbles) pour
   * qu'une modification ne refasse que le sien (update, plus bas).
   */
  function build(scenario) {
    for (const mesh of [...mergedMeshes, ...furnitureMerged, ...traysMerged]) mesh.geometry.dispose();
    mergedMeshes = [];
    furnitureMerged = [];
    traysMerged = [];
    furnitureKey = null;
    fixturesKey = null;
    traysKey = null;
    clear(room);
    clear(shell);
    clear(furniture);
    clear(fixtures);
    clear(shelf);
    clear(furnitureHits);
    clear(trays);
    room.add(shell, furniture, furnitureHits, fixtures, trays, ghost);
    shell.add(shelf);
    shellObstacles = [];
    const devices = (scenario && scenario.devices) || [];
    layout = layoutOf(scenario);
    bounds = { ...layout.room };
    roomKey = JSON.stringify(layout.room);
    // Chaque équipement sur son meuble (avant de tracer les chemins de câbles : ils suivent les prises).
    placeDevices(devices);
    const width = bounds.maxX - bounds.minX;
    const depth = bounds.maxZ - bounds.minZ;
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cz = (bounds.minZ + bounds.maxZ) / 2;

    // Faux plancher technique : dalles de 60 cm (motif de 2,4 m), légèrement satinées.
    const tiles = floorTexture().clone();
    tiles.needsUpdate = true;
    tiles.repeat.set(width / 2.4, depth / 2.4);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.55, metalness: 0 }));
    floor.receiveShadow = true;
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, 0, cz);
    floor.userData.kind = 'floor';
    shell.add(floor);

    // Murs peints (une face, vers l'intérieur), bandeau bleu, plinthes et prises réseau.
    const stripeMat = mat('mat:stripe', () => standard(0x0ea5e9, { roughness: 0.6 }));
    const walls = [
      { w: width, x: cx, z: bounds.minZ, ry: 0 },
      { w: width, x: cx, z: bounds.maxZ, ry: Math.PI },
      { w: depth, x: bounds.minX, z: cz, ry: Math.PI / 2 },
      { w: depth, x: bounds.maxX, z: cz, ry: -Math.PI / 2 },
    ];
    const plinthMat = mat('mat:plinth', () => standard(0x3a4048, { roughness: 0.6 }));
    // Passage vers l'aile des équipements : dans le mur du fond du côté -z, à gauche du tableau blanc. Le mur est percé
    // à cet endroit : ouvrir le vantail laisse voir l'autre salle (equipment/annex.mjs, posée derrière ce mur).
    annexDoor = { x: Math.max(bounds.minX + DOOR_OPENING.width / 2 + 0.3, cx - 3.4 - DOOR_OPENING.width / 2 + 0.5), z: bounds.minZ };
    const doorOpening = { center: annexDoor.x - cx, ...DOOR_OPENING };
    walls.forEach((wall, index) => {
      const opening = index === 0 ? doorOpening : null;
      const paint = wallTexture().clone();
      paint.needsUpdate = true;
      if (opening) paint.repeat.set(0.5, 0.5); else paint.repeat.set(wall.w / 2, ROOM_HEIGHT / 2);
      const mesh = new THREE.Mesh(opening ? wallGeometry(wall.w, ROOM_HEIGHT, opening) : new THREE.PlaneGeometry(wall.w, ROOM_HEIGHT), new THREE.MeshStandardMaterial({ map: paint, roughness: 0.92 }));
      mesh.position.set(wall.x, ROOM_HEIGHT / 2, wall.z);
      mesh.rotation.y = wall.ry;
      mesh.receiveShadow = true;
      shell.add(mesh);
      for (const part of stripSegments(wall.w, opening)) {
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(part.w, 0.12), stripeMat);
        stripe.position.set(wall.x, 1.1, wall.z);
        stripe.rotation.y = wall.ry;
        stripe.translateZ(0.005);
        stripe.translateX(part.x);
        shell.add(stripe);
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(part.w, 0.08, 0.015), plinthMat);
        plinth.position.set(wall.x, 0.04, wall.z);
        plinth.rotation.y = wall.ry;
        plinth.translateZ(0.008);
        plinth.translateX(part.x);
        shell.add(plinth);
      }
      // Prises réseau murales tous les 2,4 m (pas sur le mur de l'étagère, index 3).
      if (index === 3) return;
      for (let t = -wall.w / 2 + 1.2; t < wall.w / 2 - 0.6; t += 2.4) {
        if (index === 1 && Math.abs(t) < 1.2) continue; // pas derrière la porte
        if (index === 0 && Math.abs(wall.x + t - annexDoor.x) < DOOR_OPENING.width / 2 + 0.2) continue; // ni derrière le passage vers l'aile des équipements
        const outlet = wallOutlet();
        outlet.position.set(wall.x, 0.32, wall.z);
        outlet.rotation.y = wall.ry;
        outlet.translateX(t);
        shell.add(outlet);
      }
    });

    // Porte d'entrée (mur du fond, côté +z) et enseigne
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.15), mat('mat:door', () => standard(0x334155, { metalness: 0.3 })));
    door.position.set(cx, 1.075, bounds.maxZ - 0.01);
    door.rotation.y = Math.PI;
    shell.add(door);
    const doorFrame = mat('mat:doorFrame', () => standard(0x94a3b8, { metalness: 0.5, roughness: 0.4 }));
    const piece = (size, x, y, z) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), doorFrame);
      mesh.position.set(x, y, z);
      shell.add(mesh);
    };
    for (const dx of [-0.58, 0.58]) piece([0.06, 2.2, 0.06], cx + dx, 1.1, bounds.maxZ - 0.02); // huisserie
    piece([1.22, 0.06, 0.06], cx, 2.18, bounds.maxZ - 0.02);
    piece([0.14, 0.03, 0.05], cx - 0.4, 1.05, bounds.maxZ - 0.05); // poignée
    const exit = exitSign();
    exit.position.set(cx, 2.36, bounds.maxZ - 0.04);
    exit.rotation.y = Math.PI;
    shell.add(exit);
    const fire = extinguisher();
    fire.position.set(cx + 1.3, 0, bounds.maxZ - 0.01);
    fire.rotation.y = Math.PI;
    shell.add(fire);
    const annexSign = textPanel(1.5, 0.28, (g, w, h) => {
      g.fillStyle = '#064e3b'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ecfdf5'; g.font = `bold ${Math.round(h * 0.42)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('ÉQUIPEMENTS ▸', w / 2, h / 2);
    });
    annexSign.position.set(annexDoor.x, DOOR_OPENING.height + 0.25, bounds.minZ + 0.02);
    shell.add(annexSign);

    // Fenêtre sur le mur de gauche (côté -x) : un peu de ciel et de lumière du jour.
    const pane = windowUnit(Math.min(2.6, depth * 0.35), 1.25);
    pane.position.set(bounds.minX + 0.01, 1.88, cz); // au-dessus du bandeau bleu
    pane.rotation.y = Math.PI / 2;
    shell.add(pane);
    const sign = textPanel(1.8, 0.32, (g, w, h) => {
      g.fillStyle = '#0f172a'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#38bdf8'; g.font = `bold ${Math.round(h * 0.45)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('NETWORK TOPOLOGY LAB', w / 2, h / 2);
    });
    sign.position.set(cx, 2.78, bounds.maxZ - 0.02);
    sign.rotation.y = Math.PI;
    shell.add(sign);

    // Plafond, dalles lumineuses et deux lampes
    const ceilingMap = ceilingTexture().clone();
    ceilingMap.needsUpdate = true;
    ceilingMap.repeat.set(width / 0.6, depth / 0.6);
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ map: ceilingMap, roughness: 0.9 }));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(cx, ROOM_HEIGHT, cz);
    shell.add(ceiling);
    // Dalle tournée vers le bas : comme le plafond, elle disparaît vue de dessus (survol).
    const panelGeo = mat('geo:panel', () => new THREE.PlaneGeometry(1.2, 0.6).rotateX(Math.PI / 2));
    const panelMat = mat('mat:panel', () => new THREE.MeshBasicMaterial({ color: 0xf1f5ff, toneMapped: false }));
    for (let x = bounds.minX + 2; x < bounds.maxX - 1; x += 3) {
      for (let z = bounds.minZ + 2; z < bounds.maxZ - 1; z += 3) {
        const light = new THREE.Mesh(panelGeo, panelMat);
        light.position.set(x, ROOM_HEIGHT - 0.02, z);
        shell.add(light);
      }
    }
    for (const dx of [-0.25, 0.25]) {
      // Simple touche chaude : l'essentiel de la lumière vient de l'environnement (dalles du
      // plafond) et du « soleil » qui porte les ombres (scene.mjs, ambiance « lab »).
      const lamp = lampAnchor(0xfff7ed, 1.5, Math.max(width, depth) * 1.5, 1); // repère : la lumière vient de lightRig.mjs
      lamp.position.set(cx + dx * width, ROOM_HEIGHT - 0.4, cz);
      shell.add(lamp);
    }

    // Tableau blanc (mur du fond, côté -z) : titre et consigne du scénario
    poster = textPanel(3.2, 1.6, () => {}, { pixels: 1024 });
    poster.userData.keep = true; // redessiné à chaque étape : pas fusionné
    poster.position.set(cx, 1.75, bounds.minZ + 0.02);
    shell.add(poster);
    paintPoster();
    const board = whiteboardFrame(3.2, 1.6);
    board.position.set(cx, 1.75, bounds.minZ + 0.02);
    shell.add(board);
    const clock = wallClock();
    clock.position.set(cx + 2.3, 2.6, bounds.minZ + 0.005);
    shell.add(clock);

    buildPlanTable(scenario);
    buildShelf();
    // Des milliers de pièces fixes deviennent une centaine de maillages (un par matériau).
    mergedMeshes = mergeStatic(shell);
    freezeMatrices(shell); // décor immobile : matrices calculées une fois (staticMatrices.mjs)
    refreshContents(devices);
    placeAnnex(); // l'aile des équipements suit le passage (le labo peut avoir changé de taille)
    for (const fn of buildListeners) fn();
    render.precompile?.(room); // toute la salle, y compris ce qui est derrière Steve (pipelines.mjs)
  }

  /**
   * Le réseau affiché est modifié (scenario:changed, patron Observer à grain fin) : la coque de la
   * salle et l'étagère restent ; seuls les meubles, les accessoires et les chemins de câbles qui ont
   * changé sont refaits, et la table à dessin relit le réseau. Une salle d'autres dimensions : build().
   */
  function update(scenario) {
    const next = layoutOf(scenario);
    if (JSON.stringify(next.room) !== roomKey) { build(scenario); return; }
    layout = next;
    const devices = (scenario && scenario.devices) || [];
    placeDevices(devices);
    refreshBoard(scenario);
    refreshContents(devices);
  }

  /** Ce dont dépend le modèle d'une baie : les emplacements occupés (et s'ils portent une tablette). */
  function rackOccupancy(item, devices) {
    return contentsOf(layout, item.id).map((entry) => {
      const def = occupantOf(entry, devices); // un équipement, ou un accessoire passif
      return [entry.slot, entry.slot + (def ? unitsOf(def) : 1) - 1, !!(def && needsTray(def))];
    });
  }

  /** Meubles, accessoires et chemins de câbles : chacun n'est refait que si ce qui le décrit a changé. */
  function refreshContents(devices) {
    const furnitureNow = JSON.stringify(layout.furniture.map((item) => [item, FURNITURE[item.kind].kind === 'rack' ? rackOccupancy(item, devices) : null]));
    if (furnitureNow !== furnitureKey) { furnitureKey = furnitureNow; buildFurniture(devices); }
    const fixturesNow = JSON.stringify((layout.fixtures || []).map((fixture) => [fixture, mountPose(layout, fixture)]));
    if (fixturesNow !== fixturesKey) { fixturesKey = fixturesNow; clear(fixtures); placeFixtures(); }
    // Chemins de câbles : là où passent les câbles (tracés en mode « tray » par le rendu).
    const lines = render.cableTrays ? render.cableTrays() : [];
    const traysNow = JSON.stringify(lines);
    if (traysNow !== traysKey) {
      traysKey = traysNow;
      for (const mesh of traysMerged) mesh.geometry.dispose();
      clear(trays);
      if (lines.length) trays.add(cableTrays(lines, (x, z) => [x * LAB_SCALE, z * LAB_SCALE], TRAY_HEIGHT, ROOM_HEIGHT));
      traysMerged = mergeStatic(trays);
      freezeMatrices(trays);
    }
    obstacles = [...shellObstacles, ...furnitureObstacles];
    // Meubles, accessoires et volumes de visée : immobiles jusqu'à la prochaine modification (staticMatrices.mjs).
    freezeMatrices(fixtures);
    freezeMatrices(furnitureHits);
  }

  /** Meubles du plan : baies (une plaque d'obturation sur chaque U libre), postes de travail, tables. */
  function buildFurniture(devices) {
    for (const mesh of furnitureMerged) mesh.geometry.dispose();
    clear(furniture);
    for (const hit of [...furnitureHits.children]) if (hit.userData.kind === 'furniture') furnitureHits.remove(hit);
    furnitureObstacles = [];
    for (const item of layout.furniture) {
      const group = furnitureModel(item, devices);
      group.position.set(item.x, 0, item.z);
      group.rotation.y = (item.rot * Math.PI) / 180;
      castShadows(group);
      addContactShadow(group, { opacity: 0.5, spread: 1.2 });
      group.userData.layoutId = item.id;
      furniture.add(group);
      const box = footprint(item);
      furnitureObstacles.push(box);
      // Volume invisible que le viseur touche (pour viser une baie, un emplacement, un bureau).
      const spec = FURNITURE[item.kind];
      const height = spec.kind === 'rack' ? spec.height : DESK_TOP + 0.05;
      const hit = new THREE.Mesh(mat('geo:hitBox', () => new THREE.BoxGeometry(1, 1, 1)), mat('mat:hit', () => new THREE.MeshBasicMaterial({ visible: false })));
      hit.scale.set(box.maxX - box.minX, height, box.maxZ - box.minZ);
      hit.position.set((box.minX + box.maxX) / 2, height / 2, (box.minZ + box.maxZ) / 2);
      hit.userData = { kind: 'furniture', id: item.id, furniture: item.kind };
      furnitureHits.add(hit);
    }
    furnitureMerged = mergeStatic(furniture);
    freezeMatrices(furniture);
  }

  /**
   * Étagère-catalogue contre le mur de droite : un exemplaire de chaque modèle, et en haut un
   * rouleau de chaque type de câble. Chaque modèle est aussi grand que la place le permet, sans
   * dépasser sa taille dans la simulation (LAB_SCALE) : les PC, seuls à deux sur leur planche,
   * y ont leur taille réelle ; les switchs, cinq sur la leur, sont un peu réduits.
   */
  function buildShelf() {
    const x = bounds.maxX - 0.35;
    const columns = Math.max(...CATALOG_TYPES.map((type) => modelsOfType(type).length));
    const length = Math.max(2.4, columns * 0.75 + 0.3);
    // Contre le mur de droite, côté fond de la salle (les meubles se prennent dans la salle du mobilier de l'aile).
    const cz = bounds.minZ + 0.6 + length / 2;
    const depth = 0.5;
    const boardMat = mat('mat:shelf', () => standard(0x64748b, { metalness: 0.4, roughness: 0.5 }));
    const frame = new THREE.Group();
    frame.position.set(x, 0, cz);
    frame.rotation.y = -Math.PI / 2; // la façade regarde vers -x (l'intérieur de la salle)
    shelf.add(frame);
    const shortName = (name) => name.replace(/^(Commutateur( administrable)?|Routeur|Pare-feu|Serveur|Poste( de travail| ancien)?) /, '');
    const board = (y) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(length, 0.03, depth), boardMat);
      mesh.position.set(0, y, 0);
      frame.add(mesh);
    };
    const label = (text, at, y, size = 0.22) => {
      if (!render.makeLabel) return;
      const tag = render.makeLabel([text], { size, background: 'rgba(15, 23, 42, 0.9)' });
      if (tag) { tag.position.set(at, y, 0.15); frame.add(tag); }
    };
    let y = 0.25;
    // Hauteur de chaque planche : les postes de travail (écran) sont les plus hauts.
    const ROW_HEIGHT = { host: 0.56, server: 0.32, switch: 0.3, router: 0.3, firewall: 0.3 };
    for (const type of CATALOG_TYPES) {
      board(y);
      const models = modelsOfType(type);
      const slot = length / models.length;
      const room = ROW_HEIGHT[type] - 0.12; // place sous l'étiquette
      models.forEach((model, column) => {
        const item = render.createDeviceModel({ type, model: model.id });
        const size = new THREE.Box3().setFromObject(item).getSize(new THREE.Vector3());
        const scale = Math.min(LAB_SCALE, (slot * 0.86) / size.x, room / size.y, (depth * 0.95) / size.z);
        const holder = new THREE.Group();
        holder.add(item);
        holder.scale.setScalar(scale);
        holder.position.set(-length / 2 + slot * (column + 0.5), y + 0.015, 0.02);
        holder.userData = { kind: 'catalog', type, model: model.id };
        frame.add(holder);
        label(shortName(model.name), holder.position.x, y + 0.015 + size.y * scale + 0.07);
      });
      y += ROW_HEIGHT[type];
    }
    // Planche des câbles : un rouleau de chaque type, de la couleur de sa gaine.
    board(y);
    const cableIds = Object.keys(CABLES);
    const cableSlot = length / cableIds.length;
    cableIds.forEach((id, column) => {
      const coil = cableCoil(cableColor(id), id === 'fibre');
      coil.position.set(-length / 2 + cableSlot * (column + 0.5), y + 0.015, 0.05);
      coil.userData = { kind: 'cable', cable: id };
      frame.add(coil);
      label(CABLES[id].name.replace('Fibre multimode ', 'Fibre '), coil.position.x, y + 0.34);
    });
    y += 0.42;
    const top = Math.max(2.4, y + 0.05);
    for (const side of [-1, 1]) {
      const upright = new THREE.Mesh(new THREE.BoxGeometry(0.04, top, depth), boardMat);
      upright.position.set(side * (length / 2), top / 2, 0);
      frame.add(upright);
    }
    const head = textPanel(length, 0.28, (g, w, h) => {
      g.fillStyle = '#1e293b'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#fbbf24'; g.font = `bold ${Math.round(h * 0.5)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('ÉQUIPEMENTS', w / 2, h / 2);
    });
    head.position.set(0, top + 0.16, 0.02);
    frame.add(head);
    castShadows(frame);
    shellObstacles.push({ minX: x - 0.3, maxX: bounds.maxX, minZ: cz - length / 2, maxZ: cz + length / 2 });
  }

  /** Modèle 3D d'un meuble du plan (baie avec ses plaques d'obturation, bureau, table). */
  function furnitureModel(item, devices) {
    const spec = FURNITURE[item.kind];
    if (spec.kind === 'rack') {
      const occupied = rackOccupancy(item, devices);
      const number = layout.furniture.filter((f) => FURNITURE[f.kind].kind === 'rack').indexOf(item) + 1;
      return rackCabinet({ ...spec, unit: RACK_UNIT, occupied, name: number > 0 ? `BAIE ${number}` : 'BAIE' }).group;
    }
    if (spec.kind === 'desk') {
      // Le plateau est au fond de l'empreinte, le fauteuil devant (vers +z).
      const desk = workstationDesk({ top: DESK_TOP });
      const group = new THREE.Group();
      desk.group.position.z = -spec.size[1] / 2 + 0.375;
      group.add(desk.group);
      return group;
    }
    return labTable({ width: spec.size[0], depth: spec.size[1], top: DESK_TOP }).group;
  }

  /** Les accessoires passifs du plan, à leur place dans leur baie (repère de la salle). */
  function placeFixtures() {
    for (const fixture of layout.fixtures || []) {
      const pose = mountPose(layout, fixture);
      if (!pose) continue;
      let model;
      try { model = buildLookModel({ look: fixture.look }); } catch { continue; }
      model.scale.setScalar(LAB_SCALE);
      model.position.set(...pose.point);
      model.rotation.y = (pose.rot * Math.PI) / 180;
      model.userData.kind = 'fixture'; // visé : F le reprend (labBuild.mjs)
      model.userData.id = fixture.id;
      fixtures.add(model);
    }
  }

  /** Chaque équipement à sa place sur son meuble (repère de la topologie : salle → `world`). */
  function placeDevices(devices) {
    if (!render.setPlacement) return;
    const byId = new Map(devices.map((def) => [def.id, def]));
    render.setPlacement((def) => {
      const pose = mountPose(layout, byId.get(def.id) || def);
      if (!pose) return null;
      return {
        position: [pose.point[0] / LAB_SCALE, (pose.point[1] - BENCH_HEIGHT) / LAB_SCALE, pose.point[2] / LAB_SCALE],
        rotation: (pose.rot * Math.PI) / 180,
      };
    });
  }

  function paintPoster() {
    if (!poster) return;
    const canvas = poster.userData.canvas;
    const g = canvas.getContext('2d');
    const { width: w, height: h } = canvas;
    g.fillStyle = '#f8fafc'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#94a3b8'; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, h - 14);
    g.fillStyle = '#0f172a'; g.textBaseline = 'top';
    g.font = 'bold 54px system-ui, sans-serif';
    let y = 40;
    for (const line of wrap(g, posterLines.title, w - 80).slice(0, 2)) { g.fillText(line, 40, y); y += 64; }
    g.fillStyle = '#1d4ed8';
    g.font = '34px system-ui, sans-serif';
    y += 10;
    for (const line of wrap(g, posterLines.body, w - 80).slice(0, 7)) { g.fillText(line, 40, y); y += 44; }
    poster.material.map.needsUpdate = true;
  }

  // --------------------------------------------------------------- caméra et déplacement
  /**
   * Où Steve peut marcher : le labo, le couloir et les salles de l'aile des équipements (une fois chargée) et les seuils.
   * On ramène le point au rectangle le plus proche (un point déjà dedans ne bouge pas).
   */
  function walkAreas() {
    const inset = (r) => ({ minX: r.minX + BODY_RADIUS, maxX: r.maxX - BODY_RADIUS, minZ: r.minZ + BODY_RADIUS, maxZ: r.maxZ - BODY_RADIUS });
    const areas = [inset(bounds)];
    if (annexArea) {
      areas.push(...annexArea.areas);
      const half = DOOR_OPENING.width / 2 - BODY_RADIUS; // largeur du passage
      areas.push({ minX: annexDoor.x - half, maxX: annexDoor.x + half, minZ: bounds.minZ - 0.5, maxZ: bounds.minZ + 0.5 });
    }
    return areas;
  }

  function collide(next) {
    let best = null;
    for (const area of walkAreas()) {
      const x = Math.min(area.maxX, Math.max(area.minX, next.x));
      const z = Math.min(area.maxZ, Math.max(area.minZ, next.z));
      const distance = Math.hypot(x - next.x, z - next.z);
      if (!best || distance < best.distance) best = { x, z, distance };
    }
    next.x = best.x;
    next.z = best.z;
    for (const o of annexArea ? [...obstacles, ...annexArea.obstacles] : obstacles) {
      if (o.r) {
        const dx = next.x - o.x; const dz = next.z - o.z; const d = Math.hypot(dx, dz); const min = o.r + BODY_RADIUS;
        if (d < min && d > 1e-6) { next.x = o.x + (dx / d) * min; next.z = o.z + (dz / d) * min; }
        continue;
      }
      const minX = o.minX - BODY_RADIUS; const maxX = o.maxX + BODY_RADIUS; const minZ = o.minZ - BODY_RADIUS; const maxZ = o.maxZ + BODY_RADIUS;
      if (next.x > minX && next.x < maxX && next.z > minZ && next.z < maxZ) {
        // On sort par le côté le plus proche : on glisse le long du meuble.
        const pushes = [[next.x - minX, 'x', minX], [maxX - next.x, 'x', maxX], [next.z - minZ, 'z', minZ], [maxZ - next.z, 'z', maxZ]];
        pushes.sort((a, b) => a[0] - b[0]);
        next[pushes[0][1]] = pushes[0][2];
      }
    }
    return next;
  }

  function applyCamera() {
    // Pendant un geste, Steve fait un pas, se penche ou s'accroupit (labHands.mjs, posture) : ses
    // yeux suivent, sans changer sa place dans la salle (il se redresse ensuite).
    // Il tourne aussi la tête vers ce qu'il fait (la vis qu'il serre) : `yaw`.
    const { offset, pitch, yaw } = hands.posture;
    camera.position.copy(position).add(offset);
    camera.rotation.set(Math.max(-1.45, Math.min(1.45, look.pitch + pitch)), look.yaw + yaw, 0, 'YXZ');
  }

  const baseFov = camera.fov;
  function step(dt) {
    hands.setEnabled(active && !inputPaused && mode === 'walk' && !render.isPresenting() && !vr.on);
    hands.setVR(active && vr.on); // en VR, les mains suivent le casque (src/scripts/xr/vrHands.mjs)
    const fov = active && mode === 'walk' && !render.isPresenting() ? WALK_FOV : baseFov;
    if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    const moving = keys.size > 0 || move.x !== 0 || move.y !== 0;
    // Le panneau CCTV masque les mains et suspend navigation/visibilité, sans doubler leur mise à jour.
    if (inputPaused) { hands.update(dt, { moving: false }); return; }
    if (active) updateRooms(dt);
    boardClock += dt;
    if (active && boardClock > 80) {
      boardClock = 0;
      const moving = traffic.packets().length > 0 && sim.state === 'playing';
      if (pingWatch && board && (traffic.repliedTo(pingWatch.from) || sim.state === 'finished')) {
        const name = (id) => (board.plan.devices.find((d) => d.id === id) || { name: id }).name;
        board = { ...board, message: traffic.repliedTo(pingWatch.from) ? `✓ Ping réussi : ${name(pingWatch.to)} a répondu.` : `✗ Pas de réponse de ${name(pingWatch.to)}.` };
        pingWatch = null;
        paintBoard();
      }
      if (moving || boardMoving) paintBoard();
      boardMoving = moving;
    }
    if (!active || mode !== 'walk' || render.isPresenting()) { hands.update(dt, { moving }); return; }
    const seconds = dt / 1000;
    let forward = move.y; let strafe = move.x;
    if (keys.has('KeyW') || keys.has('KeyZ') || keys.has('ArrowUp')) forward += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) forward -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) strafe += 1;
    if (keys.has('KeyA') || keys.has('KeyQ') || keys.has('ArrowLeft')) strafe -= 1;
    const length = Math.hypot(forward, strafe);
    if (length > 0) {
      const speed = WALK_SPEED * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? RUN_FACTOR : 1) * seconds / Math.max(1, length);
      const sin = Math.sin(look.yaw); const cos = Math.cos(look.yaw);
      const next = position.clone();
      next.x += (-sin * forward + cos * strafe) * speed;
      next.z += (-cos * forward - sin * strafe) * speed;
      position.copy(collide(next));
    }
    applyCamera();
    hands.update(dt, { moving }); // après la caméra : les bras suivent le corps sans retard
    targetClock += dt;
    if (targetClock > 90) { targetClock = 0; updateTarget(); }
  }

  // --------------------------------------------------------------- prises, sol, aperçu

  /** Point (salle) d'une prise d'un équipement, ou null. */
  function portPoint(deviceId, port) {
    const object = render.deviceObject && render.deviceObject(deviceId);
    const local = object && object.userData.ports && object.userData.ports[port];
    if (!local) return null;
    return room.worldToLocal(object.localToWorld(local.clone()));
  }
  /**
   * Prise d'un équipement dans le repère du monde : `point` (là où la fiche s'enfonce) et `out`
   * (direction de sortie : la façade, ou l'arrière pour un poste), ou null. Pour le geste de branchement.
   */
  function portFrame(deviceId, port) {
    const object = render.deviceObject && render.deviceObject(deviceId);
    const local = object && object.userData.ports && object.userData.ports[port];
    if (!local) return null;
    object.updateMatrixWorld(true);
    const layout = object.userData.layout;
    const spec = layout && layout.ports.find((p) => p.name === port);
    const point = object.localToWorld(local.clone());
    const out = new THREE.Vector3(0, 0, spec && spec.face === 'back' ? -1 : 1).transformDirection(object.matrixWorld);
    return { point, out };
  }
  /** Prise la plus proche d'un point de l'équipement (à moins de 9 cm), ou null. */
  function portAt(deviceId, point) {
    const object = render.deviceObject && render.deviceObject(deviceId);
    if (!object || !object.userData.ports) return null;
    const at = new THREE.Vector3(...point);
    let best = null;
    let bestDistance = 0.09;
    for (const name of Object.keys(object.userData.ports)) {
      const d = portPoint(deviceId, name).distanceTo(at);
      if (d < bestDistance) { best = name; bestDistance = d; }
    }
    return best;
  }

  /**
   * Point du sol où Steve regarde, à une distance raisonnable devant lui (1,2 à 3 m) : là où
   * l'on pose un meuble. Retourne [x, z] (salle).
   */
  function floorAhead() {
    const origin = vr.on ? headInRoom() : position.clone();
    const direction = new THREE.Vector3();
    camera.getWorldDirection(direction);
    let distance = 2.2;
    if (direction.y < -0.05) distance = Math.min(3, Math.max(1.2, origin.y / -direction.y * Math.hypot(direction.x, direction.z)));
    const flat = new THREE.Vector3(direction.x, 0, direction.z).normalize();
    return [origin.x + flat.x * distance, origin.z + flat.z * distance];
  }

  // Silhouette d'un meuble : cachée par ce qui est devant elle. Silhouette d'un équipement : toujours
  // visible (sa façade est derrière la plaque d'obturation de l'emplacement visé).
  const ghostMaterials = {
    ok: new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.38, depthWrite: false, toneMapped: false }),
    bad: new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.38, depthWrite: false, toneMapped: false }),
    okOnTop: new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.55, depthWrite: false, depthTest: false, toneMapped: false }),
    badOnTop: new THREE.MeshBasicMaterial({ color: 0xf87171, transparent: true, opacity: 0.55, depthWrite: false, depthTest: false, toneMapped: false }),
  };
  let ghostKey = null;
  /**
   * Silhouette de ce que l'on va poser, verte si c'est possible, rouge sinon :
   *   { type: 'furniture', kind, x, z, rot, ok } — un meuble au sol ;
   *   { type: 'device', def, point: [x, y, z], rot, ok } — un équipement à son emplacement ;
   *   null — rien.
   */
  function preview(spec) {
    if (!spec) { ghost.visible = false; return; }
    const key = spec.type === 'furniture' ? `f:${spec.kind}` : `d:${spec.def.model || spec.def.type}`;
    if (key !== ghostKey) {
      clear(ghost);
      const model = spec.type === 'furniture'
        ? furnitureModel({ id: 'apercu', kind: spec.kind, x: 0, z: 0, rot: 0 }, [])
        : render.createDeviceModel({ ...spec.def, id: 'apercu' });
      if (spec.type === 'device') model.scale.setScalar(LAB_SCALE);
      model.traverse((child) => { if (child.isMesh || child.isSprite) child.raycast = () => {}; });
      ghost.add(model);
      ghostKey = key;
    }
    // Équipement en baie : visible à travers la plaque d'obturation. Sur un bureau ou une table (onTop: false), caché
    // par ce qui est devant, y compris l'objet tenu.
    const onTop = spec.type === 'device' && spec.onTop !== false;
    const tint = spec.ok ? (onTop ? ghostMaterials.okOnTop : ghostMaterials.ok) : (onTop ? ghostMaterials.badOnTop : ghostMaterials.bad);
    ghost.renderOrder = onTop ? 20 : 0;
    ghost.traverse((child) => { child.renderOrder = ghost.renderOrder; });
    ghost.traverse((child) => { if (child.isMesh && !child.isInstancedMesh) child.material = tint; else if (child.isInstancedMesh || child.isSprite) child.visible = false; });
    if (spec.type === 'furniture') ghost.position.set(spec.x, 0.002, spec.z);
    else ghost.position.set(spec.point[0], spec.point[1] + 0.003, spec.point[2]);
    ghost.rotation.set(0, ((spec.rot || 0) * Math.PI) / 180, 0);
    ghost.visible = true;
    if (ghost.parent !== room) room.add(ghost);
  }

  // --------------------------------------------------------------- ce que Steve porte

  /**
   * Équipement dans les mains (son modèle complet, à sa taille dans la salle), ou null.
   * `from` : l'objet 3D d'où il vient (maquette de l'étagère, équipement installé) — il glisse de
   * là jusqu'aux mains.
   */
  function holdDevice(def, from = null) {
    if (!def) { hands.setHeld(null); return; }
    const model = render.createDeviceModel({ ...def, id: 'en-main', looseScrews: true }); // ses vis se serrent au montage
    model.scale.setScalar(LAB_SCALE);
    model.traverse((child) => { child.raycast = () => {}; });
    let start = null;
    if (from) {
      from.updateMatrixWorld(true);
      start = from.matrixWorld.clone();
    }
    hands.setHeld(model, { from: start });
  }

  /**
   * Pose ce que Steve porte : les mains l'amènent jusqu'à sa silhouette (aperçu) par un geste en
   * plusieurs étapes (approche, alignement, descente, relâchement : gestures.mjs). `rack` : il
   * s'installe dans une baie, donc arrive PAR L'AVANT et glisse le long des rails jusqu'aux
   * montants, où Steve le visse (sinon il se pose par le dessus). Retourne une promesse résolue à l'arrivée.
   */
  /**
   * Retire les plaques d'obturation des U `slot` … `slot + units - 1` de la baie `furnitureId`, le temps
   * d'y glisser un équipement (la salle reconstruite après l'installation n'en met plus là).
   */
  function openRackSlot(furnitureId, slot, units = 1) {
    const group = furniture.children.find((child) => child.userData.layoutId === furnitureId);
    const plates = group && group.userData.blankPlates;
    if (!plates) return;
    const none = new THREE.Matrix4().makeScale(0, 0, 0);
    plates.userData.slots.forEach((u, i) => { if (u >= slot && u < slot + units) plates.setMatrixAt(i, none); });
    plates.instanceMatrix.needsUpdate = true;
  }

  function dropHeld({ rack = false, furniture: furnitureId = null, slot = null, units = 1, direct = false } = {}) {
    const object = hands.heldObject;
    const model = ghost.visible && ghost.children[0];
    if (!object || !model) return Promise.resolve();
    model.updateMatrixWorld(true);
    const place = model.matrixWorld.clone();
    let approach = null;
    if (rack) {
      // Façade de l'équipement vers +z (deviceLayout.mjs) : on l'aligne devant l'emplacement, à une
      // profondeur d'équipement, puis il glisse vers l'arrière jusqu'aux montants.
      const front = new THREE.Vector3(0, 0, 1).applyQuaternion(model.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
      const depth = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).dot(new THREE.Vector3(Math.abs(front.x), 0, Math.abs(front.z)));
      // Steve se place devant ce point d'approche (labHands.mjs, posture), puis pousse l'équipement.
      approach = front.multiplyScalar(depth + 0.06).toArray();
    }
    ghost.visible = false; // la silhouette s'efface : on voit l'objet et les mains arriver à sa place
    if (rack && furnitureId && slot) openRackSlot(furnitureId, slot, units); // on retire la plaque d'obturation
    // VR, manipulation directe (src/scripts/xr/directHands.mjs) : l'utilisateur l'a poussé lui-même jusqu'à la butée ;
    // il se cale, puis il serre les vis en tournant le poignet.
    if (direct) return hands.dropTo(place, { screw: rack, direct: true });
    return hands.dropTo(place, { approach, screw: rack }); // en baie : butée, puis les quatre vis
  }
  /**
   * Câble en main (type `cableId`, ou null), branché par un bout ou non. `from` : ce premier bout,
   * { device, port, point } (sa fiche reste dans la prise) ou un point de la salle [x, y, z].
   */
  function holdCable(cableId, from = null) {
    if (!cableId) { hands.setCable(null); return; }
    const plug = cablePlug(cableColor(cableId), isFibre(cableId));
    plug.scale.setScalar(LAB_SCALE); // comme les fiches des câbles installés
    const frame = from && from.device ? portFrame(from.device, from.port) : null;
    const point = Array.isArray(from) ? from : from && from.point;
    const start = frame ? frame.point : point ? room.localToWorld(new THREE.Vector3(...point)) : null;
    hands.setCable(cableColor(cableId), plug, start, frame ? frame.out : null);
  }
  /** Masque un équipement pendant qu'on le porte (il revient à la reconstruction suivante). */
  function hideDevice(id, hidden = true) {
    const object = (render.deviceObject && render.deviceObject(id)) || fixtures.children.find((child) => child.userData.id === id);
    if (object) object.visible = !hidden;
  }

  /**
   * Ce que le viseur (centre de l'écran) montre. Chaque cible porte `flat` : sa distance à Steve à
   * l'horizontale (m), pour savoir si elle est à portée de main (labBuild.mjs).
   */
  function aimAt(origin, direction) {
    const target = aimRaw(origin, direction);
    if (target && typeof target.distance === 'number') {
      const hit = lastHits.find((h) => h.distance === target.distance);
      if (hit) target.flat = Math.hypot(hit.point.x - origin.x, hit.point.z - origin.z);
    }
    return target;
  }
  let lastHits = [];
  function aimRaw(origin, direction) {
    raycaster.set(origin, direction);
    raycaster.far = PACKET_REACH;
    const roots = inAnnex ? (vr.on ? annex.vrRoots : annex.pickables) : (vr.on ? [...render.pickables(), shelf, furnitureHits, room] : [...render.pickables(), shelf, furnitureHits, fixtures, ...(render.surveillance ? [render.surveillance.station.root] : [])]);
    const hits = raycaster.intersectObjects(roots, true);
    lastHits = hits;
    raycaster.far = REACH;
    if (inAnnex) return annex.aim(hits, { reach: REACH, toRoom: (point) => room.worldToLocal(point.clone()) });
    // Le volume d'un meuble enveloppe ce qu'il porte : un équipement installé sur CE meuble, que le
    // rayon touche derrière la face du volume, passe avant lui (on vise l'équipement, ses prises).
    const firstFurniture = hits.find((hit) => hit.object.userData && hit.object.userData.kind === 'furniture');
    if (firstFurniture) {
      const deviceOf = (hit) => { for (let o = hit.object; o; o = o.parent) if (o.userData && (o.userData.kind === 'device' || o.userData.kind === 'fixture')) return o.userData.id; return null; };
      const onIt = (id) => (layout.mounts[id] || (layout.fixtures || []).find((f) => f.id === id) || {}).on === firstFurniture.object.userData.id;
      const device = hits.find((hit) => {
        const id = hit.distance <= REACH && deviceOf(hit);
        return id && onIt(id);
      });
      if (device && device.distance > firstFurniture.distance) { hits.splice(hits.indexOf(device), 1); hits.unshift(device); }
    }
    for (const hit of hits) {
      for (let object = hit.object; object; object = object.parent) {
        const data = object.userData;
        if (data && data.kind === 'packet') return { kind: 'packet', packet: data.packet, distance: hit.distance };
        if (hit.distance > REACH) continue; // équipements, étagère, sol : à portée de main seulement
        const point = room.worldToLocal(hit.point.clone()).toArray();
        if (data && data.kind === 'surveillance') return { kind: 'surveillance', distance: hit.distance, point };
        if (data && data.kind === 'device') return { kind: 'device', id: data.id, distance: hit.distance, point, port: portAt(data.id, point), object };
        if (data && data.kind === 'fixture') return { kind: 'fixture', id: data.id, distance: hit.distance, point, object };
        if (data && data.kind === 'furniture') return { kind: 'furniture', id: data.id, furniture: data.furniture, distance: hit.distance, point };
        if (data && data.kind === 'catalog') return { kind: 'catalog', type: data.type, model: data.model, distance: hit.distance, object };
        if (data && data.kind === 'cable') return { kind: 'cable', cable: data.cable, distance: hit.distance };
        if (data && data.kind === 'planBoard') return { kind: 'planBoard', uv: hit.uv && [hit.uv.x, hit.uv.y], distance: hit.distance };
        if (data && data.kind === 'annexDoor') return { kind: 'annexDoor', distance: hit.distance };
        if (data && data.kind === 'floor' && vr.on) return { kind: 'floor', point: room.worldToLocal(hit.point.clone()), distance: hit.distance };
      }
    }
    return null;
  }

  function updateTarget() {
    const direction = new THREE.Vector3();
    camera.getWorldDirection(direction);
    const hit = aimAt(camera.getWorldPosition(new THREE.Vector3()), direction);
    const same = (a, b) => (a && b ? a.kind === b.kind && a.id === b.id && a.model === b.model && a.packet === b.packet && a.port === b.port && a.furniture === b.furniture
      && (!a.point || !b.point || Math.abs(a.point[1] - b.point[1]) < 0.02) : a === b);
    if (!same(hit, target)) {
      target = hit;
      for (const fn of listeners.target) fn(target);
    } else if (hit && target) {
      // Même objet visé : sa distance change quand Steve s'approche (portée de la main).
      target.distance = hit.distance;
      target.flat = hit.flat;
      if (hit.uv) target.uv = hit.uv;
    }
  }

  // --------------------------------------------------------------- aile des équipements
  // Le labo et l'aile partagent un seul repère : le couloir part du passage au fond du labo (annex.setPose) et dessert dix
  // salles, une par type de matériel. Steve passe de l'une à l'autre en marchant par les seuils. Seul ce qui peut se voir
  // est dessiné : dans une salle, ni le labo ni les autres salles.
  let annexLoading = null;

  /** Charge l'aile (une fois) : en arrière-plan peu après l'entrée dans le labo, ou au premier passage. */
  async function ensureAnnex({ remote = false } = {}) {
    if (annex) { if (!remote) annex.prebuild(); return annex; }
    annexLoading = annexLoading || import('./equipment/annex.mjs');
    const { createAnnex } = await annexLoading;
    if (!annex) {
      annex = createAnnex({
        scene,
        hands,
        shadowRoots: render.shadowRoots,
        notify: (code, detail) => { for (const fn of listeners.notice) fn(code, detail); },
        // Salle du mobilier : les mêmes meubles que ceux du labo (une baie neuve, sans équipement).
        furnitureModel: (kind) => furnitureModel({ id: 'apercu', kind, x: 0, z: 0, rot: 0 }, []),
        onRoomBuilt: (id, made) => {
          render.surveillance?.installRoom(id, made);
          // Salle construite en arrière-plan, encore cachée : ses programmes de dessin et ses tampons sont préparés
          // tout de suite, Steve y entre ensuite sans que l'image se fige (pipelines.mjs).
          render.precompile?.(made.group);
        },
        onRoomDisposed: (id) => render.surveillance?.unbindRoom(id),
        invalidateShadows: () => render.invalidateShadows && render.invalidateShadows(),
      });
      placeAnnex();
      render.precompile?.(annex.corridorGroup);
      render.surveillance?.attachAnnex(annex);
      if (!remote) annex.prebuild();
    }
    return annex;
  }

  /** Pose l'aile derrière le passage du labo et relève ses limites dans le repère commun. */
  function placeAnnex() {
    if (!annex) return;
    annex.setPose(annexDoor);
    annexArea = annex.worldRects(BODY_RADIUS);
    annexVersion = annex.version;
  }

  /** À chaque image : détecte où se trouve Steve (labo, couloir, salle), n'affiche que ce qu'il peut voir. */
  function updateRooms() {
    if (!annex) { room.visible = true; world.visible = true; return; }
    const head = vr.on ? headInRoom() : position;
    const state = annex.update(head);
    if (annex.version !== annexVersion) placeAnnex(); // une salle vient d'être construite : ses obstacles comptent
    const inside = state.place !== 'lab';
    if (inside !== inAnnex) switchRoom(inside);
    else if (state.changed) for (const fn of listeners.room) fn(inside, state.room);
    room.visible = state.labVisible;
    world.visible = state.labVisible; // la maquette de la topologie est dans le labo
  }

  /** Steve vient de franchir le passage du labo. */
  function switchRoom(inside) {
    inAnnex = inside;
    target = null;
    for (const fn of listeners.target) fn(null);
    if (!inside && annex) {
      const carried = annex.takeForLab(); // un modèle, un câble ou un meuble de la simulation redevient celui du labo
      if (carried) for (const fn of listeners.carry) fn(carried);
    }
    for (const fn of listeners.room) fn(inside, annex ? annex.currentRoom : null);
  }

  /** Place Steve à (x, z) regardant `yaw` (m, repère du labo), en marche comme en VR. */
  function standAt(x, z, yaw, pitch = -0.05) {
    position.copy(collide(new THREE.Vector3(x, EYE_HEIGHT, z)));
    look.yaw = yaw;
    look.pitch = pitch;
    if (vr.on) { vr.x = position.x; vr.z = position.z; vr.yaw = yaw; applyVR(); } else applyCamera();
    for (const fn of listeners.target) fn(null);
  }

  /** Passe le seuil en un geste (touche G, bouton, clic sur le passage) : Steve arrive dans le couloir. */
  async function enterEquipmentRoom() {
    if (!active || inAnnex) return;
    await ensureAnnex();
    if (active && !inAnnex) standAt(annexDoor.x, annexDoor.z - 1.2, 0);
  }

  /** Va directement dans une salle de l'aile (rooms.mjs : 'routers', 'furniture'…), juste après son seuil. */
  async function goToRoom(id) {
    if (!active) return;
    await ensureAnnex();
    if (!active) return;
    const spot = annex.doorstep(id, true);
    annexArea = annex.worldRects(BODY_RADIUS); // les salles pas encore construites sont déjà praticables
    standAt(spot.x, spot.z, spot.yaw);
  }

  /** Revient dans le labo, devant le passage. */
  function leaveEquipmentRoom() {
    if (!inAnnex) return;
    standAt(annexDoor.x, annexDoor.z + 1, Math.PI, -0.1);
  }

  /** Un geste dans l'aile : prendre, poser, remettre. Retourne true si le clic est consommé. */
  function annexGesture(hit) {
    if (!annex) return false;
    const held = annex.held;
    if (held && (held.reel || held.furniture)) { annex.putBack(); refreshTarget(); return true; } // retourne à sa place
    if (held) {
      if (hit && (hit.kind === 'rackBay' || hit.kind === 'annexFloor')) { annex.place(hit.spot, hit.room); refreshTarget(); }
      return true; // mains pleines : un clic ailleurs ne fait rien
    }
    if (hit && TAKEABLE.has(hit.kind)) { annex.take(hit); refreshTarget(); return true; }
    return false;
  }

  /** Prend ce qui est visé (s'il n'est pas déjà en main) et l'emporte dans le labo. */
  function carryToLab(hit) {
    if (!inAnnex || !annex) return false;
    if (!annex.held && !(hit && TAKEABLE.has(hit.kind) && annex.take(hit))) return false;
    leaveEquipmentRoom();
    return true;
  }

  function toggleEquipmentRoom() { return inAnnex ? leaveEquipmentRoom() : enterEquipmentRoom(); }

  /** Un clic au viseur : la porte de l'annexe ; le reste revient à l'interface. */
  function tap(hit) {
    if (inputPaused) return;
    if (inAnnex && annexGesture(hit)) return;
    if (hit && hit.kind === 'planBoard') { pressPlan(hit); return; }
    if (hit && hit.kind === 'annexDoor') { toggleEquipmentRoom(); return; }
    for (const fn of listeners.tap) fn(hit);
  }

  // --------------------------------------------------------------- entrer, sortir, survoler
  function placeWorld() {
    world.scale.setScalar(LAB_SCALE);
    world.position.set(0, BENCH_HEIGHT, 0);
    if (render.grid) render.grid.visible = false;
    if (render.setLabelScale) render.setLabelScale(0.55);
  }

  function setMode(next) {
    mode = next;
    if (mode === 'walk') {
      controls.enabled = false;
      render.manualCamera = true;
      applyCamera();
    } else {
      if (document.pointerLockElement) document.exitPointerLock();
      render.manualCamera = false;
      controls.enabled = true;
      const box = new THREE.Box3(new THREE.Vector3(bounds.minX, 0, bounds.minZ), new THREE.Vector3(bounds.maxX, 2, bounds.maxZ));
      // Dans l'aile : la salle où est Steve (ou le couloir) ; l'aile entière ne tiendrait pas lisiblement à l'écran.
      const there = inAnnex && annex ? (annex.currentRoom ? annex.rectOf(annex.currentRoom.id) : annex.corridorRect) : null;
      if (there) box.set(new THREE.Vector3(there.minX, 0, there.minZ), new THREE.Vector3(there.maxX, 2, there.maxZ));
      render.frameBox(box);
    }
    target = null;
    for (const fn of listeners.target) fn(null);
    for (const fn of listeners.mode) fn(mode);
  }
  /** Relit ce que montre le viseur (après une pose, un branchement). */
  function refreshTarget() { target = null; updateTarget(); }

  function enter() {
    if (active) return;
    active = true;
    setLabelsDepthTest(true); // les murs cachent les étiquettes de l'autre salle
    saved = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), target: controls.target.clone(), keepCamera: render.keepCamera };
    render.keepCamera = true; // un rechargement ne recadre pas la caméra du labo
    // Tailles réelles dans la salle (le mode classique grossit les objets) : avant de la construire.
    if (render.setViewScale) render.setViewScale(1);
    if (render.setAmbience) render.setAmbience('lab');
    // Dans la salle, les câbles montent dans les chemins de câbles (avant de construire la salle :
    // elle dessine les chemins là où passent les câbles).
    if (render.setCableRouting) render.setCableRouting({ mode: 'tray', height: TRAY_Y });
    build(sim.scenario);
    room.visible = true;
    placeWorld();
    setTimeout(() => { if (active) ensureAnnex(); }, 1200); // l'aile des équipements se charge en arrière-plan
    // Steve entre par la porte et regarde la salle.
    position.set((bounds.minX + bounds.maxX) / 2, EYE_HEIGHT, bounds.maxZ - 0.9);
    look.yaw = 0;
    look.pitch = -0.18;
    setMode('walk');
  }

  // --------------------------------------------------------------- VR (échelle réelle)
  /** Place l'aire de jeu de l'utilisateur dans la salle : un nouvel espace de référence WebXR décalé (xrOrigin.mjs). */
  function applyVR() {
    if (render.xrOrigin) render.xrOrigin.setPose(vr.x, vr.z, vr.yaw);
  }
  /** Reprend la pose de l'aire de jeu calculée par l'origine XR (après une téléportation ou un cran de rotation). */
  function syncVR() {
    if (!render.xrOrigin) return;
    const pose = render.xrOrigin.pose;
    vr.x = pose.x; vr.z = pose.z; vr.yaw = pose.yaw;
  }

  /** Entrée en VR : la salle à l'échelle 1, Steve à la porte. */
  function enterVR() {
    vr.enteredForVR = !active;
    if (!active) enter();
    if (document.pointerLockElement) document.exitPointerLock();
    vr.on = true;
    vr.x = position.x;
    vr.z = position.z;
    vr.yaw = look.yaw;
    if (render.setLabelScale) render.setLabelScale(0.7);
    applyVR();
  }

  function exitVR() {
    if (!vr.on) return;
    vr.on = false;
    // De retour à l'écran, Steve est là où était la tête du casque.
    const head = camera.getWorldPosition(new THREE.Vector3());
    position.copy(collide(new THREE.Vector3(head.x, EYE_HEIGHT, head.z)));
    const facing = camera.getWorldDirection(new THREE.Vector3());
    look.yaw = Math.atan2(-facing.x, -facing.z);
    if (vr.enteredForVR) exit();
    else { placeWorld(); setMode('walk'); }
  }

  /** Où se trouve la tête (casque) dans la salle : la position réelle s'ajoute à celle de Steve. */
  function headInRoom() {
    const head = camera.getWorldPosition(new THREE.Vector3());
    return room.worldToLocal(head);
  }

  function exit() {
    if (!active) return;
    if (vr.on) vr.on = false;
    if (annex) { annex.putBack(); annex.hide(); } // ce qu'on tenait retourne à sa place
    world.visible = true;
    if (inAnnex) { inAnnex = false; for (const fn of listeners.room) fn(false); }
    active = false;
    setLabelsDepthTest(false);
    if (document.pointerLockElement) document.exitPointerLock();
    room.visible = false;
    if (render.setAmbience) render.setAmbience('studio');
    if (render.setPlacement) render.setPlacement(null); // positions du scénario (schéma)
    if (render.setViewScale) render.setViewScale(render.classicScale || 1);
    if (render.setCableRouting) render.setCableRouting({ mode: 'floor' });
    world.scale.setScalar(1);
    world.position.set(0, 0, 0);
    if (render.grid) render.grid.visible = true;
    if (render.setLabelScale) render.setLabelScale(1);
    render.manualCamera = false;
    controls.enabled = true;
    // Mode classique : vue d'ensemble de toute la topologie (le scénario a pu changer dans le labo).
    if (saved) render.keepCamera = saved.keepCamera;
    if (render.frameTopology) render.frameTopology();
    else if (saved) {
      camera.position.copy(saved.position);
      camera.quaternion.copy(saved.quaternion);
      controls.target.copy(saved.target);
      controls.update();
    }
    target = null;
    keys.clear();
    for (const fn of listeners.target) fn(null);
    for (const fn of listeners.mode) fn(null);
  }

  // --------------------------------------------------------------- entrées
  const canvas = render.domElement;
  const typing = (event) => {
    const el = event.target;
    return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
  };
  window.addEventListener('keydown', (event) => {
    if (!active || inputPaused || typing(event)) return;
    keys.add(event.code);
    if (mode === 'walk' && /^(Arrow|Space)/.test(event.code)) event.preventDefault();
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  // F dans l'aile des équipements : prendre ce que l'on vise, ou poser ce que l'on tient (ailleurs, le remettre en place).
  window.addEventListener('keydown', (event) => {
    if (!active || inputPaused || !inAnnex || !annex || event.code !== 'KeyF' || typing(event) || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!annex.held) { annexGesture(target); return; }
    if (target && (target.kind === 'rackBay' || target.kind === 'annexFloor')) annexGesture(target);
    else { annex.putBack(); refreshTarget(); }
  });
  window.addEventListener('blur', () => keys.clear());

  // Souris : verrouillée, elle tourne la tête ; sur écran tactile, on glisse pour regarder.
  let drag = null;
  canvas.addEventListener('pointerdown', (event) => {
    if (!active || inputPaused || mode !== 'walk') return;
    if (event.pointerType === 'mouse') {
      event.stopImmediatePropagation(); // ni sélection au hasard, ni glisser-déposer de l'éditeur
      if (event.button !== 0) return;
      if (document.pointerLockElement === canvas) {
        // Clic au viseur : ce qui est au centre de l'écran.
        updateTarget();
        tap(target);
      } else if (canvas.requestPointerLock) {
        try { const request = canvas.requestPointerLock(); if (request && request.catch) request.catch(() => {}); } catch { /* refusé */ }
      }
      return;
    }
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0 };
    event.stopImmediatePropagation();
  }, true);
  canvas.addEventListener('pointermove', (event) => {
    if (!active || inputPaused || mode !== 'walk') return;
    if (document.pointerLockElement === canvas) {
      turn(event.movementX, event.movementY);
      event.stopImmediatePropagation();
    } else if (drag && drag.id === event.pointerId) {
      const dx = event.clientX - drag.x; const dy = event.clientY - drag.y;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      drag.x = event.clientX; drag.y = event.clientY;
      turn(dx * 1.6, dy * 1.6);
      event.stopImmediatePropagation();
    }
  }, true);
  canvas.addEventListener('pointerup', (event) => {
    if (drag && drag.id === event.pointerId) {
      const isTap = drag.moved < 8;
      drag = null;
      // Un appui bref sur un objet : comme un clic au viseur, mais à l'endroit touché.
      if (isTap) {
        const rect = canvas.getBoundingClientRect();
        const ndc = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
        const hit = aimAt(raycaster.ray.origin, raycaster.ray.direction);
        tap(hit);
      }
      event.stopImmediatePropagation();
    }
  }, true);

  function turn(dx, dy) {
    look.yaw -= dx * LOOK_SPEED;
    look.pitch = Math.max(-1.35, Math.min(1.35, look.pitch - dy * LOOK_SPEED));
  }

  render.onFrame(step);
  const rebuild = (refresh) => ({ scenario }) => {
    if (!active) return;
    const keep = { x: position.x, z: position.z };
    refresh(scenario);
    placeWorld();
    // Steve reste où il est (dans la salle éventuellement agrandie).
    position.set(keep.x, EYE_HEIGHT, keep.z);
    position.copy(collide(position));
    if (mode === 'overview' && !render.keepCamera) setMode('overview');
  };
  sim.on(Topics.SCENARIO_LOADED, rebuild(build));
  // Modification du réseau affiché : seulement la différence (meubles, accessoires, chemins de câbles).
  sim.on(Topics.SCENARIO_CHANGED, rebuild(update));

  return {
    enter,
    exit,
    get inputPaused() { return inputPaused; },
    /** Suspend les commandes sans changer la position, la visée, le mode, ni l'objet tenu. */
    suspendInput() {
      const previous = inputPaused;
      inputPaused = true; keys.clear(); move.x = 0; move.y = 0; drag = null;
      return () => { inputPaused = previous; keys.clear(); move.x = 0; move.y = 0; drag = null; };
    },
    get height() { return ROOM_HEIGHT; },
    get surveillanceExclusions() { return [ghost]; },
    onBuild(fn) { buildListeners.add(fn); return () => buildListeners.delete(fn); },
    ensureAnnexForRemoteView: () => ensureAnnex({ remote: true }),
    get active() { return active; },
    /** Plan de la salle affichée (labLayout.mjs). */
    get layout() { return layout; },
    /** Mains de Steve (labHands.mjs). */
    hands,
    portAt,
    portPoint,
    portFrame,
    floorAhead,
    preview,
    /** Pose exacte (Matrix4, monde) de la silhouette de l'équipement à poser, ou null : là où il ira. */
    ghostMatrix() {
      const model = ghost.visible && ghost.children[0];
      if (!model) return null;
      model.updateMatrixWorld(true);
      return model.matrixWorld.clone();
    },
    refreshTarget,
    holdDevice,
    dropHeld,
    holdCable,
    hideDevice,
    /** Steve pousse un meuble (les mains en avant). */
    pushFurniture: (on) => hands.setPushing(on),
    /** Point de la salle → repère monde (pour accrocher un câble à une prise). */
    roomToWorld: (point) => room.localToWorld(new THREE.Vector3(...point)),
    get mode() { return mode; },
    setMode,
    toggleMode() { setMode(mode === 'walk' ? 'overview' : 'walk'); },
    get target() { return target; },
    get bounds() { return { ...bounds }; },
    /** Position de Steve (m, coordonnées de la scène). */
    get position() { return position.clone(); },
    /** Place Steve en (x, z) (m) regardant vers `yaw` ou vers le point `[x, z]` donné. */
    teleport(x, z, face) {
      position.copy(collide(new THREE.Vector3(x, EYE_HEIGHT, z)));
      // face : [x, z] (le regard descend vers un plateau) ou [x, y, z] (le regard vise ce point).
      const fx = Array.isArray(face) ? face[0] : 0;
      const fz = Array.isArray(face) ? face[face.length === 3 ? 2 : 1] : 0;
      const fy = Array.isArray(face) && face.length === 3 ? face[1] : BENCH_HEIGHT + 0.15;
      if (Array.isArray(face)) look.yaw = Math.atan2(-(fx - position.x), -(fz - position.z));
      else if (typeof face === 'number') look.yaw = face;
      // Le regard descend vers le bureau ou la tablette de baie où se trouve l'objet.
      if (Array.isArray(face)) look.pitch = Math.atan2(fy - EYE_HEIGHT, Math.hypot(fx - position.x, fz - position.z));
      applyCamera();
      updateTarget();
    },
    /** Joystick tactile : x à droite, y en avant (-1 … 1). */
    setMove(x, y) { move.x = x; move.y = y; },
    setPoster(title, body) { posterLines = { title, body }; paintPoster(); },
    /** Point du sol devant Steve, en coordonnées du scénario (pour poser un nouvel équipement). */
    spotAhead(distance = 1.6) {
      let from = position.clone();
      let yaw = look.yaw;
      if (vr.on) {
        from = headInRoom();
        const forward = new THREE.Vector3();
        camera.getWorldDirection(forward);
        yaw = Math.atan2(-forward.x, -forward.z); // la caméra est déjà dans le repère de la salle (espace décalé)
      }
      const direction = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
      const spot = from.addScaledVector(direction, distance);
      return [Math.round((spot.x / LAB_SCALE) * 2) / 2, 0, Math.round((spot.z / LAB_SCALE) * 2) / 2];
    },
    /** Visée depuis un rayon quelconque (manette VR) : équipement, modèle du catalogue ou sol. */
    aimAt,
    pressPlan,
    /** « Appliquer » sur la table à dessin : fn(réseau de la salle, plan dessiné, ping { from, to } ou null). */
    onPlan(fn) { listeners.plan.add(fn); return () => listeners.plan.delete(fn); },
    enterVR,
    exitVR,
    get inVR() { return vr.on; },
    /** VR : téléporte Steve sur le point du sol visé (coordonnées de la salle). */
    teleportVR(point) {
      // La tête n'est pas forcément au centre de l'aire de jeu : l'espace décalé l'amène, elle, au point visé.
      const next = collide(new THREE.Vector3(point.x, 0, point.z));
      if (render.xrOrigin) { render.xrOrigin.bringHead(headInRoom(), next.x, next.z); syncVR(); }
    },
    /** VR : rotation par crans (« snap turn ») autour de la tête. */
    turnVR(angle) {
      // L'aire de jeu tourne autour de la tête (nouvel espace décalé), la tête reste où elle est.
      const head = headInRoom();
      if (render.xrOrigin) { render.xrOrigin.bringHead(head, head.x, head.z, angle); syncVR(); }
    },
    headInRoom,
    room,
    /** Aile des équipements (render/equipment/annex.mjs) : on y entre par le passage du fond du labo. */
    enterEquipmentRoom,
    /** Va dans une salle de l'aile (identifiant de rooms.mjs). */
    goToRoom,
    leaveEquipmentRoom,
    toggleEquipmentRoom,
    get inEquipmentRoom() { return inAnnex; },
    get equipmentRoom() { return annex; },
    /** fn(dansLAile, salle) : à chaque passage d'un seuil (salle : rooms.mjs, ou null dans le couloir et le labo). */
    onRoom(fn) { listeners.room.add(fn); return () => listeners.room.delete(fn); },
    /** Refus d'un geste dans l'aile des équipements : 'fixed', 'full', 'nofit'. */
    onNotice(fn) { listeners.notice.add(fn); return () => listeners.notice.delete(fn); },
    carryToLab,
    /** Steve revient au labo avec un modèle, un câble ou un meuble de la simulation en main : fn({ ref }, { cable } ou { furniture }). */
    onCarry(fn) { listeners.carry.add(fn); return () => listeners.carry.delete(fn); },
    /** Ce que Steve tient dans l'aile des équipements : { id, reel, furniture } ou null. */
    get heldEquipment() { return annex ? annex.held : null; },
    onTarget(fn) { listeners.target.add(fn); return () => listeners.target.delete(fn); },
    onMode(fn) { listeners.mode.add(fn); return () => listeners.mode.delete(fn); },
    onTap(fn) { listeners.tap.add(fn); return () => listeners.tap.delete(fn); },
    /** Modèles disponibles sur l'étagère (pour les tests et l'interface). */
    catalog: () => CATALOG_TYPES.flatMap((type) => modelsOfType(type).map((m) => ({ type, id: m.id, name: m.name, description: MODELS[m.id].description }))),
  };
}
