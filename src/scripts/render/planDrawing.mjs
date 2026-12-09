// Dessin d'une topologie vue de dessus sur un canevas 2D : l'éditeur « Plan 2D » (ui/plan2d.mjs) et
// l'écran mural du laboratoire (lab.mjs) montrent ainsi le même plan.

import { GRID, COLUMNS, ROWS, extentOf } from '../sim/plan2d.mjs';

export const TYPE_COLORS = Object.freeze({ host: '#38bdf8', server: '#a78bfa', switch: '#4ade80', router: '#fb923c', firewall: '#f87171' });

/** Correspondance plan ↔ canevas : le plan entier tient, centré, dans width × height. */
export function viewOf(scenario, width, height) {
  const extent = extentOf(scenario);
  const scale = Math.min(width / (2 * extent.x), height / (2 * extent.z));
  return {
    scale,
    toCanvas: (x, z) => [width / 2 + x * scale, height / 2 + z * scale],
    toPlan: (px, py) => [(px - width / 2) / scale, (py - height / 2) / scale],
  };
}

const deviceOfEnd = (end) => end.slice(0, end.indexOf(':'));

/**
 * @param {Object} [options] selected : { kind: 'device'|'link', id } ; first : départ d'un câble ;
 *   cableName(link) ; picture(def) : image de l'équipement, ou null (on n'écrit alors que son nom).
 */
export function drawPlan(g, width, height, scenario, { selected = null, first = null, cableName = null, picture = null } = {}) {
  const view = viewOf(scenario, width, height);
  const devices = (scenario && scenario.devices) || [];
  g.fillStyle = '#0b1220';
  g.fillRect(0, 0, width, height);
  // Points de la grille.
  g.fillStyle = '#26344f';
  for (let column = -COLUMNS; column <= COLUMNS; column += 1) {
    for (let row = -ROWS; row <= ROWS; row += 1) {
      const [x, y] = view.toCanvas(column * GRID, row * GRID);
      g.fillRect(x - 2, y - 2, 4, 4);
    }
  }
  const size = GRID * view.scale * 0.62;
  const text = Math.max(9, Math.round(size * 0.22));
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  const byId = new Map(devices.map((def) => [def.id, def]));
  for (const link of (scenario && scenario.links) || []) {
    const a = byId.get(deviceOfEnd(link.a));
    const b = byId.get(deviceOfEnd(link.b));
    if (!a || !b) continue;
    const from = view.toCanvas(a.position[0], a.position[2]);
    const to = view.toCanvas(b.position[0], b.position[2]);
    const on = selected && selected.kind === 'link' && selected.id === link.id;
    g.strokeStyle = on ? '#fbbf24' : '#64748b';
    g.lineWidth = on ? 5 : 3;
    g.beginPath(); g.moveTo(...from); g.lineTo(...to); g.stroke();
    if (cableName) {
      g.font = `${Math.round(text * 0.85)}px system-ui, sans-serif`;
      g.fillStyle = '#93a3bd';
      g.fillText(cableName(link), (from[0] + to[0]) / 2, (from[1] + to[1]) / 2 - text * 0.7);
    }
  }

  for (const def of devices) {
    const [x, y] = view.toCanvas(def.position[0], def.position[2]);
    const on = (selected && selected.kind === 'device' && selected.id === def.id) || first === def.id;
    const box = GRID * view.scale * 0.86;
    const high = box * 0.9;
    g.fillStyle = '#18233b';
    g.fillRect(x - box / 2, y - high / 2, box, high);
    g.strokeStyle = on ? '#fbbf24' : TYPE_COLORS[def.type] || '#93a3bd';
    g.lineWidth = on ? 5 : 2;
    g.strokeRect(x - box / 2, y - high / 2, box, high);
    const image = picture && picture(def);
    if (image) g.drawImage(image, x - box * 0.48, y - high / 2 + 2, box * 0.96, box * 0.66);
    g.fillStyle = '#e6edf7';
    g.font = `bold ${text}px system-ui, sans-serif`;
    g.fillText(def.name, x, image ? y + high / 2 - text * 0.75 : y, box - 6);
  }
}

/** Les paquets en route (planTraffic.mjs) : un point de la couleur du protocole qui glisse sur son câble. */
export function drawTraffic(g, width, height, scenario, packets) {
  const view = viewOf(scenario, width, height);
  const byId = new Map(((scenario && scenario.devices) || []).map((def) => [def.id, def]));
  const radius = Math.max(7, GRID * view.scale * 0.11);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold ${Math.round(radius * 1.5)}px system-ui, sans-serif`;
  for (const packet of packets) {
    const a = byId.get(packet.from);
    const b = byId.get(packet.to);
    if (!a || !b) continue;
    const from = view.toCanvas(a.position[0], a.position[2]);
    const to = view.toCanvas(b.position[0], b.position[2]);
    const t = 0.12 + packet.t * 0.76; // entre les deux boîtes, pas dessous
    const x = from[0] + (to[0] - from[0]) * t;
    const y = from[1] + (to[1] - from[1]) * t;
    g.fillStyle = packet.lost ? '#f87171' : packet.color;
    g.beginPath(); g.arc(x, y, radius, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#f8fafc';
    g.fillText(packet.lost ? `✕ ${packet.label}` : packet.label, x, y - radius * 2);
  }
}
