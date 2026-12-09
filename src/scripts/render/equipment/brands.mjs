// Catalogue des MARQUES de l'aile des équipements : une salle par type de matériel, une section par marque,
// quatre modèles par marque (src/scripts/render/equipment/rooms.mjs place ces fiches dans les salles).
//
// Noms de marques et de gammes RÉELS, écrits en texte sur la façade : aucun logo n'est reproduit, les formes 3D
// sont génériques (familles de models.mjs). Les descriptions restent générales (rôle, format, type de ports) :
// le nombre de ports d'une façade est une illustration, pas une fiche technique.
//
// Chaque modèle de routeur, de commutateur, de pare-feu ou de serveur porte `carry` : le modèle de la simulation
// (src/scripts/sim/catalog.mjs) que Steve installe dans le labo quand il l'y emporte. Ce catalogue ne touche pas
// à la simulation.
//
// Module pur (données seulement), comme catalog.mjs.

const t = (fr, en) => ({ fr, en });
const rj45 = (count, rows = 1, more = {}) => ({ ports: 'rj45', count, rows, ...more });
const sfp = (count, rows = 1, more = {}) => ({ ports: 'sfp', count, rows, ...more });
const bays = (cols, rows, kind = 'sff') => ({ bays: { cols, rows, kind } });
const display = (width = 0.3) => ({ display: width });
const vent = (width = 0.3) => ({ vent: width });
const consolePort = { ports: 'console', count: 1, prefix: 'con', from: 0 };
const usb = { ports: 'usb', count: 1, prefix: 'usb', from: 0 };
const back = (block) => ({ ...block, face: 'back' });
const rearEth = (count = 2) => ({ ports: [rj45(count, 1, { prefix: 'eth', from: 0 })] });
const rearEthSfp = (count = 2) => ({ ports: [rj45(count, 1, { prefix: 'eth', from: 0 }), sfp(2, 1, { prefix: 'u', from: 1 })] });

/** Façades types : chacune tient dans un panneau de 19 pouces (contrôlé par layout.mjs et les tests). */
const FRONT = Object.freeze({
  edge: [rj45(4, 1, { prefix: 'g0/', from: 0, spacing: 1.35 }), sfp(2, 1, { prefix: 'u', from: 1, populated: 'sfp+' }), vent(0.25), consolePort, usb],
  edge8: [rj45(8, 2, { prefix: 'g0/', from: 0 }), sfp(4, 2, { prefix: 'u', from: 1, populated: 'sfp+', scale: 0.9 }), vent(0.2), consolePort, usb],
  sfp12: [sfp(12, 2, { prefix: 'x', from: 1, populated: 'sfp+', scale: 0.85 }), rj45(2, 2, { prefix: 'mgmt', from: 0 }), vent(0.2), consolePort, usb],
  service2u: [
    { plate: true, ...sfp(8, 2, { prefix: 'u', from: 1, populated: 'sfp+', scale: 0.9 }) },
    { plate: true, ...sfp(8, 2, { prefix: 'u', from: 9, populated: 'sfp+', scale: 0.9 }) },
    { plate: true, ...display(0.2) }, rj45(2, 2, { prefix: 'mgmt', from: 0 }), consolePort, usb,
  ],
  modular2u: [
    { plate: true, ...rj45(8, 2, { prefix: 'g1/', from: 0 }) },
    { plate: true, ...sfp(4, 2, { prefix: 'u', from: 1, populated: 'sfp' }) },
    { plate: true, ...rj45(4, 2, { prefix: 'g3/', from: 0 }) },
    { plate: true, blank: true, width: 0.38 }, consolePort, usb,
  ],
  carrier: [
    { plate: true, ...sfp(12, 2, { prefix: 'x', from: 1, populated: 'sfp+', scale: 0.7 }) },
    { plate: true, ...sfp(6, 2, { prefix: 'q', from: 1, populated: 'qsfp', scale: 0.85 }) },
    { plate: true, ...display(0.2) }, consolePort,
  ],
  access24: [rj45(24, 2, { prefix: 'p', from: 1, scale: 0.85, gapEvery: 6 }), sfp(4, 2, { prefix: 'u', from: 1, scale: 0.9 }), consolePort],
  access48: [rj45(48, 2, { prefix: 'p', from: 1, scale: 0.62, gapEvery: 12 }), sfp(4, 2, { prefix: 'u', from: 1, scale: 0.75 }), consolePort],
  dist24: [rj45(24, 2, { prefix: 'p', from: 1, scale: 0.85, gapEvery: 6 }), sfp(4, 2, { prefix: 'u', from: 1, populated: 'sfp+', scale: 0.9 }), vent(0.2), consolePort, usb],
  multilayer24: [rj45(24, 2, { prefix: 'p', from: 1, scale: 0.85, gapEvery: 6 }), sfp(4, 2, { prefix: 'u', from: 1, scale: 0.9 }), display(0.18), consolePort, usb],
  datacenter: [sfp(48, 2, { prefix: 'e', from: 1, populated: 'sfp+', scale: 0.46, gapEvery: 24 }), sfp(6, 2, { prefix: 'q', from: 1, populated: 'qsfp', scale: 0.6 }), consolePort],
  core2u: [
    { plate: true, ...sfp(12, 2, { prefix: 'u', from: 1, populated: 'sfp+', scale: 0.7 }) },
    { plate: true, ...sfp(12, 2, { prefix: 'u', from: 13, populated: 'sfp+', scale: 0.7 }) },
    { plate: true, ...display(0.2) }, consolePort,
  ],
  firewall: [rj45(8, 2, { prefix: 'g0/', from: 0 }), sfp(4, 2, { prefix: 'u', from: 1, populated: 'sfp+', scale: 0.9 }), display(0.26), consolePort, usb],
  firewall16: [rj45(16, 2, { prefix: 'p', from: 1, scale: 0.85, gapEvery: 8 }), rj45(1, 1, { prefix: 'wan', from: 0 }), sfp(1, 1, { prefix: 'dmz', from: 0 }), consolePort, usb],
  firewall2u: [
    { plate: true, ...rj45(8, 2, { prefix: 'g1/', from: 1 }) },
    { plate: true, ...sfp(8, 2, { prefix: 'x', from: 1, populated: 'sfp+', scale: 0.9 }) },
    display(0.22), consolePort, usb,
  ],
  controller: [rj45(4, 1, { prefix: 'g0/', from: 0, spacing: 1.35 }), sfp(2, 1, { prefix: 'u', from: 1 }), display(0.3), vent(0.2), consolePort, usb],
  server1u: [bays(8, 1), vent(0.35), usb],
  server1uWide: [bays(10, 1), vent(0.2), usb],
  server2u: [bays(12, 2, 'sff'), usb],
  server2uLff: [bays(6, 2, 'lff'), display(0.2), usb],
  server4u: [bays(6, 4, 'lff'), vent(0.25), usb],
});

/** Boîtiers posés : dimensions [largeur, hauteur, profondeur] en unités de la scène (1 unité = 50 cm), ports à l'arrière. */
const DESK = Object.freeze({
  router: { size: [1.2, 0.18, 0.7], front: [back(rj45(8, 1, { prefix: 'lan', from: 1, spacing: 1.05 })), back(rj45(2, 1, { prefix: 'wan', from: 0, spacing: 1.05 }))], leds: ['pwr', 'sys', 'wan', 'lan'] },
  routerSmall: { size: [0.7, 0.14, 0.5], front: [back(rj45(5, 1, { prefix: 'eth', from: 1, spacing: 1.1 }))], leds: ['pwr', 'sys', 'lan'] },
  firewall: { size: [0.9, 0.16, 0.6], front: [back(rj45(8, 1, { prefix: 'p', from: 1, spacing: 1.1 }))], leds: ['pwr', 'sys', 'wan', 'lan'] },
  controller: { size: [1.1, 0.18, 0.75], front: [back(rj45(10, 1, { prefix: 'ge', from: 0, spacing: 1.05 }))], leds: ['pwr', 'sys', 'lan'] },
  wifiRouter: { size: [1.15, 0.2, 0.7], front: [back(rj45(4, 1, { prefix: 'lan', from: 1, spacing: 1.2 })), back(rj45(1, 1, { prefix: 'wan', from: 0, spacing: 1.2 }))], leds: ['pwr', 'net', 'lan'], antennas: 4 },
  ont: { size: [0.75, 0.16, 0.5], front: [back({ ports: 'lc', count: 1, prefix: 'pon', from: 0 }), back(rj45(4, 1, { prefix: 'lan', from: 1, spacing: 1.1 }))], leds: ['pwr', 'pon', 'los', 'lan'] },
  ontWifi: { size: [0.85, 0.18, 0.55], front: [back({ ports: 'lc', count: 1, prefix: 'pon', from: 0 }), back(rj45(4, 1, { prefix: 'lan', from: 1, spacing: 1.1 }))], leds: ['pwr', 'pon', 'lan', 'net'], antennas: 2 },
  dsl: { size: [0.8, 0.16, 0.5], front: [back({ ports: 'rj11', count: 1 }), back(rj45(4, 1, { prefix: 'lan', from: 1, spacing: 1.1 }))], leds: ['pwr', 'dsl', 'net', 'lan'] },
  cable: { size: [0.6, 0.32, 0.6], front: [back({ ports: 'coax', count: 1 }), back(rj45(1, 1, { prefix: 'eth', from: 0, spacing: 1.2 }))], leds: ['pwr', 'ds', 'us', 'net'] },
  mobile: { size: [0.7, 0.3, 0.5], front: [back(rj45(2, 1, { prefix: 'lan', from: 1, spacing: 1.2 }))], leds: ['pwr', 'net', 'lan'], antennas: 2 },
});

/** Points d'accès de plafond (dôme) et poste de travail. */
const AP = Object.freeze({ size: [0.9, 0.14, 0.9], mount: 'ceiling' });
const TOWER_PC = Object.freeze({ size: [0.42, 0.9, 0.85], front: [bays(1, 1, 'lff')] });
const TOWER_SERVER = Object.freeze({ size: [0.95, 1.7, 1.45], front: [bays(1, 4, 'lff')] });
const LAPTOP = Object.freeze({ size: [0.66, 0.46, 0.46] });
const PHONE = Object.freeze({ size: [0.46, 0.3, 0.42] });

/** Les marques de chaque salle (nom affiché sur la façade, couleur de la plaque de section). */
export const BRANDS = Object.freeze({
  cisco: { name: 'Cisco', color: '#1ba0d7' },
  huawei: { name: 'Huawei', color: '#e60012' },
  juniper: { name: 'Juniper Networks', short: 'Juniper', color: '#84b135' },
  mikrotik: { name: 'MikroTik', color: '#293239' },
  nokia: { name: 'Nokia', color: '#124191' },
  aruba: { name: 'HPE Aruba Networking', short: 'Aruba', color: '#ff8300' },
  arista: { name: 'Arista', color: '#1f4e79' },
  fortinet: { name: 'Fortinet', color: '#da291c' },
  paloalto: { name: 'Palo Alto Networks', short: 'Palo Alto', color: '#fa582d' },
  checkpoint: { name: 'Check Point', color: '#e5197e' },
  sophos: { name: 'Sophos', color: '#005bc8' },
  ubiquiti: { name: 'Ubiquiti', color: '#006fff' },
  ruckus: { name: 'RUCKUS', color: '#f58220' },
  dell: { name: 'Dell Technologies', short: 'Dell', color: '#0076ce' },
  hpe: { name: 'Hewlett Packard Enterprise', short: 'HPE', color: '#01a982' },
  lenovo: { name: 'Lenovo', color: '#e2231a' },
  supermicro: { name: 'Supermicro', color: '#2d7a3b' },
  zte: { name: 'ZTE', color: '#0067b1' },
  netgear: { name: 'NETGEAR', color: '#6b3fa0' },
  tplink: { name: 'TP-Link', color: '#4acbd6' },
  hp: { name: 'HP', color: '#0096d6' },
  yealink: { name: 'Yealink', color: '#00a0e9' },
  apc: { name: 'APC by Schneider Electric', short: 'APC', color: '#3dcd58' },
  eaton: { name: 'Eaton', color: '#005eb8' },
  vertiv: { name: 'Vertiv', color: '#fe5b1a' },
  panduit: { name: 'Panduit', color: '#0072ce' },
  legrand: { name: 'Legrand', color: '#e2001a' },
  belden: { name: 'Belden', color: '#003b71' },
  commscope: { name: 'CommScope', color: '#0b5aa6' },
  corning: { name: 'Corning', color: '#00205b' },
  nexans: { name: 'Nexans', color: '#e3001b' },
});

/** Nom de marque affiché sur une façade (court quand il existe). */
export const brandLabel = (brand) => (BRANDS[brand].short || BRANDS[brand].name).toUpperCase();

const entries = {};
/** Ajoute une fiche. `kind` : un format de FRONT (rack) ou un objet { family, size, front… } (boîtier posé, tour…). */
function add(room, brand, id, label, { role, family = 'appliance', units, depth = 1.1, finish = 'dark', front, rear, carry = null, shape, fr, en, nameFr, nameEn, ...more }) {
  const base = shape || {};
  entries[id] = {
    room, maker: brand, category: CATEGORY_OF_ROOM[room], role, family, brand: brandLabel(brand), label, finish,
    ...(units !== undefined ? { units, depth } : {}),
    ...(base.size ? { size: base.size } : {}),
    ...(base.mount ? { mount: base.mount } : {}),
    ...(base.antennas ? { antennas: base.antennas } : {}),
    ...(base.leds ? { leds: base.leds } : {}),
    front: front || base.front,
    ...(rear ? { rear } : {}),
    ...(carry ? { carry } : {}),
    name: t(nameFr || `${BRANDS[brand].short || BRANDS[brand].name} ${label}`, nameEn || `${BRANDS[brand].short || BRANDS[brand].name} ${label}`),
    description: t(fr, en),
    ...more, // propres à une famille : count (prises), tray (tiroir à cassettes)
  };
}

/** Catégorie (couleur repère de la façade, catalog.mjs) de chaque salle. */
export const CATEGORY_OF_ROOM = Object.freeze({
  routers: 'router', switches: 'switch', firewalls: 'security', wireless: 'wireless', internet: 'modem',
  servers: 'server', power: 'infrastructure', endpoints: 'endpoint',
});

// ====================================================================== ROUTEURS
add('routers', 'cisco', 'cisco-isr1100', 'ISR 1100', { role: 'branch', family: 'desktop', shape: DESK.router, finish: 'black', carry: 'rt-4g', fr: 'Routeur d\'agence compact posé sur une tablette : accès WAN, petit switch LAN intégré, administration par la console Cisco IOS XE.', en: 'Compact branch router standing on a shelf: WAN access, built-in small LAN switch, managed through the Cisco IOS XE console.' });
add('routers', 'cisco', 'cisco-isr4331', 'ISR 4331', { role: 'edge', units: 1, finish: 'silver', front: FRONT.edge, carry: 'rt-4g', fr: 'Routeur de services intégrés 1U : routage d\'agence, VPN, interfaces Gigabit et modules optiques vers l\'opérateur.', en: '1U integrated services router: branch routing, VPN, Gigabit interfaces and optics towards the carrier.' });
add('routers', 'cisco', 'cisco-c8300', 'Catalyst 8300', { role: 'edge', units: 1, front: FRONT.edge8, carry: 'rt-4g', fr: 'Routeur de bordure 1U de la gamme Catalyst 8000 : SD-WAN, chiffrement, ports cuivre et SFP+.', en: '1U edge router of the Catalyst 8000 range: SD-WAN, encryption, copper and SFP+ ports.' });
add('routers', 'cisco', 'cisco-asr1002hx', 'ASR 1002-HX', { role: 'core', family: 'modular', units: 2, depth: 1.3, front: FRONT.service2u, carry: 'rt-4g', fr: 'Routeur d\'agrégation 2U pour les opérateurs et les grands sites : nombreux ports 10 Gb/s et processeur de routage dédié.', en: '2U aggregation router for carriers and large sites: many 10 Gb/s ports and a dedicated route processor.' });

add('routers', 'huawei', 'huawei-ar651', 'NetEngine AR651', { role: 'branch', family: 'desktop', shape: DESK.router, finish: 'white', carry: 'rt-2v', fr: 'Routeur d\'agence de bureau : deux ports WAN combinés et huit ports LAN Gigabit, système VRP.', en: 'Desktop branch router: two combo WAN ports and eight Gigabit LAN ports, VRP operating system.' });
add('routers', 'huawei', 'huawei-ar6140', 'NetEngine AR6140', { role: 'edge', units: 1, finish: 'silver', front: FRONT.edge8, carry: 'rt-2v', fr: 'Routeur d\'entreprise 1U : WAN Gigabit et 10 Gb/s, SD-WAN et VPN, administré en ligne de commande VRP.', en: '1U enterprise router: Gigabit and 10 Gb/s WAN, SD-WAN and VPN, managed with the VRP command line.' });
add('routers', 'huawei', 'huawei-ar6300', 'NetEngine AR6300', { role: 'modular', family: 'modular', units: 2, depth: 1.2, finish: 'silver', front: FRONT.modular2u, carry: 'rt-2v', fr: 'Routeur modulaire 2U : cartes d\'interfaces interchangeables pour les sièges et les gros sites.', en: 'Modular 2U router: interchangeable interface cards for headquarters and large sites.' });
add('routers', 'huawei', 'huawei-ne8000m8', 'NetEngine 8000 M8', { role: 'carrier', family: 'modular', units: 2, depth: 1.3, front: FRONT.carrier, carry: 'rt-2v', fr: 'Routeur d\'opérateur compact : agrégation métropolitaine, ports 10G et 100G, routage par segments.', en: 'Compact carrier router: metro aggregation, 10G and 100G ports, segment routing.' });

add('routers', 'juniper', 'juniper-acx710', 'ACX710', { role: 'edge', units: 1, front: FRONT.sfp12, carry: 'rt-4g', fr: 'Routeur d\'accès 1U pour les réseaux de collecte mobiles et métropolitains, système Junos.', en: '1U access router for mobile backhaul and metro networks, Junos OS.' });
add('routers', 'juniper', 'juniper-mx204', 'MX204', { role: 'edge', units: 1, front: FRONT.sfp12, carry: 'rt-4g', fr: 'Routeur universel 1U de la série MX : ports 10G et 100G, très utilisé en bordure d\'Internet.', en: '1U universal router of the MX series: 10G and 100G ports, widely used at the Internet edge.' });
add('routers', 'juniper', 'juniper-mx304', 'MX304', { role: 'core', family: 'modular', units: 2, depth: 1.3, front: FRONT.carrier, carry: 'rt-4g', fr: 'Routeur 2U de la série MX : haute densité de ports 100G et 400G, cartes de ligne modulaires.', en: '2U MX-series router: high density of 100G and 400G ports, modular line cards.' });
add('routers', 'juniper', 'juniper-srx380', 'SRX380', { role: 'branch', units: 1, front: FRONT.edge8, carry: 'rt-4g', fr: 'Passerelle de services 1U : routage et sécurité réunis pour une agence, ports Gigabit et 10G.', en: '1U services gateway: routing and security combined for a branch office, Gigabit and 10G ports.' });

add('routers', 'mikrotik', 'mikrotik-hexs', 'hEX S', { role: 'branch', family: 'desktop', shape: DESK.routerSmall, finish: 'white', carry: 'rt-2g', fr: 'Petit routeur de bureau à cinq ports Gigabit, système RouterOS : très répandu dans les laboratoires.', en: 'Small desktop router with five Gigabit ports, RouterOS system: very common in labs.' });
add('routers', 'mikrotik', 'mikrotik-rb5009', 'RB5009', { role: 'branch', family: 'desktop', shape: DESK.router, finish: 'silver', carry: 'rt-2g', fr: 'Routeur de bureau à boîtier métallique : ports Gigabit, un port 2,5G et une cage SFP+, RouterOS.', en: 'Desktop router in a metal case: Gigabit ports, one 2.5G port and an SFP+ cage, RouterOS.' });
add('routers', 'mikrotik', 'mikrotik-ccr2004', 'CCR2004', { role: 'edge', units: 1, front: FRONT.sfp12, carry: 'rt-4g', fr: 'Routeur « Cloud Core » 1U : douze cages SFP+ pour l\'agrégation de fournisseurs d\'accès, RouterOS.', en: '1U Cloud Core Router: twelve SFP+ cages for ISP aggregation, RouterOS.' });
add('routers', 'mikrotik', 'mikrotik-ccr2216', 'CCR2216', { role: 'core', units: 1, front: FRONT.sfp12, carry: 'rt-4g', fr: 'Routeur « Cloud Core » 1U de cœur : ports 25G et 100G, accélération matérielle du routage.', en: '1U core Cloud Core Router: 25G and 100G ports, hardware-accelerated routing.' });

add('routers', 'nokia', 'nokia-7705sarx', '7705 SAR-X', { role: 'edge', units: 1, front: FRONT.sfp12, carry: 'rt-4g', fr: 'Routeur d\'agrégation de services 1U pour les réseaux critiques (énergie, transport), système SR OS.', en: '1U service aggregation router for mission-critical networks (utilities, transport), SR OS.' });
add('routers', 'nokia', 'nokia-7705sar8', '7705 SAR-8', { role: 'modular', family: 'modular', units: 2, depth: 1.2, front: FRONT.modular2u, carry: 'rt-4g', fr: 'Routeur modulaire 2U : cartes d\'adaptation Gigabit, 10G et liaisons spécialisées.', en: 'Modular 2U router: Gigabit, 10G and specialised-link adapter cards.' });
add('routers', 'nokia', 'nokia-7250ixrs', '7250 IXR-s', { role: 'datacenter', units: 1, front: FRONT.datacenter, carry: 'rt-4g', fr: 'Routeur d\'interconnexion 1U pour les centres de données et les réseaux métropolitains.', en: '1U interconnect router for data centres and metro networks.' });
add('routers', 'nokia', 'nokia-7750sr1', '7750 SR-1', { role: 'core', family: 'modular', units: 2, depth: 1.3, front: FRONT.service2u, carry: 'rt-4g', fr: 'Routeur de services d\'opérateur : cœur IP/MPLS, VPN de niveau 2 et 3, très haute capacité.', en: 'Carrier service router: IP/MPLS core, layer-2 and layer-3 VPNs, very high capacity.' });

// ====================================================================== COMMUTATEURS
add('switches', 'cisco', 'cisco-c1000', 'Catalyst 1000-24T', { role: 'access', units: 1, finish: 'silver', front: FRONT.access24, carry: 'sw-24m', fr: 'Switch d\'accès administrable 1U pour les petites entreprises : 24 ports Gigabit et 4 ports montants SFP.', en: '1U managed access switch for small businesses: 24 Gigabit ports and 4 SFP uplinks.' });
add('switches', 'cisco', 'cisco-c9200l', 'Catalyst 9200L-48P', { role: 'access', units: 1, front: FRONT.access48, carry: 'sw-24m', fr: 'Switch d\'accès 48 ports avec alimentation électrique par le câble (PoE) pour les téléphones et les points d\'accès.', en: '48-port access switch with Power over Ethernet (PoE) for phones and access points.' });
add('switches', 'cisco', 'cisco-c9300', 'Catalyst 9300-48P', { role: 'distribution', units: 1, front: FRONT.dist24, carry: 'sw-24g', fr: 'Switch empilable de couche 3 pour les réseaux de campus : routage, segmentation, ports montants 10G.', en: 'Stackable layer-3 switch for campus networks: routing, segmentation, 10G uplinks.' });
add('switches', 'cisco', 'cisco-n93180', 'Nexus 93180YC-FX', { role: 'datacenter', units: 1, front: FRONT.datacenter, carry: 'sw-24g', fr: 'Switch de centre de données 1U : 48 ports 25G pour les serveurs et 6 ports 100G vers le cœur.', en: '1U data-centre switch: 48 25G server ports and 6 100G ports towards the spine.' });

add('switches', 'huawei', 'huawei-s5735l', 'S5735-L24T4S', { role: 'access', units: 1, finish: 'silver', front: FRONT.access24, carry: 'sw-24v', fr: 'Switch d\'accès Gigabit 24 ports et 4 SFP, console VRP comme le switch VS-24 du simulateur.', en: '24-port Gigabit access switch with 4 SFP, VRP console like the simulator\'s VS-24 switch.' });
add('switches', 'huawei', 'huawei-s5735s', 'S5735-S48T4X', { role: 'access', units: 1, finish: 'silver', front: FRONT.access48, carry: 'sw-24v', fr: 'Switch d\'accès 48 ports Gigabit et 4 ports montants 10G pour les étages d\'un campus.', en: '48-port Gigabit access switch with 4 10G uplinks for campus floors.' });
add('switches', 'huawei', 'huawei-s6730h', 'S6730-H24X6C', { role: 'multilayer', units: 1, front: FRONT.multilayer24, carry: 'sw-24v', fr: 'Switch d\'agrégation de couche 3 : ports 10G vers les étages, ports 100G vers le cœur.', en: 'Layer-3 aggregation switch: 10G ports to the floors, 100G ports to the core.' });
add('switches', 'huawei', 'huawei-ce6863', 'CloudEngine 6863', { role: 'datacenter', units: 1, front: FRONT.datacenter, carry: 'sw-24v', fr: 'Switch de centre de données 1U : ports 25G pour les serveurs, ports 100G montants.', en: '1U data-centre switch: 25G server ports, 100G uplinks.' });

add('switches', 'aruba', 'aruba-1930', 'Instant On 1930 24G', { role: 'access', units: 1, finish: 'white', front: FRONT.access24, carry: 'sw-24m', fr: 'Switch intelligent pour petites structures, administrable depuis une application ou une page web.', en: 'Smart switch for small offices, managed from an app or a web page.' });
add('switches', 'aruba', 'aruba-cx6100', 'CX 6100 48G', { role: 'access', units: 1, finish: 'white', front: FRONT.access48, carry: 'sw-24m', fr: 'Switch d\'accès 48 ports de la gamme CX, système AOS-CX.', en: '48-port access switch of the CX range, AOS-CX operating system.' });
add('switches', 'aruba', 'aruba-cx6300', 'CX 6300M', { role: 'distribution', units: 1, finish: 'white', front: FRONT.dist24, carry: 'sw-24g', fr: 'Switch empilable de couche 3 : accès et agrégation de campus, ports montants 25G et 50G.', en: 'Stackable layer-3 switch: campus access and aggregation, 25G and 50G uplinks.' });
add('switches', 'aruba', 'aruba-cx8325', 'CX 8325', { role: 'datacenter', units: 1, front: FRONT.datacenter, carry: 'sw-24g', fr: 'Switch de centre de données et de cœur de campus : 48 ports 25G et 100G montants.', en: 'Data-centre and campus-core switch: 48 25G ports and 100G uplinks.' });

add('switches', 'juniper', 'juniper-ex2300', 'EX2300-24T', { role: 'access', units: 1, front: FRONT.access24, carry: 'sw-24m', fr: 'Switch d\'accès Ethernet 24 ports Gigabit, système Junos.', en: '24-port Gigabit Ethernet access switch, Junos OS.' });
add('switches', 'juniper', 'juniper-ex3400', 'EX3400-48T', { role: 'access', units: 1, front: FRONT.access48, carry: 'sw-24m', fr: 'Switch d\'accès empilable 48 ports, montants 10G, pour les campus et les agences.', en: 'Stackable 48-port access switch, 10G uplinks, for campuses and branches.' });
add('switches', 'juniper', 'juniper-ex4400', 'EX4400-48P', { role: 'multilayer', units: 1, front: FRONT.multilayer24, carry: 'sw-24g', fr: 'Switch de couche 3 avec PoE : agrégation de campus, segmentation par EVPN-VXLAN.', en: 'Layer-3 PoE switch: campus aggregation, EVPN-VXLAN segmentation.' });
add('switches', 'juniper', 'juniper-qfx5120', 'QFX5120-48Y', { role: 'datacenter', units: 1, front: FRONT.datacenter, carry: 'sw-24g', fr: 'Switch de centre de données 1U : 48 ports 25G et ports 100G montants, architecture spine-leaf.', en: '1U data-centre switch: 48 25G ports and 100G uplinks, spine-leaf architecture.' });

add('switches', 'arista', 'arista-720xp24', '720XP-24ZY4', { role: 'access', units: 1, front: FRONT.access24, carry: 'sw-24g', fr: 'Switch d\'accès de campus avec PoE et ports multigigabit, système EOS.', en: 'Campus access switch with PoE and multi-gigabit ports, EOS operating system.' });
add('switches', 'arista', 'arista-720xp48', '720XP-48ZC2', { role: 'access', units: 1, front: FRONT.access48, carry: 'sw-24g', fr: 'Switch d\'accès 48 ports multigigabit avec PoE, ports montants 25G et 100G.', en: '48-port multi-gigabit PoE access switch, 25G and 100G uplinks.' });
add('switches', 'arista', 'arista-7050sx3', '7050SX3-48YC8', { role: 'datacenter', units: 1, front: FRONT.datacenter, carry: 'sw-24g', fr: 'Switch « leaf » de centre de données : 48 ports 25G vers les serveurs, 8 ports 100G.', en: 'Data-centre leaf switch: 48 25G server ports, 8 100G ports.' });
add('switches', 'arista', 'arista-7280sr3', '7280SR3-48YC8', { role: 'core', units: 1, front: FRONT.datacenter, carry: 'sw-24g', fr: 'Switch-routeur à grands tampons mémoire, pour l\'interconnexion et la bordure d\'Internet.', en: 'Deep-buffer switch-router for interconnect and Internet edge.' });

// ====================================================================== PARE-FEU
add('firewalls', 'fortinet', 'fortinet-fg40f', 'FortiGate 40F', { role: 'branch', family: 'desktop', shape: DESK.firewall, finish: 'black', carry: 'fw-3g', fr: 'Pare-feu nouvelle génération de bureau pour les petits sites : VPN, filtrage, SD-WAN.', en: 'Desktop next-generation firewall for small sites: VPN, filtering, SD-WAN.' });
add('firewalls', 'fortinet', 'fortinet-fg60f', 'FortiGate 60F', { role: 'branch', family: 'desktop', shape: DESK.firewall, finish: 'black', carry: 'fw-3g', fr: 'Pare-feu de bureau pour les agences : processeur de sécurité dédié, SD-WAN intégré.', en: 'Desktop firewall for branch offices: dedicated security processor, built-in SD-WAN.' });
add('firewalls', 'fortinet', 'fortinet-fg100f', 'FortiGate 100F', { role: 'firewall', units: 1, front: FRONT.firewall16, carry: 'fw-8g', fr: 'Pare-feu 1U de moyenne entreprise : nombreux ports Gigabit, zones LAN, WAN et DMZ.', en: '1U mid-size enterprise firewall: many Gigabit ports, LAN, WAN and DMZ zones.' });
add('firewalls', 'fortinet', 'fortinet-fg600f', 'FortiGate 600F', { role: 'appliance', units: 1, front: FRONT.firewall, carry: 'fw-8g', fr: 'Pare-feu de campus 1U : inspection du trafic chiffré, ports 10G et 25G.', en: '1U campus firewall: encrypted-traffic inspection, 10G and 25G ports.' });

add('firewalls', 'paloalto', 'paloalto-pa410', 'PA-410', { role: 'branch', family: 'desktop', shape: DESK.firewall, finish: 'black', carry: 'fw-3g', fr: 'Pare-feu nouvelle génération de bureau, système PAN-OS : contrôle des applications et des utilisateurs.', en: 'Desktop next-generation firewall, PAN-OS: application and user control.' });
add('firewalls', 'paloalto', 'paloalto-pa440', 'PA-440', { role: 'branch', family: 'desktop', shape: DESK.firewall, finish: 'black', carry: 'fw-3g', fr: 'Pare-feu de bureau pour les agences et les magasins, géré centralement.', en: 'Desktop firewall for branches and retail stores, centrally managed.' });
add('firewalls', 'paloalto', 'paloalto-pa1410', 'PA-1410', { role: 'firewall', units: 1, front: FRONT.firewall16, carry: 'fw-8g', fr: 'Pare-feu 1U de moyenne entreprise : prévention des menaces, inspection TLS, ports Gigabit et 10G.', en: '1U mid-size enterprise firewall: threat prevention, TLS inspection, Gigabit and 10G ports.' });
add('firewalls', 'paloalto', 'paloalto-pa3410', 'PA-3410', { role: 'appliance', units: 1, front: FRONT.firewall, carry: 'fw-8g', fr: 'Pare-feu 1U de campus et de centre de données : ports 10G et 25G.', en: '1U campus and data-centre firewall: 10G and 25G ports.' });

add('firewalls', 'cisco', 'cisco-fpr1010', 'Firepower 1010', { role: 'branch', family: 'desktop', shape: DESK.firewall, finish: 'black', carry: 'fw-3g', fr: 'Pare-feu de bureau pour les petits sites, avec quelques ports PoE pour alimenter un téléphone ou un point d\'accès.', en: 'Desktop firewall for small sites, with a few PoE ports to power a phone or an access point.' });
add('firewalls', 'cisco', 'cisco-fpr1150', 'Firepower 1150', { role: 'firewall', units: 1, front: FRONT.firewall, carry: 'fw-8g', fr: 'Pare-feu 1U : défense contre les intrusions, VPN d\'accès distant, ports SFP.', en: '1U firewall: intrusion prevention, remote-access VPN, SFP ports.' });
add('firewalls', 'cisco', 'cisco-fpr2130', 'Firepower 2130', { role: 'appliance', units: 1, front: FRONT.firewall16, carry: 'fw-8g', fr: 'Pare-feu 1U de site principal : nombreux ports cuivre et ports 10G.', en: '1U main-site firewall: many copper ports and 10G ports.' });
add('firewalls', 'cisco', 'cisco-sfw3110', 'Secure Firewall 3110', { role: 'appliance', units: 1, front: FRONT.firewall, carry: 'fw-8g', fr: 'Pare-feu 1U pour les centres de données : inspection du trafic chiffré à haut débit.', en: '1U data-centre firewall: high-throughput encrypted-traffic inspection.' });

add('firewalls', 'checkpoint', 'checkpoint-1600', 'Quantum Spark 1600', { role: 'branch', units: 1, finish: 'white', front: FRONT.firewall16, carry: 'fw-8g', fr: 'Passerelle de sécurité 1U pour les PME : 16 ports LAN Gigabit et un port WAN.', en: '1U security gateway for small businesses: 16 Gigabit LAN ports and one WAN port.' });
add('firewalls', 'checkpoint', 'checkpoint-3600', 'Quantum 3600', { role: 'branch', family: 'desktop', shape: DESK.firewall, finish: 'white', carry: 'fw-3g', fr: 'Passerelle de sécurité de bureau pour les agences : 6 ports Gigabit, posée ou montée en baie avec un kit.', en: 'Desktop security gateway for branches: 6 Gigabit ports, standing or rack-mounted with a kit.' });
add('firewalls', 'checkpoint', 'checkpoint-6600', 'Quantum 6600', { role: 'firewall', units: 1, finish: 'white', front: FRONT.firewall, carry: 'fw-8g', fr: 'Passerelle de sécurité 1U d\'entreprise : 10 ports Gigabit et, en option, des ports 10G SFP+.', en: '1U enterprise security gateway: 10 Gigabit ports and optional 10G SFP+ ports.' });
add('firewalls', 'checkpoint', 'checkpoint-16200', 'Quantum 16200', { role: 'appliance', family: 'modular', units: 2, depth: 1.3, finish: 'white', front: FRONT.firewall2u, carry: 'fw-8g', fr: 'Passerelle de sécurité 2U pour les grands sites : cartes d\'extension cuivre et fibre.', en: '2U security gateway for large sites: copper and fibre expansion cards.' });

add('firewalls', 'sophos', 'sophos-xgs87', 'XGS 87', { role: 'branch', family: 'desktop', shape: DESK.firewall, finish: 'white', carry: 'fw-3g', fr: 'Pare-feu de bureau pour les petites agences et les magasins.', en: 'Desktop firewall for small branches and stores.' });
add('firewalls', 'sophos', 'sophos-xgs2100', 'XGS 2100', { role: 'firewall', units: 1, front: FRONT.firewall, carry: 'fw-8g', fr: 'Pare-feu 1U de la gamme XGS, avec un processeur dédié à l\'accélération du trafic.', en: '1U XGS-range firewall, with a dedicated traffic-acceleration processor.' });
add('firewalls', 'sophos', 'sophos-xgs4300', 'XGS 4300', { role: 'appliance', units: 1, front: FRONT.firewall16, carry: 'fw-8g', fr: 'Pare-feu 1U pour les sites moyens : deux logements d\'extension de ports.', en: '1U firewall for mid-size sites: two port-expansion bays.' });
add('firewalls', 'sophos', 'sophos-xgs6500', 'XGS 6500', { role: 'appliance', family: 'modular', units: 2, depth: 1.3, front: FRONT.firewall2u, carry: 'fw-8g', fr: 'Pare-feu 2U de campus : alimentations et disques redondants, ports 10G.', en: '2U campus firewall: redundant power supplies and drives, 10G ports.' });

// ====================================================================== SANS FIL
add('wireless', 'cisco', 'cisco-c9800l', 'Catalyst 9800-L', { role: 'controller', units: 1, front: FRONT.controller, fr: 'Contrôleur Wi-Fi 1U : configure et supervise les points d\'accès d\'un site.', en: '1U wireless LAN controller: configures and monitors the access points of a site.' });
add('wireless', 'cisco', 'cisco-c9120', 'Catalyst 9120AX', { role: 'access-point', family: 'ap', shape: AP, finish: 'white', fr: 'Point d\'accès Wi-Fi 6 de plafond pour les bureaux.', en: 'Wi-Fi 6 ceiling access point for offices.' });
add('wireless', 'cisco', 'cisco-c9136', 'Catalyst 9136', { role: 'access-point', family: 'ap', shape: AP, finish: 'white', fr: 'Point d\'accès Wi-Fi 6E (bande 6 GHz) pour les lieux très fréquentés.', en: 'Wi-Fi 6E (6 GHz band) access point for crowded venues.' });
add('wireless', 'cisco', 'cisco-mr46', 'Meraki MR46', { role: 'access-point', family: 'ap', shape: AP, finish: 'white', fr: 'Point d\'accès Wi-Fi 6 administré dans le nuage (Meraki).', en: 'Cloud-managed Wi-Fi 6 access point (Meraki).' });

add('wireless', 'huawei', 'huawei-ac6508', 'AC6508', { role: 'controller', family: 'desktop', shape: DESK.controller, finish: 'silver', fr: 'Contrôleur Wi-Fi de bureau : 10 ports GE et 2 ports 10 GE, gère les points d\'accès d\'une PME.', en: 'Desktop wireless controller: 10 GE and 2 10 GE ports, manages the access points of a small business.' });
add('wireless', 'huawei', 'huawei-ae5761', 'AirEngine 5761-11', { role: 'access-point', family: 'ap', shape: AP, finish: 'white', fr: 'Point d\'accès Wi-Fi 6 à antennes intelligentes pour les bureaux et les écoles.', en: 'Wi-Fi 6 access point with smart antennas for offices and schools.' });
add('wireless', 'huawei', 'huawei-ae6761', 'AirEngine 6761-21', { role: 'access-point', family: 'ap', shape: AP, finish: 'white', fr: 'Point d\'accès Wi-Fi 6 haute densité : port montant 10G optique et 2,5G cuivre.', en: 'High-density Wi-Fi 6 access point: 10G optical and 2.5G copper uplinks.' });
add('wireless', 'huawei', 'huawei-ae5762', 'AirEngine 5762-12', { role: 'access-point', family: 'ap', shape: AP, finish: 'white', fr: 'Point d\'accès Wi-Fi 6 d\'entrée de gamme pour les petites salles.', en: 'Entry-level Wi-Fi 6 access point for small rooms.' });

add('wireless', 'aruba', 'aruba-9004', '9004 Gateway', { role: 'controller', family: 'desktop', shape: DESK.controller, finish: 'white', fr: 'Passerelle de bureau : contrôle les points d\'accès et sécurise le site.', en: 'Desktop gateway: controls the access points and secures the site.' });
add('wireless', 'aruba', 'aruba-ap515', 'AP-515', { role: 'access-point', family: 'ap', shape: AP, finish: 'white', fr: 'Point d\'accès Wi-Fi 6 de plafond, géré par un contrôleur ou dans le nuage.', en: 'Wi-Fi 6 ceiling access point, managed by a controller or from the cloud.' });
add('wireless', 'aruba', 'aruba-ap635', 'AP-635', { role: 'access-point', family: 'ap', shape: AP, finish: 'white', fr: 'Point d\'accès Wi-Fi 6E tri-bande.', en: 'Tri-band Wi-Fi 6E access point.' });
add('wireless', 'aruba', 'aruba-ap22', 'Instant On AP22', { role: 'access-point', family: 'ap', shape: AP, finish: 'white', fr: 'Point d\'accès Wi-Fi 6 pour les petites structures, réglé depuis une application.', en: 'Wi-Fi 6 access point for small offices, set up from an app.' });

add('wireless', 'ubiquiti', 'ubiquiti-udmpro', 'UniFi Dream Machine Pro', { role: 'controller', units: 1, finish: 'silver', front: FRONT.controller, carry: 'rt-2v', fr: 'Passerelle 1U : routeur, pare-feu et contrôleur des points d\'accès UniFi.', en: '1U gateway: router, firewall and controller for UniFi access points.' });
add('wireless', 'ubiquiti', 'ubiquiti-u6pro', 'U6 Pro', { role: 'access-point', family: 'ap', shape: AP, finish: 'white', fr: 'Point d\'accès Wi-Fi 6 de plafond de la gamme UniFi.', en: 'UniFi-range Wi-Fi 6 ceiling access point.' });
add('wireless', 'ubiquiti', 'ubiquiti-u6ent', 'U6 Enterprise', { role: 'access-point', family: 'ap', shape: AP, finish: 'white', fr: 'Point d\'accès Wi-Fi 6E pour les grands espaces, port 2,5G.', en: 'Wi-Fi 6E access point for large spaces, 2.5G port.' });
add('wireless', 'ubiquiti', 'ubiquiti-u7pro', 'U7 Pro', { role: 'access-point', family: 'ap', shape: AP, finish: 'white', fr: 'Point d\'accès Wi-Fi 7 de la gamme UniFi.', en: 'UniFi-range Wi-Fi 7 access point.' });

add('wireless', 'ruckus', 'ruckus-sz144', 'SmartZone 144', { role: 'controller', units: 1, front: FRONT.controller, fr: 'Contrôleur Wi-Fi 1U pour les campus et les réseaux d\'agences.', en: '1U wireless controller for campuses and branch networks.' });
add('wireless', 'ruckus', 'ruckus-r550', 'R550', { role: 'access-point', family: 'ap', shape: AP, finish: 'white', fr: 'Point d\'accès Wi-Fi 6 pour les salles de classe et les bureaux.', en: 'Wi-Fi 6 access point for classrooms and offices.' });
add('wireless', 'ruckus', 'ruckus-r750', 'R750', { role: 'access-point', family: 'ap', shape: AP, finish: 'white', fr: 'Point d\'accès Wi-Fi 6 haute densité, radios Bluetooth et Zigbee intégrées.', en: 'High-density Wi-Fi 6 access point, built-in Bluetooth and Zigbee radios.' });
add('wireless', 'ruckus', 'ruckus-r850', 'R850', { role: 'access-point', family: 'ap', shape: AP, finish: 'white', fr: 'Point d\'accès Wi-Fi 6 haut de gamme à 12 flux spatiaux.', en: 'High-end Wi-Fi 6 access point with 12 spatial streams.' });

// ====================================================================== ACCÈS INTERNET
add('internet', 'huawei', 'huawei-hg8245h', 'EchoLife HG8245H', { role: 'ont', family: 'desktop', shape: DESK.ontWifi, finish: 'white', fr: 'Terminal fibre optique (ONT) GPON : la fibre de l\'opérateur arrive à l\'arrière, quatre ports Ethernet vers la maison.', en: 'GPON optical network terminal (ONT): the carrier\'s fibre arrives at the back, four Ethernet ports to the home.' });
add('internet', 'huawei', 'huawei-hg8145x6', 'OptiXstar HG8145X6', { role: 'ont', family: 'desktop', shape: DESK.ontWifi, finish: 'white', fr: 'Terminal fibre GPON avec Wi-Fi 6 intégré.', en: 'GPON fibre terminal with built-in Wi-Fi 6.' });
add('internet', 'huawei', 'huawei-5gcpepro2', '5G CPE Pro 2', { role: 'mobile', family: 'desktop', shape: DESK.mobile, finish: 'white', fr: 'Routeur 5G : accès à Internet par le réseau mobile, quand la fibre n\'arrive pas.', en: '5G router: Internet access over the mobile network where fibre does not reach.' });
add('internet', 'huawei', 'huawei-b535', 'B535', { role: 'mobile', family: 'desktop', shape: DESK.mobile, finish: 'black', fr: 'Routeur 4G avec carte SIM et ports Ethernet.', en: '4G router with SIM card and Ethernet ports.' });

add('internet', 'zte', 'zte-f670l', 'ZXHN F670L', { role: 'ont', family: 'desktop', shape: DESK.ontWifi, finish: 'white', fr: 'Terminal fibre GPON avec Wi-Fi, fourni par de nombreux opérateurs.', en: 'GPON fibre terminal with Wi-Fi, supplied by many carriers.' });
add('internet', 'zte', 'zte-f680', 'ZXHN F680', { role: 'ont', family: 'desktop', shape: DESK.ontWifi, finish: 'white', fr: 'Terminal fibre GPON double bande pour les foyers.', en: 'Dual-band GPON fibre terminal for homes.' });
add('internet', 'zte', 'zte-mf286d', 'MF286D', { role: 'mobile', family: 'desktop', shape: DESK.mobile, finish: 'white', fr: 'Routeur 4G de bureau : partage une connexion mobile en Wi-Fi et en Ethernet.', en: 'Desktop 4G router: shares a mobile connection over Wi-Fi and Ethernet.' });
add('internet', 'zte', 'zte-mc888', 'MC888', { role: 'mobile', family: 'desktop', shape: DESK.mobile, finish: 'white', fr: 'Routeur 5G d\'intérieur.', en: 'Indoor 5G router.' });

add('internet', 'nokia', 'nokia-g240wf', 'G-240W-F', { role: 'ont', family: 'desktop', shape: DESK.ont, finish: 'white', fr: 'Terminal fibre GPON avec Wi-Fi et ports Ethernet.', en: 'GPON fibre terminal with Wi-Fi and Ethernet ports.' });
add('internet', 'nokia', 'nokia-xs010xq', 'XS-010X-Q', { role: 'ont', family: 'desktop', shape: DESK.ont, finish: 'white', fr: 'Terminal fibre XGS-PON : jusqu\'à 10 Gb/s sur la fibre de l\'opérateur.', en: 'XGS-PON fibre terminal: up to 10 Gb/s on the carrier\'s fibre.' });
add('internet', 'nokia', 'nokia-fastmile5g', 'FastMile 5G Gateway', { role: 'mobile', family: 'desktop', shape: DESK.mobile, finish: 'white', fr: 'Passerelle 5G pour l\'accès fixe sans fil à Internet.', en: '5G gateway for fixed wireless Internet access.' });
add('internet', 'nokia', 'nokia-beacon6', 'Beacon 6', { role: 'wifi', family: 'desktop', shape: DESK.wifiRouter, finish: 'white', fr: 'Routeur Wi-Fi 6 maillé, à placer derrière le terminal fibre.', en: 'Mesh Wi-Fi 6 router, to place behind the fibre terminal.' });

add('internet', 'netgear', 'netgear-cm1000', 'Nighthawk CM1000', { role: 'cable', family: 'desktop', shape: DESK.cable, finish: 'black', fr: 'Modem câble DOCSIS 3.1 : prise coaxiale vers le réseau câblé, port Ethernet Gigabit.', en: 'DOCSIS 3.1 cable modem: coaxial jack to the cable network, Gigabit Ethernet port.' });
add('internet', 'netgear', 'netgear-cm2000', 'Nighthawk CM2000', { role: 'cable', family: 'desktop', shape: DESK.cable, finish: 'black', fr: 'Modem câble DOCSIS 3.1 multigigabit.', en: 'Multi-gigabit DOCSIS 3.1 cable modem.' });
add('internet', 'netgear', 'netgear-dm200', 'DM200', { role: 'dsl', family: 'desktop', shape: DESK.dsl, finish: 'black', fr: 'Modem ADSL2+/VDSL2 : prise téléphonique vers la ligne, port Ethernet vers le routeur.', en: 'ADSL2+/VDSL2 modem: phone jack to the line, Ethernet port to the router.' });
add('internet', 'netgear', 'netgear-lm1200', 'LM1200', { role: 'mobile', family: 'desktop', shape: DESK.mobile, finish: 'black', fr: 'Modem 4G LTE à carte SIM, avec port Ethernet.', en: '4G LTE modem with a SIM card and an Ethernet port.' });

add('internet', 'tplink', 'tplink-vr600', 'Archer VR600', { role: 'dsl', family: 'desktop', shape: DESK.dsl, finish: 'black', fr: 'Modem-routeur VDSL/ADSL avec Wi-Fi.', en: 'VDSL/ADSL modem router with Wi-Fi.' });
add('internet', 'tplink', 'tplink-mr600', 'Archer MR600', { role: 'mobile', family: 'desktop', shape: DESK.mobile, finish: 'black', fr: 'Routeur 4G+ avec carte SIM et Wi-Fi.', en: '4G+ router with SIM card and Wi-Fi.' });
add('internet', 'tplink', 'tplink-xc220', 'XC220-G3v', { role: 'ont', family: 'desktop', shape: DESK.ontWifi, finish: 'white', fr: 'Terminal fibre GPON avec routeur Wi-Fi intégré.', en: 'GPON fibre terminal with built-in Wi-Fi router.' });
add('internet', 'tplink', 'tplink-ax73', 'Archer AX73', { role: 'wifi', family: 'desktop', shape: DESK.wifiRouter, finish: 'black', carry: 'rt-2v', fr: 'Routeur Wi-Fi 6 domestique, à brancher derrière un modem ou un terminal fibre.', en: 'Home Wi-Fi 6 router, to plug behind a modem or a fibre terminal.' });

// ====================================================================== SERVEURS
add('servers', 'dell', 'dell-r660', 'PowerEdge R660', { role: 'web', family: 'server', units: 1, depth: 1.5, front: FRONT.server1uWide, rear: rearEth(4), carry: 'srv-1g', fr: 'Serveur 1U à deux processeurs : applications web, virtualisation dense.', en: '1U dual-processor server: web applications, dense virtualisation.' });
add('servers', 'dell', 'dell-r760', 'PowerEdge R760', { role: 'application', family: 'server', units: 2, depth: 1.5, front: FRONT.server2u, rear: rearEthSfp(2), carry: 'srv-10g', fr: 'Serveur 2U polyvalent : bases de données, virtualisation, nombreux disques.', en: 'Versatile 2U server: databases, virtualisation, many drives.' });
add('servers', 'dell', 'dell-r760xd2', 'PowerEdge R760xd2', { role: 'storage', family: 'server', units: 2, depth: 1.5, front: FRONT.server2uLff, rear: rearEthSfp(2), carry: 'srv-10g', fr: 'Serveur de stockage 2U à grands disques 3,5 pouces.', en: '2U storage server with large 3.5-inch drives.' });
add('servers', 'dell', 'dell-t560', 'PowerEdge T560', { role: 'tower', family: 'tower', shape: TOWER_SERVER, finish: 'black', carry: 'srv-1g', fr: 'Serveur tour pour une agence ou une PME, posé au sol.', en: 'Tower server for a branch or a small business, standing on the floor.' });

add('servers', 'hpe', 'hpe-dl360', 'ProLiant DL360 Gen11', { role: 'web', family: 'server', units: 1, depth: 1.5, front: FRONT.server1u, rear: rearEth(4), carry: 'srv-1g', fr: 'Serveur 1U à deux processeurs pour les centres de données.', en: '1U dual-processor server for data centres.' });
add('servers', 'hpe', 'hpe-dl380', 'ProLiant DL380 Gen11', { role: 'application', family: 'server', units: 2, depth: 1.5, front: FRONT.server2u, rear: rearEthSfp(2), carry: 'srv-10g', fr: 'Serveur 2U de référence pour la virtualisation et les bases de données.', en: 'Reference 2U server for virtualisation and databases.' });
add('servers', 'hpe', 'hpe-dl560', 'ProLiant DL560 Gen11', { role: 'database', family: 'server', units: 2, depth: 1.5, front: FRONT.server2u, rear: rearEthSfp(2), carry: 'srv-10g', fr: 'Serveur 2U à quatre processeurs pour les bases de données très sollicitées.', en: '2U four-processor server for heavily used databases.' });
add('servers', 'hpe', 'hpe-ml350', 'ProLiant ML350 Gen11', { role: 'tower', family: 'tower', shape: TOWER_SERVER, finish: 'black', carry: 'srv-1g', fr: 'Serveur tour évolutif pour les sites distants.', en: 'Expandable tower server for remote sites.' });

add('servers', 'lenovo', 'lenovo-sr630', 'ThinkSystem SR630 V3', { role: 'web', family: 'server', units: 1, depth: 1.5, front: FRONT.server1uWide, rear: rearEth(4), carry: 'srv-1g', fr: 'Serveur 1U à deux processeurs, très dense.', en: 'Dense 1U dual-processor server.' });
add('servers', 'lenovo', 'lenovo-sr650', 'ThinkSystem SR650 V3', { role: 'application', family: 'server', units: 2, depth: 1.5, front: FRONT.server2u, rear: rearEthSfp(2), carry: 'srv-10g', fr: 'Serveur 2U polyvalent pour la virtualisation.', en: 'Versatile 2U server for virtualisation.' });
add('servers', 'lenovo', 'lenovo-sr850', 'ThinkSystem SR850 V3', { role: 'database', family: 'server', units: 2, depth: 1.5, front: FRONT.server2uLff, rear: rearEthSfp(2), carry: 'srv-10g', fr: 'Serveur 2U à quatre processeurs pour l\'analyse de données.', en: '2U four-processor server for data analytics.' });
add('servers', 'lenovo', 'lenovo-st650', 'ThinkSystem ST650 V3', { role: 'tower', family: 'tower', shape: TOWER_SERVER, finish: 'black', carry: 'srv-1g', fr: 'Serveur tour à deux processeurs.', en: 'Dual-processor tower server.' });

add('servers', 'cisco', 'cisco-c220', 'UCS C220 M7', { role: 'web', family: 'server', units: 1, depth: 1.5, front: FRONT.server1u, rear: rearEth(2), carry: 'srv-1g', fr: 'Serveur 1U de la gamme UCS.', en: '1U UCS-range server.' });
add('servers', 'cisco', 'cisco-c240', 'UCS C240 M7', { role: 'application', family: 'server', units: 2, depth: 1.5, front: FRONT.server2u, rear: rearEthSfp(2), carry: 'srv-10g', fr: 'Serveur 2U UCS pour le stockage et la virtualisation.', en: '2U UCS server for storage and virtualisation.' });
add('servers', 'cisco', 'cisco-c225', 'UCS C225 M8', { role: 'web', family: 'server', units: 1, depth: 1.5, front: FRONT.server1uWide, rear: rearEth(2), carry: 'srv-1g', fr: 'Serveur 1U UCS à un processeur.', en: 'Single-processor 1U UCS server.' });
add('servers', 'cisco', 'cisco-c245', 'UCS C245 M8', { role: 'database', family: 'server', units: 2, depth: 1.5, front: FRONT.server2uLff, rear: rearEthSfp(2), carry: 'srv-10g', fr: 'Serveur 2U UCS à deux processeurs.', en: 'Dual-processor 2U UCS server.' });

add('servers', 'supermicro', 'supermicro-1029u', 'SYS-1029U-TR4', { role: 'web', family: 'server', units: 1, depth: 1.5, front: FRONT.server1uWide, rear: rearEth(4), carry: 'srv-1g', fr: 'Serveur 1U à deux processeurs et quatre ports réseau.', en: '1U dual-processor server with four network ports.' });
add('servers', 'supermicro', 'supermicro-2029u', 'SYS-2029U-TR4', { role: 'application', family: 'server', units: 2, depth: 1.5, front: FRONT.server2u, rear: rearEth(4), carry: 'srv-10g', fr: 'Serveur 2U à deux processeurs.', en: '2U dual-processor server.' });
add('servers', 'supermicro', 'supermicro-6049p', 'SYS-6049P-E1CR24H', { role: 'storage', family: 'server', units: 4, depth: 1.5, front: FRONT.server4u, rear: rearEthSfp(2), carry: 'srv-10g', fr: 'Serveur de stockage 4U à 24 disques 3,5 pouces.', en: '4U storage server with 24 3.5-inch drives.' });
add('servers', 'supermicro', 'supermicro-7049a', 'SYS-7049A-T', { role: 'tower', family: 'tower', shape: TOWER_SERVER, finish: 'black', carry: 'srv-1g', fr: 'Station de travail ou serveur tour à deux processeurs.', en: 'Dual-processor tower workstation or server.' });

// ====================================================================== BAIES ET ÉNERGIE
add('power', 'apc', 'apc-srt3000', 'Smart-UPS SRT 3000', { role: 'ups', family: 'ups', units: 2, depth: 1.5, fr: 'Onduleur en ligne 2U de 3 kVA : alimente les équipements pendant une coupure de courant.', en: '2U 3 kVA online UPS: powers the equipment during a power cut.' });
add('power', 'apc', 'apc-smt1500', 'Smart-UPS 1500', { role: 'ups', family: 'ups', units: 2, depth: 1.3, fr: 'Onduleur interactif 2U de 1,5 kVA pour une petite baie.', en: '2U 1.5 kVA line-interactive UPS for a small rack.' });
add('power', 'apc', 'apc-ap7920', 'Rack PDU AP7920', { role: 'pdu', family: 'pdu', units: 1, depth: 0.5, fr: 'Multiprise de baie 1U commutée : chaque prise s\'allume ou s\'éteint à distance.', en: '1U switched rack PDU: each outlet is switched on or off remotely.' });
add('power', 'apc', 'apc-ar8136', 'Rack PDU de base 1U', { role: 'pdu', family: 'pdu', units: 1, depth: 0.5, nameFr: 'APC Multiprise de baie 1U', nameEn: 'APC 1U basic rack PDU', fr: 'Multiprise de baie simple, 8 prises C13.', en: 'Basic rack PDU, 8 C13 outlets.' });

add('power', 'eaton', 'eaton-9px3000', '9PX 3000', { role: 'ups', family: 'ups', units: 2, depth: 1.5, fr: 'Onduleur en ligne double conversion, en tour ou en baie.', en: 'Double-conversion online UPS, tower or rack.' });
add('power', 'eaton', 'eaton-5px1500', '5PX 1500', { role: 'ups', family: 'ups', units: 2, depth: 1.3, fr: 'Onduleur interactif pour les baies réseau.', en: 'Line-interactive UPS for network racks.' });
add('power', 'eaton', 'eaton-epdu', 'ePDU G3', { role: 'pdu', family: 'pdu', units: 1, depth: 0.5, fr: 'Multiprise de baie avec mesure de la consommation.', en: 'Rack PDU with power metering.' });
add('power', 'eaton', 'eaton-epdu-basic', 'ePDU basique 1U', { role: 'pdu', family: 'pdu', units: 1, depth: 0.5, nameFr: 'Eaton Multiprise de baie basique 1U', nameEn: 'Eaton basic 1U rack PDU', fr: 'Multiprise de baie sans mesure, pour les petites installations.', en: 'Unmetered rack PDU for small installations.' });

add('power', 'vertiv', 'vertiv-gxt5', 'Liebert GXT5 3000', { role: 'ups', family: 'ups', units: 2, depth: 1.5, fr: 'Onduleur en ligne 2U pour les baies informatiques.', en: '2U online UPS for IT racks.' });
add('power', 'vertiv', 'vertiv-psi5', 'Liebert PSI5 1500', { role: 'ups', family: 'ups', units: 2, depth: 1.3, fr: 'Onduleur interactif 2U pour les armoires réseau.', en: '2U line-interactive UPS for network cabinets.' });
add('power', 'vertiv', 'vertiv-geist', 'Geist rPDU', { role: 'pdu', family: 'pdu', units: 1, depth: 0.5, fr: 'Multiprise de baie supervisée.', en: 'Monitored rack PDU.' });
add('power', 'vertiv', 'vertiv-avocent', 'Avocent AutoView', { role: 'kvm', units: 1, depth: 0.9, front: [rj45(8, 1, { prefix: 'srv', from: 1, spacing: 1.35 }), vent(0.3), usb], fr: 'Commutateur KVM 1U : un seul écran et un seul clavier pour plusieurs serveurs.', en: '1U KVM switch: one screen and keyboard for several servers.' });

add('power', 'panduit', 'panduit-dp24', 'DP24 Cat 6A', { role: 'copper-patch', family: 'patch', units: 1, depth: 0.5, finish: 'black', count: 24, fr: 'Panneau de brassage cuivre 24 prises : chaque câble d\'étage y arrive sur une prise numérotée.', en: '24-jack copper patch panel: each floor cable ends on a numbered jack.' });
add('power', 'panduit', 'panduit-dp48', 'DP48 Cat 6', { role: 'copper-patch', family: 'patch', units: 2, depth: 0.5, finish: 'black', count: 48, fr: 'Panneau de brassage cuivre 48 prises sur deux rangées.', en: '48-jack copper patch panel in two rows.' });
add('power', 'panduit', 'panduit-fiber', 'FLEX fibre 1U', { role: 'fiber-patch', family: 'fiber', units: 1, depth: 0.9, finish: 'black', count: 24, nameFr: 'Panduit Tiroir fibre 1U', nameEn: 'Panduit 1U fibre enclosure', fr: 'Tiroir optique 1U : adaptateurs LC duplex en façade.', en: '1U fibre enclosure: duplex LC adapters on the front.' });
add('power', 'panduit', 'panduit-nm1', 'NM1', { role: 'cable-management', family: 'cable', units: 1, depth: 0.5, finish: 'black', fr: 'Guide-câbles horizontal 1U : range les cordons de brassage.', en: '1U horizontal cable manager: keeps the patch cords tidy.' });

add('power', 'legrand', 'legrand-lcs3-24', 'LCS3 24 ports', { role: 'copper-patch', family: 'patch', units: 1, depth: 0.5, finish: 'black', count: 24, fr: 'Panneau de brassage 24 ports du système LCS³.', en: '24-port patch panel of the LCS³ system.' });
add('power', 'legrand', 'legrand-lcs3-48', 'LCS3 48 ports', { role: 'copper-patch', family: 'patch', units: 2, depth: 0.5, finish: 'black', count: 48, fr: 'Panneau de brassage 48 ports, deux rangées.', en: '48-port patch panel, two rows.' });
add('power', 'legrand', 'legrand-fiber', 'LCS3 tiroir optique', { role: 'fiber-termination', family: 'fiber', units: 1, depth: 1.1, finish: 'silver', count: 8, tray: true, fr: 'Tiroir de terminaison optique : soudures sur cassettes, adaptateurs LC en façade.', en: 'Fibre termination drawer: splices on cassettes, LC adapters on the front.' });
add('power', 'legrand', 'legrand-pdu', 'PDU 1U', { role: 'pdu', family: 'pdu', units: 1, depth: 0.5, nameFr: 'Legrand Multiprise de baie 1U', nameEn: 'Legrand 1U rack PDU', fr: 'Multiprise de baie à interrupteur et parafoudre.', en: 'Rack PDU with switch and surge protection.' });

// ====================================================================== POSTES ET TÉLÉPHONIE
add('endpoints', 'dell', 'dell-optiplex', 'OptiPlex Tour', { role: 'desktop', family: 'tower', shape: TOWER_PC, finish: 'black', carry: 'pc-std', fr: 'Ordinateur de bureau en tour pour les postes de travail d\'entreprise.', en: 'Tower desktop computer for business workstations.' });
add('endpoints', 'dell', 'dell-latitude', 'Latitude 5440', { role: 'laptop', family: 'laptop', shape: LAPTOP, finish: 'dark', carry: 'pc-std', fr: 'Ordinateur portable professionnel, port Ethernet et Wi-Fi.', en: 'Business laptop, Ethernet port and Wi-Fi.' });
add('endpoints', 'dell', 'dell-precision', 'Precision 3680 Tour', { role: 'desktop', family: 'tower', shape: TOWER_PC, finish: 'black', carry: 'pc-std', fr: 'Station de travail en tour pour la conception et le calcul.', en: 'Tower workstation for design and computing.' });
add('endpoints', 'dell', 'dell-xps', 'XPS 13', { role: 'laptop', family: 'laptop', shape: LAPTOP, finish: 'silver', carry: 'pc-std', fr: 'Ordinateur portable ultraléger.', en: 'Ultralight laptop.' });

add('endpoints', 'hp', 'hp-elitetower', 'Elite Tower 800 G9', { role: 'desktop', family: 'tower', shape: TOWER_PC, finish: 'black', carry: 'pc-std', fr: 'Ordinateur de bureau en tour pour l\'entreprise.', en: 'Business tower desktop computer.' });
add('endpoints', 'hp', 'hp-elitebook', 'EliteBook 840 G10', { role: 'laptop', family: 'laptop', shape: LAPTOP, finish: 'silver', carry: 'pc-std', fr: 'Ordinateur portable professionnel 14 pouces.', en: '14-inch business laptop.' });
add('endpoints', 'hp', 'hp-prodesk', 'ProDesk 400 G9', { role: 'desktop', family: 'tower', shape: TOWER_PC, finish: 'black', carry: 'pc-std', fr: 'Ordinateur de bureau compact pour les postes d\'accueil.', en: 'Compact desktop computer for front-desk workstations.' });
add('endpoints', 'hp', 'hp-probook', 'ProBook 450 G10', { role: 'laptop', family: 'laptop', shape: LAPTOP, finish: 'silver', carry: 'pc-std', fr: 'Ordinateur portable 15 pouces.', en: '15-inch laptop.' });

add('endpoints', 'lenovo', 'lenovo-m70t', 'ThinkCentre M70t', { role: 'desktop', family: 'tower', shape: TOWER_PC, finish: 'black', carry: 'pc-std', fr: 'Ordinateur de bureau en tour.', en: 'Tower desktop computer.' });
add('endpoints', 'lenovo', 'lenovo-t14', 'ThinkPad T14', { role: 'laptop', family: 'laptop', shape: LAPTOP, finish: 'black', carry: 'pc-std', fr: 'Ordinateur portable professionnel robuste.', en: 'Rugged business laptop.' });
add('endpoints', 'lenovo', 'lenovo-x1', 'ThinkPad X1 Carbon', { role: 'laptop', family: 'laptop', shape: LAPTOP, finish: 'black', carry: 'pc-std', fr: 'Ordinateur portable ultraléger haut de gamme.', en: 'High-end ultralight laptop.' });
add('endpoints', 'lenovo', 'lenovo-p3', 'ThinkStation P3 Tour', { role: 'desktop', family: 'tower', shape: TOWER_PC, finish: 'black', carry: 'pc-std', fr: 'Station de travail en tour.', en: 'Tower workstation.' });

add('endpoints', 'cisco', 'cisco-cp8841', 'IP Phone 8841', { role: 'phone', family: 'phone', shape: PHONE, finish: 'black', fr: 'Téléphone IP de bureau : se branche sur le réseau, souvent alimenté par le switch (PoE).', en: 'Desk IP phone: plugs into the network, often powered by the switch (PoE).' });
add('endpoints', 'cisco', 'cisco-cp8851', 'IP Phone 8851', { role: 'phone', family: 'phone', shape: PHONE, finish: 'black', fr: 'Téléphone IP à écran couleur et port USB.', en: 'IP phone with colour screen and USB port.' });
add('endpoints', 'cisco', 'cisco-cp7821', 'IP Phone 7821', { role: 'phone', family: 'phone', shape: PHONE, finish: 'black', fr: 'Téléphone IP simple à deux lignes.', en: 'Simple two-line IP phone.' });
add('endpoints', 'cisco', 'cisco-cp8865', 'IP Phone 8865', { role: 'phone', family: 'phone', shape: PHONE, finish: 'black', fr: 'Téléphone IP vidéo avec caméra.', en: 'Video IP phone with camera.' });

add('endpoints', 'yealink', 'yealink-t54w', 'SIP-T54W', { role: 'phone', family: 'phone', shape: PHONE, finish: 'black', fr: 'Téléphone IP SIP avec Bluetooth et Wi-Fi.', en: 'SIP IP phone with Bluetooth and Wi-Fi.' });
add('endpoints', 'yealink', 'yealink-t46u', 'SIP-T46U', { role: 'phone', family: 'phone', shape: PHONE, finish: 'black', fr: 'Téléphone IP SIP à écran couleur.', en: 'SIP IP phone with colour screen.' });
add('endpoints', 'yealink', 'yealink-t33g', 'SIP-T33G', { role: 'phone', family: 'phone', shape: PHONE, finish: 'black', fr: 'Téléphone IP SIP d\'entrée de gamme.', en: 'Entry-level SIP IP phone.' });
add('endpoints', 'yealink', 'yealink-cp925', 'CP925', { role: 'phone', family: 'phone', shape: PHONE, finish: 'black', fr: 'Téléphone de conférence IP pour les salles de réunion.', en: 'IP conference phone for meeting rooms.' });

/** Fiches de toutes les marques, par identifiant. */
export const BRANDED_EQUIPMENT = Object.freeze(entries);

/** Bobines de câble de la salle des câbles : marque, gamme, catégorie, couleur de gaine, câble de la simulation équivalent (`sim`). */
const reel = (maker, label, kind, color, sim = null, fibre = false) => ({ maker, label, kind, color, fibre, sim, name: { fr: `${BRANDS[maker].short || BRANDS[maker].name} ${label}`, en: `${BRANDS[maker].short || BRANDS[maker].name} ${label}` } });
const COLORS = { cat5e: 0x9ca3af, cat6: 0x2563eb, cat6a: 0x16a34a, om3: 0x22d3ee, om4: 0xa855f7, os2: 0xf2c315, coax: 0x1f2937 };
export const BRANDED_REELS = Object.freeze({
  'belden-2412': reel('belden', '2412', 'Cat 6', COLORS.cat6, 'cat6'),
  'belden-10gxs12': reel('belden', '10GXS12', 'Cat 6A', COLORS.cat6a, 'cat6a'),
  'belden-om4': reel('belden', 'FiberExpress OM4', 'OM4', COLORS.om4, 'fibre', true),
  'belden-1694a': reel('belden', '1694A', 'Coaxial RG6', COLORS.coax),
  'commscope-gigaspeedxl': reel('commscope', 'GigaSPEED XL', 'Cat 6', COLORS.cat6, 'cat6'),
  'commscope-x10d': reel('commscope', 'GigaSPEED X10D', 'Cat 6A', COLORS.cat6a, 'cat6a'),
  'commscope-lazrspeed': reel('commscope', 'LazrSPEED 550', 'OM4', COLORS.om4, 'fibre', true),
  'commscope-teraspeed': reel('commscope', 'TeraSPEED', 'OS2', COLORS.os2, null, true),
  'panduit-tx5e': reel('panduit', 'TX5e', 'Cat 5e', COLORS.cat5e, 'cat5e'),
  'panduit-tx6000': reel('panduit', 'TX6000', 'Cat 6', COLORS.cat6, 'cat6'),
  'panduit-tx6a': reel('panduit', 'TX6A', 'Cat 6A', COLORS.cat6a, 'cat6a'),
  'panduit-opticore': reel('panduit', 'Opti-Core OM4', 'OM4', COLORS.om4, 'fibre', true),
  'corning-clearcurve-om3': reel('corning', 'ClearCurve OM3', 'OM3', COLORS.om3, 'fibre', true),
  'corning-clearcurve-om4': reel('corning', 'ClearCurve OM4', 'OM4', COLORS.om4, 'fibre', true),
  'corning-smf28': reel('corning', 'SMF-28 Ultra', 'OS2', COLORS.os2, null, true),
  'corning-freedm': reel('corning', 'FREEDM', 'OS2', COLORS.os2, null, true),
  'nexans-lanmark5': reel('nexans', 'LANmark-5', 'Cat 5e', COLORS.cat5e, 'cat5e'),
  'nexans-lanmark6': reel('nexans', 'LANmark-6', 'Cat 6', COLORS.cat6, 'cat6'),
  'nexans-lanmark10a': reel('nexans', 'LANmark-10A', 'Cat 6A', COLORS.cat6a, 'cat6a'),
  'nexans-lanmarkof': reel('nexans', 'LANmark-OF', 'OM4', COLORS.om4, 'fibre', true),
});
