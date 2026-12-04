# SOCIALITY V68 — Fullscreen first-run & media layout repair

## Pourquoi ce correctif

La vidéo d'inspection du 4 décembre montre deux défauts visuels précis :

1. L'introduction « WELCOME TO SOCIALITY » ne recouvre qu'une partie de la fenêtre. Le guide ALGO apparaît ensuite dans une carte limitée à environ 700 px, laissant l'interface derrière visible sur les côtés.
2. Le titre de l'introduction est presque blanc sur le fond perle, donc difficile à lire.

Le même enregistrement montre aussi un état Réels `HTTP 503 · 42P01` sur mobile et un grand cadre noir autour de la vidéo du fil. Ces deux symptômes ne doivent pas être confondus avec le défaut d'affichage de l'introduction.

## Corrections V68

- Les deux écrans de première visite (intro de marque puis guide ALGO) sont rendus dans `document.body` avec `createPortal`. Ils ne dépendent donc plus de la largeur, du `transform`, du filtre ou du conteneur de la page SOCIALITY.
- L'intro et le guide couvrent la totalité du viewport web : `inset: 0`, `100vw`, `100dvh`, sans largeur maximale ni coins arrondis de carte.
- Le panneau ALGO utilise désormais l'écran entier, avec en-tête, progression, contenu, choix, actions et respect des zones de sécurité mobile.
- Le défilement de la page arrière est bloqué tant que l'intro ou le guide est ouvert, puis restauré à la fermeture.
- Le texte « WELCOME TO SOCIALITY » et les autres éléments de l'intro ont un contraste sombre explicite sur le fond clair.
- La zone de lecture vidéo du fil adapte mieux la taille de son élément vidéo aux proportions natives portrait ou paysage, au lieu d'étirer systématiquement la vidéo dans un grand rectangle horizontal.
- Les étapes ALGO, les choix de centres d'intérêt, le style d'utilisation, la voix française du navigateur et la persistance existante restent en place.

## Fichiers du ZIP

- `src/app/page.js`
- `src/app/sociality-mobile-refinement-v66.css`
- `package.json`
- `scripts/check-sociality-first-run-fullscreen-v68.mjs`
- ce README et le manifeste de fichiers

## Installation

1. Décompresser le ZIP.
2. Dans le dépôt GitHub SOCIALITY, branche `main`, ouvrir **Add file → Upload files**.
3. Téléverser le contenu du dossier extrait à la racine du dépôt, en gardant les chemins.
4. Accepter le remplacement des trois fichiers existants et ajouter le nouveau script V68.
5. Commit, puis vérifier le déploiement Vercel.

Aucune migration SQL n'est nécessaire pour V68.

## Vérifications effectuées ici

- Analyse syntaxique TSX de `page.js` avec TypeScript : 0 erreur de syntaxe.
- Vérification ciblée V68 : 13/13.
- `node --check` du script V68 : réussi.
- Analyse JSON de `package.json` : réussie.
- Les contrôles de build V62 à V67 restent présents dans les scripts `prebuild` et `check:sociality`.

Le build Next.js/Turbopack complet et le rendu dans un vrai navigateur mobile n'ont pas été exécutés ici. Vercel doit confirmer le build après commit.

## Points visibles dans la vidéo qui restent à vérifier séparément

### Réels — HTTP 503 / PostgreSQL 42P01

V68 ne masque pas cette erreur et ne crée pas de table à l'aveugle. Le code 42P01 indique une relation manquante dans la requête en production. La route Réels V62 renvoie normalement `missingRelations` si une relation attendue manque, ou `relation`/`stage` dans le diagnostic PostgreSQL lorsqu'une autre requête échoue. Après le déploiement, récupérer le JSON de `/api/reels?limit=1` pendant une session connectée ou le log Vercel `SOCIALITY_REELS_GET_FAILED` pour identifier le nom exact. Ne pas lancer une nouvelle migration sans ce nom précis.

### Vidéo noire au début

L'enregistrement montre un clip dont l'image apparaît plus tard pendant la lecture. La capture seule ne permet pas de déterminer si les premières secondes noires appartiennent au fichier publié ou viennent du chargement/décodage. V68 corrige le cadrage du lecteur du fil, mais ne prétend pas corriger un fichier source dont les premières secondes seraient réellement noires. Il faudra comparer le fichier original et la réponse média pour trancher.
