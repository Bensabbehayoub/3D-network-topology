// Salle des équipements : une seconde salle du laboratoire, dédiée au matériel d'infrastructure.
//
// Elle est construite d'après le plan (rackPlan.mjs, EQUIPMENT_ROOM_PLAN) : quatre baies de 24 U en deux
// rangées qui se font face (allée froide au milieu, allées chaudes derrière), un serveur tour, des
// étagères murales de pièces de rechange, des points d'accès au plafond, des chemins de câbles au-dessus des
// baies, un faux plancher marqué au sol, une porte vers le laboratoire. L'identité visuelle diffère de
// celle du laboratoire : murs ardoise à bandeau turquoise, baies noires, éclairage de salle technique.
//
// Ce module ne fait que la 3D : il ne contient aucune logique réseau ni de simulation. lab.mjs l'affiche
// à la place du laboratoire quand Steve franchit la porte (le laboratoire lui-même n'est pas modifié).
//
// Repère : celui de la salle, en mètres ; la porte est sur le mur du plan (+x). Tout ce qui est fixe est
// fusionné (mergeStatic, mergeInstances) : le décor entier compte une centaine d'appels de dessin.

import * as THREE from 'three';
import { shared, standard, GEO, canvasTexture, FONT } from '../deviceModels.mjs';
import { wallGeometry, stripSegments, DOOR_OPENING } from '../wallOpening.mjs';
import { cableTrays, floorTexture, wallTexture, ceilingTexture, extinguisher, exitSign, wallClock, wallOutlet, cableCoil } from '../labFurniture.mjs';
import { cableColor } from '../cableRoute.mjs';
import { addContactShadow, castShadows } from '../contactShadow.mjs';
import { mergeStatic, mergeInstances } from '../mergeStatic.mjs';
import { LAB_SCALE } from '../labLayout.mjs';
import { equipmentOf, CABLE_REELS } from './catalog.mjs';
import { EQ } from './materials.mjs';
import { buildEquipment, buildTransceiver } from './models.mjs';
import { buildRack } from './rack.mjs';
import {
  EQUIPMENT_ROOM_PLAN, RACK_CABINET, rackHeight, obstaclesOf, usedUnits, shelvingFootprint, doorZone,
} from './rackPlan.mjs';

/** Hauteur des chemins de câbles : 25 cm au-dessus du toit des baies. */
const trayHeight = (plan) => rackHeight(Math.max(...plan.racks.map((r) => r.units))) + 0.25;

/** Plan à une face, texturé par un dessin au canevas (panneau lumineux : pas d'ombrage, couleurs exactes). */
function panelPlane(key, width, height, draw, pixels = 512) {
  const texture = canvasTexture(`eq:room:${key}`, pixels, Math.round(pixels * (height / width)), draw);
  const mesh = new THREE.Mesh(GEO.plane(), shared(`eq:room:m:${key}`, () => new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })));
  mesh.scale.set(width, height, 1);
  return mesh;
}

/** Plaquette portant un nom, à poser au-dessus d'un objet : le texte rétrécit pour tenir dans `width` (m). */
function nameTag(text, width) {
  const key = `name:${text}:${width.toFixed(2)}`;
  return panelPlane(key, width, 0.075, (g, w, h) => {
    g.fillStyle = '#0f172a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#5eead4'; g.fillRect(0, h - 4, w, 4);
    let size = Math.round(h * 0.6);
    g.font = `800 ${size}px ${FONT}`;
    while (size > 8 && g.measureText(text).width > w * 0.94) { size -= 2; g.font = `800 ${size}px ${FONT}`; }
    g.fillStyle = '#f1f5f9'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 - 1);
  }, 256);
}

/** Nom court d'un équipement pour son étiquette : le modèle (« DX-24S ») s'il existe, sinon son nom. */
const shortName = (id) => { const spec = equipmentOf(id); return spec.label || spec.name.fr; };

/** Point local (repère d'un meuble de rotation `rot`, façade vers +z) → salle. */
function toRoom(item, local) {
  const angle = (((Math.round((item.rot || 0) / 90) % 4) + 4) % 4) * (Math.PI / 2);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [item.x + local[0] * cos + local[2] * sin, local[1], item.z - local[0] * sin + local[2] * cos];
}

/** Rotation (rad) d'un objet posé contre un mur, façade tournée vers l'intérieur de la salle. */
const WALL_ROTATION = Object.freeze({ minX: Math.PI / 2, maxX: -Math.PI / 2, minZ: 0, maxZ: Math.PI });

/** Volume invisible que le viseur touche. */
function hitBox(center, size, rotY, data) {
  const mesh = new THREE.Mesh(shared('eq:g:hit', () => new THREE.BoxGeometry(1, 1, 1)), shared('eq:m:hit', () => new THREE.MeshBasicMaterial({ visible: false })));
  mesh.scale.set(...size);
  mesh.position.set(...center);
  mesh.rotation.y = rotY;
  mesh.userData = { ...data };
  return mesh;
}

/** Étagère murale de pièces de rechange : planches, équipements posés, plateau de modules optiques, rouleaux de câble. */
function buildShelving(unit, room) {
  const group = new THREE.Group();
  const depth = 0.5;
  const board = shared('eq:m:shelfBoard', () => standard(0x56606e, { metalness: 0.5, roughness: 0.45 }));
  const box = shelvingFootprint(unit, room, depth);
  const centerX = (box.minX + box.maxX) / 2;
  const centerZ = (box.minZ + box.maxZ) / 2;
  const frame = new THREE.Group();
  frame.position.set(centerX, 0, centerZ);
  frame.rotation.y = WALL_ROTATION[unit.wall];
  group.add(frame);
  const hits = [];
  const levels = [0.45, 1.15];
  const top = 1.95;
  const add = (mesh) => { frame.add(mesh); return mesh; };
  for (const x of [-1, 1]) {
    const upright = new THREE.Mesh(GEO.unit(), board);
    upright.scale.set(0.04, top, depth);
    upright.position.set(x * (unit.length / 2 - 0.02), top / 2, 0);
    add(upright);
  }
  unit.boards.forEach((spec, index) => {
    const y = levels[index];
    const plank = new THREE.Mesh(GEO.unit(), board);
    plank.scale.set(unit.length, 0.03, depth);
    plank.position.set(0, y, 0);
    add(plank);
    let cursor = -unit.length / 2 + 0.2;
    for (const id of spec.items || []) {
      const size = equipmentOf(id).size;
      const holder = new THREE.Group();
      holder.scale.setScalar(LAB_SCALE);
      holder.add(buildEquipment(id));
      const w = size[0] * LAB_SCALE;
      holder.position.set(cursor + w / 2, y + 0.015, 0);
      add(holder);
      hits.push({ id, local: [cursor + w / 2, y + 0.015 + (size[1] * LAB_SCALE) / 2, 0], size: size.map((v) => v * LAB_SCALE) });
      const tag = nameTag(shortName(id), Math.max(0.3, w));
      tag.position.set(cursor + w / 2, y + 0.015 + size[1] * LAB_SCALE + 0.06, 0);
      add(tag);
      cursor += w + 0.12;
    }
    // Plateau de modules optiques : une mousse noire et ses modules, chacun à son levier de couleur.
    if (spec.transceivers) {
      const tray = new THREE.Mesh(GEO.unit(), EQ.matteBlack());
      tray.scale.set(spec.transceivers.length * 0.16 + 0.1, 0.03, 0.26);
      tray.position.set(cursor + (spec.transceivers.length * 0.16 + 0.1) / 2, y + 0.03, 0);
      add(tray);
      spec.transceivers.forEach((type, i) => {
        const module = buildTransceiver(type);
        module.scale.setScalar(1.7);
        module.position.set(cursor + 0.1 + i * 0.16, y + 0.045, -0.08);
        add(module);
      });
      cursor += spec.transceivers.length * 0.16 + 0.3;
    }
    for (const id of spec.reels || []) {
      const reel = CABLE_REELS[id];
      const coil = cableCoil(reel && reel.color !== null && reel.color !== undefined ? reel.color : cableColor(id), reel ? !!reel.fibre : id === 'fibre');
      coil.position.set(cursor + 0.14, y + 0.015, 0.02);
      add(coil);
      hits.push({ reel: id, local: [cursor + 0.14, y + 0.17, 0.02], size: [0.34, 0.34, 0.3] }); // bobine à prendre
      if (reel) { // étiquette du type de câble, sur le devant de la planche
        const tag = panelPlane(`reel:${id}`, 0.34, 0.07, (g, w, h) => {
          g.fillStyle = '#0f172a'; g.fillRect(0, 0, w, h);
          g.fillStyle = '#e2e8f0'; g.font = `800 ${Math.round(h * 0.62)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText(reel.name.fr, w / 2, h / 2 + 1);
        }, 256);
        tag.position.set(cursor + 0.14, y + 0.4, 0.02); // au-dessus de la bobine
        add(tag);
      }
      cursor += 0.4;
    }
  });
  const head = panelPlane(`shelf:${unit.id}`, unit.length, 0.26, (g, w, h) => {
    g.fillStyle = '#0f172a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#5eead4'; g.font = `800 ${Math.round(h * 0.5)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(unit.title.fr, w / 2, h / 2 + 2);
  }, 1024);
  head.position.set(0, top + 0.16, 0.02);
  add(head);
  return { group, hits, frame };
}

/**
 * Étagère du catalogue : `unit.rows` (listes d'identifiants), une planche par liste. Chaque équipement est mis à
 * l'échelle pour tenir dans sa case (0,46 m de large, 0,5 m de haut, 0,42 m de profondeur au plus), posé sur la planche.
 */
function buildCatalogShelves(unit, room) {
  const group = new THREE.Group();
  const depth = 0.5;
  const board = shared('eq:m:shelfBoard', () => standard(0x56606e, { metalness: 0.5, roughness: 0.45 }));
  const box = shelvingFootprint(unit, room, depth);
  const frame = new THREE.Group();
  frame.position.set((box.minX + box.maxX) / 2, 0, (box.minZ + box.maxZ) / 2);
  frame.rotation.y = WALL_ROTATION[unit.wall];
  group.add(frame);
  const hits = [];
  const levels = [0.5, 1.3];
  const top = 2.15;
  const add = (mesh) => { frame.add(mesh); return mesh; };
  for (const x of [-1, 1]) {
    const upright = new THREE.Mesh(GEO.unit(), board);
    upright.scale.set(0.04, top, depth);
    upright.position.set(x * (unit.length / 2 - 0.02), top / 2, 0);
    add(upright);
  }
  const roof = new THREE.Mesh(GEO.unit(), board);
  roof.scale.set(unit.length, 0.03, depth);
  roof.position.set(0, top, 0);
  add(roof);
  unit.rows.forEach((ids, index) => {
    const y = levels[index];
    const plank = new THREE.Mesh(GEO.unit(), board);
    plank.scale.set(unit.length, 0.03, depth);
    plank.position.set(0, y, 0);
    add(plank);
    const slot = (unit.length - 0.4) / ids.length;
    ids.forEach((id, i) => {
      const model = buildEquipment(id);
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const k = Math.min(0.5, (0.46 / LAB_SCALE) / size.x, (0.5 / LAB_SCALE) / size.y, (0.42 / LAB_SCALE) / size.z);
      const holder = new THREE.Group();
      holder.scale.setScalar(LAB_SCALE * k);
      model.position.y -= bounds.min.y; // posé sur la planche
      holder.add(model);
      const x = -unit.length / 2 + 0.2 + slot * (i + 0.5);
      holder.position.set(x, y + 0.015, 0.02);
      add(holder);
      const real = size.clone().multiplyScalar(LAB_SCALE * k);
      hits.push({ id, local: [x, y + 0.015 + real.y / 2, 0.02], size: [real.x, real.y, real.z] });
      const tag = nameTag(shortName(id), Math.min(slot * 0.96, 0.5));
      tag.position.set(x, y + 0.015 + real.y + 0.06, 0.02);
      add(tag);
    });
  });
  const head = panelPlane(`catalog:${unit.id}`, unit.length, 0.26, (g, w, h) => {
    g.fillStyle = '#0f172a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#5eead4'; g.font = `800 ${Math.round(h * 0.5)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(unit.title.fr, w / 2, h / 2 + 2);
  }, 1024);
  head.position.set(0, top + 0.18, 0.02);
  add(head);
  return { group, hits, frame };
}

/** Annuaire des baies : titre, taux d'occupation en U, affiché sur le mur du fond. */
function directory(plan) {
  const rows = plan.racks.map((rack) => ({ title: rack.title.fr, used: usedUnits(rack), units: rack.units }));
  return panelPlane('directory', 3.0, 1.5, (g, w, h) => {
    g.fillStyle = '#0b1320'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#14b8a6'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#5eead4'; g.font = `800 ${Math.round(h * 0.1)}px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText('SALLE DES ÉQUIPEMENTS', w * 0.05, h * 0.07);
    g.font = `600 ${Math.round(h * 0.062)}px ${FONT}`;
    rows.forEach((row, i) => {
      const y = h * (0.25 + i * 0.125);
      g.fillStyle = '#e2e8f0'; g.fillText(row.title, w * 0.05, y);
      g.fillStyle = '#334155'; g.fillRect(w * 0.05, y + h * 0.085, w * 0.9, h * 0.025);
      g.fillStyle = '#14b8a6'; g.fillRect(w * 0.05, y + h * 0.085, w * 0.9 * (row.used / row.units), h * 0.025);
      g.fillStyle = '#94a3b8'; g.textAlign = 'right'; g.fillText(`${row.used}/${row.units} U`, w * 0.95, y); g.textAlign = 'left';
    });
  }, 1024);
}

/**
 * Construit la salle des équipements.
 * @param {{ plan?: object }} [options]  plan : par défaut EQUIPMENT_ROOM_PLAN
 * @returns {{
 *   group: THREE.Group, pickables: THREE.Group, bounds: { minX, maxX, minZ, maxZ }, obstacles: Array, height: number,
 *   entry: { x: number, z: number, yaw: number }, floor: THREE.Mesh, dispose: () => void, stats: { drawCalls: number, devices: number }
 * }}
 */
export function createEquipmentRoom({ plan = EQUIPMENT_ROOM_PLAN } = {}) {
  const { room } = plan;
  const group = new THREE.Group();
  group.name = 'salle-equipements';
  const pickables = new THREE.Group();
  pickables.name = 'salle-equipements-visee';
  const width = room.maxX - room.minX;
  const depth = room.maxZ - room.minZ;
  const cx = (room.minX + room.maxX) / 2;
  const cz = (room.minZ + room.maxZ) / 2;
  const H = room.height;
  const add = (object) => { group.add(object); return object; };
  let devices = 0;

  // --- Faux plancher technique (dalles de 60 cm) et marquages : allée froide, zones de service devant les baies.
  const tiles = floorTexture().clone();
  tiles.needsUpdate = true;
  tiles.repeat.set(width / 2.4, depth / 2.4);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.5, metalness: 0.05, color: 0xdde3ea }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, 0, cz);
  floor.receiveShadow = true;
  floor.userData.kind = 'floor';
  add(floor);
  const tape = (color, key) => shared(`eq:m:tape:${key}`, () => new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  const strip = (material, x0, x1, z0, z1) => {
    const mesh = new THREE.Mesh(GEO.unit(), material);
    mesh.scale.set(Math.abs(x1 - x0), 0.004, Math.abs(z1 - z0));
    mesh.position.set((x0 + x1) / 2, 0.003, (z0 + z1) / 2);
    add(mesh);
  };
  strip(tape(0x14b8a6, 'cold'), room.minX + 1.4, room.maxX - 1.8, -0.06, 0.06); // axe de l'allée froide
  for (const rack of plan.racks) {
    // Zone de service : 90 cm devant la façade, délimitée au sol par un ruban jaune.
    const faceZ = rack.rot === 180 ? -1 : 1;
    const z0 = rack.z + faceZ * (RACK_CABINET.depth / 2 + 0.02);
    const z1 = rack.z + faceZ * (RACK_CABINET.depth / 2 + 0.9);
    const x0 = rack.x - RACK_CABINET.width / 2;
    const x1 = rack.x + RACK_CABINET.width / 2;
    const yellow = tape(0xfacc15, 'service');
    strip(yellow, x0, x1, z1 - 0.025, z1 + 0.025);
    strip(yellow, x0 - 0.025, x0 + 0.025, z0, z1);
    strip(yellow, x1 - 0.025, x1 + 0.025, z0, z1);
  }

  // --- Murs : peinture ardoise, soubassement foncé, bandeau turquoise, plinthes, prises réseau.
  const walls = [
    { w: width, x: cx, z: room.minZ, ry: 0, name: 'minZ' },
    { w: width, x: cx, z: room.maxZ, ry: Math.PI, name: 'maxZ' },
    { w: depth, x: room.minX, z: cz, ry: Math.PI / 2, name: 'minX' },
    { w: depth, x: room.maxX, z: cz, ry: -Math.PI / 2, name: 'maxX' },
  ];
  const paint = (w, perMeter = false) => {
    const map = wallTexture().clone();
    map.needsUpdate = true;
    map.repeat.set(perMeter ? 0.5 : w / 2, perMeter ? 0.5 : H / 2);
    return new THREE.MeshStandardMaterial({ map, color: 0x9db0c4, roughness: 0.92 });
  };
  const wainscot = shared('eq:m:wainscot', () => standard(0x1e293b, { roughness: 0.7, metalness: 0.1 }));
  const band = shared('eq:m:band', () => standard(0x14b8a6, { roughness: 0.55 }));
  const plinth = shared('eq:m:plinth', () => standard(0x0f172a, { roughness: 0.6 }));
  for (const wall of walls) {
    // Le mur de la porte est percé : ouvrir le vantail laisse voir le laboratoire (l'axe du mur va vers +z sur maxX, vers -z sur minX).
    const along = wall.name === 'maxX' ? 1 : wall.name === 'minX' ? -1 : 0;
    const opening = wall.name === plan.door.wall && along ? { center: along * (plan.door.z - cz), ...DOOR_OPENING } : null;
    const mesh = new THREE.Mesh(opening ? wallGeometry(wall.w, H, opening) : new THREE.PlaneGeometry(wall.w, H), paint(wall.w, !!opening));
    mesh.position.set(wall.x, H / 2, wall.z);
    mesh.rotation.y = wall.ry;
    mesh.receiveShadow = true;
    add(mesh);
    for (const part of stripSegments(wall.w, opening)) {
      const lower = new THREE.Mesh(shared(`eq:g:wain:${part.w}`, () => new THREE.PlaneGeometry(part.w, 1.08)), wainscot);
      lower.position.set(wall.x, 0.54, wall.z);
      lower.rotation.y = wall.ry;
      lower.translateZ(0.004);
      lower.translateX(part.x);
      add(lower);
      const stripe = new THREE.Mesh(shared(`eq:g:band:${part.w}`, () => new THREE.PlaneGeometry(part.w, 0.08)), band);
      stripe.position.set(wall.x, 1.12, wall.z);
      stripe.rotation.y = wall.ry;
      stripe.translateZ(0.006);
      stripe.translateX(part.x);
      add(stripe);
      const foot = new THREE.Mesh(shared(`eq:g:plinth:${part.w}`, () => new THREE.BoxGeometry(part.w, 0.08, 0.015)), plinth);
      foot.position.set(wall.x, 0.04, wall.z);
      foot.rotation.y = wall.ry;
      foot.translateZ(0.009);
      foot.translateX(part.x);
      add(foot);
    }
  }
  for (const t of [-2.2, 2.2]) { // prises réseau murales, sur le mur du fond
    const outlet = wallOutlet();
    outlet.position.set(cx + t, 0.32, room.minZ);
    add(outlet);
  }

  // --- Plafond, dalles lumineuses, lampes.
  const ceilingMap = ceilingTexture().clone();
  ceilingMap.needsUpdate = true;
  ceilingMap.repeat.set(width / 0.6, depth / 0.6);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ map: ceilingMap, roughness: 0.9, color: 0xe7ebf0 }));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(cx, H, cz);
  add(ceiling);
  const panelGeometry = shared('eq:g:lightPanel', () => new THREE.PlaneGeometry(1.2, 0.3).rotateX(Math.PI / 2));
  const panelMaterial = shared('eq:m:lightPanel', () => new THREE.MeshBasicMaterial({ color: 0xeef6ff, toneMapped: false }));
  const lightRows = [-3.7, 0, 3.7];
  for (const z of lightRows) {
    for (let x = room.minX + 1.4; x < room.maxX - 0.8; x += 2.2) {
      const light = new THREE.Mesh(panelGeometry, panelMaterial);
      light.position.set(x, H - 0.02, z);
      add(light);
    }
  }
  for (const z of lightRows) {
    // Touche chaude : l'essentiel de la lumière vient de l'environnement et du « soleil » qui porte les ombres.
    const lamp = new THREE.PointLight(0xe9f3ff, 1.3, Math.max(width, depth) * 1.2, 1);
    lamp.position.set(cx, H - 0.5, z);
    add(lamp);
  }

  // --- Baies et leur contenu.
  for (const rack of plan.racks) {
    const built = buildRack(rack);
    const holder = built.group;
    holder.position.set(rack.x, 0, rack.z);
    holder.rotation.y = (rack.rot * Math.PI) / 180;
    castShadows(holder);
    addContactShadow(holder, { opacity: 0.55, spread: 1.15 });
    add(holder);
    devices += rack.items.length;
    // Volume de la baie entière : sert à viser un U libre quand on tient un équipement.
    const bayHeight = built.height;
    pickables.add(hitBox([rack.x, bayHeight / 2, rack.z], [RACK_CABINET.width, bayHeight, RACK_CABINET.depth], (rack.rot * Math.PI) / 180, { kind: 'rackBay', rack: rack.id }));
    for (const hit of built.hits) {
      const [x, y, z] = toRoom(rack, hit.center);
      const data = { kind: 'equipment', id: hit.id, where: rack.id, rack: rack.id, u: hit.u };
      pickables.add(hitBox([x, y, z], hit.size, (rack.rot * Math.PI) / 180, data));
    }
    // Câbles de descente : du toit de la baie jusqu'au chemin de câbles.
    const base = built.height;
    const up = trayHeight(plan) - base;
    [[-0.45, 0x1f2937], [-0.35, 0x2563eb], [0.4, 0x1f2937], [0.5, 0x6b7280]].forEach(([dx, color]) => {
      const cable = new THREE.Mesh(shared('eq:g:cyl1', () => new THREE.CylinderGeometry(1, 1, 1, 8)), shared(`eq:m:drop:${color}`, () => standard(color, { roughness: 0.6 })));
      cable.scale.set(0.012, up, 0.012);
      cable.position.set(rack.x + dx, base + up / 2, rack.z - Math.sign(rack.z) * 0.1);
      add(cable);
    });
  }

  // Le sol, pour poser un équipement au sol.
  pickables.add(hitBox([cx, 0.01, cz], [width, 0.02, depth], 0, { kind: 'annexFloor' }));

  // --- Équipements au sol (serveur tour).
  for (const item of plan.floor) {
    const holder = new THREE.Group();
    holder.scale.setScalar(LAB_SCALE);
    holder.add(buildEquipment(item.id));
    const wrapper = new THREE.Group();
    wrapper.position.set(item.x, 0, item.z);
    wrapper.rotation.y = ((item.rot || 0) * Math.PI) / 180;
    wrapper.add(holder);
    castShadows(wrapper);
    addContactShadow(wrapper, { opacity: 0.5, spread: 1.25 });
    add(wrapper);
    devices += 1;
    const size = equipmentOf(item.id).size.map((v) => v * LAB_SCALE);
    pickables.add(hitBox([item.x, size[1] / 2, item.z], size, ((item.rot || 0) * Math.PI) / 180, { kind: 'equipment', id: item.id, where: 'floor', x: item.x, z: item.z }));
  }

  // --- Points d'accès au plafond.
  for (const item of plan.ceiling) {
    const holder = new THREE.Group();
    holder.scale.setScalar(LAB_SCALE);
    holder.add(buildEquipment(item.id));
    holder.position.set(item.x, H, item.z);
    holder.rotation.x = Math.PI; // le dôme regarde vers le bas
    add(holder);
    devices += 1;
    const size = equipmentOf(item.id).size.map((v) => v * LAB_SCALE);
    pickables.add(hitBox([item.x, H - 0.15, item.z], [size[0], 0.3, size[2]], 0, { kind: 'equipment', id: item.id, where: 'ceiling' }));
  }

  // --- Étagères du catalogue : un exemplaire de chaque équipement, à prendre.
  for (const unit of plan.catalog || []) {
    const built = buildCatalogShelves(unit, room);
    castShadows(built.group);
    add(built.group);
    built.frame.updateMatrixWorld(true);
    for (const hit of built.hits) {
      const world = built.frame.localToWorld(new THREE.Vector3(...hit.local));
      pickables.add(hitBox([world.x, world.y, world.z], hit.size, 0, { kind: 'equipment', id: hit.id, where: unit.id }));
      devices += 1;
    }
  }

  // --- Étagères murales.
  for (const unit of plan.shelving) {
    const built = buildShelving(unit, room);
    castShadows(built.group);
    add(built.group);
    for (const hit of built.hits) {
      built.frame.updateMatrixWorld(true);
      const world = built.frame.localToWorld(new THREE.Vector3(...hit.local));
      const size = built.frame.rotation.y % Math.PI === 0 ? hit.size : [hit.size[2], hit.size[1], hit.size[0]];
      pickables.add(hitBox([world.x, world.y, world.z], size, 0, hit.reel ? { kind: 'reel', id: hit.reel, where: unit.id } : { kind: 'equipment', id: hit.id, where: unit.id }));
      if (!hit.reel) devices += 1;
    }
  }

  // --- Porte vers le laboratoire (mur +x), signalisation, extincteur, annuaire.
  const doorWall = room[plan.door.wall === 'maxX' ? 'maxX' : 'minX'];
  const doorRot = WALL_ROTATION[plan.door.wall];
  const inward = plan.door.wall === 'maxX' ? -1 : 1;
  // Passage libre (pas de porte) : le mur est simplement percé, les deux salles se voient et se traversent.
  const setDoorOpen = () => {};
  const sign = panelPlane('doorSign', 1.5, 0.28, (g, w, h) => {
    g.fillStyle = '#064e3b'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ecfdf5'; g.font = `800 ${Math.round(h * 0.46)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('↩ LABORATOIRE', w / 2, h / 2 + 2);
  }, 768);
  sign.position.set(doorWall + inward * 0.04, DOOR_OPENING.height + 0.25, plan.door.z);
  sign.rotation.y = doorRot;
  add(sign);
  const board = directory(plan);
  board.position.set(room.maxX - 0.02, 1.9, plan.door.z - 3);
  board.rotation.y = -Math.PI / 2;
  add(board);
  const clock = wallClock();
  clock.position.set(cx + 2.4, 2.6, room.minZ + 0.005);
  add(clock);

  // --- Chemins de câbles au-dessus des baies.
  add(cableTrays(plan.trays, (x, z) => [x, z], trayHeight(plan), H));

  // --- Fusion des pièces fixes : un maillage par matériau, un InstancedMesh par (géométrie, matériau).
  group.add(pickables);
  const merged = mergeStatic(group);
  const instances = mergeInstances(group);

  const zone = doorZone(plan);
  const entry = plan.door.wall === 'maxX'
    ? { x: zone.minX + 0.5, z: plan.door.z, yaw: Math.PI / 2 }
    : { x: zone.maxX - 0.5, z: plan.door.z, yaw: -Math.PI / 2 };

  return {
    group,
    pickables,
    bounds: { minX: room.minX, maxX: room.maxX, minZ: room.minZ, maxZ: room.maxZ },
    obstacles: obstaclesOf(plan),
    height: H,
    entry,
    floor,
    setDoorOpen,
    stats: { drawCalls: merged.length + instances.length, devices },
    dispose() {
      for (const mesh of merged) mesh.geometry.dispose(); // les géométries des maillages instanciés sont partagées : on ne les libère pas
    },
  };
}

