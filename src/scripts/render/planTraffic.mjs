// Les paquets en route, pour les dessiner sur le plan 2D (comme la simulation de Packet Tracer) :
// on écoute les mêmes évènements que la scène 3D, et la position suit l'horloge simulée.

import { Topics } from '../sim/events.mjs';
import { packetColor } from './packetStyles.mjs';

export function createTraffic(sim) {
  const flights = new Map(); // tx → { from, to, time, duration, color, label, lost }
  let log = [];
  let replies = new Set(); // équipements qui ont reçu une réponse à leur ping
  const clear = () => { flights.clear(); log = []; replies = new Set(); };
  sim.on(Topics.PACKET_SEND, ({ tx, packet, from, to, time, duration }) => {
    for (const [key, flight] of flights) if (flight.time + flight.duration < time) flights.delete(key);
    flights.set(tx, { from, to, time, duration, color: packetColor(packet), label: packet.label, lost: false });
    log = [...log, { from, to, label: packet.label }].slice(-4);
  });
  sim.on(Topics.PACKET_RECEIVE, ({ packet, device, accepted }) => {
    if (accepted !== false && packet.icmp && packet.icmp.type === 0) replies.add(device);
  });
  sim.on(Topics.PACKET_DROP, (event) => { const flight = flights.get(event.tx); if (flight) flight.lost = true; });
  sim.on(Topics.RESET, clear);
  sim.on(Topics.SCENARIO_LOADED, clear);
  return {
    /** Paquets visibles maintenant, avec `t` de 0 (départ) à 1 (arrivée). */
    packets() {
      const now = sim.now;
      return [...flights.values()].filter((f) => now >= f.time).map((f) => ({ ...f, t: Math.min(1, (now - f.time) / (f.duration || 1)) }));
    },
    /** La réponse au ping de `from` est-elle arrivée jusqu'à lui ? */
    repliedTo(from) { return replies.has(from); },
    /** Les derniers messages envoyés. */
    get log() { return log; },
  };
}
