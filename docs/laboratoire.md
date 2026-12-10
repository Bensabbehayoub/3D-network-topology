# Le laboratoire de Steve

> Demande du superviseur (S6–S7). Persona : **Steve**, étudiant en réseaux, entre dans un laboratoire où des
> switchs, des routeurs, des pare-feu et des serveurs sont montés dans des baies et des PC posés sur des postes de travail. Il peut jouer les
> montages tout prêts, en construire de nouveaux et configurer chaque équipement avec ses propres commandes, à
> l'écran ou dans un casque de réalité virtuelle.

## 1. Le parcours de Steve

1. Il ouvre l'application : il est directement dans la salle (en VR, avec **Entrer en VR**, à l'échelle réelle).
   Pour voir d'un coup d'œil qui est relié à qui, il passe en **Mode classique** (bouton en haut à droite de la scène, à côté de « Survol », ou
   touche **L**) : une vue d'ensemble de la topologie, aux équipements, câbles et paquets agrandis ; **Retour au
   labo** (ou **L**) le ramène dans la salle.
2. Il arrive par la porte. Sur le tableau blanc du fond : le titre et la consigne du montage en cours. Autour de lui,
   une vraie salle réseau : faux plancher technique, baies 19 pouces, postes de travail, chemins de câbles au
   plafond où courent les câbles du montage.
3. Il s'approche d'un équipement : le viseur affiche sa **fiche** (nom, modèle, système, adresses).
4. Il appuie sur **E** : la **console** de l'équipement s'ouvre (fenêtre en bas à gauche ; en VR, un pupitre avec un
   clavier 3D). Il tape ses commandes ; le réseau change vraiment.
5. Il lance un `ping` : les paquets partent dans la salle, le résultat s'affiche dans la console.
6. Il veut un autre montage : il le **construit à la main**, comme dans une vraie salle (partie 2 bis) — il pose les
   meubles, installe chaque équipement sur le bon meuble, puis branche les câbles prise par prise — et le configure.
7. Pour s'entraîner, l'onglet **Missions** propose six exercices guidés, de la prise en main au réseau construit de
   zéro.

## 2. Les commandes de déplacement

| Écran | Touches / gestes |
| --- | --- |
| Ordinateur | **ZQSD** ou **WASD** ou flèches : marcher · **Maj** : plus vite · **souris** : regarder (cliquer d'abord dans la scène) · **clic** : choisir l'objet visé, ou prendre / poser / installer / brancher · **F** : prendre ce qui est visé (ou débrancher la prise visée), reposer ce qu'on a en main · **R** : tourner le meuble porté · **Suppr** : retirer du réseau ce qu'on a en main · **E** : console · **V** : survol / marche · **B** : onglet Construire · **G** : aile des équipements (aussi : marcher par le passage ouvert du mur du fond, le bouton de la barre, ou la liste « Aller à une salle… » ; la même commande ramène au labo ; **F** y prend et pose les équipements, voir [salle-equipements.md](salle-equipements.md)) · **L** : mode classique · **Échap** : libérer la souris |
| Écran tactile | **joystick** en bas à gauche : marcher · **glisser** : regarder · **toucher** un objet : le choisir (ou poser, brancher) · boutons **Console**, **Choisir**, **Prendre** (F) et **Tourner** (R) |
| Casque VR | **gâchette** sur le sol : se téléporter (un anneau montre l'arrivée) · gâchette sur un équipement : sa console · gâchette sur une étagère : prendre le modèle, le meuble ou le câble ; les mains pleines : poser, installer, brancher (le rayon sert de viseur, le meuble se pose où il touche le sol) · **poignée latérale** (grip) : reprendre ce qui est visé, débrancher, reposer · **joystick gauche/droite** : tourner de 30° |

La vue **Survol** (V, ou bouton en haut à droite de la scène) montre toute la salle d'en haut, avec la navigation
habituelle à la souris : les murs disparaissent d'eux-mêmes quand on les regarde de l'extérieur.

## 2 bis. Construire la salle à la main

Steve monte son réseau comme dans une vraie salle. Il a des **mains** humaines (vue à la première personne : doigts
articulés, ongles, poignets, manches de blouse) : elles poussent un meuble, paumes ouvertes ; elles saisissent un switch, un
routeur ou un serveur **par ses côtés**, doigts repliés dessous, sans jamais entrer dedans ; un **PC** se porte
en entier (écran, tour, clavier) : chaque main prend une vraie pièce (l'écran d'un côté, la tour de l'autre). Les
mains sont au bout de **bras** (avant-bras et bras dans la manche, coude calculé à chaque image) : une main tendue
entraîne tout le bras. Les bras tiennent au **corps**, pas à l'écran : en baissant les yeux, Steve voit ses mains et ce
qu'il porte ; en les levant, ils sortent du champ. Un objet porté reste **horizontal** et garde sa **vraie taille**
(au-delà de 62 cm de large, un poste de travail entier, il est un peu réduit). À la première personne, le champ de
vision est de 60° (50° ailleurs), comme dans un jeu à la première personne.

- **Le corps bouge avec les mains** : pour prendre ou poser, Steve fait **un pas** vers l'objet (60 cm au plus, ou un
  petit pas en arrière s'il est trop près), se **penche** ou s'**accroupit** devant une étagère basse, puis se
  **redresse**. La caméra suit ses yeux : les mains arrivent vraiment sur l'objet au lieu de se refermer dans le vide.
- **Prendre** : les deux mains partent vers l'objet là où il est (étagère, meuble), s'ouvrent, se posent sur ses
  flancs (paume contre le flanc, doigts vers l'avant et repliés sous l'arête), se referment, puis le soulèvent ; Steve
  se redresse en le rapportant devant lui. Chaque main prend une vraie pièce, à la hauteur où elle atteint son côté :
  pour un poste de travail, la droite tient la tour, la gauche le bord de l'écran, doigts passés derrière la dalle (un
  bord mince se tient par la tranche). Les flancs saisis sont **gardés** pendant tout le geste (de préférence la largeur
  de l'objet, avec une marge avant de changer) : pris de biais, l'objet ne fait plus sauter les mains d'un flanc à
  l'autre (bras qui se croisaient, vidéo du 10 déc.). Un objet volumineux se porte **plus bas** : son sommet reste sous
  la ligne du regard (un poste de travail complet ne cache plus la salle) ; un objet plat se tient à hauteur de poitrine.
- **Matériel de l'aile des équipements** : rapporté au labo, il garde son apparence de marque et s'installe là où il va
  vraiment (baie, table, bureau) ; la simulation fait tourner son équivalent ; un accessoire passif (panneau de
  brassage, onduleur…) s'installe en baie, hors du réseau simulé (voir [salle-equipements.md](salle-equipements.md)).
- **Poser** : Steve s'approche de la place, les mains l'accompagnent, déjà orienté, marquent un temps d'arrêt, puis
  le descendent lentement sur une table ou un bureau ; dans une **baie**, il arrive **par l'avant**, aligné devant
  l'emplacement U, et Steve **avance avec lui** pendant qu'il le pousse le long des rails jusqu'aux montants. Les
  mains s'ouvrent, s'écartent, retombent, puis reviennent détendues. La silhouette verte s'efface dès que le geste
  commence.
- **Monter en baie** : la plaque d'obturation du U visé est retirée, l'équipement glisse sur les rails jusqu'à ce
  que ses oreilles touchent les montants (**butée**), puis Steve le **visse** : la main gauche le retient, la droite
  sort un tournevis cruciforme de sa poche et serre les quatre vis des oreilles — côté droit (en bas, puis en haut),
  puis côté gauche. Chaque vis arrive sur la pointe aimantée, s'engage dans son trou et rentre d'un quart de tour à
  chaque tour de poignet (le poignet revient entre deux tours sans faire tourner la vis). Deux vis posées,
  l'équipement tient : la main gauche le lâche. Steve **tourne la tête** vers la vis qu'il serre, puis range le
  tournevis et se redresse. L'équipement porté n'a pas ses vis : elles arrivent au montage.
- **Refus** : un emplacement occupé, un équipement qui dépasserait du haut de la baie ou **plus profond que ses
  rails** (25 cm restent libres à l'arrière pour les câbles et l'air, comme dans la salle des équipements) est
  refusé, et la fiche dit pourquoi (« trop profond — 62 cm, les rails de cette baie en acceptent 55 »).
- **En VR, on agit avec ses mains** : fermer la main sur un objet le prend, un équipement se pousse dans la baie
  jusqu'à la butée puis se visse en tournant le poignet, une fiche s'enfonce dans sa prise et se tire pour la
  débrancher (voir [vr-webgpu.md](vr-webgpu.md), « Manipulation directe »).
- **En VR**, Steve a les mêmes mains, pilotées par le casque : mains suivies (chaque phalange, pincer pour
  choisir, fermer la main pour reprendre) ou posées sur les manettes (l'index suit la gâchette) ; un équipement
  se tient entre les deux mains, le câble entre le rouleau et la fiche (voir [vr-webgpu.md](vr-webgpu.md)).
- **En VR**, les manettes **vibrent** à la butée en baie (choc franc), à chaque vis serrée (petit à-coup) et au clic
  d'une fiche RJ45 (bref et net) : `src/scripts/xr/features.mjs` (`FEELS`, `vibrate`).
- **Brancher un câble** : Steve s'approche de la prise (plus près que pour un équipement : un seul bras, un geste
  précis), le rouleau descend sur le côté pour ne pas cacher la façade, et la main droite, pouce vers le haut, présente
  la fiche **dans l'axe** de la prise, marque un temps d'arrêt la pointe à l'embouchure, l'enfonce lentement jusqu'au
  **clic** du loquet (elle va un rien trop loin puis se cale), tire légèrement dessus pour vérifier qu'elle tient, puis
  la lâche et se retire. Le premier bout reste branché, sa fiche dans la prise, et le câble en part ; le lien n'existe
  qu'une fois le second bout enfoncé. Ce qui serait refusé (prise occupée, même équipement, deux postes reliés
  directement) l'est **avant** le geste.
- **Débrancher** (F) : la main va pincer la fiche dans sa prise, appuie sur le loquet, la retire dans l'axe (elle
  résiste un instant puis vient) et la rapporte entre ses doigts.
- **Le câble est souple** : une corde simulée (points reliés, gravité, sol). Le cordon entre le rouleau et la fiche
  pend et se balance quand Steve marche. Une fois le premier bout branché, le câble sort de la fiche dans son axe,
  pend jusqu'au sol, y court, et remonte au rouleau ; quand Steve s'éloigne, il se **tend** et le rouleau en
  **donne** ; quand il revient, le mou traîne au sol, puis Steve **réenroule** ce qui dépasse d'un mou raisonnable
  (15 % de la distance et 50 cm).
- **Les voyants négocient** : un câble tout juste branché ne s'allume pas d'un coup. Ses deux ports restent
  **éteints** environ 1 s (auto-négociation : les deux cartes s'accordent sur la vitesse et le duplex), passent à
  l'**orange fixe** 1,5 s (le port écoute avant de transmettre), puis prennent la couleur du lien (vert à 1 Gb/s,
  orange à 100 Mb/s). Un câble présent au chargement du scénario est déjà négocié. C'est visuel seulement : la
  simulation considère le lien actif dès le branchement.
- **Portée** : à l'écran, prendre, poser, installer, brancher ou débrancher n'est possible qu'à **1,25 m** au plus
  (à l'horizontale : un pas et le bras) ; plus loin, la fiche indique « Approchez-vous » et la distance, et les
  mains de Steve se **détendent** (plus bas, près du corps) au lieu de rester tendues vers ce qu'il ne peut pas
  atteindre ; elles reviennent dès qu'il est assez près.
- **Silhouette de pose** : en baie, elle se voit à travers la plaque d'obturation (par-dessus tout) ; sur un bureau ou
  une table, elle est cachée par ce qui est devant elle, y compris l'objet que Steve tient.
- Les durées s'allongent avec la distance et le poids (un serveur se porte plus lentement qu'un petit routeur), et
  en marchant l'objet porté suit les mains avec un léger retard.

Code : `src/assets/models/tools/hands-perf.mjs` (mesure de fluidité), `src/scripts/render/gestures.mjs` (gestes en images clés : prendre, poser, brancher, débrancher, visser ;
calcul du bras, moments où le corps se penche et avance), `src/scripts/render/labHands.mjs` (corps, posture, mains et bras), `src/scripts/render/lab.mjs` (la posture
appliquée à la caméra, `portFrame` : point et direction de sortie d'une prise, `openRackSlot` : plaques
d'obturation retirées), `src/scripts/render/labLayout.mjs` (`canMount` : U libres, profondeur),
`src/scripts/render/deviceModels.mjs` (vis cruciformes des oreilles), `src/scripts/ui/labBuild.mjs` (portée,
branchement après le geste). Pour câbler, le rouleau (ses spires
tournées vers Steve) est dans la main gauche, la fiche pincée entre le pouce et l'index de la droite, et le câble va,
continu, du rouleau à la fiche ; une fois le premier bout branché, il part de la fiche restée dans la prise et revient
au rouleau. Câble souple : `src/scripts/render/rope.mjs` ; négociation des voyants : `NEGOTIATION` et
`portLedState` dans `src/scripts/render/deviceLayout.mjs`, `src/scripts/render/portLeds.mjs`.

L'étagère **« Équipements »**, contre le mur de droite : un exemplaire de chaque modèle, et la planche des câbles. Les
meubles neufs se prennent dans la **salle du mobilier** de l'aile des équipements (passage au fond du labo, première salle à
droite du couloir ; voir [salle-equipements.md](salle-equipements.md)). L'enseigne au-dessus de la porte : « Network Topology Lab ».

| Geste | Comment | Ce qui se passe |
| --- | --- | --- |
| **Poser un meuble** | **Salle du mobilier** (aile des équipements) : un clic prend une **baie 19 pouces 12U**, une **baie basse 6U**, un **poste de travail** (bureau et fauteuil) ou une **table de laboratoire** ; Steve revient au labo avec (**E** : en un geste) | sa silhouette suit le regard au sol, **verte** si la place est libre, **rouge** sinon (trop près d'un mur, devant la porte ou les étagères, sur un autre meuble) ; sa façade reste tournée vers Steve, **R** ajoute un quart de tour ; un clic le pose |
| **Installer un équipement** | Étagère **« Équipements »** : un clic met le modèle dans les mains ; Steve marche jusqu'au meuble qui convient et le vise | baie pour un équipement de baie (switch 24 ports, routeur, pare-feu de baie, serveur 2U) : l'**emplacement U** visé s'allume (vert : libre, rouge : occupé) ; **poste de travail** pour un PC ; boîtier de bureau (petit switch, petit pare-feu) : dans une **baie**, posé sur une tablette, ou sur une moitié de **table**. Un clic l'installe ; la fiche dit « SW1 installé : Baie 1 · U5 » |
| **Brancher un câble** | Planche des câbles : un clic prend un câble (Cat 5 à fibre OM3) | on vise une **prise précise** — la fiche dit « SW1 · GigabitEthernet0/3 — libre » — et un clic : Steve enfonce le premier bout jusqu'au clic ; le câble pend de la prise jusqu'à la main ; on marche jusqu'à l'autre équipement et un clic branche le second : le lien relie exactement ces deux ports |
| **Débrancher** | **F** sur une prise câblée | Steve appuie sur le loquet et retire la fiche ; le câble reste en main, l'autre bout toujours branché : on le rebranche ailleurs, ou **F** le range |
| **Déplacer** | **F** sur un équipement ou un meuble installé | il revient dans les mains (un équipement garde ses câbles branchés : ils le suivent) ; on le pose ailleurs, ou **F** le laisse à sa place ; **Suppr** le retire du réseau (ou de la salle, pour un meuble vide) |

Chaque geste est une modification du brouillon de l'**éditeur** : **Annuler** / **Rétablir**, l'enregistrement et
l'export JSON marchent comme pour le reste. Le plan de la salle (meubles, emplacement de chaque équipement) est
rangé dans le scénario lui-même (champ `lab`, voir [format-scenario.md](format-scenario.md)).

Les scénarios et les missions s'ouvrent avec une salle déjà équipée — un poste de travail sous chaque PC, une baie
pour chaque switch, routeur, pare-feu ou serveur, à l'endroit où il est dans la topologie —, où tout se déplace à la main. **« Nouveau réseau vide »** (onglet Construire) et la
mission « Votre réseau, de zéro » partent d'une salle vide : mobilier, puis équipements, puis câbles.

Le **mode classique** n'est pas touché : il garde le schéma logique (qui est relié à qui) ; un câble branché dans
la salle y apparaît aussitôt, un équipement ajouté dans la salle y prend une place libre près de son meuble.

### Fluidité des mains

Un casque autonome a 13,9 ms par image (72 Hz), dessine chaque objet une fois par œil et calcule environ trois fois
moins vite qu'un PC. Les mains sont donc faites pour coûter peu :

- **Une main = un maillage** : main, avant-bras et bras d'un côté sont fusionnés en un seul maillage animé
  (« skinning » rigide : chaque sommet suit l'os de sa phalange, de son avant-bras…), avec un groupe par matière
  (peau, ongles, manche, revers). 8 appels de dessin pour les deux mains au lieu de 54 ; les os bougent comme avant.
  Les quatre spires du rouleau ne font qu'un maillage.
- **Rien d'alloué à chaque image** pour le câble : la corde (`rope.mjs`) et son tube se recalculent sur place (pas
  de pause du ramasse-miettes, qui se verrait dans un casque).

Mesure (`node src/assets/models/tools/hands-perf.mjs` : Chrome sans écran, 240 images par situation, budget
1 ms de calcul et 14 maillages visibles ; code de sortie 1 au-delà) :

| Situation | Calcul des mains (avant → après) | Appels de dessin de l'image | Maillages des mains visibles |
| --- | --- | --- | --- |
| Mains vides | 0,43 → 0,2 ms | 253 → 218 | 54 → 2 |
| Câble en main | 0,81 → 0,5 ms | 261 → 223 | 61 → 6 |
| Routeur en main | 0,58 → 0,3 ms | 261 → 226 | 62 → 10 |

## 3. Les équipements et leurs modèles

Chaque modèle a sa propre fiche (description, ports, débit, système). Elle s'affiche dans le catalogue de l'onglet
**Construire**, sur l'étagère du labo et dans le viseur. Sur l'étagère, chaque modèle est aussi grand que la place le
permet, sans dépasser sa taille dans la simulation : les PC y ont leur taille réelle.

Chaque **câble** a aussi sa fiche (catalogue : `CABLES` et `cableSummary` dans `src/scripts/sim/catalog.mjs`) : vitesse maximale,
portée et usage (« Cat 6 — jusqu'à 10 Gb/s (1 Gb/s au-delà de 55 m) · 100 m maximum »). On la voit en visant un
rouleau de l'étagère et sous la liste « Câble » de l'onglet Construire.

| Type | Modèles | Système et style de commandes |
| --- | --- | --- |
| PC | NX-1 (Gigabit), NX-0 (100 Mb/s) | invite de commandes (`ipconfig`, `ping`, `tracert`, `netsh`…) |
| Serveur | SV-2, SV-4X (10 Gb/s) | invite de commandes |
| Switch | CX-8G, CX-8F, CX-24G (non administrables, **sans console**) ; **CX-24M** (administrable) ; **VS-24** (administrable) | CX-24M : NetCore OS, style **IOS** ; VS-24 : Versa NOS, style **VRP** |
| Routeur | RX-2G, RX-4G | NetCore OS, style **IOS** |
| Routeur | **VR-2** | Versa NOS, style **VRP** |
| Pare-feu | **SG-3** (3 zones), **SG-8X** (8 interfaces) | Shield OS, style **IOS** (avec `nameif`, `security-level`, `show conn`) |

Les noms de modèles et de systèmes sont inventés : les commandes ressemblent à celles des vrais constructeurs pour
que ce qui est appris au labo serve ensuite, sans reproduire un produit précis. Référence complète : `console.md`.

## 4. Ce que le réseau sait faire (moteur)

- **VLAN 802.1Q** : ports d'accès et trunk (VLANs autorisés, VLAN natif), table MAC par VLAN.
- **Router-on-a-stick** : sous-interfaces `g0/0.10` avec `encapsulation dot1q 10`.
- **Sécurité de port** : nombre maximal d'adresses, apprentissage « sticky », violation `shutdown`
  (le port passe en *err-disabled* et le câble devient rouge foncé), `restrict` ou `protect`.
- **Listes d'accès (ACL)** étendues, nommées ou numérotées, en entrée ou en sortie, avec compteurs de correspondances.
- **NAT** statique et dynamique avec surcharge (PAT), table des traductions.
- **Pare-feu à états** : zones `inside` (100), `dmz` (50), `outside` (0) ; ce qui part d'une zone plus sûre peut
  revenir (session), le reste est refusé sauf ACL explicite.
- **Interfaces éteintes** (`shutdown`) : plus rien ne passe, le câble devient rouge foncé.

Chaque décision est expliquée dans le panneau « Ce qui se passe » (par exemple : « la réponse appartient à une
session déjà autorisée »).

## 5. Les missions

| Mission | Niveau | Situation de départ | Ce qui est vérifié |
| --- | --- | --- | --- |
| Prise en main | 1 | scénario Routage | `enable` et `show ip route` tapés sur R1, ping PC1 → PC2 réussi |
| Route de retour disparue | 2 | R2 a perdu sa route | la route sur R2, puis un ping réussi |
| VLAN erroné | 2 | le port de PC3 est dans le VLAN 10 | port dans le VLAN 20, ping de PC3 vers sa passerelle |
| Verrouiller la prise | 3 | pas de sécurité sur Gi0/1 | maximum 1, sticky, violation shutdown |
| Publier le site web | 3 | l'ACL côté Internet est vide | HTTP vers le serveur autorisé, ping toujours refusé |
| Votre réseau, de zéro | 4 | labo vide | 2 PC + 1 routeur, tout câblé, deux réseaux, diagnostic sans erreur, ping réussi |

Les objectifs se cochent seuls, quelle que soit la façon d'y arriver (console IOS ou VRP, éditeur, bouton
Corriger du diagnostic). Trois indices de plus en plus précis sont disponibles ; « Pourquoi ? » explique la notion
une fois la mission réussie. Les missions réussies restent cochées dans le navigateur.

## 6. Où est le code

| Partie | Fichier | Membre |
| --- | --- | --- |
| VLAN, ACL, NAT, pare-feu | `src/scripts/sim/security.mjs`, `src/scripts/sim/devices/firewall.mjs`, `router.mjs`, `network.mjs` | Khalil (S6) |
| Switch administrable | `src/scripts/sim/devices/switch.mjs` | Ayoub (S6) |
| Pare-feu en 3D, câbles coupés | `src/assets/models/tools/make-models.mjs`, `src/scripts/render/shapes.mjs`, `src/scripts/render/linkLoad.mjs` | Aziz (S6) |
| Consoles et missions (logique) | `src/scripts/sim/cli.mjs`, `src/scripts/sim/config.mjs`, `src/scripts/sim/missions.mjs` | Khalil (S7) |
| Fenêtre de console, onglet Missions, catalogue | `src/scripts/ui/terminal.mjs`, `src/scripts/ui/missions.mjs`, `src/scripts/ui/editorPanel.mjs` | Ramy (S7) |
| Salle 3D, première personne, étagères | `src/scripts/render/lab.mjs`, `src/scripts/ui/labHud.mjs` | Aziz (S7) |
| Plan de la salle (meubles, emplacements U, places), mains, gestes de construction | `src/scripts/render/labLayout.mjs`, `src/scripts/render/labHands.mjs`, `src/scripts/ui/labBuild.mjs` | amélioration du labo |
| Baies, postes de travail, décor, chemins de câbles | `src/scripts/render/labFurniture.mjs`, `src/scripts/render/cableRoute.mjs`, `src/scripts/render/mergeStatic.mjs` | Aziz (S7, amélioration du rendu) |
| Laboratoire en VR, clavier 3D | `src/scripts/xr/vrConsole.mjs`, `src/scripts/xr/controllers.mjs`, `src/scripts/xr/session.mjs` | Ayoub (S7) |

Tests : `src/scripts/tests/lab.test.mjs`, `src/scripts/tests/labLayout.test.mjs`, `src/scripts/tests/cli.test.mjs`, `src/scripts/tests/missions.test.mjs`, et les références
`src/scripts/tests/golden/vlan.txt`, `pare-feu.txt`, `securite-port.txt`.

## 7. Choix de conception

- **La console modifie le scénario, pas l'équipement vivant.** Chaque commande de configuration produit un nouveau
  scénario (validé) que la simulation recharge : la console, l'éditeur, le diagnostic et les missions travaillent
  donc tous sur la même description, et `show running-config` est toujours vrai.
- **Une session de console par équipement**, partagée entre la fenêtre et le pupitre VR : on peut commencer à taper
  à l'écran et finir dans le casque.
- **En VR, c'est la salle qui bouge.** Pour se téléporter, on déplace la salle autour de l'utilisateur au lieu de
  déplacer l'utilisateur : la même méthode marche pour les deux voies VR (WebGPU directe, pont WebGPU), et
  les panneaux restent à portée de main.
- **Le pupitre VR n'apparaît que lorsqu'une console est ouverte** : sinon il masquerait les équipements que l'on vise.
- **Une salle réaliste, mais lisible.** Chaque équipement d'infrastructure est monté dans une baie à hauteur de
  travail (0,8 m), sur une tablette au-dessus de l'onduleur ; autour de lui, obturateurs ventilés, passe-câbles à
  anneaux, panneau de brassage et ventilation, dans des couleurs qui tranchent avec les équipements (gris très clair,
  noir, bleu marine, bleu ardoise) : on distingue d'un coup d'œil la baie de ce qu'elle porte ; les câbles montent dans les chemins de
  câbles au lieu de traverser l'allée. Les équipements restent environ deux fois plus grands que nature pour que leurs
  ports et leurs voyants se lisent à un mètre.
- **Des raccourcis de commandes** sur le pupitre : taper au clavier 3D est lent, les commandes courantes du système
  de l'équipement sont proposées en un geste.

## Plan 2D

On peut dessiner son réseau vu de dessus, puis l'installer dans la salle. La fenêtre s'ouvre par le bouton **« Plan 2D »** de la barre, ou par
**la table à dessin** dans le coin d'entrée du côté de l'étagère (à gauche quand on regarde la porte).

- La **palette** montre chaque modèle avec son image (vue du modèle 3D, `src/assets/devices/`) : un clic l'ajoute ; on le glisse sur la grille (une case = 1,75 m, pour que les meubles ne se chevauchent pas).
- **Relier**, puis deux clics, branche un câble du type choisi. **Supprimer** retire l'équipement ou le câble choisi ; **Annuler** revient en arrière.
- **Lancer un ping** : installe le plan s'il a changé (en donnant les adresses qui manquent), puis montre les paquets qui avancent sur les câbles du plan ; **Pause** et **Pas à pas**.
- **Appliquer dans la salle** : rien d'autre ne change la salle avant. Le plan devient un brouillon de l'onglet Construire (historique, enregistrement, export).
  Si un équipement a été ajouté, retiré ou déplacé, les meubles sont réaménagés d'après le plan ; si seuls les câbles ont changé, ils restent en place.
  Un brouillon enregistré qui n'était pas ouvert est d'abord rangé dans « Mes réseaux enregistrés ».

En haut du plan : le fond de la salle ; en bas : l'entrée.

**La table à dessin** (aussi en VR) porte le plan et ses boutons, sans fenêtre : on vise un bouton ou le plan et on clique (gâchette, ou pincement avec le suivi
des mains). Toucher un équipement le prend, toucher une case l'y pose ; **Relier** puis deux équipements pose un câble Cat 6 ; **Appliquer** l'installe.
**+ PC, Serveur…** montre les modèles du type en images ; **▶ Lancer un ping** part de l'équipement touché (sinon le premier) et les paquets avancent sur la table.
Code : `sim/plan2d.mjs` (grille, application, testé), `render/planDrawing.mjs` (dessin), `ui/plan2d.mjs` (fenêtre), `render/planBoard.mjs` (table, testée).
