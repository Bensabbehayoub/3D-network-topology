# La salle des équipements

Une seconde salle du laboratoire : six baies 19 pouces rangées par rôle (cœur, accès, serveurs, sécurité, bordure, calcul), un
catalogue d'une quarantaine d'équipements réseau fictifs, des chemins de câbles, trois serveurs tour, des points d'accès au
plafond, deux étagères de catalogue et une étagère de pièces de rechange. On y entre **en marchant** par le grand passage ouvert du mur du fond du laboratoire (3 m de large, sans porte ni cloison :
les deux salles se voient et se traversent) ; le bouton « Salle des équipements » de la barre et la touche **G** y déposent Steve directement. Les équipements se prennent et se posent (voir plus bas).

Cette salle est **décorative et pédagogique** : elle ne branche rien à la simulation. Le catalogue d'affichage
(`render/equipment/catalog.mjs`) est séparé de celui de la simulation (`sim/catalog.mjs`), qui reste inchangé.
Les marques (NETCORE, VERSA, LINKBOX, POWERLINE…) sont inventées : aucun nom ni logo réel.

## Organisation du code

Tout vit dans `src/scripts/render/equipment/`. Comme pour le reste du rendu, les **données et le calcul** (purs, testés
dans Node sans carte graphique) sont séparés de la **géométrie** (Three.js).

| Fichier | Rôle | Pur ? |
| --- | --- | --- |
| `catalog.mjs` | fiches des équipements : catégorie, famille, hauteur en U, profondeur, finition, blocs de façade (ports, SFP, baies de disques, écran…) | oui |
| `layout.mjs` | disposition d'une fiche : position de chaque prise, voyant, baie de disques sur la façade et l'arrière ; normes EIA-310 ; erreur claire si la façade déborde | oui |
| `rackPlan.mjs` | plan de la salle (`EQUIPMENT_ROOM_PLAN`) : baies, contenu par U, étagères, chemins de câbles ; allocation des U, collisions, dégagements, porte ; `validatePlan` | oui |
| `materials.mjs` | matériaux partagés (réutilise ceux de `deviceModels.mjs`, ajoute tôle de baie, anodisé, fibre, gaines…) et textures (rail numéroté, plaque d'obturation, écrans) | non |
| `models.mjs` | un constructeur 3D par famille ; `buildEquipment(id)` | non |
| `annex.mjs` | la salle vivante : plan modifiable, reconstruction après chaque geste, équipement tenu en main, interprétation de la visée | non |
| `rack.mjs` | `buildRack(plan)` : armoire (montants, rails EIA numérotés, toit, flancs), équipements au bon U, plaques d'obturation, multiprises 0U, cordons de brassage | non |
| `room.mjs` | `createEquipmentRoom()` : murs, sol, plafond, éclairage, baies, mobilier, porte, signalétique ; fusion des pièces fixes | non |

Le laboratoire ne connaît que `annex.mjs`, qu'il charge par `import()` dynamique en arrière-plan peu après l'entrée dans le labo : le
démarrage n'en est pas alourdi. `lab.mjs` gagne un bloc « salle des équipements » (`ensureAnnex`, `updateRooms`, `walkAreas`, `onRoom`,
`onCarry`…) ; la construction de la salle n'y figure pas.

### Intégration au laboratoire

- La salle est un **groupe distinct** posé dans la scène, dans le **même repère** que le labo (derrière son mur du fond). Steve passe
  de l'une à l'autre en marchant : `walkAreas` (collisions) accepte le labo, la salle des équipements et le seuil du passage.
  Les murs et obstacles du labo ne changent pas, sauf le mur du fond, percé du passage.
- Le passage (mur du fond côté −z, à gauche du tableau blanc) est percé dans `build()` ; il n'a ni vantail, ni huisserie, ni volume de visée (le type `annexDoor` n'existe plus côté salle) ; une enseigne « Salle des équipements » est posée au-dessus.
- La visée (`aimAt`) renvoie, dans la salle des équipements, `{ kind: 'equipment', id, where, rack, u }` ; l'interface
  affiche la fiche (nom, description, baie et U). `labBuild.mjs` ne traite pas ce type.
- Après un rechargement de scénario, la salle est replacée derrière la porte du labo (`placeAnnex`).
- Ombres : le groupe est ajouté à `render.shadowRoots` ; le gel des ombres (signature de visibilité et de matrice) s'applique tel quel.
- VR : le groupe est ajouté au `vrRoot` avec la salle du labo ; la téléportation fonctionne dans les deux salles.

## Prendre et poser

Deux étagères ouvertes du catalogue (murs du fond, comme l'étagère « Équipements » du labo) montrent **un exemplaire de chaque
équipement** (réduit pour tenir sur la planche) ; les baies, le sol et l'étagère de pièces de rechange portent les autres.

Dans la salle, **clic** (ou **F**) sur un équipement le **prend dans les mains de Steve** (`labHands.mjs`, comme un modèle de l'étagère
du labo). Sur l'étagère du catalogue on prend un **exemplaire** : l'étagère ne se vide pas ; ailleurs, l'équipement quitte sa place.
Avec un équipement en main, la fiche indique la baie et le U visés et si l'équipement y tient ; **clic** ou **F** le pose. **F** en visant
autre chose le remet où il était.

- Équipements de baie : posés au U libre le plus proche (à deux U près). Boîtiers de bureau (modems, routeur Wi-Fi) : sur une tablette de baie.
  Tours : au sol. Les points d'accès fixés au plafond et une tablette qui porte encore des boîtiers ne se prennent pas.
- Un geste qui produirait un plan invalide (U pris, équipement trop profond, passage bloqué) est refusé : le plan passe toujours par `validatePlan`.
- **L'équipement suit Steve d'une salle à l'autre** (il reste dans ses mains). Si c'est un modèle de la simulation (`ref`), il devient en passant
  la porte un équipement à installer dans le labo, exactement comme s'il venait de l'étagère « Équipements » (`labBuild.takeNew`) ;
  **E** sur un tel équipement fait de même sans passer par les mains d'abord. Les autres n'ont pas de modèle simulé : Steve les rapporte
  dans la salle pour les reposer. Un équipement tenu est remis à sa place si Steve quitte le labo pour le mode classique.
- **Emporter au labo** : un équipement avec `ref` (ou `carry` dans le catalogue : l'équipement garde son apparence, le labo installe le modèle simulé équivalent, `labModelOf`) arrive dans les mains de Steve quand il repasse dans le labo ; les panneaux, baies de brassage, onduleurs, bornes et modems n'ont pas d'équivalent simulé et restent dans la salle.
- **Aucune barrière entre les salles** : elles se touchent et partagent un seul repère (la salle des équipements est posée, tournée d'un quart
  de tour, derrière le mur du fond du labo ; `annex.setPose`). Le mur est percé d'un large passage (`DOOR_OPENING` dans `render/wallOpening.mjs` :
  3 m × 2,6 m, testé) des deux côtés ; Steve le traverse en marchant (`walkAreas` dans `lab.mjs` : labo, salle des équipements et seuil du passage).
  Une fois chargée, la salle des équipements reste dessinée en permanence (elle se charge en arrière-plan peu après l'entrée dans le labo).
- Le plan (`rackPlan.mjs` : `takeFromPlan`, `placeInPlan`) est pur et testé ; `annex.mjs` reconstruit la salle d'après le nouveau plan
  (quelques dizaines de millisecondes). L'état n'est pas conservé : la salle revient à son plan d'origine au rechargement de la page.
- Pas encore en VR : les manettes visent les équipements (fiche) mais ne les prennent pas.

## Échelle et normes

La salle est à l'échelle du laboratoire (`LAB_SCALE` = 0,5 : une unité de scène = 50 cm). Le U du laboratoire
(`RACK_UNIT` = 0,1 m) est environ 2,25 fois le U réel ; les dimensions EIA-310 sont donc **définies en millimètres**
(`layout.mjs` : 1U = 44,45 mm, panneau 482,6 mm, ouverture entre rails 450,9 mm) puis converties, si bien qu'un 1U
« remplit exactement son U » et que sa largeur correspond au rail. Les équipements sont construits en unités de scène puis
mis à l'échelle comme ceux de la simulation.

## Contenu

- **Baies 5 et 6** : bordure et accès distants (routeurs, pare-feu, modems, Wi-Fi) ; calcul et stockage (serveurs, NAS, sauvegarde, onduleur).
- **Baie 1 — cœur** : panneaux de fibre, routeurs de cœur, switchs de cœur et multicouche, distribution, boîtiers de fibre.
- **Baie 2 — accès** : switchs d'accès 24 et 48 ports, chacun avec son panneau de brassage cuivre et son passe-câbles.
- **Baie 3 — serveurs** : serveurs 1U (web, DNS, DHCP, authentification), 2U (messagerie, fichiers), stockage, NAS, appliance de sauvegarde et les deux serveurs du simulateur (base de données, applications).
- **Baie 4 — sécurité et infrastructure** : onduleur, multiprises 1U, pare-feu, appliance de sécurité, contrôleur Wi-Fi, routeurs de bordure et modulaire, tablettes portant modems DSL et câble et routeur Wi-Fi.
- Hors baie : serveur tour au sol, deux points d'accès au plafond, étagère murale (switch de bureau, modems, modules SFP/SFP+/QSFP, rouleaux de câble).
- Chaque baie : multiprises verticales 0U des deux côtés, plaques d'obturation sur chaque U libre, cordons de brassage vers les passe-câbles, numéros de U sur les rails.

Les catégories couvertes par le catalogue : routeurs (bordure, cœur, modulaire, site), switchs (L2, L3, cœur, distribution,
accès, multicouche), sans fil (routeur, point d'accès, contrôleur), pare-feu et appliance de sécurité, modems DSL et câble,
serveurs en baie et tour, stockage, NAS, sauvegarde, brassage cuivre et fibre, passe-câbles, tablettes, onduleur, PDU,
modules SFP / SFP+ / QSFP. Plusieurs fiches **réutilisent** un modèle de la simulation (`ref: 'sw-24m'`, etc.) : le modèle
existant est repris tel quel, simplement étiré à la largeur du rail.

## Performance

`createEquipmentRoom()` fusionne les pièces fixes : `mergeStatic` (un maillage par matériau, déjà utilisé par le labo) et
`mergeInstances` (ajouté pour cette salle : les ports, voyants et modules SFP, déjà instanciés par équipement, sont réunis en un seul
`InstancedMesh` par couple géométrie/matériau). Matériaux et géométries sont partagés par clé. Mesuré avec le plan livré : environ **170 appels de
dessin** (le test impose moins de 250) (le test impose moins de 250).

## Ajouter un équipement

1. **Fiche** — ajouter une entrée à `EQUIPMENT` dans `catalog.mjs` : `category`, `role`, `family`, `units` (ou `size` hors baie), `depth`,
   `brand`, `label`, `finish`, `name` et `description` (`t('fr', 'en')`), et `front` (liste de blocs : `rj45(n, rangées, opts)`, `sfp(…)`,
   `lc(…)`, `bays(…)`, `display(…)`, `vent(…)`, `consolePort`, `usb`). Pour reprendre un modèle de la simulation : `ref: '<id du modèle>'`.
2. **Forme** — si la famille existe (`appliance`, `modular`, `server`, `patch`, `fiber`, `cable`, `shelf`, `ups`, `pdu`, `desktop`, `ap`,
   `tower`), rien à écrire. Sinon, ajouter un constructeur dans `models.mjs` et sa disposition dans `layout.mjs`.
3. **Placement** — ajouter `{ id: '<id>', u: <U du bas> }` aux `items` d'une baie de `EQUIPMENT_ROOM_PLAN` (`rackPlan.mjs`). Hors baie :
   `floor`, `ceiling` ou `shelving`.
4. **Vérifier** — `node --test` : `validatePlan` signale un U occupé ou hors baie, une profondeur qui dépasse, un
   équipement inconnu, un dégagement insuffisant ; la disposition lève « la façade dépasse de … » si les blocs ne tiennent pas.

Les noms de ports d'une fiche doivent être uniques (les voyants sont indexés par nom) : `con0`, `usb0`, `g0/1`…

## Tests

| Fichier | Vérifie |
| --- | --- |
| `tests/rackPlan.test.mjs` | allocation des U, chevauchements, profondeur, tablettes, dégagements (allées, murs, porte), plan livré |
| `tests/equipmentLayout.test.mjs` | catalogue complet : façades qui tiennent, ports uniques, modules, dimensions EIA, modèles repris |
| `tests/equipmentModels.test.mjs` | **maillages réels** construits dans Node (`three-env.mjs` + `three-loader.mjs` : `three` résolu comme dans l'application, canevas simulé) : chaque équipement tient dans son U et entre les rails, pas de chevauchement, objets posés sur leur tablette, plaques d'obturation, appels de dessin, volumes de visée, `mergeInstances`, modèles existants inchangés |

Ces tests vérifient la **géométrie**, pas l'apparence : les textures sont des canevas simulés (sans pixels). Le rendu visuel se
vérifie dans un navigateur WebGPU (lancer l'application, entrer par le passage du mur du fond ou la touche G).
