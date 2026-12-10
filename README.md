<div align="center">

# 3D Network Topology

**Voir les protocoles réseau au lieu de les imaginer.**

Chaque trame ARP, chaque ping, chaque poignée de main TCP circule le long des câbles d'un réseau en 3D,
à l'écran ou en réalité virtuelle, avec l'explication de ce qui se passe à chaque étape.

[![CI](https://github.com/Bensabbehayoub/3D-network-topology/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Bensabbehayoub/3D-network-topology/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Bensabbehayoub/3D-network-topology)](https://github.com/Bensabbehayoub/3D-network-topology/releases)
[![Licence MIT](https://img.shields.io/github/license/Bensabbehayoub/3D-network-topology)](LICENSE)
![WebGPU](https://img.shields.io/badge/rendu-100%25%20WebGPU-6f42c1)
![WebXR](https://img.shields.io/badge/VR-WebXR-0a7ea4)
![PWA](https://img.shields.io/badge/PWA-hors%20ligne-2ea44f)
![Dépendances](https://img.shields.io/badge/d%C3%A9pendances-0-brightgreen)

### [▶ Ouvrir l'application](https://3d-network-topology-phi.vercel.app/)

[Démonstration vidéo](docs/captures/demo.mp4) · [Manuel](docs/manuel.md) · [Architecture](docs/architecture.md) · [Dernière version](https://github.com/Bensabbehayoub/3D-network-topology/releases/latest)

Rien à installer : un navigateur récent suffit, sur PC ou sur smartphone.

</div>

![Démonstration : le laboratoire, un ping ARP puis ICMP, la console d'un routeur, la vue de survol et le mode classique](docs/captures/demo.gif)

*Démonstration (20 s) : arrivée dans le laboratoire, ping ARP puis ICMP le long des câbles, console du routeur R1,
survol de la salle, mode classique.*

## Pourquoi ce projet

Un cours de réseaux montre les protocoles sous forme de chronogrammes et de tableaux d'en-têtes. Ce qu'on retient
mal, c'est **ce qui se passe vraiment** : pourquoi une requête ARP est diffusée à tous alors que la réponse ne l'est
pas, comment un switch apprend les adresses MAC, pourquoi un PC cherche la MAC de sa passerelle et non celle du
serveur distant, ce que fait un lien lent à un transfert TCP.

3D Network Topology rend tout cela **visible et manipulable** : on lance un scénario, on le met en pause, on avance
message par message, on inspecte chaque paquet, puis on casse le réseau et on le répare.

## En chiffres

| 16 | 8 | 6 | 209 | 0 |
|:---:|:---:|:---:|:---:|:---:|
| scénarios animés | protocoles simulés (ARP, ICMP, UDP, DNS, DHCP, TCP, HTTP, IPv6) | missions guidées vérifiées automatiquement | tests automatiques | dépendance npm |

## Ce qu'on peut faire

### Comprendre

- **Scénarios animés** : ARP, ping, DHCP, UDP, DNS, TCP, HTTP, IPv6, routage statique, traceroute, VLAN, pare-feu et
  NAT, sécurité des ports, débit, diagnostic.
- **Lecture, pause, pas à pas, vitesse** : on suit le réseau à son rythme, message par message.
- **Explication de chaque message**, en français ou en anglais.
- **Inspecteur de paquet** : adresses MAC et IP, TTL, ports, indicateurs TCP, contenu, et la trame telle qu'elle passe
  sur le câble.
- **Ping à la demande** entre deux hôtes choisis dans la scène.

### Pratiquer

- **Un laboratoire en 3D** : se déplacer dans une salle à la première personne, viser un équipement et ouvrir sa
  **console**. Chaque modèle a sa fiche et son style de commandes (IOS, VRP, invite de commandes) : VLAN, sécurité de
  port, ACL, NAT et pare-feu à états.
- **Construire la salle à la main** : Steve a des mains. Il pose les meubles (baies 12U et 6U, postes de travail,
  tables), installe chaque équipement au bon emplacement, branche les câbles prise par prise. Chaque geste est
  annulable.
- **Six missions guidées**, vérifiées automatiquement.
- **Éditeur de topologie** : ajout, glisser-déposer, câblage, réglages, adressage automatique, enregistrement,
  export JSON, annuler / rétablir.
- **Diagnostic** : adresses, passerelles, routes, câblage et performances vérifiés, avec la cause, le conseil et une
  **correction en un clic**.
- **Débit** : vitesse négociée de chaque lien, temps d'émission des trames, files d'attente, pertes, transferts TCP à
  fenêtre glissante avec retransmissions ; câbles colorés selon leur charge.

### S'immerger

- **Réalité virtuelle avec WebXR** : le laboratoire à l'échelle réelle, panneaux 3D de commandes, d'explications, de
  fiche technique et de diagnostic, clavier 3D et téléportation.
- **Sans casque** : tout fonctionne avec l'extension Immersive Web Emulator.

### Partout

- **PWA** : installable, utilisable **hors ligne** après une première visite.
- **PC et smartphone**, à la souris ou au doigt.
- **Deux vues** : le laboratoire, et le mode classique (vue d'ensemble de la topologie), à un bouton ou à la touche L
  l'un de l'autre.

## En images

| Le laboratoire : une requête ARP circule entre les baies | Console du pare-feu FW1 : traductions NAT et ACL |
| --- | --- |
| ![Laboratoire](docs/captures/labo.jpg) | ![Console](docs/captures/labo-console.jpg) |
| **Survol de la salle (scénario Débit)** | **Mode classique (scénario Pare-feu et NAT)** |
| ![Survol](docs/captures/labo-survol.jpg) | ![Mode classique](docs/captures/mode-classique.jpg) |

| Diagnostic : un réseau mal configuré, la cause et la correction en un clic | Débit : trois envois en même temps, lien chargé à 92 %, ports du switch en direct | Éditeur : réglages d'un PC (modèle, adresse, passerelle, rôles, câbles) |
| --- | --- | --- |
| ![Diagnostic](docs/captures/diagnostic.jpg) | ![Débit](docs/captures/debit-charge.jpg) | ![Éditeur](docs/captures/editeur.jpg) |

## Sous le capot

| | |
| --- | --- |
| **100 % WebGPU, VR comprise** | Three.js r187 `WebGPURenderer`, sans aucun secours WebGL. Le rendu WebGPU s'exécute dans la boucle XR : directement dans les textures du casque quand le navigateur le permet, ou par un pont maison pour les émulateurs ([détails](docs/vr-webgpu.md)). |
| **Simulation déterministe** | Un moteur à évènements discrets, indépendant du nombre d'images par seconde : la même suite d'actions donne toujours la même suite de messages. Chaque scénario est comparé à une trace de référence. |
| **Des trames réalistes** | Les paquets sont reconstruits octet par octet, longueurs et sommes de contrôle comprises (IPv4, ICMP, TCP, UDP, DHCP, IPv6). |
| **Zéro dépendance, zéro build** | Modules ES natifs servis tels quels ; Three.js copié dans le dépôt. Rien à installer, fonctionnement hors ligne garanti. |
| **Quatre parties, trois contrats** | Simulation, rendu, interface et VR ne se connaissent qu'à travers un bus d'évènements, une API de commandes et une API de rendu ([architecture](docs/architecture.md)). |
| **Livraison continue** | Chaque pull request est testée et reçoit un aperçu Vercel ; chaque fusion dans `main` part en production. Le certificat et la configuration TLS des deux sites sont vérifiés chaque semaine. |

```mermaid
flowchart LR
  scen[("Scénarios JSON")] --> sim
  subgraph app["Navigateur"]
    sim["Simulation<br/>moteur à évènements discrets"] -- "bus d'évènements" --> render["Rendu 3D<br/>WebGPU"]
    sim -- "bus d'évènements" --> ui["Interface<br/>explications, inspecteur"]
    sim -- "bus d'évènements" --> xr["VR<br/>WebXR"]
    ui -- "commandes" --> sim
    xr -- "commandes" --> sim
  end
  pr["Pull request<br/>tests + aperçu Vercel"] --> merge["Fusion dans main"] --> prod["Production<br/>Vercel"]
```

**Navigateurs** : un navigateur récent avec WebGPU est nécessaire (Chrome, Edge, Safari 26+, Firefox 141+ sous
Windows).

## Lancer en local

Prérequis : [Node.js](https://nodejs.org) 26 ou plus récent. Aucune dépendance à installer.

```bash
git clone https://github.com/Bensabbehayoub/3D-network-topology.git
cd 3D-network-topology
npm start        # puis ouvrir http://localhost:8080
npm test         # tests automatiques
npm run build    # site prêt à publier dans dist/
```

Ouvrir `src/index.html` par un double-clic ne fonctionne pas (les modules JavaScript exigent un serveur) : passer par
`npm start`.

## Documentation

| Document | Contenu |
| --- | --- |
| [Manuel utilisateur](docs/manuel.md) | navigation, ping, inspection, installation, VR, dépannage |
| [Cahier conceptuel](docs/cahier-conceptuel.md) | besoins et diagrammes : cas d'utilisation, séquence du ping, classes, déploiement |
| [Architecture](docs/architecture.md) | organisation du code et choix techniques |
| [Lancement et déploiement](docs/lancement-deploiement.md) | serveur local, production sur Vercel, GitHub Pages, publication d'une version |
| [Simulation](docs/simulation.md) · [Rendu 3D](docs/rendu-3d.md) · [Aile des équipements](docs/salle-equipements.md) | fonctionnement détaillé des deux moteurs ; les dix salles d'équipements par marque et le mobilier |
| [Contrats communs](docs/contrats.md) · [Format des scénarios](docs/format-scenario.md) · [API de rendu](docs/api-rendu.md) | interfaces entre les parties |
| [Protocoles](docs/protocoles/) | une page par protocole, avec ses simplifications pédagogiques |
| [Débit](docs/debit.md) · [Diagnostic](docs/diagnostic.md) · [Éditeur](docs/editeur.md) · [VR en WebGPU](docs/vr-webgpu.md) · [Fonctions WebXR et mode AR](docs/webxr-fonctions.md) · [Laboratoire](docs/laboratoire.md) · [Consoles](docs/console.md) | compléments demandés par le superviseur (S5 à S7) |
| [Choix du moteur de rendu](docs/choix-moteur-rendu.md) · [Tests sur appareils](docs/tests-appareils.md) · [Audit Lighthouse](docs/lighthouse.md) | choix techniques et vérifications (WebGPU et WebXR, PC et smartphones, performances) |
| [Origine des ressources](ATTRIBUTION.md) | bibliothèques, modèles, données et aides extérieures, dont l'usage de l'IA |

<details>
<summary><strong>Organisation du dépôt</strong></summary>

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

</details>

<details>
<summary><strong>Contribuer</strong></summary>

**Ajouter un scénario**

1. Écrire `src/scenarios/mon-scenario.json` en suivant le [format](docs/format-scenario.md).
2. L'ajouter à `src/scenarios/index.json`.
3. `npm test` vérifie qu'il est valide ; `UPDATE_GOLDEN=1 node --test src/scripts/tests/regression.test.mjs`
   enregistre sa trace de référence.

**Règles**

- Chacun ne modifie que ses fichiers (`.github/CODEOWNERS`). Un bug chez un autre = une issue assignée à son propriétaire.
- Les contrats communs (`src/scripts/sim/events.mjs`, `src/scripts/sim/scenario.mjs`, le format des scénarios,
  `src/scenarios/index.json`, `src/index.html`) ne changent que par une pull request approuvée par les quatre.
- Push quotidien sur sa branche `feature/<membre>-<sujet>` ; fusion dans `main` le mercredi et le dimanche, après
  `git pull --rebase origin main`.
- `main` reste toujours exécutable : les tests passent avant toute fusion.

</details>

## Équipe

Projet du module **WebXR & Spatial Computing**, cycle ingénieur, **SUP'COM**, département SIA.

| Membre | Responsabilités |
| --- | --- |
| Rami Driouech | interface, page et style, DHCP, HTTP, manuel |
| Mohamed Aziz Saoudi | rendu 3D, modèles, ICMP, UDP, DNS |
| Khalil Krifa | moteur de simulation, contrats, hôte et routeur, ARP, TCP, routage |
| Ayoub Ben Sabbeh | démarrage, PWA, CI et déploiement, mode VR, animation des paquets, switch |

Superviseur : Dr. Eng. Mohamed Becha Kaaniche.

## Licence

Code sous licence MIT (voir [`LICENSE`](LICENSE)). Three.js : licence MIT (`src/scripts/three/LICENSE`).
