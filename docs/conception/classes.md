# Diagramme de classes

Le diagramme couvre la simulation (`src/scripts/simulation.mjs`, `src/scripts/sim/`), cœur métier de l'application. Le rendu et
l'interface n'ont pas de classes : ce sont des modules de fonctions abonnés au bus.

```mermaid
classDiagram
  direction LR

  class Simulation {
    <<façade>>
    +scenario
    +network : Network
    +state +now +speed
    +on(topic, listener)
    +execute(command, arg)
    +can(command) bool
    +tick(realDtMs)
    +loadScenario(scenario)
    +runAction(step)
    +device(id) Device
    +text(key)
  }

  class Engine {
    -queue : Event[]
    +now : number
    +speed : number
    +schedule(delay, run, boundary) id
    +cancel(id)
    +play() +pause() +step() +reset()
    +setSpeed(speed)
    +tick(realDtMs)
    +advance(simDt)
    +runToEnd()
  }

  class StateMachine {
    <<State>>
    +state : ready|playing|paused|finished
    +can(command) bool
    +to(next)
    +reset()
  }

  class EventBus {
    <<Observer>>
    +on(topic, listener) off
    +once(topic, listener)
    +emit(topic, payload)
  }

  class Command {
    <<Command>>
    +canExecute() bool
    +execute(arg)
  }
  class PlayCommand
  class PauseCommand
  class StepCommand
  class SpeedCommand
  class ResetCommand
  class ToggleCommand

  class ProtocolRegistry {
    <<Strategy — registre>>
    +load(ids)
    +register(protocol)
    +get(id) Protocol
    +actionOwner(action) Protocol
    +text(key)
  }

  class Protocol {
    <<interface — Strategy>>
    +id +name +layer
    +requires : string[]
    +actions : string[]
    +texts
    +install(device, net)
    +start(net, step)
    +describe(packet) rows
    +table(device)
  }

  class Network {
    +devices : Map
    +links : Map
    +packet(fields) Packet
    +clone(packet, overrides) Packet
    +transmit(device, iface, packet, notes)
    +drop(device, packet, notes)
    +info(device, notes)
    +update(device, what)
    +runAction(step)
  }

  class Device {
    +id +type +name
    +interfaces : Interface[]
    +receive(packet, iface) result
    +tables()
  }
  class IpNode {
    +gateway
    +arpCache : Map
    +on(key, handler)
    +routes()
    +lookup(dst) hop
    +sendIp(fields, notes)
    +output(hop, makePacket, notes)
  }
  class Host
  class Router {
    +staticRoutes
    +forward(packet, inIface)
  }
  class Switch {
    +macTable : Map
    +receive(packet, port)
  }

  class Packet {
    <<donnée>>
    +id +flow +protocol +label +cast
    +eth : src, dst, type
    +ip : src, dst, ttl, proto
    +arp | icmp | udp | tcp | dns | dhcp | http
  }

  Simulation *-- Engine
  Simulation *-- EventBus
  Simulation *-- ProtocolRegistry
  Simulation o-- Network : reconstruit à chaque reset
  Simulation *-- "6" Command
  Engine *-- StateMachine
  Engine --> EventBus : publie
  StateMachine --> EventBus : publie
  Command --> Engine : pilote
  Command <|-- PlayCommand
  Command <|-- PauseCommand
  Command <|-- StepCommand
  Command <|-- SpeedCommand
  Command <|-- ResetCommand
  Command <|-- ToggleCommand
  ProtocolRegistry o-- "0..*" Protocol
  Network *-- "1..*" Device
  Network --> Engine : programme les évènements
  Network --> EventBus : publie
  Network ..> Packet : crée
  Protocol ..> Device : install()
  Device <|-- IpNode
  Device <|-- Switch
  IpNode <|-- Host
  IpNode <|-- Router
```

Protocoles livrés (chacun réalise `Protocol`) : `arp`, `icmp`, `udp`, `dns`, `dhcp`, `tcp`, `http`, `ipv6`.

## Les cinq patrons de conception du cahier des charges

| Patron | Où | Pourquoi |
| --- | --- | --- |
| **Observer** | `EventBus` (`src/scripts/sim/eventBus.mjs`) | la simulation publie ; l'interface, la 3D et la VR s'abonnent. Aucune partie n'appelle directement une autre : chacune se développe et se teste seule. Les sujets sont à grain fin : un autre scénario ouvert publie `scenario:loaded` (tout est reconstruit), une modification du réseau affiché publie `scenario:changed` avec sa différence (`src/scripts/sim/scenarioDiff.mjs`), et la scène 3D ne refait que les équipements, câbles et meubles concernés. |
| **Command** | `src/scripts/sim/commands.mjs` | lecture, pause, pas à pas, vitesse, réinitialisation sont des objets `canExecute()` / `execute()`. Les boutons HTML, le clavier et le panneau VR partagent la même logique. |
| **Strategy** | `ProtocolRegistry` + un fichier par protocole | la logique de traitement est choisie d'après l'identifiant du protocole. Ajouter un protocole = ajouter un fichier, sans toucher au moteur. |
| **Factory** | `loadDeviceTypes()` (`src/scripts/sim/network.mjs`) et `createDeviceFactory()` (`src/scripts/render/factory.mjs`) | à partir de l'objet JSON d'un équipement, créer le bon comportement (hôte, routeur, switch) et le bon modèle 3D. |
| **State** | `StateMachine` (`src/scripts/sim/state.mjs`) | prêt, lecture, pause, terminé : les transitions interdites sont refusées et l'interface sait quels boutons activer. |

## Autres patrons présents dans le code

En plus des cinq patrons du cahier des charges, le code en applique d'autres, apparus avec le rendu 3D, l'éditeur et la VR :

| Patron | Où | Pourquoi |
| --- | --- | --- |
| **Facade** | `RENDER_API` (`src/scripts/render/api.mjs`) | tout le rendu 3D (scène, caméra, équipements, câbles, laboratoire) derrière une seule liste de fonctions ; les autres modules ne passent que par elle, et un test vérifie que le vrai rendu et le faux la fournissent exactement. |
| **Mock / Null Object** | `createMockRender()` (`src/scripts/render/mockRender.mjs`), `createMockSimulation()` (`src/scripts/sim/mockEngine.mjs`) | même interface que le vrai rendu ou la vraie simulation, sans carte graphique ni moteur : l'interface se développe et se teste seule, et la page reste utilisable (avec un message) si WebGPU manque. |
| **Adapter** | `createRig()` (`src/scripts/xr/gpuBridge.mjs`) ; `asyncPipelines()` (`src/scripts/render/pipelines.mjs`) | le pont WebGPU pour émulateurs expose les manettes avec la même interface que `renderer.xr.getController(i)` (évènements `select`, `squeeze`) : `controllers.mjs`, `vrHands.mjs` et `directHands.mjs` servent aux deux voies VR. `asyncPipelines` adapte le moteur WebGPU de Three.js pour qu'il crée ses programmes de dessin avec `createRenderPipelineAsync` (sans figer l'image). |
| **Memento** | historique de l'éditeur (`src/scripts/ui/editorPanel.mjs`), opérations pures de `src/scripts/sim/builder.mjs` et `src/scripts/render/labLayout.mjs` | chaque opération rend un nouveau brouillon sans toucher à l'ancien : garder les versions précédentes suffit pour annuler et rétablir, sans code d'inversion. |
| **Flyweight** | caches `shared()` / `once()` de géométries et de matériaux (`deviceModels.mjs`, `labFurniture.mjs`, `labHands.mjs`), matériaux des ombres de contact (un par opacité, `contactShadow.mjs`) et des anneaux de sélection, `InstancedMesh` des voyants, des prises et des plaques d'obturation | des milliers de pièces partagent les mêmes géométries et matériaux : moins de mémoire et d'appels de dessin (indispensable pour 72 images par seconde en VR). |
| **Composite** | graphe de scène Three.js : salle → meubles → équipements → prises ; main → os → phalanges (`labHands.mjs`) | un groupe se manipule comme un seul objet : on le déplace, le cache, le vise ou le pose d'un geste, quel que soit son contenu. |

## Choix de conception

- **`Network` ne connaît aucun protocole.** Il transporte des trames d'un bout à l'autre d'un câble. Les protocoles
  se branchent sur les équipements (`device.on('ip:ICMP', fn)`), ce qui évite toute dépendance du moteur vers eux.
- **`IpNode` factorise** ce que l'hôte et le routeur ont en commun (table de routage, émission IP, cache ARP) ;
  le routeur n'ajoute que le relais (`forward`) et les routes statiques.
- **Le réseau est reconstruit à chaque réinitialisation** : tables et caches repartent vides, sans code de nettoyage à maintenir.
- **`Packet` est une simple donnée**, validée à la création (`createPacket`). Un paquet relayé est une copie (`clone`)
  qui garde le même `flow` : on peut suivre un message de saut en saut.
