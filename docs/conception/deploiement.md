# Diagramme de déploiement

```mermaid
flowchart LR
  subgraph dev["Postes des développeurs"]
    git["Dépôt Git local<br/>branche feature/…"]
  end

  subgraph gh["GitHub"]
    repo["Dépôt<br/>branche main protégée"]
    ci["GitHub Actions<br/>1. npm test<br/>2. npm run build"]
    pages["GitHub Pages<br/>fichiers statiques — HTTPS"]
    repo -- "push / pull request" --> ci
    ci -- "si main et tests OK" --> pages
  end

  vercel["Vercel — production<br/>npm run build → dist/<br/>fichiers statiques — HTTPS"]
  repo -- "fusion dans main<br/>(aperçu pour chaque PR)" --> vercel

  subgraph client["Appareil de l'utilisateur (PC ou smartphone)"]
    subgraph nav["Navigateur (Chrome)"]
      html["Interface HTML<br/>src/index.html, src/styles/styles.css, src/scripts/ui/"]
      three["Three.js — WebGPU<br/>(100 % WebGPU)<br/>src/scripts/render/"]
      sim["Simulation<br/>src/scripts/simulation.mjs, src/scripts/sim/"]
      xr["WebXR Device API<br/>src/scripts/xr/"]
      sw["Service Worker<br/>src/sw.mjs + Cache Storage"]
      html <--> sim
      sim --> three
      three <--> xr
    end
    casque["Casque XR<br/>ou Immersive Web Emulator"]
    xr <--> casque
  end

  git -- "git push" --> repo
  vercel -- "HTTPS — première visite" --> sw
  pages -. "copie — HTTPS" .-> sw
  sw -- "sert les fichiers,<br/>même hors ligne" --> html
```

## Nœuds

| Nœud | Rôle | Technologie |
| --- | --- | --- |
| Poste du développeur | écrire, tester (`npm test`), essayer (`npm start`) | Git, Node.js ≥ 26 |
| GitHub — dépôt | source de vérité ; `main` est protégée et toujours exécutable | Git, CODEOWNERS |
| GitHub Actions | tests à chaque push ; déploiement automatique de `main` | `.github/workflows/ci.yml` |
| Vercel | hébergement de production en HTTPS, sous `https://3d-network-topology-phi.vercel.app/` ; aperçu de chaque pull request | `vercel.json`, `npm run build` |
| GitHub Pages | copie publique en HTTPS, sous `https://<compte>.github.io/<depot>/` | aucun serveur applicatif |
| Navigateur | exécute toute l'application | modules ES, WebGPU (obligatoire), WebXR, Service Worker |
| Casque ou émulateur | affichage immersif | WebXR `immersive-vr` |

## Contraintes prises en compte

- **Aucun backend** : le site est un ensemble de fichiers statiques. Les scénarios sont des fichiers JSON chargés par `fetch`.
- **HTTPS obligatoire** pour le Service Worker et WebXR : fourni par Vercel et GitHub Pages (`localhost` suffit en développement).
- **Sous-chemin du dépôt** : tous les chemins de l'application sont relatifs (`scenarios/…`, `sw.mjs`, `./` dans le manifest),
  elle fonctionne donc aussi bien sous `/<depot>/` (GitHub Pages) qu'à la racine (Vercel).
- **Aucune ressource externe** : Three.js est copié dans `src/scripts/three/`, les polices sont celles du système.
  Après la première visite, tout vient du cache.
