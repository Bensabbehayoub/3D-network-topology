// Le couloir de l'aile des équipements : il part du passage au fond du labo et dessert les dix salles (rooms.mjs),
// cinq de chaque côté. Chaque salle s'ouvre sur le couloir par un large passage sans porte ; au-dessus, une enseigne
// à son nom et à sa couleur ; à côté, un panneau en drapeau qu'on lit en remontant le couloir. Au fond, le plan de l'aile.
//
// Ce module ne fait que la 3D (repère de l'aile, voir rooms.mjs : origine au milieu du passage du labo, couloir vers -z).

import * as THREE from 'three';
import { lampAnchor } from '../lightRig.mjs';
import { shared, standard, GEO, canvasTexture, FONT } from '../deviceModels.mjs';
import { wallGeometry, stripSegments, DOOR_OPENING } from '../wallOpening.mjs';
import { floorTexture, wallTexture, ceilingTexture, extinguisher, exitSign } from '../labFurniture.mjs';
import { mergeStatic, mergeInstances } from '../mergeStatic.mjs';
import { ROOMS, CORRIDOR, CORRIDOR_LENGTH, roomCenterZ } from './rooms.mjs';

/** Panneau lumineux (pas d'ombrage, couleurs exactes) dessiné au canevas. */
function panel(key, width, height, draw, pixels = 768) {
  const texture = canvasTexture(`eq:corridor:${key}`, pixels, Math.round(pixels * (height / width)), draw);
  const mesh = new THREE.Mesh(GEO.plane(), shared(`eq:corridor:m:${key}`, () => new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })));
  mesh.scale.set(width, height, 1);
  return mesh;
}

/** Texte qui rétrécit jusqu'à tenir dans `max` pixels. */
function fitted(g, text, x, y, max, weight, size) {
  let px = size;
  g.font = `${weight} ${px}px ${FONT}`;
  while (px > 10 && g.measureText(text).width > max) { px -= 2; g.font = `${weight} ${px}px ${FONT}`; }
  g.fillText(text, x, y);
}

/** Enseigne d'une salle : bandeau de sa couleur, son nom, le nombre de marques. */
function roomSign(room, width, height) {
  return panel(`sign:${room.id}:${width}`, width, height, (g, w, h) => {
    g.fillStyle = '#0f172a'; g.fillRect(0, 0, w, h);
    g.fillStyle = room.accent; g.fillRect(0, 0, h * 0.16, h); g.fillRect(w - h * 0.16, 0, h * 0.16, h);
    g.fillStyle = '#f8fafc'; g.textAlign = 'center'; g.textBaseline = 'middle';
    fitted(g, room.title.fr.toUpperCase(), w / 2, h * 0.42, w * 0.8, 800, Math.round(h * 0.46));
    g.fillStyle = '#94a3b8';
    const sub = room.brands.length ? `${room.brands.length} marques` : 'Meubles du labo';
    fitted(g, sub, w / 2, h * 0.8, w * 0.8, 600, Math.round(h * 0.2));
  });
}

/** Plan de l'aile, au fond du couloir : les salles de chaque côté, à leur place. */
function wingMap(width, height) {
  return panel('map', width, height, (g, w, h) => {
    g.fillStyle = '#0b1320'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#14b8a6'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#5eead4'; g.textAlign = 'center'; g.textBaseline = 'top';
    g.font = `800 ${Math.round(h * 0.075)}px ${FONT}`;
    g.fillText('AILE DES ÉQUIPEMENTS', w / 2, h * 0.05);
    const top = h * 0.17; const bottom = h * 0.9;
    const corridorW = w * 0.14;
    g.fillStyle = '#1e293b'; g.fillRect(w / 2 - corridorW / 2, top, corridorW, bottom - top);
    g.fillStyle = '#64748b'; g.font = `600 ${Math.round(h * 0.035)}px ${FONT}`;
    g.fillText('▲ vous êtes ici', w / 2, top + 6);
    g.fillText('▼ labo', w / 2, bottom - h * 0.045);
    const per = Math.max(...ROOMS.map((r) => r.index)) + 1;
    const cell = (bottom - top) / per;
    for (const room of ROOMS) {
      // Le fond du couloir (où est le plan) est en haut : la salle d'indice 0, près du labo, est en bas.
      const y = bottom - (room.index + 1) * cell;
      const x0 = room.side < 0 ? w * 0.06 : w / 2 + corridorW / 2 + w * 0.02;
      const x1 = room.side < 0 ? w / 2 - corridorW / 2 - w * 0.02 : w * 0.94;
      g.fillStyle = '#111c2e'; g.fillRect(x0, y + 4, x1 - x0, cell - 8);
      g.fillStyle = room.accent; g.fillRect(room.side < 0 ? x1 - 10 : x0, y + 4, 10, cell - 8);
      g.fillStyle = '#e2e8f0'; g.textAlign = 'center'; g.textBaseline = 'middle';
      fitted(g, room.title.fr, (x0 + x1) / 2, y + cell / 2, (x1 - x0) * 0.86, 700, Math.round(h * 0.05));
    }
  }, 1024);
}

/**
 * Construit le couloir (repère de l'aile).
 * @returns {{ group: THREE.Group, pickables: THREE.Group, dispose: () => void, stats: { drawCalls: number } }}
 */
export function createCorridor() {
  const group = new THREE.Group();
  group.name = 'couloir-equipements';
  const pickables = new THREE.Group();
  pickables.name = 'couloir-visee';
  const add = (object) => { group.add(object); return object; };
  const W = CORRIDOR.width; const H = CORRIDOR.height; const L = CORRIDOR_LENGTH;
  const cz = -L / 2;

  // --- Sol (dalles), plafond, lumières.
  const tiles = floorTexture().clone();
  tiles.needsUpdate = true;
  tiles.repeat.set(W / 2.4, L / 2.4);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.55, color: 0xcfd8e3 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, cz);
  floor.receiveShadow = true;
  floor.userData.kind = 'floor'; // VR : on s'y téléporte (la visée en VR parcourt tout le groupe de l'aile)
  add(floor);
  const guide = new THREE.Mesh(GEO.unit(), shared('eq:m:corridorGuide', () => new THREE.MeshBasicMaterial({ color: 0x14b8a6, toneMapped: false })));
  guide.scale.set(0.08, 0.004, L - 0.6);
  guide.position.set(0, 0.003, cz);
  add(guide);
  const ceilingMap = ceilingTexture().clone();
  ceilingMap.needsUpdate = true;
  ceilingMap.repeat.set(W / 0.6, L / 0.6);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshStandardMaterial({ map: ceilingMap, roughness: 0.9, color: 0xe7ebf0 }));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, H, cz);
  add(ceiling);
  const lightGeometry = shared('eq:g:corridorLight', () => new THREE.PlaneGeometry(0.3, 1.2).rotateX(Math.PI / 2));
  const lightMaterial = shared('eq:m:lightPanel', () => new THREE.MeshBasicMaterial({ color: 0xeef6ff, toneMapped: false }));
  for (let z = -1.2; z > -L + 0.6; z -= 2.4) {
    const light = new THREE.Mesh(lightGeometry, lightMaterial);
    light.position.set(0, H - 0.02, z);
    add(light);
  }
  for (let z = -L / 6; z > -L; z -= L / 3) { // trois lampes pour tout le couloir (le reste vient de l'environnement)
    const lamp = lampAnchor(0xe9f3ff, 1.1, L / 2.5, 1); // repère : la lumière vient de lightRig.mjs
    lamp.position.set(0, H - 0.4, z);
    add(lamp);
  }

  // --- Murs latéraux percés d'un passage par salle ; le mur du fond ; un linteau au-dessus du passage du labo.
  const paint = (w) => {
    const map = wallTexture().clone();
    map.needsUpdate = true;
    map.repeat.set(0.5, 0.5); // coordonnées en mètres (mur percé)
    return new THREE.MeshStandardMaterial({ map, color: 0xb8c6d4, roughness: 0.92 });
  };
  const wainscot = shared('eq:m:wainscot', () => standard(0x1e293b, { roughness: 0.7, metalness: 0.1 }));
  const band = shared('eq:m:band', () => standard(0x14b8a6, { roughness: 0.55 }));
  const plinth = shared('eq:m:plinth', () => standard(0x0f172a, { roughness: 0.6 }));
  // Axe le long d'un mur latéral : sur le mur gauche (face +x), x local va vers +z… on travaille en « t » = -z.
  const sides = [
    { side: -1, x: -W / 2, ry: Math.PI / 2, along: (z) => -(z - cz) },
    { side: 1, x: W / 2, ry: -Math.PI / 2, along: (z) => z - cz },
  ];
  for (const wall of sides) {
    const rooms = ROOMS.filter((room) => room.side === wall.side);
    const openings = rooms.map((room) => ({ center: wall.along(roomCenterZ(room)), ...DOOR_OPENING }));
    const mesh = new THREE.Mesh(wallGeometry(L, H, openings), paint(L));
    mesh.position.set(wall.x, H / 2, cz);
    mesh.rotation.y = wall.ry;
    mesh.receiveShadow = true;
    add(mesh);
    for (const part of stripSegments(L, openings)) {
      const lower = new THREE.Mesh(GEO.plane(), wainscot);
      lower.scale.set(part.w, 1.08, 1);
      lower.position.set(wall.x, 0.54, cz);
      lower.rotation.y = wall.ry;
      lower.translateZ(0.004);
      lower.translateX(part.x);
      add(lower);
      const stripe = new THREE.Mesh(GEO.plane(), band);
      stripe.scale.set(part.w, 0.08, 1);
      stripe.position.set(wall.x, 1.12, cz);
      stripe.rotation.y = wall.ry;
      stripe.translateZ(0.006);
      stripe.translateX(part.x);
      add(stripe);
      const foot = new THREE.Mesh(GEO.unit(), plinth);
      foot.scale.set(part.w, 0.08, 0.015);
      foot.position.set(wall.x, 0.04, cz);
      foot.rotation.y = wall.ry;
      foot.translateZ(0.009);
      foot.translateX(part.x);
      add(foot);
    }
    for (const room of rooms) {
      const z = roomCenterZ(room);
      // Enseigne au-dessus du passage.
      const sign = roomSign(room, 2.4, 0.34);
      sign.position.set(wall.x - wall.side * 0.02, DOOR_OPENING.height + 0.2, z);
      sign.rotation.y = wall.ry;
      add(sign);
      // Panneau en drapeau, côté labo du passage : lisible en remontant le couloir (et de dos en revenant).
      const blade = new THREE.Group();
      for (const face of [0, Math.PI]) {
        const plate = roomSign(room, 0.9, 0.3);
        plate.rotation.y = face;
        plate.position.z = face ? -0.004 : 0.004;
        blade.add(plate);
      }
      blade.position.set(wall.x - wall.side * 0.5, 2.3, z + DOOR_OPENING.width / 2 + 0.25);
      add(blade);
      const arm = new THREE.Mesh(GEO.unit(), shared('eq:m:signArm', () => standard(0x475569, { metalness: 0.6, roughness: 0.4 })));
      arm.scale.set(0.95, 0.03, 0.03);
      arm.position.set(wall.x - wall.side * 0.48, 2.47, z + DOOR_OPENING.width / 2 + 0.25);
      add(arm);
    }
  }
  const end = new THREE.Mesh(new THREE.PlaneGeometry(W, H), paint(W));
  end.position.set(0, H / 2, -L);
  add(end);
  const map = wingMap(2.2, 1.6);
  map.position.set(0, 1.5, -L + 0.02);
  add(map);
  const fire = extinguisher();
  fire.position.set(W / 2 - 0.35, 0, -L + 0.01);
  add(fire);
  const lintel = new THREE.Mesh(GEO.plane(), paint(W));
  lintel.scale.set(W, H - DOOR_OPENING.height, 1);
  lintel.position.set(0, (H + DOOR_OPENING.height) / 2, -0.001);
  lintel.rotation.y = Math.PI; // vu depuis le couloir
  add(lintel);
  const back = exitSign(); // vers le labo
  back.position.set(0, DOOR_OPENING.height + 0.16, -0.04);
  back.rotation.y = Math.PI;
  add(back);

  group.add(pickables);
  const merged = mergeStatic(group);
  const instances = mergeInstances(group);
  return {
    group,
    pickables,
    stats: { drawCalls: merged.length + instances.length },
    dispose() { for (const mesh of merged) mesh.geometry.dispose(); },
  };
}
