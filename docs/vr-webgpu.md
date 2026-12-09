# La VR avec WebGPU

> Application 100 % WebGPU, VR comprise : aucun rendu WebGL. Code : `src/scripts/xr/gpuBridge.mjs`,
> `src/scripts/xr/session.mjs`, `src/scripts/xr/controllers.mjs`, `src/scripts/xr/vrInfoPanel.mjs`.

## Le problème

WebXR a été conçu avec WebGL : la session dessine dans un « calque » `XRWebGLLayer` qui exige
un contexte WebGL. Jusqu'en S6, l'application basculait donc tout le rendu en WebGL 2 dès
qu'un casque ou un émulateur était détecté. Aujourd'hui, la VR passe entièrement par WebGPU, et
l'application n'a plus de moteur WebGL du tout ([choix-moteur-rendu.md](choix-moteur-rendu.md)).

## Deux voies, essayées dans l'ordre

| Voie | Quand | Comment |
|---|---|---|
| **native** | le navigateur expose `XRGPUBinding` et accorde la fonctionnalité `webgpu` | Three.js r187 dessine directement dans les textures du casque (`renderer.xr.setSession`) |
| **pont** | émulateurs (Immersive Web Emulator, IWER) | WebGPU dessine dans le canevas de la page ; notre boucle XR lit la pose de la tête et des manettes et rend une caméra par œil (`ArrayCamera`) |

Le **pont** fonctionne parce qu'un émulateur affiche justement le canevas de la page. La
session réclame un calque : on lui donne une simple surface qui décrit le canevas, sans
jamais créer de contexte WebGL (vérifié : zéro contexte WebGL pendant une session).

Un vrai casque dont le navigateur n'a pas encore `XRGPUBinding` refuse cette surface : la
session est refermée et un message explique quoi faire (activer WebXR-WebGPU dans les
réglages expérimentaux du navigateur du casque). Il n'y a pas de voie de secours WebGL : pour la
démonstration sur un vrai casque, vérifier d'abord que son navigateur propose `XRGPUBinding` : panneau
« Technologies » (clic sur la pastille « WebGPU »), ligne « VR sur cet appareil ».

## Ce qui change dans le code

- `render.runFrame(time, draw)` : le corps de la boucle (simulation, modules, dessin) est
  partagé entre la boucle normale et la boucle du pont.
- `render.isPresenting()` remplace `renderer.xr.isPresenting` (vrai pour les deux voies).
- Les manettes viennent d'un « rig » : `renderer.xr` ou celui du pont, avec la même interface
  `getController(i)` et le même évènement `select`.
- Tolérance de visée : un équipement de la maquette visé à moins de 3° est sélectionné.
- Panneau de droite : onglets Étape, Fiche (fiche technique et ports en direct), Diagnostic
  (avec « Corriger »).

## Fonctions WebXR demandées

La session demande en **facultatif** `local-floor`, `bounded-floor` et **`hand-tracking`** (`src/scripts/xr/features.mjs`) :
un casque qui ne les fournit pas ouvre quand même la session. Aucune fonction de réalité augmentée n'est demandée
(depth-sensing, image-tracking, hit-test, anchors, plane-detection) : elles n'ont rien à mesurer dans un laboratoire
virtuel.

Le panneau « Technologies » montre ce que l'appareil apporte aux gestes :

| Ligne | Avant une session VR | Après une session VR |
| --- | --- | --- |
| Suivi des mains | le navigateur connaît-il l'API (`XRHand`) ? | nombre de mains vues (25 articulations chacune), ou suivi non fourni |
| Vibration des manettes | le navigateur connaît-il l'API (`GamepadHapticActuator`) ? | les manettes vues vibrent-elles ? |
| Dernière session VR | — | voie utilisée (directe ou pont) et fonctions accordées (`session.enabledFeatures`) |

Pour mesurer un appareil : entrer une fois en VR (en posant les manettes pour tester les mains), ressortir, puis
ouvrir le panneau d'un clic sur la pastille « WebGPU ».

## Les mains de Steve en VR

Dans le laboratoire, Steve a les **mêmes mains qu'à l'écran** (paume, phalanges, ongles, manches de la blouse),
pilotées par le casque (`src/scripts/xr/vrHands.mjs`, lu à chaque image dans les deux voies) :

| Le casque fournit | La main | Les doigts | Saisir |
| --- | --- | --- | --- |
| **mains suivies** (`hand-tracking`) | le poignet suit l'articulation `wrist` | chaque phalange prend l'angle mesuré entre ses os (`handPose.mjs`, `readHand`) | **pincer** (pouce contre index) : « select », comme la gâchette ; **fermer la main** : reprendre, débrancher ou reposer, comme la poignée |
| **manettes** | elle enveloppe la manette (pose de la poignée, `gripSpace`) | l'index suit la gâchette, les trois autres doigts la poignée, le pouce les boutons (`controllerHand`) | gâchette et poignée, comme avant |

- Les bras partent d'épaules estimées sous le casque (le coude se calcule comme à l'écran) ; une épaule avance
  quand la main va plus loin que le bras.
- Ce que Steve tient suit ses mains : un **équipement entre les deux mains**, à la largeur de leur écart (il
  retrouve sa taille en se posant), le **rouleau** dans la gauche, la **fiche** pincée dans la droite, le câble
  souple entre eux ; la fiche du premier bout branché suit la salle quand Steve se téléporte.
- Les gestes animés de l'écran (pas, posture, vissage, branchement) laissent la place aux vraies mains : en VR,
  c'est l'utilisateur qui bouge ; la vibration marque la butée, les vis et le clic.
- Les rayons restent : ce sont eux qui visent.
- Coût : chaque main (avec son bras) est un seul maillage animé, 4 appels de dessin par côté et par œil ; le
  câble souple ne crée rien à chaque image (pas de pause du ramasse-miettes). Mesure :
  `node src/assets/models/tools/hands-perf.mjs` (voir [laboratoire.md](laboratoire.md), « Fluidité des mains »).

## Vérification (`docs/tests-appareils.md`)

Chrome sans écran, WebGPU logiciel (SwiftShader), IWER (Meta Quest 3 émulé) : entrée en VR
en voie « pont », images rendues en continu, gâchette sur les boutons des deux panneaux,
sélection d'un équipement, correction depuis le panneau Diagnostic, sortie avec caméra
restaurée.
