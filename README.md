# 3D Network Topology

Comprendre les protocoles réseau en regardant leurs messages circuler dans une topologie 3D interactive.
Application pédagogique pour les étudiants du cycle ingénieur — projet WebXR & Spatial Computing, SUP'COM, département SIA.

**▶ Ouvrir l'application : [3d-network-topology-phi.vercel.app](https://3d-network-topology-phi.vercel.app/)** (production, Vercel)

Copie sur GitHub Pages : [bensabbehayoub.github.io/3D-network-topology](https://bensabbehayoub.github.io/3D-network-topology/)

Rien à installer : un navigateur récent suffit, sur PC ou sur smartphone.

![Démonstration : le laboratoire, un ping ARP puis ICMP, la console d'un routeur, la vue de survol et le mode classique](docs/captures/demo.gif)

*Démonstration (20 s) : arrivée dans le laboratoire, ping ARP puis ICMP le long des câbles, console du routeur R1, survol de la salle, mode classique. [Version vidéo (MP4)](docs/captures/demo.mp4)*

## Ce que fait l'application

- **Rendu 100 % WebGPU, VR comprise** (Three.js `WebGPURenderer`, sans secours WebGL) : un navigateur récent avec WebGPU est nécessaire (Chrome, Edge, Safari 26+, Firefox 141+ sous Windows).
- **Topologie 3D** de PC, serveurs, switches, routeurs et pare-feu, à explorer à la souris ou au doigt.
- **Scénarios animés** : ARP, ICMP (ping), DHCP, UDP, DNS, TCP, HTTP, IPv6, routage statique, traceroute, VLAN, pare-feu et NAT, sécurité des ports, débit, diagnostic.
- **Explication de chaque message**, en français ou en anglais.
- **Commandes** : lecture, pause, pas à pas, vitesse, réinitialisation.
- **Inspecteur de paquet** : adresses MAC et IP, TTL, ports, indicateurs TCP, contenu.
- **Ping à la demande** entre deux hôtes choisis dans la scène.
- **PWA** : installation facultative, fonctionnement hors ligne après une première visite.
- **Mode VR** par WebXR, utilisable sans casque avec l'extension Immersive Web Emulator, avec panneaux 3D de commandes, d'explications, de fiche technique et de diagnostic.
- **Débit** : vitesse négociée de chaque lien, temps d'émission des trames, files d'attente, pertes, transferts TCP à fenêtre glissante avec retransmissions ; câbles colorés selon leur charge ; fiche technique des équipements.
- **Diagnostic** : adresses, passerelles, routes, câblage et performances vérifiés, avec la cause, le conseil et une correction en un clic.
- **Éditeur** : construire sa propre topologie (ajout, glisser-déposer, câblage, réglages, adressage automatique), l'enregistrer, l'exporter en JSON, annuler / rétablir.
- **Laboratoire** (vue d'ouverture) et **mode classique** (vue d'ensemble agrandie de la topologie : qui est relié à qui), à un bouton ou à la touche L l'un de l'autre.
- **Construire la salle à la main** : Steve a des mains ; il pose les meubles (baies 12U et 6U, postes de travail, tables), installe chaque équipement sur le bon meuble (emplacement U d'une baie, bureau, table), branche les câbles prise par prise, débranche, déplace — à l'écran comme en VR, chaque geste annulable.
- **Dans le laboratoire** : se déplacer dans une salle à la première personne (ou en VR à l'échelle réelle), viser un équipement et ouvrir sa **console** ; chaque modèle a sa fiche et son style de commandes (IOS, VRP, invite de commandes) ; VLAN, sécurité de port, ACL, NAT et pare-feu à états ; clavier 3D et téléportation en VR ; six **missions** guidées vérifiées automatiquement.

| Le laboratoire : une requête ARP circule entre les baies | Console du pare-feu FW1 : traductions NAT et ACL |
| --- | --- |
| ![Laboratoire](docs/captures/labo.jpg) | ![Console](docs/captures/labo-console.jpg) |
| **Survol de la salle (scénario Débit)** | **Mode classique (scénario Pare-feu et NAT)** |
| ![Survol](docs/captures/labo-survol.jpg) | ![Mode classique](docs/captures/mode-classique.jpg) |

## Lancer en local

Prérequis : [Node.js](https://nodejs.org) 26 ou plus récent. Aucune dépendance à installer.

```bash
git clone https://github.com/Bensabbehayoub/3D-network-topology.git
cd 3D-network-topology
npm start        # puis ouvrir http://localhost:8080
npm test         # tests automatiques
```

Ouvrir `src/index.html` par un double-clic ne fonctionne pas (les modules JavaScript exigent un serveur) : passer par `npm start`.

## Documentation

| Document | Contenu |
| --- | --- |
| [Manuel utilisateur](docs/manuel.md) | navigation, ping, inspection, installation, VR, dépannage |
| [Cahier conceptuel](docs/cahier-conceptuel.md) | besoins et diagrammes : cas d'utilisation, séquence du ping, classes, déploiement |
| [Architecture](docs/architecture.md) | organisation du code et choix techniques |
| [Lancement et déploiement](docs/lancement-deploiement.md) | serveur local, production sur Vercel, GitHub Pages, publication d'une version |
| [Simulation](docs/simulation.md) · [Rendu 3D](docs/rendu-3d.md) · [Salle des équipements](docs/salle-equipements.md) | fonctionnement détaillé des deux moteurs ; baies 19 pouces et catalogue d'équipements |
| [Contrats communs](docs/contrats.md) · [Format des scénarios](docs/format-scenario.md) · [API de rendu](docs/api-rendu.md) | interfaces entre les parties |
| [Protocoles](docs/protocoles/) | une page par protocole, avec ses simplifications pédagogiques |
| [Débit](docs/debit.md) · [Diagnostic](docs/diagnostic.md) · [Éditeur](docs/editeur.md) · [VR en WebGPU](docs/vr-webgpu.md) · [Laboratoire](docs/laboratoire.md) · [Consoles](docs/console.md) | compléments demandés par le superviseur (S5 à S7) |
| [Choix du moteur de rendu](docs/choix-moteur-rendu.md) · [Tests sur appareils](docs/tests-appareils.md) · [Audit Lighthouse](docs/lighthouse.md) | choix techniques et vérifications (WebGPU et WebXR, PC et smartphones, performances) |
| [Origine des ressources](ATTRIBUTION.md) | bibliothèques, modèles, données et aides extérieures |

## Organisation du dépôt

```
src/                        racine du site (servie par npm start ; npm run build en tire dist/, publié)
├── index.html              page
├── manifest.json, sw.mjs   PWA
├── styles/styles.css       style
├── scenarios/              scénarios JSON
├── assets/
│   ├── icons/              icônes
│   └── models/             modèles GLB
│       └── tools/          serveur local et scripts de génération (non publiés)
└── scripts/
    ├── main.mjs            assemble les quatre parties
    ├── simulation.mjs      point d'entrée de la simulation
    ├── sim/                moteur de simulation, équipements, protocoles
    ├── render/             scène 3D (Three.js, WebGPURenderer)
    ├── ui/                 interface
    ├── xr/                 mode VR (WebXR)
    ├── three/              Three.js r187 (version figée)
    └── tests/              tests automatiques (non publiés)
docs/                       documentation
package.json, LICENSE       scripts npm, licence
vercel.json                 configuration du déploiement Vercel
```

## Ajouter un scénario

1. Écrire `src/scenarios/mon-scenario.json` en suivant le [format](docs/format-scenario.md).
2. L'ajouter à `src/scenarios/index.json`.
3. `npm test` vérifie qu'il est valide ; `UPDATE_GOLDEN=1 node --test src/scripts/tests/regression.test.mjs` enregistre sa trace de référence.

## Règles de contribution

- Chacun ne modifie que ses fichiers (`.github/CODEOWNERS`). Un bug chez un autre = une issue assignée à son propriétaire.
- Les contrats communs (`src/scripts/sim/events.mjs`, `src/scripts/sim/scenario.mjs`, le format des scénarios, `src/scenarios/index.json`, `src/index.html`) ne changent que par une pull request approuvée par les quatre.
- Push quotidien sur sa branche `feature/<membre>-<sujet>` ; fusion dans `main` le mercredi et le dimanche, après `git pull --rebase origin main`.
- `main` reste toujours exécutable : les tests passent avant toute fusion.

## Équipe

| Membre | Responsabilités |
| --- | --- |
| Rami Driouech | interface, page et style, DHCP, HTTP, manuel |
| Mohamed Aziz Saoudi | rendu 3D, modèles, ICMP, UDP, DNS |
| Khalil Krifa | moteur de simulation, contrats, hôte et routeur, ARP, TCP, routage |
| Ayoub Ben Sabbeh | démarrage, PWA, CI et déploiement, mode VR, animation des paquets, switch |

Superviseur : Dr. Eng. Mohamed Becha Kaaniche.

## Licence

Code sous licence MIT (voir `LICENSE`). Three.js : licence MIT (`src/scripts/three/LICENSE`).
