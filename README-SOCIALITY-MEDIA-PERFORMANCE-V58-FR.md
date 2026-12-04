# SOCIALITY — Optimisation médias et lecture fluide V58

## Objectif

V58 réduit le poids des nouveaux médias, évite de charger des vidéos hors écran et fait produire automatiquement une version de lecture légère pour chaque nouvelle vidéo publiée.

## Changements

- Nouvelles photos : conversion côté navigateur en WebP, dimension maximale de 1 600 px, qualité 0,82. Le fichier choisi sur l'appareil n'est jamais modifié ; si le navigateur ne sait pas le convertir ou si le résultat est plus lourd, le fichier d'origine est envoyé.
- Optimisation mémoire : conversion des images une par une pour éviter de décoder plusieurs grandes photos en même temps.
- Nouvelles vidéos : création automatique d'un job STANDARD dans la même transaction PostgreSQL que la publication. Le fichier original reste intact dans Neon Object Storage.
- Vidéo de lecture STANDARD : MP4 H.264/AAC avec bord long limité à 1 280 px (720p paysage ou 720 × 1 280 portrait), débit vidéo plafonné à 2 500 kbit/s et audio AAC 96 kbit/s.
- HLS STANDARD : variantes adaptatives 360p, 480p et 720p. Le chemin standard évite les filtres coûteux de débruitage et de netteté.
- Fil principal : une seule vidéo peut se lancer automatiquement ; la source n'est attachée qu'à l'approche de l'écran et utilise `preload="none"`. Quand l'onglet redevient visible, la lecture reprend seulement si la vidéo est encore suffisamment à l'écran.
- Le fil utilise la MP4 compatible terminée. Si cette version ne se lit pas, il tente le fichier original.
- Les segments vidéo sont envoyés en flux sans être chargés entièrement en mémoire par la fonction Vercel. La MP4 progressive accepte les requêtes HTTP Range.
- Les Réels continuent d'utiliser la dernière version optimisée terminée pendant qu'une nouvelle conversion est en attente.
- Les anciennes vidéos sans traitement peuvent être envoyées dans la file par lots de dix depuis le Centre d'administration. Une vidéo déjà traitée dispose aussi de l'action « Ré-optimiser en version légère ».
- Les redirections des médias originaux ont un cache privé court, séparé par cookie de session.

## Installation

### 1. GitHub et Vercel

Téléverser les fichiers du ZIP V58 dans le dépôt SOCIALITY en conservant exactement leur arborescence, puis valider le commit. Vercel doit ensuite créer un nouveau déploiement à partir de ce commit.

### 2. Neon

**Aucune nouvelle migration SQL n'est nécessaire pour V58.** Les tables de traitement utilisées ici sont celles déjà créées par V56. Ne relance pas les migrations V56/V57 pour installer ce correctif.

### 3. Worker vidéo — étape indispensable

Le traitement FFmpeg est un processus persistant séparé des fonctions web Vercel. Déployer le site sur Vercel ne met pas automatiquement à jour ce processus.

Sur la machine ou le conteneur qui exécute déjà le worker vidéo :

1. Mettre à jour le dépôt avec les fichiers V58, notamment `scripts/sociality-video-worker.mjs` et `package.json`.
2. Vérifier que FFmpeg et FFprobe sont installés.
3. Conserver les variables d'environnement déjà configurées : `DATABASE_URL`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`. `NEON_STORAGE_BUCKET`, `AWS_REGION`, `FFMPEG_PATH` et `FFPROBE_PATH` restent facultatives si les valeurs par défaut conviennent.
4. Redémarrer le processus avec `npm run video:worker` (ou le gestionnaire de processus déjà utilisé).
5. Ouvrir le Centre d'administration SOCIALITY → Vidéo et vérifier qu'un worker est en ligne avec la version `v58`.

Ne place jamais les clés Neon ou S3 dans GitHub et ne les ajoute pas à ce ZIP.

### 4. Anciennes vidéos

Dans Centre d'administration → Vidéo :

- Cliquer sur **Optimiser 10 anciennes vidéos** pour ajouter jusqu'à dix vidéos jamais converties à la file. Répéter l'action pour les lots suivants.
- Pour une vidéo qui possède déjà un ancien traitement terminé, utiliser **Ré-optimiser en version légère** sur sa ligne.
- Attendre que le job passe à `completed`. Le fil actualise automatiquement les publications en attente et choisit alors la MP4 légère.

Les originaux ne sont pas supprimés ni remplacés. La durée de conversion dépend de la durée et de la résolution de chaque vidéo ainsi que de la puissance du worker.

## Limites à connaître

- Les nouvelles photos sont allégées à l'envoi. Les photos déjà stockées ne sont pas reconverties rétroactivement par V58 ; elles bénéficient toutefois du chargement différé et du cache privé court.
- Une vidéo ne devient réellement légère qu'après exécution du worker V58. Tant que le worker est hors ligne ou reste sur une ancienne version, le job demeure en attente et SOCIALITY conserve la lecture de secours originale.
- Le worker V58 produit un dérivé de lecture, pas une restauration IA neuronale.

## Vérifications effectuées

- `npm run check:sociality` : toutes les vérifications existantes jusqu'à V57 et les vérifications V58 passent.
- Contrôles V58 : 25/25 assertions structurelles.
- `node --check` sur les routes API et les scripts JavaScript modifiés.
- Analyse syntaxique JSX de `src/app/page.js` avec l'analyseur TypeScript intégré : réussie.
- Build Next.js de production non exécuté ici : les dépendances npm du projet ne sont pas installées dans cet environnement.
