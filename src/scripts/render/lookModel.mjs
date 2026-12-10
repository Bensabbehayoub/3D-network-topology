// Objet 3D d'un équipement du labo qui garde l'apparence d'un matériel de marque (`look`, labLook.mjs).
//
// Le modèle est celui de l'aile des équipements (render/equipment/models.mjs, buildEquipment). Pour que le labo le
// câble comme les autres, chaque port de la simulation (g0/0, p1, eth0…) est posé sur une vraie prise du modèle de
// marque, dans l'ordre et du même genre (cuivre sur une prise RJ45, optique sur une cage SFP ou un port LC) ; s'il
// n'y a plus de prise libre, il est placé sur la façade. Les voyants de ces prises deviennent ceux des ports de la
// simulation (portLeds.mjs les allume) ; les autres restent éteints.
//
// userData, comme un modèle de deviceModels.mjs : layout ({ type, width, height, depth, ports: [{ name, face, x, y,
// z }] }), ports ({ nom: Vector3 }), leds ({ mesh, ports, status } ou null), et look.

import * as THREE from 'three';
import { buildEquipment } from './equipment/models.mjs';
import { deviceLayout, LED_COLORS } from './deviceLayout.mjs';

const COPPER = ['rj45', 'keystone'];
const OPTICAL = ['sfp', 'sfp+', 'qsfp', 'lc'];
const OFF = new THREE.Color(LED_COLORS.off);

/**
 * @param {{ look: string, type?: string, model?: string, interfaces?: Array, looseScrews?: boolean }} def
 *   type/model : l'équivalent dans la simulation (ses ports) ; sans eux (accessoire passif), aucun port.
 *   looseScrews : ses vis restent des pièces à part (Steve les serre en l'installant).
 */
export function buildLookModel(def) {
  const brand = buildEquipment(def.look, { looseScrews: !!def.looseScrews });
  const source = brand.userData.layout;
  const fit = brand.scale.x; // le matériel de baie est étiré à 19 pouces
  const root = new THREE.Group();
  root.add(brand);

  let simPorts = [];
  if (def.type) {
    try { simPorts = deviceLayout(def).ports; } catch { simPorts = []; }
  }
  const copper = source.ports.filter((p) => COPPER.includes(p.kind));
  const optical = source.ports.filter((p) => OPTICAL.includes(p.kind));
  const used = new Set();
  const take = (lists) => {
    for (const list of lists) {
      const port = list.find((p) => !used.has(p) && p.face === 'front') || list.find((p) => !used.has(p));
      if (port) { used.add(port); return port; }
    }
    return null;
  };
  const width = source.width * fit;
  const ports = simPorts.map((port, i) => {
    const found = take(port.kind === 'sfp' ? [optical, copper] : [copper, optical]);
    if (found) return { name: port.name, kind: port.kind, speed: port.speed, x: found.x * fit, y: found.y, z: found.z, face: found.face || 'front', brand: found.name };
    // Plus de prise libre : sur la façade, répartis sur la largeur.
    return { name: port.name, kind: port.kind, speed: port.speed, x: -width / 2 + ((i + 1) * width) / (simPorts.length + 1), y: source.height * 0.5, z: source.depth / 2, face: 'front', brand: null };
  });

  root.userData.look = def.look;
  root.userData.layout = { type: def.type || null, form: 'look', look: def.look, width, height: source.height, depth: source.depth, ports };
  root.userData.ports = Object.fromEntries(ports.map((p) => [p.name, new THREE.Vector3(p.x, p.y, p.z)]));

  const leds = brand.userData.leds;
  if (leds && leds.mesh) {
    // La salle de Khalil allume ses voyants au hasard (vitrine figée) ; ici, seuls les ports câblés s'allument.
    for (let i = 0; i < leds.mesh.count; i += 1) leds.mesh.setColorAt(i, OFF);
    if (leds.mesh.instanceColor) leds.mesh.instanceColor.needsUpdate = true;
    const remapped = {};
    for (const port of ports) if (port.brand && leds.ports[port.brand]) remapped[port.name] = leds.ports[port.brand];
    root.userData.leds = { ...leds, ports: remapped };
  } else root.userData.leds = null;
  return root;
}
