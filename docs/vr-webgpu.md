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

La session demande en **facultatif** `local-floor`, `bounded-floor` et **`hand-tracking`** (`src/scripts/xr/features.mjs`), ainsi que `body-tracking` et `secondary-views` :
un casque qui ne les fournit pas ouvre quand même la session. Les fonctions de réalité augmentée (hit-test, anchors,
plane-detection, mesh-detection, light-estimation, depth-sensing, dom-overlay, image-tracking) sont demandées par le
mode AR (bouton « Entrer en AR ») : voir [webxr-fonctions.md](webxr-fonctions.md), qui fait le point sur toute l'API.

Le panneau « Technologies » montre ce que l'appareil apporte aux gestes :

| Ligne | Avant une session VR | Après une session VR |
| --- | --- | --- |
| Suivi des mains | le navigateur connaît-il l'API (`XRHand`) ? | nombre de mains vues (25 articulations chacune), ou suivi non fourni |
| Vibration des manettes | le navigateur connaît-il l'API (`GamepadHapticActuator`) ? | les manettes vues vibrent-elles ? |
| Dernière session VR | — | voie utilisée (directe ou pont) et fonctions accordées (`session.enabledFeatures`) |

Pour mesurer un appareil : entrer une fois en VR (en posant les manettes pour tester les mains), ressortir, puis
ouvrir le panneau d'un clic sur la pastille « WebGPU ».

## Mouvements : les fonctions WebXR d'abord

Règle du projet (exigence de l'encadrant) : quand la WebXR Device API fournit une fonction, on l'utilise au lieu
d'une solution maison. Pour les déplacements et le suivi en VR (`src/scripts/xr/xrOrigin.mjs`, `gpuBridge.mjs`) :

| Mouvement | Fonction WebXR | Avant |
| --- | --- | --- |
| Se téléporter, tourner par crans | `XRReferenceSpace.getOffsetReferenceSpace(new XRRigidTransform(…))` : un nouvel espace décalé, toujours dérivé de l'espace de base (pas de dérive) ; la tête, les manettes et les mains arrivent directement à la place de Steve, la salle ne bouge pas | toute la salle déplacée à l'envers (`vrRoot`) |
| Aire de jeu | espace `bounded-floor` si le casque le fournit, son contour (`XRBoundedReferenceSpace.boundsGeometry`) dessiné au sol ; sinon `local-floor`, puis `local` | `local-floor` seul |
| Recentrer | évènement `reset` de l'espace de référence : l'espace décalé est recalculé, Steve reste à sa place dans la salle | rien |
| Fluidité | `XRSession.supportedFrameRates` + `updateTargetFrameRate()` : la cadence la plus haute du casque (évènement `frameratechange`) | cadence par défaut |
| Horloge des animations | `XRFrame.predictedDisplayTime` : câble, objets qui se posent, gestes avancent jusqu'à l'instant où l'image sera affichée | `requestAnimationFrame` |

Pour les mains (`src/scripts/xr/vrHands.mjs`, `handPose.mjs`, `labHands.mjs`) :

| Mouvement | Fonction WebXR | Avant |
| --- | --- | --- |
| Lire une main suivie | `XRFrame.fillPoses` : ses 25 articulations en un appel (`getJointPose` en repli) | 25 appels `getJointPose` |
| La main de Steve à la taille de celle de l'utilisateur | `XRFrame.fillJointRadii` et distances entre articulations : paume, longueur et épaisseur de chaque doigt (`measureHand`, `handFit`, moyenne glissante) | main de taille fixe |
| Inertie de ce que Steve tient | `XRPose.linearVelocity` / `angularVelocity` (poignée de la manette ou de la main) : l'objet traîne un peu derrière les mains et se balance quand elles tournent | aucun |
| Manette sans suivi de position (3 degrés de liberté) | `XRPose.emulatedPosition` (tête suivie, manette émulée) : la main est placée par un modèle de bras (coude près du corps, avant-bras dans la direction de la manette) | position prise telle quelle |
| Épaules et coudes | Body Tracking (`body-tracking`, `XRFrame.body`, articulations `left-arm-upper` et `left-arm-lower`) quand le casque suit le corps | épaules estimées sous le casque (toujours le repli) |

Les poses sont déjà prédites par le casque pour l'instant d'affichage : elles ne sont pas extrapolées. Le panneau
« Technologies » liste les données des mains effectivement utilisées. Vérifié avec IWER : `fillPoses` et
`fillJointRadii` (main émulée : paume ×1,085, doigts ×0,85 à 0,95). L'émulateur ne fournit ni vitesses ni Body
Tracking (l'inertie et les bras suivis se vérifieront sur un Quest) et marque ses poses comme émulées même suivies en
position : une pose « émulée » qui bouge de plus de 3 cm par rapport à la tête est donc traitée comme suivie.

### Manipulation directe (`src/scripts/xr/directHands.mjs`, `directMath.mjs`)

Les actions se font avec les vraies mains (ou les manettes) ; le rayon reste pour ce qui est loin. Tout est lu sur
WebXR à chaque image : creux de la main et bout de l'index (`fillPoses`, rayon par `fillJointRadii`), orientation
(`wrist` ou `gripSpace`), main fermée (articulations, ou poignée), pincement (pouce contre index, ou gâchette).

| Action | Comment | Retour |
| --- | --- | --- |
| Saisir | fermer la main sur ce qu'elle touche (modèle de l'étagère, rouleau de câble, équipement installé, meuble, équipement de l'aile) | petite vibration |
| Monter en baie | l'équipement tenu devant un emplacement libre se cale sur l'axe des rails (silhouette verte) ; le pousser avec les mains jusqu'à la butée | vibration franche à la butée |
| Visser | le bout du doigt (ou de la manette) sur une vis, tourner le poignet dans le sens des aiguilles d'une montre : la rotation de la main autour de l'axe de la vis (`tighteningAbout`, décomposition « swing-twist ») la serre ; un demi-tour par vis | petit à-coup à chaque quart de tour ; la gâchette sur l'équipement les serre toutes |
| Brancher | la fiche tenue près d'une prise libre, dans son axe (moins de 2,5 cm d'écart, 40°), s'y cale ; l'enfoncer jusqu'au fond | clic du loquet |
| Débrancher | pincer la fiche d'un câble branché et tirer la main de 4 cm dans l'axe de la prise | clic |

Les évènements `select` et `squeeze` qui suivent un geste direct (gâchette ou poignée relâchée) ne déclenchent pas le
rayon. Vérifié avec IWER (manettes) : saisir un routeur sur l'étagère, le pousser dans la baie jusqu'à la butée,
serrer ses quatre vis en tournant la manette (« R2 installé : Baie 1 · U9 »), brancher une fiche en l'enfonçant,
débrancher un câble en le tirant.

Le groupe `aire-de-jeu` suit l'espace décalé : les panneaux VR et le contour de l'aire de jeu y sont accrochés. Le
panneau « Technologies » montre la cadence obtenue et l'espace de référence utilisé.

Les fonctions de réalité augmentée (`hit-test`, `anchors`, `plane-detection`, `mesh-detection`, `depth-sensing`…)
servent au mode AR, qui pose la maquette sur une vraie table ([webxr-fonctions.md](webxr-fonctions.md)). Hors VR (souris), WebXR ne fournit rien : les gestes animés de
l'écran restent.

Vérifié avec IWER (Meta Quest 3 émulé, voie « pont ») : espace `bounded-floor`, 120 images/s, téléportation (la tête
arrive au point visé), cran de rotation (la tête ne bouge pas), recentrage (Steve reste à sa place). Le contour de
l'aire de jeu n'est pas fourni par l'émulateur : à voir sur un casque.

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
