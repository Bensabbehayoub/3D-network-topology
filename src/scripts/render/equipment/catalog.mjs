// Catalogue d'AFFICHAGE des équipements de la salle des équipements (render/equipment/).
//
// Ce catalogue ne sert qu'au rendu : il ne touche ni à la simulation ni à src/scripts/sim/catalog.mjs
// (les modèles simulés restent les cinq types et quatorze modèles de la topologie). Il décrit des
// équipements FICTIFS inspirés du matériel d'un laboratoire réseau (routeurs, switchs, pare-feu,
// points d'accès, modems, serveurs, stockage, brassage, onduleurs…) : aucune marque ni logo réel.
//
// Un équipement est une fiche de données. Pour en ajouter un : une entrée ici (hauteur en U, ports,
// voyants, finition), éventuellement un nouveau constructeur de famille dans models.mjs, puis une
// ligne dans le plan des baies (rackPlan.mjs). Rien d'autre.
//
//   family   forme générale, qui choisit le constructeur 3D :
//              appliance   boîtier de baie à façade de ports (routeur, switch, pare-feu, contrôleur Wi-Fi) ;
//              modular     châssis à cartes (routeur modulaire, switch de cœur) : même constructeur, avec des `plate` ;
//              server      serveur, stockage, NAS, appliance de sauvegarde : baies de disques ;
//              patch       panneau de brassage cuivre ; fiber : panneau ou boîtier de fibre optique ;
//              cable       passe-câbles ; shelf : tablette de baie ; ups, pdu : énergie ;
//              desktop     boîtier posé sur une tablette (modem, routeur Wi-Fi) ; ap : point d'accès de plafond ;
//              tower       serveur tour posé au sol.
//   units    hauteur en U (baie) ; `size` [largeur, hauteur, profondeur] en unités de la scène pour les autres.
//   ref      identifiant d'un modèle de la simulation : le modèle existant (deviceModels.mjs) est réutilisé tel quel.
//   front    blocs de la façade, de gauche à droite (voir layout.mjs).
//
// Dimensions : unités de la scène (1 unité = 50 cm dans le laboratoire), comme deviceLayout.mjs.

/** Catégories : couleur repère (liseré de façade) et nom. Les couleurs reprennent celles des types existants. */
export const CATEGORIES = Object.freeze({
  router: { accent: '#f97316', name: { fr: 'Routeurs', en: 'Routers' } },
  switch: { accent: '#10b981', name: { fr: 'Commutateurs', en: 'Switches' } },
  security: { accent: '#dc2626', name: { fr: 'Sécurité', en: 'Security' } },
  wireless: { accent: '#a855f7', name: { fr: 'Sans fil', en: 'Wireless' } },
  modem: { accent: '#0ea5e9', name: { fr: 'Modems', en: 'Modems' } },
  server: { accent: '#8b5cf6', name: { fr: 'Serveurs', en: 'Servers' } },
  storage: { accent: '#f59e0b', name: { fr: 'Stockage', en: 'Storage' } },
  infrastructure: { accent: '#94a3b8', name: { fr: 'Infrastructure', en: 'Infrastructure' } },
});

/** Modules optiques : nom, couleur du levier (bail) et débit. */
export const TRANSCEIVERS = Object.freeze({
  sfp: { name: 'SFP 1G', bail: '#1d4ed8', speed: 1000 },
  'sfp+': { name: 'SFP+ 10G', bail: '#f59e0b', speed: 10000 },
  qsfp: { name: 'QSFP+ 40G', bail: '#16a34a', speed: 40000 },
});

const t = (fr, en) => ({ fr, en });
const rj45 = (count, rows = 1, more = {}) => ({ ports: 'rj45', count, rows, ...more });
const sfp = (count, rows = 1, more = {}) => ({ ports: 'sfp', count, rows, ...more });
const lc = (count, rows = 1, more = {}) => ({ ports: 'lc', count, rows, ...more });
const bays = (cols, rows, kind = 'sff') => ({ bays: { cols, rows, kind } });
const display = (width = 0.3) => ({ display: width });
const vent = (width = 0.3) => ({ vent: width });
const consolePort = { ports: 'console', count: 1, prefix: 'con', from: 0 };
const usb = { ports: 'usb', count: 1, prefix: 'usb', from: 0 };

const DARK = 'dark';

/** Fiches des équipements. Les clés sont les identifiants utilisés par le plan des baies. */
export const EQUIPMENT = Object.freeze({
  // ------------------------------------------------------------------ routeurs
  'edge-router-1u': {
    carry: 'rt-2g', category: 'router', role: 'edge', family: 'appliance', units: 1, depth: 1.0, brand: 'NETCORE', label: 'ER-1100', finish: DARK,
    name: t('Routeur de bordure ER-1100', 'ER-1100 edge router'),
    description: t('Routeur de bordure 1U : 4 interfaces Gigabit, 2 cages SFP+ vers l\'opérateur, console et USB.', '1U edge router: 4 Gigabit interfaces, 2 SFP+ cages towards the carrier, console and USB.'),
    front: [rj45(4, 1, { prefix: 'g0/', from: 0, spacing: 1.35 }), sfp(2, 1, { prefix: 'u', from: 1, populated: 'sfp+' }), vent(0.25), consolePort, usb],
  },
  'core-router-2u': {
    carry: 'rt-4g', category: 'router', role: 'core', family: 'modular', units: 2, depth: 1.3, brand: 'NETCORE', label: 'CR-9200', finish: DARK,
    name: t('Routeur de cœur CR-9200', 'CR-9200 core router'),
    description: t('Routeur de cœur 2U : deux cartes de ports 10 Gb/s (cages SFP+ garnies), processeur de routage redondant et écran de supervision.', '2U core router: two 10 Gb/s line cards (SFP+ cages fitted), redundant route processor and status display.'),
    front: [
      { plate: true, ...sfp(8, 2, { prefix: 'u', from: 1, populated: 'sfp+', scale: 0.9 }) },
      { plate: true, ...sfp(8, 2, { prefix: 'u', from: 9, populated: 'sfp+', scale: 0.9 }) },
      { plate: true, ...display(0.2) }, rj45(2, 2, { prefix: 'mgmt', from: 0 }), consolePort, usb,
    ],
  },
  'modular-router-2u': {
    carry: 'rt-4g', category: 'router', role: 'modular', family: 'modular', units: 2, depth: 1.2, brand: 'VERSA', label: 'MR-4400', finish: DARK,
    name: t('Routeur modulaire MR-4400', 'MR-4400 modular router'),
    description: t('Routeur modulaire 2U : trois logements de cartes (8 ports cuivre, 4 SFP, 4 ports cuivre) et un logement libre pour une évolution future.', 'Modular 2U router: three card slots (8 copper ports, 4 SFP, 4 copper ports) and one free slot for future growth.'),
    front: [
      { plate: true, ...rj45(8, 2, { prefix: 'g1/', from: 0 }) },
      { plate: true, ...sfp(4, 2, { prefix: 'u', from: 1, populated: 'sfp' }) },
      { plate: true, ...rj45(4, 2, { prefix: 'g3/', from: 0 }) },
      { plate: true, blank: true, width: 0.38 }, consolePort, usb,
    ],
  },
  'branch-router': { category: 'router', role: 'branch', family: 'appliance', units: 1, ref: 'rt-4g', name: t('Routeur de site RX-4G', 'RX-4G site router'), description: t('Routeur de site du simulateur, 4 interfaces Gigabit.', 'Simulator site router, 4 Gigabit interfaces.') },

  // ------------------------------------------------------------------ switchs
  'access-switch-24': { category: 'switch', role: 'access', family: 'appliance', units: 1, ref: 'sw-24m', name: t('Switch d\'accès administrable CX-24M', 'CX-24M managed access switch'), description: t('Switch d\'accès de couche 2 du simulateur : 24 ports Gigabit, 2 ports montants 10 Gb/s.', 'Simulator layer-2 access switch: 24 Gigabit ports, 2 10 Gb/s uplinks.') },
  'access-switch-24v': { category: 'switch', role: 'access', family: 'appliance', units: 1, ref: 'sw-24v', name: t('Switch d\'accès administrable VS-24', 'VS-24 managed access switch'), description: t('Switch d\'accès de la gamme Versa (console de style VRP).', 'Access switch of the Versa range (VRP-style console).') },
  'access-switch-48': {
    carry: 'sw-24m', category: 'switch', role: 'access', family: 'appliance', units: 1, depth: 1.0, brand: 'NETCORE', label: 'AX-48', finish: 'silver',
    name: t('Switch d\'accès AX-48', 'AX-48 access switch'),
    description: t('Switch d\'accès de couche 2 : 48 ports Gigabit sur deux rangées et 4 cages SFP+ montantes.', 'Layer-2 access switch: 48 Gigabit ports in two rows and 4 SFP+ uplink cages.'),
    front: [rj45(48, 2, { prefix: 'p', from: 1, scale: 0.62, gapEvery: 12 }), sfp(4, 2, { prefix: 'u', from: 1, scale: 0.75 }), consolePort],
  },
  'distribution-switch-24': { category: 'switch', role: 'distribution', family: 'appliance', units: 1, ref: 'sw-24g', name: t('Switch de distribution CX-24G', 'CX-24G distribution switch'), description: t('Switch de distribution du simulateur : 24 ports Gigabit et 2 montants 10 Gb/s.', 'Simulator distribution switch: 24 Gigabit ports and 2 10 Gb/s uplinks.') },
  'distribution-switch-sfp': {
    carry: 'sw-24g', category: 'switch', role: 'distribution', family: 'appliance', units: 1, depth: 1.05, brand: 'NETCORE', label: 'DX-24S', finish: DARK,
    name: t('Switch de distribution DX-24S', 'DX-24S distribution switch'),
    description: t('Switch de distribution de couche 3 : 24 ports Gigabit et 4 cages SFP+ garnies vers le cœur.', 'Layer-3 distribution switch: 24 Gigabit ports and 4 populated SFP+ cages towards the core.'),
    front: [rj45(24, 2, { prefix: 'p', from: 1, scale: 0.85, gapEvery: 6 }), sfp(4, 2, { prefix: 'u', from: 1, populated: 'sfp+', scale: 0.9 }), vent(0.2), consolePort, usb],
  },
  'multilayer-switch-24': {
    carry: 'sw-24v', category: 'switch', role: 'multilayer', family: 'appliance', units: 1, depth: 1.1, brand: 'VERSA', label: 'ML-3024', finish: DARK,
    name: t('Switch multicouche ML-3024', 'ML-3024 multilayer switch'),
    description: t('Switch multicouche (L2/L3) : routage entre VLAN à vitesse de câble, 24 ports Gigabit et 4 SFP+.', 'Multilayer (L2/L3) switch: wire-speed inter-VLAN routing, 24 Gigabit ports and 4 SFP+.'),
    front: [rj45(24, 2, { prefix: 'p', from: 1, scale: 0.85, gapEvery: 6 }), sfp(4, 2, { prefix: 'u', from: 1, scale: 0.9 }), display(0.18), consolePort, usb],
  },
  'core-switch-2u': {
    carry: 'sw-24g', category: 'switch', role: 'core', family: 'modular', units: 2, depth: 1.3, brand: 'NETCORE', label: 'CS-9500', finish: DARK,
    name: t('Switch de cœur CS-9500', 'CS-9500 core switch'),
    description: t('Switch de cœur 2U : deux cartes de 12 ports 10 Gb/s (SFP+ garnis), cartes de supervision redondantes et écran d\'état.', '2U core switch: two 12-port 10 Gb/s cards (SFP+ fitted), redundant supervisor cards and status display.'),
    front: [
      { plate: true, ...sfp(12, 2, { prefix: 'u', from: 1, populated: 'sfp+', scale: 0.7 }) },
      { plate: true, ...sfp(12, 2, { prefix: 'u', from: 13, populated: 'sfp+', scale: 0.7 }) },
      { plate: true, ...display(0.2) }, consolePort,
    ],
  },
  'layer2-switch-8': { category: 'switch', role: 'layer2', family: 'desktop', size: [1.1, 0.16, 0.7], ref: 'sw-8g', name: t('Switch de bureau CX-8G', 'CX-8G desktop switch'), description: t('Petit switch non administrable du simulateur, posé sur une tablette.', 'Simulator unmanaged desktop switch, standing on a shelf.') },

  // ------------------------------------------------------------------ sécurité
  'firewall-8g': { category: 'security', role: 'firewall', family: 'appliance', units: 1, ref: 'fw-8g', interfaces: [{ name: 'g0/0', zone: 'inside' }, { name: 'g0/1', zone: 'outside' }, { name: 'g0/2', zone: 'dmz' }], name: t('Pare-feu SG-8X', 'SG-8X firewall'), description: t('Pare-feu de site du simulateur : 8 interfaces Gigabit, une par zone.', 'Simulator site firewall: 8 Gigabit interfaces, one per zone.') },
  'security-appliance-1u': {
    carry: 'fw-3g', category: 'security', role: 'appliance', family: 'appliance', units: 1, depth: 1.1, brand: 'SHIELD', label: 'SG-X600', finish: DARK,
    name: t('Appliance de sécurité SG-X600', 'SG-X600 security appliance'),
    description: t('Appliance de sécurité unifiée : pare-feu à états, VPN, prévention d\'intrusion ; 8 ports Gigabit, 4 SFP+, écran d\'état.', 'Unified security appliance: stateful firewall, VPN, intrusion prevention; 8 Gigabit ports, 4 SFP+, status display.'),
    front: [rj45(8, 2, { prefix: 'g0/', from: 0 }), sfp(4, 2, { prefix: 'u', from: 1, populated: 'sfp+', scale: 0.9 }), display(0.26), consolePort, usb],
  },

  // ------------------------------------------------------------------ sans fil
  'wireless-controller-1u': {
    category: 'wireless', role: 'controller', family: 'appliance', units: 1, depth: 1.0, brand: 'AEROLINK', label: 'WC-3500', finish: DARK,
    name: t('Contrôleur Wi-Fi WC-3500', 'WC-3500 wireless LAN controller'),
    description: t('Contrôleur de réseau local sans fil : gère jusqu\'à 500 points d\'accès, 4 ports Gigabit et 2 SFP+.', 'Wireless LAN controller: manages up to 500 access points, 4 Gigabit ports and 2 SFP+.'),
    front: [rj45(4, 1, { prefix: 'g0/', from: 0, spacing: 1.35 }), sfp(2, 1, { prefix: 'u', from: 1 }), display(0.3), vent(0.2), consolePort, usb],
  },
  'wireless-router': {
    carry: 'rt-2v', category: 'wireless', role: 'router', family: 'desktop', size: [1.15, 0.2, 0.7], brand: 'AEROLINK', label: 'WR-AX18', finish: 'black', antennas: 4,
    name: t('Routeur Wi-Fi WR-AX18', 'WR-AX18 wireless router'),
    description: t('Routeur sans fil de petite structure : 4 ports Gigabit, un port WAN, quatre antennes.', 'Small-office wireless router: 4 Gigabit ports, one WAN port, four antennas.'),
    front: [rj45(4, 1, { prefix: 'lan', from: 1, spacing: 1.2 }), rj45(1, 1, { prefix: 'wan', from: 0, spacing: 1.2 })],
  },
  'access-point': {
    category: 'wireless', role: 'access-point', family: 'ap', size: [0.9, 0.14, 0.9], brand: 'AEROLINK', label: 'AP-W6', finish: 'white', mount: 'ceiling',
    name: t('Point d\'accès Wi-Fi AP-W6', 'AP-W6 wireless access point'),
    description: t('Point d\'accès de plafond Wi-Fi 6 : un voyant annulaire indique son état.', 'Wi-Fi 6 ceiling access point: a ring LED shows its state.'),
  },

  // ------------------------------------------------------------------ modems
  'dsl-modem': {
    category: 'modem', role: 'dsl', family: 'desktop', size: [0.8, 0.16, 0.5], brand: 'LINKBOX', label: 'DM-2000', finish: 'white',
    name: t('Modem DSL DM-2000', 'DM-2000 DSL modem'),
    description: t('Modem ADSL/VDSL : une prise téléphonique RJ11 vers la ligne, un port Ethernet Gigabit vers le routeur.', 'ADSL/VDSL modem: an RJ11 telephone jack to the line, a Gigabit Ethernet port to the router.'),
    front: [{ ports: 'rj11', count: 1, face: 'back' }, rj45(1, 1, { prefix: 'eth', from: 0, face: 'back' })], leds: ['pwr', 'dsl', 'net', 'lan'],
  },
  'cable-modem': {
    category: 'modem', role: 'cable', family: 'desktop', size: [0.8, 0.26, 0.55], brand: 'LINKBOX', label: 'CM-3100', finish: 'black',
    name: t('Modem câble CM-3100', 'CM-3100 cable modem'),
    description: t('Modem câble DOCSIS 3.1 : prise coaxiale (connecteur F) vers le réseau câblé, deux ports Ethernet Gigabit.', 'DOCSIS 3.1 cable modem: coaxial jack (F connector) to the cable network, two Gigabit Ethernet ports.'),
    front: [{ ports: 'coax', count: 1, face: 'back' }, rj45(2, 1, { prefix: 'eth', from: 0, face: 'back' })], leds: ['pwr', 'ds', 'us', 'net', 'lan'],
  },

  // ------------------------------------------------------------------ serveurs
  'server-web-1u': {
    carry: 'srv-1g', category: 'server', role: 'web', family: 'server', units: 1, depth: 1.5, brand: 'STRATUS', label: 'WEB-110', finish: DARK,
    name: t('Serveur web WEB-110', 'WEB-110 web server'),
    description: t('Serveur web 1U : 4 disques 2,5 pouces, deux ports Gigabit à l\'arrière.', '1U web server: four 2.5-inch drives, two Gigabit ports at the back.'),
    front: [bays(4, 1), vent(0.45), usb], rear: { ports: [rj45(2, 1, { prefix: 'eth', from: 0 })] },
  },
  'server-dns-1u': {
    carry: 'srv-1g', category: 'server', role: 'dns', family: 'server', units: 1, depth: 1.5, brand: 'STRATUS', label: 'DNS-110', finish: DARK,
    name: t('Serveur DNS DNS-110', 'DNS-110 DNS server'),
    description: t('Serveur de noms 1U : traduit les noms en adresses IP pour tout le réseau.', '1U name server: translates names into IP addresses for the whole network.'),
    front: [bays(2, 1), vent(0.45), usb], rear: { ports: [rj45(2, 1, { prefix: 'eth', from: 0 })] },
  },
  'server-dhcp-1u': {
    carry: 'srv-1g', category: 'server', role: 'dhcp', family: 'server', units: 1, depth: 1.5, brand: 'STRATUS', label: 'DHCP-110', finish: DARK,
    name: t('Serveur DHCP DHCP-110', 'DHCP-110 DHCP server'),
    description: t('Serveur DHCP 1U : distribue les adresses IP, passerelles et serveurs DNS aux postes.', '1U DHCP server: hands out IP addresses, gateways and DNS servers to hosts.'),
    front: [bays(2, 1), vent(0.45), usb], rear: { ports: [rj45(2, 1, { prefix: 'eth', from: 0 })] },
  },
  'server-auth-1u': {
    carry: 'srv-1g', category: 'server', role: 'auth', family: 'server', units: 1, depth: 1.5, brand: 'STRATUS', label: 'AAA-110', finish: DARK,
    name: t('Serveur d\'authentification AAA-110', 'AAA-110 authentication server'),
    description: t('Serveur d\'authentification 1U (RADIUS, annuaire) : vérifie qui se connecte au réseau.', '1U authentication server (RADIUS, directory): checks who connects to the network.'),
    front: [bays(4, 1), vent(0.45), usb], rear: { ports: [rj45(2, 1, { prefix: 'eth', from: 0 })] },
  },
  'server-mail-2u': {
    carry: 'srv-1g', category: 'server', role: 'mail', family: 'server', units: 2, depth: 1.5, brand: 'STRATUS', label: 'MAIL-220', finish: DARK,
    name: t('Serveur de messagerie MAIL-220', 'MAIL-220 mail server'),
    description: t('Serveur de messagerie 2U : 8 disques 3,5 pouces pour les boîtes aux lettres.', '2U mail server: eight 3.5-inch drives for the mailboxes.'),
    front: [bays(4, 2, 'lff'), vent(0.3), usb], rear: { ports: [rj45(2, 1, { prefix: 'eth', from: 0 })] },
  },
  'server-file-2u': {
    carry: 'srv-1g', category: 'server', role: 'file', family: 'server', units: 2, depth: 1.5, brand: 'STRATUS', label: 'FILE-224', finish: DARK,
    name: t('Serveur de fichiers FILE-224', 'FILE-224 file server'),
    description: t('Serveur de fichiers 2U : 12 disques 3,5 pouces partagés par le réseau.', '2U file server: twelve 3.5-inch drives shared over the network.'),
    front: [bays(6, 2, 'lff'), vent(0.2), usb], rear: { ports: [rj45(2, 1, { prefix: 'eth', from: 0 })] },
  },
  'server-database': { category: 'server', role: 'database', family: 'server', units: 2, ref: 'srv-10g', name: t('Serveur de base de données SV-4X', 'SV-4X database server'), description: t('Serveur du simulateur à deux ports 10 Gb/s, pour les bases de données très sollicitées.', 'Simulator server with two 10 Gb/s ports, for heavily used databases.') },
  'server-application': { category: 'server', role: 'application', family: 'server', units: 2, ref: 'srv-1g', name: t('Serveur d\'applications SV-2', 'SV-2 application server'), description: t('Serveur du simulateur à deux ports Gigabit.', 'Simulator server with two Gigabit ports.') },
  'server-tower': {
    carry: 'srv-1g', category: 'server', role: 'tower', family: 'tower', size: [0.95, 1.7, 1.45], brand: 'STRATUS', label: 'TWR-410', finish: 'black',
    name: t('Serveur tour TWR-410', 'TWR-410 tower server'),
    description: t('Serveur tour posé au sol : 4 disques accessibles en façade, lecteur optique, pour une petite agence.', 'Floor-standing tower server: four front-access drives, optical drive, for a small branch.'),
    front: [bays(1, 4, 'lff')],
  },

  // ------------------------------------------------------------------ stockage
  'nas-2u': {
    category: 'storage', role: 'nas', family: 'server', units: 2, depth: 1.4, brand: 'VAULT', label: 'NS-212', finish: 'silver',
    name: t('Stockage réseau NAS NS-212', 'NS-212 network-attached storage'),
    description: t('NAS 2U à 12 baies : partage de fichiers NFS/SMB et sauvegardes pour les postes.', '2U 12-bay NAS: NFS/SMB file sharing and backups for the workstations.'),
    front: [bays(6, 2, 'lff'), display(0.2), usb], rear: { ports: [rj45(2, 1, { prefix: 'eth', from: 0 }), sfp(2, 1, { prefix: 'u', from: 1 })] }, nas: true,
  },
  'storage-server-2u': {
    carry: 'srv-10g', category: 'storage', role: 'storage', family: 'server', units: 2, depth: 1.5, brand: 'VAULT', label: 'SS-224', finish: DARK,
    name: t('Serveur de stockage SS-224', 'SS-224 storage server'),
    description: t('Serveur de stockage 2U : 24 disques 2,5 pouces en baie (SAN iSCSI).', '2U storage server: 24 rack-mounted 2.5-inch drives (iSCSI SAN).'),
    front: [bays(12, 2, 'sff'), usb], rear: { ports: [rj45(2, 1, { prefix: 'eth', from: 0 }), sfp(2, 1, { prefix: 'u', from: 1 })] },
  },
  'backup-appliance-2u': {
    category: 'storage', role: 'backup', family: 'server', units: 2, depth: 1.5, brand: 'VAULT', label: 'BK-2200', finish: DARK,
    name: t('Appliance de sauvegarde BK-2200', 'BK-2200 backup appliance'),
    description: t('Appliance de sauvegarde 2U : disques de déduplication et lecteur de bandes pour l\'archivage hors ligne.', '2U backup appliance: deduplication drives and a tape drive for offline archiving.'),
    front: [bays(3, 2, 'lff'), { tape: 0.62 }, display(0.2), usb], rear: { ports: [rj45(2, 1, { prefix: 'eth', from: 0 }), sfp(2, 1, { prefix: 'u', from: 1 })] },
  },

  // ------------------------------------------------------------------ infrastructure
  'patch-panel-24': {
    category: 'infrastructure', role: 'copper-patch', family: 'patch', units: 1, depth: 0.5, brand: 'LINKBOX', label: 'PP-24', finish: 'black', count: 24,
    name: t('Panneau de brassage 24 ports', '24-port patch panel'),
    description: t('Panneau de brassage cuivre Cat 6 : 24 prises numérotées, bandeau d\'étiquetage.', 'Cat 6 copper patch panel: 24 numbered jacks, labelling strip.'),
  },
  'patch-panel-48': {
    category: 'infrastructure', role: 'copper-patch', family: 'patch', units: 2, depth: 0.5, brand: 'LINKBOX', label: 'PP-48', finish: 'black', count: 48,
    name: t('Panneau de brassage 48 ports', '48-port patch panel'),
    description: t('Panneau de brassage cuivre Cat 6 : 48 prises sur deux rangées.', 'Cat 6 copper patch panel: 48 jacks in two rows.'),
  },
  'fiber-panel-24': {
    category: 'infrastructure', role: 'fiber-patch', family: 'fiber', units: 1, depth: 0.9, brand: 'LINKBOX', label: 'FP-24', finish: 'black', count: 24,
    name: t('Panneau de brassage fibre 24 fibres', '24-fibre optical patch panel'),
    description: t('Panneau de brassage optique : 12 adaptateurs LC duplex (24 fibres) fermés par des bouchons antipoussière.', 'Optical patch panel: 12 duplex LC adapters (24 fibres) closed with dust caps.'),
  },
  'fiber-termination-1u': {
    category: 'infrastructure', role: 'fiber-termination', family: 'fiber', units: 1, depth: 1.1, brand: 'LINKBOX', label: 'FT-1U', finish: 'silver', count: 8, tray: true,
    name: t('Boîtier de terminaison fibre FT-1U', 'FT-1U fibre termination unit'),
    description: t('Boîtier de terminaison optique : le câble de rocade y est soudé sur des cassettes, 8 adaptateurs LC en façade.', 'Fibre termination unit: the backbone cable is spliced onto cassettes, 8 LC adapters on the front.'),
  },
  'cable-manager-1u': {
    category: 'infrastructure', role: 'cable-management', family: 'cable', units: 1, depth: 0.5, brand: 'LINKBOX', label: 'CM-1U', finish: 'black',
    name: t('Passe-câbles 1U', '1U cable manager'),
    description: t('Panneau passe-câbles horizontal à anneaux : range les cordons de brassage.', 'Horizontal cable management panel with rings: keeps the patch cords tidy.'),
  },
  'shelf-2u': {
    category: 'infrastructure', role: 'shelf', family: 'shelf', units: 2, depth: 1.6, brand: 'LINKBOX', label: 'SH-2U', finish: DARK,
    name: t('Tablette de baie 2U', '2U rack shelf'),
    description: t('Tablette ventilée pour les boîtiers sans oreilles de fixation (modems, routeur Wi-Fi).', 'Vented shelf for boxes without mounting ears (modems, wireless router).'),
  },
  'ups-3u': {
    category: 'infrastructure', role: 'ups', family: 'ups', units: 3, depth: 1.5, brand: 'POWERLINE', label: 'PU-3000', finish: DARK,
    name: t('Onduleur PU-3000', 'PU-3000 UPS'),
    description: t('Onduleur 3U de 3 kVA : écran de charge de la batterie et de la puissance, sortie 230 V.', '3U 3 kVA UPS: battery and load display, 230 V output.'),
  },
  'pdu-1u': {
    category: 'infrastructure', role: 'pdu', family: 'pdu', units: 1, depth: 0.5, brand: 'POWERLINE', label: 'PD-8', finish: 'black', count: 8,
    name: t('Multiprise de baie PD-8', 'PD-8 rack PDU'),
    description: t('Unité de distribution électrique 1U : 8 prises C13, disjoncteur et ampèremètre.', '1U power distribution unit: 8 C13 outlets, breaker and ammeter.'),
  },
  'pdu-vertical': {
    category: 'infrastructure', role: 'pdu', family: 'pdu', units: 0, size: [0.12, 1.9, 0.12], depth: 0.12, brand: 'POWERLINE', label: 'PV-24', finish: 'black', count: 24, vertical: true,
    name: t('Multiprise verticale PV-24', 'PV-24 vertical PDU'),
    description: t('Multiprise verticale 0U fixée à l\'arrière de la baie : 24 prises C13 sans prendre d\'emplacement U.', 'Vertical 0U PDU fixed at the back of the rack: 24 C13 outlets that take no U space.'),
  },
});

/**
 * Bobines de câble du rack à câbles : couleur de la gaine (null = celle du câble de la simulation, cableRoute.mjs), fibre ou non,
 * nom affiché sur l'étiquette. Les cinq premières sont des câbles de la simulation ; les autres sont seulement exposés ici.
 */
export const CABLE_REELS = Object.freeze({
  cat5: { color: null, name: t('Cat 5', 'Cat 5') },
  cat5e: { color: null, name: t('Cat 5e', 'Cat 5e') },
  cat6: { color: null, name: t('Cat 6', 'Cat 6') },
  cat6a: { color: null, name: t('Cat 6a', 'Cat 6a') },
  fibre: { color: null, fibre: true, name: t('Fibre OM3', 'OM3 fibre') },
  'fibre-os2': { color: 0xf2c315, fibre: true, name: t('Fibre OS2', 'OS2 fibre') },
  crossover: { color: 0xdc2626, name: t('Croisé', 'Crossover') },
  console: { color: 0x38bdf8, name: t('Console', 'Console') },
  coax: { color: 0x1f2937, name: t('Coaxial', 'Coax') },
  serial: { color: 0x9ca3af, name: t('Série', 'Serial') },
});

/** Identifiants dans l'ordre du catalogue. */
export const EQUIPMENT_IDS = Object.freeze(Object.keys(EQUIPMENT));

/** Fiche d'un équipement (erreur claire si l'identifiant est inconnu). */
/**
 * Modèle de la simulation que Steve installe dans le labo quand il emporte cet équipement : `ref` (l'équipement est ce modèle)
 * ou `carry` (l'équipement garde son apparence, mais le labo en installe l'équivalent simulé). null : pas d'équivalent.
 */
export function labModelOf(id) {
  const spec = equipmentOf(id);
  return spec.carry || spec.ref || null;
}

export function equipmentOf(id) {
  const spec = EQUIPMENT[id];
  if (!spec) throw new Error(`Équipement inconnu : « ${id} »`);
  return spec;
}

/** Équipements d'une catégorie. */
export function equipmentOfCategory(category) {
  return EQUIPMENT_IDS.filter((id) => EQUIPMENT[id].category === category);
}
