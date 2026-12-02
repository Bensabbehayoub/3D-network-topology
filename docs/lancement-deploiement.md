# Lancement en local et déploiement

## 1. Lancer l'application sur son poste

Prérequis : [Git](https://git-scm.com) et [Node.js](https://nodejs.org) 26 ou plus récent. Il n'y a **aucune dépendance à installer** (pas de `npm install`).

```bash
git clone https://github.com/<compte>/<depot>.git
cd <depot>
npm start
```

Puis ouvrir **http://localhost:8080** dans Chrome. `Ctrl+C` arrête le serveur. Autre port : `PORT=3000 npm start`
(PowerShell : `$env:PORT=3000; npm start`).

`npm start` fait deux choses : il génère `src/precache-manifest.mjs` (la liste des fichiers à mettre en cache), puis lance
`src/assets/models/tools/serve.mjs`, un petit serveur de fichiers statiques qui sert le dossier `src/`, racine du site.

> **Pourquoi un serveur ?** Ouvrir `src/index.html` par un double-clic (`file://…`) ne fonctionne pas : le navigateur
> refuse de charger les modules JavaScript et les scénarios JSON depuis le disque. `localhost` est en revanche un
> « contexte sécurisé » : le Service Worker et WebXR y fonctionnent sans HTTPS.

### Commandes utiles

| Commande | Effet |
| --- | --- |
| `npm start` | serveur local sur le port 8080 |
| `npm test` | tous les tests automatiques (`node --test`) |
| `node --test src/scripts/tests/tcp.test.mjs` | un seul fichier de tests |
| `npm run build` | construit dans `dist/` le site prêt à publier (utilisé par Vercel, la CI et les releases) |
| `npm run precache` | régénère `src/precache-manifest.mjs` |
| `npm run models` | régénère les modèles GLB de `src/assets/models/` |
| `npm run icons` | régénère les icônes PNG de `src/assets/icons/` |

### En développement, attention au cache

Sur `localhost`, le Service Worker interroge toujours le réseau en premier : un rechargement suffit pour voir une
modification. En cas de doute : outils de développement de Chrome → **Application → Service workers → Unregister**,
puis **Storage → Clear site data**.

### Tester la VR sur PC

1. Installer l'extension Chrome **Immersive Web Emulator** (Meta).
2. Recharger la page : le bouton « Entrer en VR » devient actif.
3. Outils de développement → onglet **WebXR** : déplacer le casque et les manettes, appuyer sur la gâchette.

## 2. Déploiement sur GitHub Pages

Le déploiement est **automatique** : chaque fusion dans `main` lance `.github/workflows/ci.yml`.

```mermaid
flowchart LR
  A["push sur main"] --> B["Tests<br/>npm test"]
  B -- "réussite" --> C["npm run build<br/>liste de cache, puis dist/"]
  C --> E["GitHub Pages<br/>HTTPS"]
  B -- "échec" --> X["Pas de déploiement"]
```

Sur une pull request, seuls les tests sont lancés.

### Réglages à faire une seule fois dans le dépôt GitHub

1. Le dépôt doit être **public** : avec un compte gratuit, GitHub Pages et la protection de branche ne sont offerts qu'aux dépôts publics.
   Puis **Settings → Pages → Build and deployment → Source : « GitHub Actions »**.
2. **Settings → Branches → Add branch ruleset** (ou *Add rule*) pour `main` :
   - *Require a pull request before merging*, avec 1 approbation (option : *Require review from Code Owners*) ;
   - *Require status checks to pass* → choisir le contrôle **Tests** ;
   - interdire les *force pushes*.
3. Dans `.github/CODEOWNERS`, les quatre propriétaires sont désignés par leur identifiant GitHub ; chacun doit avoir
   l'accès en écriture au dépôt pour que GitHub lui demande la relecture.

Après le premier déploiement, l'adresse du site s'affiche dans **Settings → Pages** et dans l'onglet **Actions** :
`https://<compte>.github.io/<depot>/`. La reporter dans le `README.md`.

### Ce qui est publié

Le dossier `dist/` construit par `npm run build` (`src/assets/models/tools/build-site.mjs`) : le contenu de `src/`,
racine du site, avec `precache-manifest.mjs`, sans `src/scripts/tests/` ni `src/assets/models/tools/` dont le
navigateur n'a pas besoin. La documentation reste dans le dépôt. Vercel, GitHub Pages et l'archive des releases
publient ce même dossier.

### Vérifier un déploiement

1. Onglet **Actions** : le dernier « CI » est vert.
2. Ouvrir l'URL HTTPS ; dans la console, aucune erreur.
3. Outils de développement → **Application → Service workers** : `sw.mjs` est « activated and is running ».
4. **Application → Cache storage** : un cache `3dnt-<version>` contient tous les fichiers.
5. **Network → Offline**, recharger : l'application s'affiche, la pastille « Hors ligne » apparaît.

### Vérification HTTPS automatique

Après chaque déploiement, et **chaque lundi** (planification de `ci.yml`), le travail « Vérification HTTPS / TLS »
lance `node src/assets/models/tools/verify-https.mjs https://<compte>.github.io/<dépôt>/`. Il contrôle :

| Contrôle | Bloquant si… |
| --- | --- |
| réponse HTTPS (code 200) | le site ne répond pas (8 essais espacés de 15 s, le temps que Pages publie) |
| certificat vérifié (chaîne de confiance, nom d'hôte) | non vérifié |
| validité du certificat | expiré (avertissement s'il expire dans moins de 14 jours) |
| version de TLS, suite de chiffrement, échange de clés | version antérieure à TLS 1.2 |
| TLS 1.2 accepté, TLS 1.0/1.1 refusés | TLS 1.0 ou 1.1 encore acceptés |
| redirection HTTP → HTTPS, en-tête HSTS | (avertissements seulement) |

Le résultat s'affiche en tableau dans la page de l'exécution GitHub Actions. On peut lancer la même commande sur son
poste. Les jugements sont testés sans réseau (`src/scripts/tests/verify-https.test.mjs`).

### Mise à jour chez les utilisateurs

La `version` de `precache-manifest.mjs` est une empreinte du contenu des fichiers. Dès qu'un fichier change, le
Service Worker déployé est différent : le navigateur l'installe en arrière-plan, crée un nouveau cache et supprime
l'ancien. La nouvelle version s'affiche **au rechargement suivant**.

## 3. Mise en production sur Vercel

GitHub Pages reste en place ; **Vercel est l'hébergement de production**. Il reconstruit et publie le site à chaque
fusion dans `main`, et crée un **aperçu** (adresse provisoire) pour chaque pull request.

```mermaid
flowchart LR
  A["fusion dans main"] --> B["Vercel<br/>npm run build"]
  B --> C["dist/ publié<br/>production HTTPS"]
  P["pull request"] --> D["Vercel<br/>npm run build"]
  D --> E["aperçu<br/>adresse provisoire"]
```

La configuration est dans le dépôt : `vercel.json` (commande de build `npm run build`, dossier publié `dist/`, en-têtes
de sécurité). La version de Node vient du champ `engines` de `package.json` (Node 26).

### Réglages à faire une seule fois sur Vercel

Le compte GitHub qui possède le dépôt (ou un administrateur) doit autoriser l'application Vercel sur ce dépôt.

1. Sur [vercel.com](https://vercel.com), se connecter avec GitHub.
2. **Add New… → Project**, puis **Import** du dépôt `3D-network-topology` (accepter l'installation de l'application
   GitHub de Vercel sur ce dépôt si elle est demandée).
3. Laisser les réglages proposés : *Framework Preset* « Other », *Root Directory* `./`. Le build et le dossier publié
   sont lus dans `vercel.json`. Cliquer **Deploy**.
4. Une fois le premier déploiement terminé, l'adresse de production s'affiche dans
   le tableau de bord. La reporter dans le `README.md`.

**Settings → Git → Production Branch** doit être `main` (valeur par défaut).

### Vérifier le déploiement Vercel

Adresse de production : **https://3d-network-topology-phi.vercel.app/**

Mêmes contrôles que pour GitHub Pages (section 2). La vérification HTTPS automatique de la CI (après chaque
déploiement et chaque lundi) contrôle les deux adresses ; à la main :
`node src/assets/models/tools/verify-https.mjs https://3d-network-topology-phi.vercel.app/`.

## 4. Publier une version

```bash
git checkout main && git pull
npm test
git tag -a v1.0 -m "Version 1.0"
git push origin v1.0
```

L'étiquette déclenche `.github/workflows/release.yml` : tests, puis création de la *release* GitHub avec une archive
`3d-network-topology-v1.0.zip` du site. Cette archive sert aussi de **plan B pour la soutenance** : la décompresser,
puis `npx serve` ou `python -m http.server 8080` dans le dossier, et ouvrir `http://localhost:8080`.

## 5. Dépannage

| Symptôme | Cause probable | Solution |
| --- | --- | --- |
| Page blanche, erreur CORS dans la console | fichier ouvert en `file://` | passer par `npm start` |
| `EADDRINUSE` au lancement | le port 8080 est occupé | `PORT=3000 npm start` |
| Une modification n'apparaît pas | ancien Service Worker | *Unregister* + *Clear site data* (voir plus haut) |
| 404 sur GitHub Pages | source Pages mal réglée, ou premier déploiement en cours | vérifier Settings → Pages et l'onglet Actions |
| Bouton VR grisé | pas de casque ni d'émulateur, ou page servie en HTTP hors localhost | installer l'émulateur ; utiliser l'URL HTTPS |
| Le déploiement ne part pas | tests en échec | lire le journal du job « Tests » |
