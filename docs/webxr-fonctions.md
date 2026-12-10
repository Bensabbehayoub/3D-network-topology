# Fonctions de la WebXR Device API

Consigne de l'encadrant : **quand la WebXR Device API fournit une fonction, le projet l'utilise**. Cette page fait le
point fonction par fonction. La liste vient de `src/scripts/xr/webxrCatalog.mjs` : le test `arFeatures.test.mjs` vérifie
que chaque fonction citée apparaît bien dans les fichiers indiqués. Le panneau « Technologies » (clic sur la pastille
« WebGPU ») affiche la même liste, avec ce que le navigateur connaît, et mesure ce que l'appareil fournit.

Bilan : **42 fonctions utilisées sur 46 répertoriées** (VR : 27, AR : 31, page : 3). Les 4 restantes ne peuvent pas
servir dans une application 100 % WebGPU ; la raison est donnée plus bas.

## Le mode réalité augmentée (`src/scripts/xr/ar.mjs`)

Le bouton **« Entrer en AR »** apparaît à côté de « Entrer en VR » quand l'appareil sait ouvrir une session
`immersive-ar` : téléphone Android avec ARCore, casque à passthrough (Meta Quest 3), ou IWER réglé sur un Quest 3. La
maquette de la topologie se pose sur une vraie table ou sur le sol, et la simulation continue : les paquets circulent
sur la maquette.

| Étape | Ce que fait l'utilisateur | Fonctions WebXR |
| --- | --- | --- |
| Chercher une surface | viser une table ou le sol : un réticule s'y pose (vert : horizontal, jaune : penché) | Hit Test depuis l'espace `viewer`, depuis le rayon de chaque manette (`XRRay`), et depuis le doigt sur l'écran (`requestHitTestSourceForTransientInput`) ; `entityTypes` plan, point, maillage |
| Poser | toucher l'écran, gâchette ou pincement | `select` ; `XRHitTestResult.createAnchor` (sinon `XRFrame.createAnchor`) |
| Garder la place | la maquette suit les corrections du suivi ; à la visite suivante, elle revient à la même place | `trackedAnchors`, `anchorSpace` ; ancres persistantes `requestPersistentHandle`, `persistentAnchors`, `restorePersistentAnchor`, `deletePersistentAnchor` (bouton « Oublier la place ») |
| Tourner | poignée serrée, tourner la manette | `squeezestart` / `squeezeend`, `gripSpace` |
| Voir la pièce | plans (tables, sols, murs) en contour coloré, maillage de la pièce en fil de fer (bouton « Plans ») | Plane Detection (`detectedPlanes`, `polygon`, `semanticLabel`, `lastChangedTime`), Mesh Detection (`detectedMeshes`, `vertices`, `indices`) |
| Lumière | la lumière de la pièce éclaire la maquette | Lighting Estimation : `requestLightProbe`, `getLightEstimate` (direction, couleur, harmoniques sphériques → `THREE.LightProbe`), `reflectionchange` |
| Profondeur | « réel à 1,23 m » ; une maquette cachée par un objet réel est signalée | Depth Sensing : `getDepthInformation`, `getDepthInMeters` (CPU), ou la liaison WebGPU (GPU) |
| Téléphone | boutons HTML par-dessus la vue (poser, ↺ ↻, − +, plans, oublier, quitter) | DOM Overlays : `domOverlay`, `domOverlayState`, `beforexrselect` (un toucher sur un bouton ne pose pas la maquette) |
| Casque | consigne en 3D sous le regard ; un clic reprend la maquette pour la déplacer | `interactionMode` (`world-space`) |
| Repère imprimé | bouton ▦ : imprimer le repère (18 cm) ; la maquette se pose dessus d'elle-même | Image Tracking : `trackedImages`, `getImageTrackingResults`, `getTrackedImageScores` |
| Le réel derrière | fond transparent | `environmentBlendMode` (Three.js efface en transparent pour `alpha-blend`) |

Espaces de référence : `unbounded` (grand espace), sinon `local-floor`, sinon `local`. La session passe par la même
ouverture que la VR (`gpuBridge.mjs`, `openVR` avec `sessionMode: 'immersive-ar'`) : voie directe `XRGPUBinding`, ou pont
pour l'émulateur.

## Fonctions communes à la VR et à l'AR (`src/scripts/xr/sessionExtras.mjs`)

| Fonction | Usage |
| --- | --- |
| `visibilityState`, `visibilitychange` | menu du casque ouvert (`visible-blurred`) ou image retirée (`hidden`) : la simulation se met en pause et les gestes AR sont ignorés ; elle reprend au retour si c'est la session qui l'avait suspendue |
| `profiles`, `targetRayMode`, `inputsourceschange` | le nom de chaque manette est relevé (panneau « Technologies ») ; en AR, la façon de viser choisit la façon de toucher le réel (`hitStrategy`) |
| `fixedFoveation` / `setFoveation` | bords de l'image moins fins quand les images arrivent en retard (0,3 → 1 selon la charge) |
| `recommendedViewportScale`, `requestViewportScale` | résolution dynamique de chaque vue (voie pont) : l'échelle recommandée par le casque, sinon selon la charge |
| `isSystemKeyboardSupported` | relevé, montré dans le panneau |
| `secondary-views` | demandée en VR : une vue supplémentaire (écran d'observation) est dessinée comme les yeux |
| session `inline` | le panneau « Technologies » ouvre une session inline (espace `viewer`, `inlineVerticalFieldOfView` = champ de la caméra), attend une image, la referme (`xr/inlineCheck.mjs`) |

## Toutes les fonctions utilisées

| Module | Fonctions | Où | Usage | Fichiers |
| --- | --- | --- | --- | --- |
| core | `navigator.xr`, `isSessionSupported` | page | savoir si VR et AR sont possibles (boutons actifs ou grisés) | `xr/support.mjs`, `xr/ar.mjs` |
| core | `devicechange` | page | un casque branché après le chargement est reconnu | `xr/session.mjs`, `xr/ar.mjs` |
| core | `immersive-vr` | VR | le laboratoire en VR | `xr/gpuBridge.mjs` |
| ar | `immersive-ar` | AR | la maquette du réseau sur une vraie table | `xr/ar.mjs`, `xr/gpuBridge.mjs` |
| core | `inline`, `inlineVerticalFieldOfView` | page | session à l'écran : vérifiée par le panneau « Technologies » (espace viewer, champ de vision de la caméra) | `xr/inlineCheck.mjs` |
| core | `enabledFeatures` | VR + AR | fonctions réellement accordées, montrées dans le panneau | `xr/features.mjs`, `xr/arFeatures.mjs` |
| core | `viewer` | VR + AR | impact sous le regard (AR), session inline | `xr/ar.mjs`, `xr/inlineCheck.mjs` |
| core | `local-floor`, `local` | VR + AR | niveau du sol, repli | `xr/gpuBridge.mjs` |
| core | `bounded-floor`, `boundsGeometry` | VR | aire de jeu délimitée, contour dessiné au sol | `xr/gpuBridge.mjs`, `xr/xrOrigin.mjs` |
| core | `unbounded` | AR | AR dans un grand espace | `xr/arFeatures.mjs` |
| core | `getOffsetReferenceSpace`, `XRRigidTransform` | VR | téléportation et rotation par crans | `xr/xrOrigin.mjs` |
| core | `reset` | VR | recentrage de la vue | `xr/xrOrigin.mjs` |
| core | `requestAnimationFrame`, `predictedDisplayTime` | VR + AR | boucle d'images, horloge des animations à l'instant d'affichage | `xr/gpuBridge.mjs` |
| core | `getViewerPose`, `projectionMatrix` | VR + AR | une caméra par œil ; la tête | `xr/gpuBridge.mjs`, `xr/ar.mjs` |
| core | `getPose`, `emulatedPosition`, `linearVelocity`, `angularVelocity` | VR + AR | manettes, ancres, plans ; inertie et bras estimé | `xr/vrHands.mjs`, `xr/ar.mjs` |
| core | `updateRenderState`, `depthNear`, `baseLayer` | VR + AR | plans de coupe, calque du pont | `xr/gpuBridge.mjs` |
| core | `supportedFrameRates`, `updateTargetFrameRate`, `frameratechange` | VR + AR | la cadence la plus haute du casque | `xr/gpuBridge.mjs`, `xr/session.mjs` |
| core | `visibilityState`, `visibilitychange` | VR + AR | menu du casque ouvert : simulation en pause, gestes ignorés | `xr/sessionExtras.mjs` |
| core | `inputSources`, `inputsourceschange`, `handedness`, `targetRaySpace`, `gripSpace` | VR + AR | manettes et mains, gauche et droite | `xr/gpuBridge.mjs`, `xr/sessionExtras.mjs`, `xr/ar.mjs` |
| core | `profiles`, `targetRayMode` | VR + AR | nom des manettes relevé ; façon de viser → façon de toucher le réel en AR | `xr/sessionExtras.mjs`, `xr/arFeatures.mjs` |
| core | `transient-pointer`, `screen` | AR | toucher l'écran du téléphone, regard + pincement | `xr/arFeatures.mjs`, `xr/ar.mjs` |
| core | `select`, `selectstart`, `selectend` | VR + AR | viser et cliquer ; poser la maquette | `xr/gpuBridge.mjs`, `xr/ar.mjs` |
| core | `squeeze`, `squeezestart`, `squeezeend` | VR + AR | saisir ; tourner la maquette tant que la poignée est serrée | `xr/gpuBridge.mjs`, `xr/ar.mjs` |
| core | `fixedFoveation`, `setFoveation` | VR + AR | bords de l'image moins fins quand les images sont lentes | `xr/sessionExtras.mjs` |
| core | `recommendedViewportScale`, `requestViewportScale` | VR + AR | résolution dynamique de chaque vue | `xr/sessionExtras.mjs`, `xr/gpuBridge.mjs` |
| core | `secondary-views` | VR | vues supplémentaires (écran d'observation) dessinées comme les yeux | `xr/features.mjs` |
| core | `isSystemKeyboardSupported` | VR + AR | relevé et montré dans le panneau | `xr/sessionExtras.mjs`, `xr/arFeatures.mjs` |
| gamepads | `gamepad.buttons`, `gamepad.axes` | VR | joystick (déplacement), doigts sur la gâchette et la poignée | `xr/controllers.mjs`, `xr/handPose.mjs` |
| gamepads | `hapticActuators`, `pulse` | VR | vibration : butée, vis serrée, clic d'une fiche | `xr/features.mjs` |
| hand-input | `hand-tracking`, `fillPoses`, `fillJointRadii`, `getJointPose` | VR + AR | les mains de Steve copient celles de l'utilisateur ; pincer pour poser en AR | `xr/vrHands.mjs`, `xr/handPose.mjs` |
| body-tracking | `body-tracking` | VR | épaules et coudes suivis | `xr/features.mjs` |
| webgpu-binding | `XRGPUBinding`, `webgpu` | VR + AR | rendu WebGPU direct dans le casque | `xr/gpuBridge.mjs` |
| layers | `createProjectionLayer` | VR + AR | couche de projection (voie directe, par Three.js) | `three/three.webgpu.mjs` |
| hit-test | `requestHitTestSource`, `requestHitTestSourceForTransientInput`, `getHitTestResults`, `XRRay`, `entityTypes` | AR | réticule sur les surfaces réelles (regard, manette, doigt) | `xr/ar.mjs` |
| anchors | `createAnchor`, `trackedAnchors`, `anchorSpace`, `requestPersistentHandle`, `restorePersistentAnchor`, `deletePersistentAnchor` | AR | maquette accrochée au réel, retrouvée à la visite suivante | `xr/ar.mjs` |
| plane-detection | `detectedPlanes`, `polygon`, `semanticLabel` | AR | tables, sols et murs dessinés | `xr/ar.mjs`, `xr/arFeatures.mjs` |
| mesh-detection | `detectedMeshes`, `vertices`, `indices` | AR | maillage de la pièce en fil de fer | `xr/ar.mjs` |
| lighting-estimation | `requestLightProbe`, `getLightEstimate`, `primaryLightDirection`, `sphericalHarmonicsCoefficients`, `reflectionchange` | AR | la lumière de la pièce éclaire la maquette | `xr/ar.mjs`, `xr/arFeatures.mjs` |
| depth-sensing | `depthSensing`, `getDepthInformation`, `getDepthInMeters`, `depthUsage` | AR | distance au réel ; maquette cachée signalée | `xr/ar.mjs`, `xr/arFeatures.mjs` |
| dom-overlays | `domOverlay`, `domOverlayState`, `beforexrselect` | AR | boutons HTML par-dessus la vue AR du téléphone | `xr/ar.mjs`, `xr/arFeatures.mjs` |
| ar | `environmentBlendMode`, `interactionMode` | AR | fond transparent ; consignes à l'écran ou en 3D | `xr/arFeatures.mjs`, `three/three.webgpu.mjs` |
| image-tracking | `trackedImages`, `getImageTrackingResults`, `getTrackedImageScores` | AR | maquette posée sur un repère imprimé | `xr/ar.mjs`, `xr/arFeatures.mjs` |

## Non utilisées, et pourquoi

| Module | Fonctions | Raison |
| --- | --- | --- |
| layers | `createQuadLayer`, `createCylinderLayer`, `createEquirectLayer`, `createCubeLayer` | Three.js r187 ne les crée qu'avec XRWebGLBinding (WebGL) ; l'application est 100 % WebGPU |
| layers | `XRMediaBinding` | aucune vidéo dans le projet |
| raw-camera-access | `camera-access`, `getCameraImage` | ne se lit qu'avec XRWebGLBinding (WebGL) ; et demande une autorisation sans usage ici |
| lighting-estimation | `getReflectionCubeMap` | ne se lit qu'avec XRWebGLBinding (WebGL) |

## Vérification

Avec IWER (Meta Quest 3 émulé, environnement synthétique « living_room » de `@iwer/sem`, voie pont) : session AR ouverte
avec `unbounded`, `hit-test`, `anchors`, `plane-detection`, `mesh-detection`, `depth-sensing`, `hand-tracking` ;
17 plans et 9 maillages dessinés ; réticule sur le sol ; gâchette → maquette posée sur une ancre, rendue persistante ;
poignée + rotation de la manette → maquette tournée ; profondeur lue (`float32`, CPU) ; retour au labo intact à la
sortie. En VR : profils `meta-quest-touch-plus`, fovéation et échelle de vue adaptées, pause et reprise de la simulation
sur `visibilitychange`.

**À vérifier sur un vrai appareil** (l'émulateur ne les fournit pas) : Lighting Estimation, Image Tracking, DOM Overlay
et toucher de l'écran (téléphone Android), voie directe `XRGPUBinding` en AR.
