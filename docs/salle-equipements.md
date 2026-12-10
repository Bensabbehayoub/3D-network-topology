# L'aile des équipements

Derrière le mur du fond du laboratoire, un **couloir** dessert **dix salles**, une par type de matériel :

| Côté gauche (depuis le labo) | Côté droit |
| --- | --- |
| Routeurs — Cisco, Huawei, Juniper Networks, MikroTik, Nokia | **Mobilier** — baies, postes de travail, tables du labo |
| Commutateurs — Cisco, Huawei, HPE Aruba Networking, Juniper Networks, Arista | Câbles — Belden, CommScope, Panduit, Corning, Nexans |
| Pare-feu — Fortinet, Palo Alto Networks, Cisco, Check Point, Sophos | Serveurs — Dell Technologies, Hewlett Packard Enterprise, Lenovo, Cisco, Supermicro |
| Sans fil — Cisco, Huawei, HPE Aruba Networking, Ubiquiti, RUCKUS | Baies et énergie — APC by Schneider Electric, Eaton, Vertiv, Panduit, Legrand |
| Accès Internet — Huawei, ZTE, Nokia, NETGEAR, TP-Link | Postes et téléphonie — Dell Technologies, HP, Lenovo, Cisco, Yealink |

Chaque salle d'équipements a **cinq sections, une par marque, de quatre modèles chacune** (166 équipements, 20 bobines de câble).
Les marques sont écrites en toutes lettres, avec une couleur de bandeau : **aucun logo**. Les noms de modèles sont ceux de gammes
réelles (Cisco ISR 4331, Huawei S5735-S, Fortinet FortiGate 100F…) ; leurs façades sont simplifiées (nombre et type de ports, hauteur en U).

On y entre **en marchant** par le grand passage ouvert du fond du labo (3 m, sans porte), ou par le bouton « Salles des équipements » (touche
**G**). La liste « Aller à une salle… » de la barre dépose Steve juste après le seuil de la salle choisie. Chaque salle s'ouvre sur le couloir par un
passage de 3 m surmonté d'une enseigne à son nom ; un panneau en drapeau se lit en remontant le couloir ; au fond, le plan de l'aile.

L'aile est **décorative et pédagogique** : elle ne branche rien à la simulation. Le catalogue d'affichage (`render/equipment/catalog.mjs`)
est séparé de celui de la simulation (`sim/catalog.mjs`), qui reste inchangé.

## Ce qu'on y fait

- **Prendre et poser** : clic (ou **F**) prend l'équipement visé ; avec un équipement en main, la fiche indique la baie et le U visés et si
  l'équipement y tient ; clic ou F le pose (dans n'importe quelle baie de n'importe quelle salle). F en visant autre chose le remet où il était.
  Une vitrine (salles sans fil, accès Internet, postes) ne se vide pas : on en prend un exemplaire. Un geste qui produirait un plan invalide
  (U pris, trop profond, passage bloqué) est refusé : le plan passe toujours par `validatePlan`.
- **Gestes** : ceux du labo (`labHands.mjs`). Pour prendre, les mains vont chercher l'équipement là où il est (baie, sol, vitrine),
  le saisissent par les flancs et le rapportent ; pour le poser dans une baie, Steve l'aligne devant les rails, le pousse jusqu'à la
  butée et serre les vis de ses oreilles au tournevis ; au sol, il le descend à sa place ; F ailleurs le remet à sa place par le même
  geste. La salle (fusionnée) n'est reconstruite qu'une fois le geste fini (`annex.mjs`, `poseIn`, `dropHeldTo`).
- **Rapporter au labo** : en repassant dans le labo, l'objet arrive dans les mains de Steve, comme s'il venait des étagères du labo :
  - un équipement **garde son apparence** dans le labo (champ `look` de l'équipement) ; la simulation fait tourner son équivalent :
    `carry` (`brands.mjs`), sinon d'après ce qu'il fait — point d'accès ou contrôleur Wi-Fi → petit commutateur, modem ou terminal
    fibre → routeur, téléphone IP → poste (`src/scripts/render/labLook.mjs`, `labEquivalentOf`). Il s'installe là où il va
    vraiment : en baie, sur une table (boîtier de bureau, point d'accès), sur un bureau (tour, portable, téléphone) ;
  - un **accessoire passif** (panneau de brassage, onduleur, multiprise, passe-câbles, KVM) s'installe en baie comme élément du plan
    de la salle (`lab.fixtures`), hors du réseau simulé ;
  - une bobine de câble cuivre ou fibre multimode (`simCableOf`) ; un **meuble** de la salle du mobilier.
  **E** sur l'objet visé fait la même chose en un geste (Steve revient au labo avec). Seule la multiprise verticale 0U reste dans l'aile.
- **Meubles** : la salle du mobilier remplace l'ancienne étagère « Mobilier » du labo. On y prend une baie (12U ou 6U), un poste de travail ou une
  table ; de retour au labo, sa silhouette suit le regard au sol (R : tourner), un clic le pose (`labBuild.takeNewFurniture`).
- **VR** : la gâchette sur un meuble de la salle du mobilier ramène au labo avec le meuble ; les autres équipements de l'aile affichent leur fiche.

L'état de l'aile n'est pas conservé : elle revient à ses plans d'origine au rechargement de la page.

## Organisation du code

Tout vit dans `src/scripts/render/equipment/`. Les **données et le calcul** (purs, testés dans Node sans carte graphique) sont séparés
de la **géométrie** (Three.js).

| Fichier | Rôle | Pur ? |
| --- | --- | --- |
| `brands.mjs` | marques (nom, couleur) et fiches des 166 équipements de marque, rangés par salle ; bobines de câble | oui |
| `catalog.mjs` | catégories, accessoires sans marque (panneau de brassage, passe-câbles, tablette, multiprises), modules optiques ; `equipmentOfRoom`, `labModelOf`, `simCableOf` | oui |
| `layout.mjs` | disposition d'une fiche : position de chaque prise, voyant, baie de disques ; normes EIA-310 ; erreur claire si la façade déborde | oui |
| `rackPlan.mjs` | règles d'un plan de salle : allocation des U, collisions, dégagements, passage ; `validatePlan`, `takeFromPlan`, `placeInPlan` | oui |
| `rooms.mjs` | les dix salles et leurs plans (une baie par marque, vitrines, bobines, meubles), salles de droite en miroir, position le long du couloir, `locate` | oui |
| `models.mjs` | un constructeur 3D par famille (dont portable et téléphone) ; `buildEquipment(id)` | non |
| `rack.mjs` | `buildRack(plan)` : armoire, rails numérotés, équipements au bon U, plaques d'obturation, multiprises 0U, cordons | non |
| `room.mjs` | `createEquipmentRoom({ plan, furnitureModel })` : une salle (murs, sol, éclairage, baies, vitrines, bobines, meubles, enseignes, annuaire) | non |
| `corridor.mjs` | `createCorridor()` : le couloir, ses passages, enseignes et le plan de l'aile | non |
| `annex.mjs` | l'aile vivante : construction à la demande, visibilité, plans modifiables, ce que Steve tient, visée | non |

Le laboratoire ne connaît que `annex.mjs`, chargé par `import()` dynamique peu après l'entrée dans le labo ; les salles se construisent
ensuite l'une après l'autre en arrière-plan (ou immédiatement quand Steve entre dans l'une d'elles). Chaque salle se
construit **par tranches** (`equipmentRoomSteps`, `room.mjs` : le sol, les murs, le plafond, une baie, une étagère, la
fusion…) dans les moments où le navigateur n'a rien d'autre à faire (`requestIdleCallback`, 6 ms d'affilée au plus) :
l'image ne se fige plus pendant que l'aile se prépare. Une salle commencée en arrière-plan où Steve entre est terminée
tout de suite (seulement ses tranches restantes). En entrant dans une salle, ses objets se mettent à porter leur ombre
**par lots** sur huit images : la première passe d'ombre qui la contient ne prépare plus tout d'un coup (≈ 120 ms).

### Repères et intégration au laboratoire

- **Aile** : origine au milieu du passage du labo, couloir vers −z, sans rotation (`annex.setPose`). **Salle** : passage sur le mur +x ;
  les salles de droite sont le **miroir** de ce plan (`mirrorPlan` : passage sur le mur −x).
- `walkAreas` (collisions du labo) accepte le labo, le couloir, chaque salle et le seuil de chaque passage (`annex.worldRects`) ; les obstacles
  des salles construites s'y ajoutent.
- **Visibilité** (`annex.update`, à chaque image) : dans une salle, elle seule est dessinée (ni le labo, ni les autres salles) ; dans le couloir,
  les salles des passages voisins ; du labo, les deux premières. Seule la salle où se trouve Steve est dans `render.shadowRoots` : la boîte
  des ombres reste à la taille d'une salle.
- Visée (`aimAt`) dans l'aile : `{ kind: 'equipment' | 'reel' | 'labFurniture', room, … }` ; mains pleines : `rackBay` ou `annexFloor` avec `fits`.
- VR : le groupe de l'aile est ajouté au `vrRoot` ; la téléportation fonctionne sur le sol du couloir et des salles.

## Échelle et normes

L'aile est à l'échelle du laboratoire (`LAB_SCALE` = 0,5). Le U du laboratoire (`RACK_UNIT` = 0,1 m) est environ 2,25 fois le U réel ; les
dimensions EIA-310 sont **définies en millimètres** (`layout.mjs` : 1U = 44,45 mm, panneau 482,6 mm, ouverture 450,9 mm) puis converties :
un 1U « remplit exactement son U ». Une salle mesure 9,4 m × 7 m ; le couloir 3 m × 36,6 m.

## Performance

Chaque salle fusionne ses pièces fixes (`mergeStatic`, `mergeInstances`) : de 20 (mobilier) à environ 110 appels de dessin (salles à baies) ;
le couloir en compte une quarantaine. Comme une seule salle est dessinée à la fois quand Steve y est, le coût à l'écran reste celui de l'ancienne
salle unique. Les tests imposent moins de 160 appels par salle et 60 pour le couloir.

## Ajouter un équipement ou une marque

1. **Fiche** — dans `brands.mjs`, `add(salle, marque, id, modèle, { role, family, units, front, carry, fr, en })`. `front` : blocs de façade
   (`rj45(n, rangées, opts)`, `sfp(…)`, `lc(…)`, `bays(…)`, `display(…)`, `vent(…)`) ou un préréglage de `FRONT`. `carry` : le modèle de la
   simulation à rapporter au labo (`rt-4g`, `sw-24g`, `srv-1g`…).
2. **Marque** — ajouter son nom et sa couleur à `BRANDS`, puis son identifiant à la liste `brands` de la salle dans `rooms.mjs` (cinq par salle :
   le plan en a cinq emplacements).
3. **Placement** — automatique : une salle à baies installe les modèles de chaque marque dans sa baie (passe-câbles entre deux, boîtiers sur
   tablette, tours au sol) ; une salle à vitrines les pose sur l'étagère de la marque.
4. **Vérifier** — `node --test` : `validateRooms` signale un U occupé, une baie qui déborde, une profondeur qui dépasse, un dégagement insuffisant ;
   la disposition lève « la façade dépasse de … » si les blocs ne tiennent pas.

## Tests

| Fichier | Vérifie |
| --- | --- |
| `tests/rackPlan.test.mjs` | allocation des U, chevauchements, tablettes, dégagements (allées, murs, passage, salle en miroir), les dix plans |
| `tests/equipmentLayout.test.mjs` | catalogue : cinq marques × quatre modèles par salle, catégories, façades qui tiennent, bobines et câbles simulés |
| `tests/equipmentModels.test.mjs` | **maillages réels** construits dans Node : chaque équipement dans son U, objets posés, chaque salle dans ses murs avec peu d'appels de dessin, volumes de visée |
| `tests/rooms.test.mjs` | disposition de l'aile (salles sans chevauchement, passages sur le couloir), miroir, `locate`, couloir ; aile vivante : construction à la demande, visibilité et ombres, zones de marche, prendre / reposer / rapporter au labo, visée |

Ces tests vérifient la **géométrie**, pas l'apparence. Le rendu se vérifie dans un navigateur WebGPU (entrer par le passage du fond du labo).
