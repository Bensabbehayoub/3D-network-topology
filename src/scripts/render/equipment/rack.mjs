// Baie 19 pouces de la salle des équipements : l'armoire (montants, rails EIA-310 numérotés, flancs,
// toit, socle) et son contenu, installé d'après le plan (rackPlan.mjs) : équipements au bon U, plaques
// d'obturation sur chaque U libre, tablettes et ce qu'elles portent, multiprises 0U à l'arrière, cordons
// de brassage jusqu'aux passe-câbles.
//
// Repère de la baie : origine au sol, au centre ; façade vers +z ; mètres (le repère de la salle).
// Les équipements sont construits en unités de la scène (models.mjs) puis mis à l'échelle LAB_SCALE.

import * as THREE from 'three';
import { shared, standard, GEO, block, canvasTexture, FONT } from '../deviceModels.mjs';
import { LAB_SCALE } from '../labLayout.mjs';
import { EQ, jacket, CORD_COLORS, railTexture } from './materials.mjs';
import { buildEquipment, blankPanel } from './models.mjs';
import { equipmentLayout, BODY_WIDTH, mountOf } from './layout.mjs';
import { RACK_CABINET, rackHeight, uBottom, slotPose, freeRuns } from './rackPlan.mjs';
import { equipmentOf } from './catalog.mjs';

const RAIL_WIDTH = 0.05; // un rail de 22 mm à l'échelle de la salle
const RAIL_X = (BODY_WIDTH * LAB_SCALE) / 2 + RAIL_WIDTH / 2; // le corps des équipements touche le bord intérieur du rail

/** Étiquette de la baie (nom et rôle), imprimée sur le devant du toit. */
function plateTexture(rack) {
  return canvasTexture(`eq:plate:${rack.id}`, 512, 64, (g, W, H) => {
    g.fillStyle = '#e8ecf1';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#0f172a';
    g.font = `800 ${Math.round(H * 0.52)}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(rack.name, W / 2, H / 2 + 2);
  });
}

/** Equipement `id` mis à l'échelle de la salle, dans un support (la mise à l'échelle d'un modèle réutilisé reste intacte). */
function holderOf(id, options) {
  const holder = new THREE.Group();
  holder.scale.setScalar(LAB_SCALE);
  holder.add(buildEquipment(id, options));
  return holder;
}

/** Point d'une prise d'un équipement monté, dans le repère de la baie (m), au ras de la façade. */
function portPoint(item, layout, port) {
  const pose = slotPose(item.id, item.u);
  return new THREE.Vector3(port.x * layout.fit * LAB_SCALE, pose.y + port.y * LAB_SCALE, pose.front + 0.004);
}

/** Positions des anneaux d'un passe-câbles monté au U `u`, dans le repère de la baie. */
function ringPoints(item) {
  const layout = equipmentLayout(item.id);
  const pose = slotPose(item.id, item.u);
  const span = layout.width - 0.6;
  return Array.from({ length: layout.extras.rings }, (unused, i) => new THREE.Vector3(
    (-span / 2 + (i + 0.5) * (span / layout.extras.rings)) * LAB_SCALE, pose.y + layout.height * 0.5 * LAB_SCALE, pose.front + 0.012 * LAB_SCALE,
  ));
}

/** Passe-câbles voisin (juste au-dessus ou juste au-dessous) d'un élément de baie, ou null. */
function managerNear(rack, item) {
  const top = item.u + equipmentOf(item.id).units; // premier U au-dessus
  return rack.items.find((other) => equipmentOf(other.id).family === 'cable' && (other.u === top || other.u + equipmentOf(other.id).units === item.u)) || null;
}

const COLOR_SEQUENCE = ['grey', 'blue', 'grey', 'green', 'grey', 'blue', 'red', 'grey'];
/** Ports qui reçoivent un cordon : un sur `every`, au plus `max`. */
function patchedPorts(layout, kinds, every, max) {
  return layout.ports.filter((port) => port.face === 'front' && kinds.includes(port.kind)).filter((port, i) => i % every === every - 1).slice(0, max);
}

/** Cordons de brassage : de chaque panneau ou switch jusqu'aux anneaux du passe-câbles voisin. */
function addPatchCords(group, rack) {
  for (const item of rack.items) {
    const spec = equipmentOf(item.id);
    const layout = equipmentLayout(item.id);
    let ports;
    let colors;
    if (spec.family === 'patch') { ports = patchedPorts(layout, ['keystone'], 4, 7); colors = COLOR_SEQUENCE; }
    else if (spec.family === 'fiber') { ports = patchedPorts(layout, ['lc'], 2, 5); colors = ['yellow', 'yellow', 'aqua']; }
    else if (spec.family === 'appliance' || spec.family === 'modular') { ports = patchedPorts(layout, ['rj45', 'sfp'], 5, 5); colors = ['blue', 'grey', 'green']; }
    else continue;
    const manager = managerNear(rack, item);
    if (!manager || !ports.length) continue;
    const rings = ringPoints(manager);
    const pose = slotPose(manager.id, manager.u);
    const above = manager.u > item.u;
    const dir = above ? 1 : -1;
    ports.forEach((port, i) => {
      const from = portPoint(item, layout, port);
      const ring = rings.reduce((best, r) => (Math.abs(r.x - from.x) < Math.abs(best.x - from.x) ? r : best), rings[0]);
      const jitter = ((i % 3) - 1) * 0.006;
      const front = pose.front;
      const curve = new THREE.CatmullRomCurve3([
        from,
        new THREE.Vector3(from.x, from.y + dir * 0.012, front + 0.03),
        new THREE.Vector3((from.x + ring.x) / 2, (from.y + ring.y) / 2, front + 0.038),
        new THREE.Vector3(ring.x + jitter, ring.y, front + 0.016),
        new THREE.Vector3(ring.x + jitter * 2, ring.y - dir * 0.012, front - 0.045),
      ], false, 'centripetal');
      const color = CORD_COLORS[colors[i % colors.length]];
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.0042, 5, false), jacket(color)));
    });
  }
}

/**
 * Baie complète d'après son plan : { id, name, units, items: [{ id, u, on? }], zeroU: [{ id, side }] }.
 * @returns {{ group: THREE.Group, height: number, placed: Array<{ id, u, object }>, hits: Array<{ id, u, rack, center: [number, number, number], size: [number, number, number] }> }}
 *   hits : volumes (repère de la baie) pour la visée, un par équipement installé.
 */
export function buildRack(rack) {
  const group = new THREE.Group();
  group.name = rack.id;
  const { width: W, depth: D, base, unit } = RACK_CABINET;
  const N = rack.units;
  const H = rackHeight(N);
  const railH = N * unit;
  const front = D / 2 - RACK_CABINET.frontInset;
  const frame = EQ.rackBlack();

  // Montants, toit, socle et pieds.
  for (const x of [-1, 1]) for (const z of [-1, 1]) group.add(block(frame, [0.05, H - 0.03, 0.05], [x * (W / 2 - 0.025), 0.03 + (H - 0.03) / 2, z * (D / 2 - 0.025)]));
  group.add(block(frame, [W, 0.05, D], [0, H - 0.025, 0]));
  group.add(block(frame, [W - 0.02, base - 0.03, D - 0.02], [0, 0.03 + (base - 0.03) / 2, 0]));
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const foot = new THREE.Mesh(GEO.foot(), EQ.brushedAluminium());
    foot.position.set(x * (W / 2 - 0.06), 0.015, z * (D / 2 - 0.06));
    foot.scale.set(1.3, 1.5, 1.3);
    group.add(foot);
  }
  // Ventilateurs du toit (vus du dessus en survol).
  for (const x of [-0.3, 0.3]) {
    const fan = new THREE.Mesh(shared('eq:g:fan', () => new THREE.CircleGeometry(0.11, 24).rotateX(-Math.PI / 2)), EQ.ventDark());
    fan.position.set(x, H + 0.001, 0);
    group.add(fan);
  }
  // Flancs (les deux faces, avant et arrière, restent ouvertes).
  for (const x of [-1, 1]) group.add(block(frame, [0.012, H - base - 0.05, D - 0.06], [x * (W / 2 - 0.006), base + (H - base - 0.05) / 2, 0]));

  // Rails de 19 pouces, numérotés de bas en haut : deux à l'avant, deux à l'arrière.
  const railMaterial = shared(`eq:m:rail:${N}`, () => standard(0xffffff, { map: railTexture(N), metalness: 0.5, roughness: 0.5 }));
  for (const [z, facing] of [[front - 0.014, 1], [-D / 2 + 0.16, -1]]) {
    for (const x of [-1, 1]) {
      group.add(block(frame, [RAIL_WIDTH, railH, 0.02], [x * RAIL_X, base + railH / 2, z]));
      const plane = new THREE.Mesh(GEO.plane(), railMaterial);
      plane.scale.set(RAIL_WIDTH, railH, 1);
      plane.position.set(x * RAIL_X, base + railH / 2, z + facing * 0.0105);
      if (facing < 0) plane.rotation.y = Math.PI;
      group.add(plane);
    }
  }
  const plate = new THREE.Mesh(GEO.plane(), shared(`eq:m:plate:${rack.id}`, () => new THREE.MeshBasicMaterial({ map: plateTexture(rack), toneMapped: false })));
  plate.scale.set(0.62, 0.04, 1);
  plate.position.set(0, H - 0.027, D / 2 + 0.002);
  group.add(plate);

  // Équipements installés.
  const hits = [];
  const placed = [];
  for (const item of rack.items) {
    const spec = equipmentOf(item.id);
    const layout = equipmentLayout(item.id);
    const pose = slotPose(item.id, item.u);
    const holder = holderOf(item.id);
    holder.position.set(0, pose.y, pose.z);
    group.add(holder);
    placed.push({ id: item.id, u: item.u, object: holder });
    hits.push({ id: item.id, u: item.u, rack: rack.id, center: [0, pose.y + (layout.height * LAB_SCALE) / 2, pose.z], size: [BODY_WIDTH * LAB_SCALE, layout.height * LAB_SCALE, layout.depth * LAB_SCALE] });
    if (spec.family === 'shelf' && item.on) {
      // Boîtiers posés sur la tablette, côte à côte, la façade vers l'avant.
      const widths = item.on.map((id) => equipmentOf(id).size[0]);
      const gap = 0.1;
      const total = widths.reduce((sum, w) => sum + w, 0) + gap * (widths.length - 1);
      let cursor = -total / 2;
      item.on.forEach((onId, i) => {
        const carried = equipmentOf(onId);
        const child = buildEquipment(onId);
        child.position.set(cursor + widths[i] / 2, 0.02, layout.depth / 2 - 0.12 - carried.size[2] / 2);
        holder.add(child);
        hits.push({ id: onId, u: item.u, rack: rack.id, center: [(cursor + widths[i] / 2) * LAB_SCALE, pose.y + (0.02 + carried.size[1] / 2) * LAB_SCALE, pose.z + (child.position.z - 0) * LAB_SCALE], size: carried.size.map((v) => v * LAB_SCALE) });
        cursor += widths[i] + gap;
      });
    }
  }
  // Plaques d'obturation sur chaque U libre.
  for (const run of freeRuns(rack)) {
    for (let u = run.u; u < run.u + run.units; u += 1) {
      const blank = blankPanel(1);
      blank.scale.setScalar(LAB_SCALE);
      blank.position.set(0, uBottom(u) + (RACK_CABINET.unit - (0.2 - 0.004) * LAB_SCALE) / 2, front - 0.003);
      group.add(blank);
    }
  }
  // Multiprises verticales 0U, fixées aux montants arrière, prises tournées vers l'intérieur.
  for (const zero of rack.zeroU || []) {
    const holder = holderOf(zero.id, { height: railH / LAB_SCALE });
    holder.position.set(zero.side * (W / 2 - 0.09), base, -D / 2 + 0.13);
    holder.rotation.y = zero.side < 0 ? Math.PI / 2 : -Math.PI / 2;
    group.add(holder);
  }
  addPatchCords(group, rack);
  return { group, height: H, hits, placed };
}
