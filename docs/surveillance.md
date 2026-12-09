# Vidéosurveillance virtuelle

Le laboratoire possède une vidéosurveillance **réellement rendue en WebGPU**, entièrement locale. Les images
proviennent de la scène de l'application : mobilier, équipements, câbles et modifications du plan courant.
Aucune webcam, capture média, vidéo distante, image de substitution ou dépendance réseau n'est utilisée.

## Utilisation

Le poste est fixé au mur de l'entrée du laboratoire, à gauche de la porte lorsqu'on entre. C'est une console
murale avec écran large, clavier, souris et goulotte ; elle ne prend pas de place au sol. Son écran montre une
interface d'attente quand la surveillance est fermée.

1. Aller devant le poste et viser l'écran, les mains vides, en mode **Marcher**.
2. Appuyer sur **F**, cliquer au viseur ou toucher l'aide « Ouvrir la vidéosurveillance ».
3. La première page affiche quatre flux. **Précédent / Suivant** changent de page.
4. Le sélecteur donne accès à toutes les caméras ; **Plein écran** agrandit une caméra dans la zone 3D.
5. **Vue multiple** revient à la page contenant la caméra choisie.
6. **Échap** revient de la vue individuelle à la grille, puis ferme la grille. **Fermer** ferme directement.

Les flèches gauche/droite naviguent ; Tab et Maj+Tab restent dans la fenêtre. Les boutons fonctionnent aussi
avec Entrée. Les libellés suivent le bouton FR/EN de l'application. L'heure d'en-tête est l'heure locale du
navigateur ; l'heure du flux est celle de sa dernière capture réussie, et non une fausse horloge de vidéo.

Pendant la consultation, les déplacements, la rotation, les gestes de construction et les commandes du
scénario sont suspendus. La simulation conserve sa boucle habituelle. Le choix de langue reste accessible.
La fermeture rétablit les entrées, vide les touches de déplacement et conserve la position et l'orientation.
Le verrouillage du pointeur n'est redemandé que dans un geste de fermeture ; si le navigateur le refuse,
cliquer dans la scène pour reprendre le regard.

## Implantation et identifiants

Le sol est `y = 0`, les hauteurs et les modèles CCTV sont exprimés en **mètres de la salle**. Les équipements
réseau vivent dans `world` à l'échelle `LAB_SCALE = 0.5` ; les caméras ne sont pas réduites une seconde fois.

| Caméra | Emplacement |
| --- | --- |
| CAM-01 | Laboratoire |
| CAM-02 | Routeurs |
| CAM-03 | Commutateurs |
| CAM-04 | Pare-feu |
| CAM-05 | Sans fil |
| CAM-06 | Accès Internet |
| CAM-07 | Mobilier |
| CAM-08 | Câbles |
| CAM-09 | Serveurs |
| CAM-10 | Baies et énergie |
| CAM-11 | Postes et téléphonie |
| CAM-12 | Linteau d'entrée du couloir |
| CAM-13 | Mur du fond du couloir |

L'inventaire dérive de `ROOMS` et `ROOM_PLANS`. Il ne construit aucune salle. Les identifiants existants sont
réservés et restent stables lors d'une reconstruction ou d'un réordre. Une nouvelle salle reçoit automatiquement
`CAM-ROOM-<room.id>` ; on peut lui attribuer un `cameraId` explicite, unique, dans sa définition.

Les limites et la hauteur des salles proviennent des plans existants. Les fixations se placent à 30 cm du
plafond, à 32 cm d'un coin. Les salles à baies comparent quatre positions selon les obstacles du plan et les
lignes de vue vers les baies ; les autres comparent deux coins et évitent les points d'accès au plafond.
Le miroir est calculé depuis les limites du plan droit : aucune échelle négative, aucune double inversion.
Leur cible est le centre de la salle à 1,15 m, avec un champ vertical de 72°. Les caméras du couloir regardent
depuis ses murs d'extrémité, avec un champ de 68°, à 2,75 m. Leur position évite le panneau de sortie et le plan mural.
Le laboratoire réimplante sa caméra et le poste lorsque le plan de la salle change.

Le modèle procédural est un boîtier IP compact de 17,6 cm, avec capot, embase vissée, articulation, presse-étoupe,
conduit, anneaux concentriques, optique bombée, émetteurs infrarouges, aérations, étiquette et LED verte/rouge.
Les géométries et matériaux sont partagés par une fabrique appartenant au système. Les petits marquages sont
mis en cache par identifiant. Les objets fixes sont fusionnés par matériau, en conservant l'articulation,
la LED et l'ancre optique. `opticalPose()` donne la position, la direction et le haut réels dans le monde.

## Architecture

```mermaid
flowchart TD
    plans[ROOMS / ROOM_PLANS / plan du labo] --> layout[cameraLayout : calcul pur]
    layout --> registry[cameraRegistry : inventaire et disponibilité]
    lab[lab : reconstruction et entrées] --> system[cameraSystem : assemblage et cycle de vie]
    annex[annex : instance autoritaire des salles] --> system
    system --> model[cameraModel : modèles partagés et optique]
    system --> station[monitoringStation : console physique]
    system --> feeds[cameraFeeds : ordonnanceur et pool de cibles]
    registry --> feeds
    feeds --> scope[renderScope : visibilité et état temporaires]
    scope --> gpu[WebGPURenderer existant / scène existante]
    gpu --> textures[Textures GPU linéaires HDR]
    textures --> panel[surveillancePanel : plans GPU et commandes HTML]
    textures --> station
    i18n[FR / EN existant] --> panel
```

| Module | Responsabilité |
| --- | --- |
| `render/surveillance/cameraLayout.mjs` | Inventaire, identités et placement pur, sans DOM ni Three.js |
| `cameraModel.mjs` | Construction, références optiques, ressources partagées, disponibilité de la LED |
| `cameraRegistry.mjs` | Métadonnées, liaisons physiques, points de vue paresseux, notifications |
| `renderScope.mjs` | Restauration synchrone de visibilité et des états publics du renderer |
| `cameraFeeds.mjs` | Préparation, cadence, capture réelle, pool de quatre slots, statistiques |
| `monitoringStation.mjs` | Console et écran d'attente, échantillonnage du flux actif |
| `cameraSystem.mjs` | Intégration labo/aile, exclusions, transitions et destruction |
| `ui/surveillancePanel.mjs` | Interface, navigation, focus, traductions et présentation GPU |
| `styles/surveillance.css` | Mise en page, métadonnées et zones transparentes des flux |

Le système est attaché à l'instance de rendu, sans singleton. `index-render.mjs` offre un abonnement interne
`onAfterFrame()` : la surveillance intervient après l'image principale, dans la boucle déjà existante.
Aucun contrat de simulation, scénario, `src/index.html`, code de protocole ou mécanisme XR n'est modifié.

## Salles distantes et visibilité

`annex.ensureRoomForRemoteView(id)` construit la salle **depuis son plan courant**, ou rend son instance déjà
construite. Une construction distante est marquée `remoteOnly`. Elle ne change ni `here`, ni la version des
collisions actives, ni les tableaux de visée, ni les racines d'ombre. Une vraie visite du joueur promeut ensuite
la même salle, sans copie ni perte des modifications.

`annex.withRemoteRoomVisibility(id, callback)` expose temporairement la salle, le couloir et tous leurs parents.
`withVisibility()` mémorise chaque valeur `visible` exactement, y compris celle des parents et des exclusions.
Son `finally` restaure ces valeurs même si le dessin échoue. Le laboratoire et `world` sont exposés de la même
façon pour CAM-01. Aucun appel à `goToRoom`, `update(cameraPosition)`, téléportation ou geste d'équipement n'est
effectué par une capture.

La préparation asynchrone de l'aile se termine **avant** le scope temporaire. Les callbacks de ces scopes sont
synchrones ; une promesse y est refusée. La fermeture et le changement de page invalident la présentation et
les préparations devenues obsolètes avant leur démarrage. Le préchargement normal de l'aile reste celui du projet.
Une reconstruction d'équipement délie le vieux modèle CCTV et lie exactement un nouveau modèle au même identifiant.

## Rendu WebGPU

Chaque point de vue est un `PerspectiveCamera` paresseux, au rapport 16:9, plan proche de 4 cm, plan lointain
de 40 m en salle et 65 m dans le couloir. Sa pose vient de l'ancre optique après transformation par tous les parents.
La caméra physique capturante est masquée pendant son propre rendu. Les mains, câbles en main, silhouette de
placement, anneaux de sélection et objets marqués `userData.cctvExclude` sont exclus.

Les `THREE.RenderTarget` sont compatibles avec le renderer WebGPU r187 local : couleur RGBA16F linéaire,
profondeur, pas de stencil, pas de MSAA. Une transformation UV verticale adapte l'origine WebGPU à celle des plans.
Les textures restent sur le GPU, consommées par l'écran et par quatre plans dans une scène orthographique.
Le HTML ne contient que commandes et métadonnées, avec des fenêtres transparentes sur le canevas existant.
Il n'y a ni deuxième renderer, ni nouveau périphérique GPU, ni lecture de pixels par image.

La capture conserve l'éclairage et les ombres de contact ; elle suspend les ombres portées coûteuses pour ne
pas remplacer la carte d'ombre du joueur. Le scope restaure cible, face, mipmap, viewport, scissor, test de scissor,
couleur/alpha de nettoyage, autoClear, tonalité/exposition, espace colorimétrique et activation des ombres.
Le rendu principal conserve sa qualité. La présentation applique la conversion de couleur/tonalité habituelle.
Quand le panneau opaque couvre le canevas, sa passe remplace le dessin principal masqué ; la simulation
et les abonnements de trame continuent. La passe principale reprend à la fermeture et reste active en XR.

L'écran du poste est masqué pendant chaque capture : il n'échantillonne jamais une texture en cours d'écriture.
Hors capture, il peut présenter le premier flux actif. Il retourne à son affichage d'attente avant la libération
des textures. La fenêtre de surveillance reçoit les textures directement, sans vidéo factice ni encodage d'image.

## Cadence et ressources

| Mode | Dimensions par flux | Cadence cible par caméra | Limite |
| --- | --- | --- | --- |
| Fermé | Aucune cible | 0 | Aucun rendu CCTV |
| Grille, qualité haute | 480 × 270 | 8 images/s | 4 caméras |
| Individuel, qualité haute | 960 × 540 | 15 images/s | 1 caméra |
| Qualité basse | 320 × 180 | 5 images/s | 1 ou 4 caméras |

L'ordonnanceur dessine au plus **une capture par image principale**, en tourniquet, sans rattraper les images
manquées. Les cibles sont allouées au premier rendu et réemployées lors des changements de page et de caméra.
Le pool contient au plus quatre cibles ; les slots inactifs peuvent rester dans le pool jusqu'à la fermeture.
Fermer libère toutes les cibles et les points de vue, sans supprimer les modèles physiques ni les salles du projet.
Un onglet caché n'effectue aucune capture. Les échecs sont visibles et ne déclenchent pas une boucle d'erreurs.

`app.render.surveillance.stats` expose le nombre de caméras, de flux actifs, de captures, d'échecs, d'allocations,
les dimensions, le temps CPU cumulé de soumission et une estimation mémoire couleur+profondeur (12 octets/pixel).
Cette estimation exclut les ressources internes du renderer, l'alignement GPU et les autres textures de l'application.
Le temps CPU n'est pas un temps GPU. Les cadences restent des plafonds/cibles, tributaires du navigateur et du matériel.

`app.render.surveillance.dispose()` désabonne la boucle et les reconstructions, ferme et détruit la fenêtre,
supprime ses écouteurs clavier et langue, délie les caméras, retire le poste et libère les ressources de sa fabrique.
Les salles autoritaires restent gérées par l'aile. `annex.dispose()` annule aussi son timer de préconstruction.

## États et future intégration réseau

Le registre distingue `configured`, `loading`, `online`, `offline`, `error` et `unsupported`.
Une salle non chargée reste disponible et sélectionnable. `online` indique qu'une capture réelle a réussi ;
la disponibilité est indépendante du chargement géométrique.

```javascript
const cctv = app.render.surveillance;
cctv.setCameraOnline('CAM-09', false); // Signal perdu ; plus de rendu pour cette caméra.
cctv.setCameraOnline('CAM-09', true);  // Reprend au prochain passage de l'ordonnanceur.
const cameras = cctv.registry.list();
const servers = cctv.registry.byRoom('servers');
```

Ces méthodes n'ajoutent aucune connectivité simulée. Adresses IP/MAC, PoE, VLAN, NVR et RTSP/RTP sont des
extensions futures. Un module réseau pourra appeler la disponibilité sans modifier le renderer ni l'interface.
Une erreur de rendu peut être réarmée avec `setCameraOnline(id, true)` après correction de sa cause.
Une erreur GPU asynchrone ou une perte du périphérique arrête tous les flux et libère leurs cibles.
Le panneau affiche alors un message HTML demandant de recharger l'application ; ce défaut global reste
verrouillé jusqu'au rechargement pour éviter une boucle de réallocations. Les callbacks du renderer
sont conservés et rétablis lors de la destruction du système.

## VR, limites et vérification

Les modèles physiques et le poste font partie des mêmes groupes que le laboratoire et l'aile, donc suivent
leurs transformations VR. Le suivi CCTV est **réservé au bureau** : entrée en XR/native ou pont = fermeture
de la fenêtre et arrêt des captures, avant toute passe hors écran. Aucun framebuffer XR n'est remplacé.
Il faut rouvrir manuellement le poste après la session. L'entrée/sortie réelle dans un casque reste à vérifier.

La caméra fixe montre un champ de vue, pas une couverture totale garantie : les racks et meubles peuvent
occulter une partie de la salle. Le choix de coin est une heuristique géométrique sur les plans, pas une étude
photométrique. Les enseignes préexistantes des salles restent dans leur langue d'origine. Sur une faible
qualité, agrandir un flux 320 × 180 montre naturellement ses pixels. La vue individuelle remplit la zone 3D,
sans imposer le plein écran du navigateur.

```powershell
npm test
npm run build
npm start
# Dans un deuxième terminal, une fois le serveur disponible :
node src/assets/models/tools/surveillance-browser.mjs
# Vérifier dist/ sous un préfixe d'URL, sans serveur de développement :
node src/assets/models/tools/surveillance-browser.mjs --production
```

Les six fichiers de tests CCTV (`camera*.test.mjs` et `surveillanceLifecycle.test.mjs`) vérifient les calculs, modèles Three.js réels,
registre, ordonnanceur, scopes, changements de plan et destruction. Les faux renderers vérifient la restauration
d'état ; ils ne prouvent pas le comportement GPU. Le script Chrome/Edge effectue les contrôles réels et produit
les captures et `captures/surveillance/verification.json` : premier accès distant, 13 flux, modification de serveur,
signal perdu, langues, qualités, clavier, mémoire, déplacements, mode classique et rechargement hors ligne.

La génération de pré-cache et la construction découvrent automatiquement tous les nouveaux modules et la CSS.
Les tests/outils ne sont pas publiés. Les chemins sont relatifs, compatibles avec un sous-dossier GitHub Pages.
Les preuves et limitations de la livraison sont détaillées dans [le rapport d'ingénierie](surveillance-report.md).
Les corrections de l'audit indépendant, les **312 tests** et les mesures RTX 3050 (dont cinq minutes de
surveillance continue) figurent dans [le rapport d'audit](surveillance-audit.md).
