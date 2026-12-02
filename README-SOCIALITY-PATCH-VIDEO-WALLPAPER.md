# SOCIALITY — correctif vidéo, arrière-plan et espaces

Ce correctif s'applique au dépôt SOCIALITY fourni dans `SOCIALITY-main.zip`. Il modifie les fichiers existants et ajoute deux éléments nécessaires au téléversement vidéo direct.

## Contenu

- Suppression du grand watermark-couronne décoratif. Les logos, marques et badges ne sont pas supprimés.
- City Night devient le fond par défaut. La galerie propose City, Blue Depth, Golden Hour, Minimal et un motif personnalisé, en plus des photos personnelles. Les anciens réglages `crown` sont interprétés comme City Night afin de préserver les préférences et d'éviter de réafficher l'ancien fond.
- Un seul calque d'arrière-plan fixé à la fenêtre du navigateur est utilisé hors de Réels. Les images/vidéos personnelles et leurs réglages restent attachés à ce calque global ou à la section choisie, pas aux panneaux qui glissent horizontalement.
- Mes favoris et Découvrir utilisent chacun leur écran autonome déjà présent dans le projet. Les favoris gardent le modèle de données existant ; la page permet de retrouver une publication, de l'ouvrir et de retirer le favori. Découvrir conserve ses données publiques chargées depuis l'API existante.
- Le bouton du logo ouvre un centre SOCIALITY plein écran, avec les accès de navigation, de création, de personnalisation, de compte et Premium.
- Le Studio vidéo transmet directement le fichier à Neon Object Storage, puis l'API vérifie sa taille et sa signature, écrit les références dans PostgreSQL et relit la publication avant de répondre positivement.
- Les fichiers vidéo publiés sont servis au moyen d'une URL Neon temporaire signée après vérification des droits par l'API SOCIALITY.

## Étape obligatoire : configurer CORS du bucket Neon

Le navigateur envoie le fichier directement au bucket `uploads`. Il faut donc autoriser l'origine du site dans CORS. Depuis le dossier du projet, avec le `.env.local` local déjà utilisé pour Neon :

```powershell
node --env-file=.env.local .\scripts\configure-neon-storage-cors.mjs
```

Le script utilise `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` et `NEON_STORAGE_BUCKET` (facultatif, valeur par défaut `uploads`). Il n'affiche pas les secrets.

Par défaut, il autorise :

- `https://sociality-drab.vercel.app`
- `http://localhost:3000`
- `http://127.0.0.1:3000`

Si SOCIALITY est aussi publié sur d'autres domaines, définis `SOCIALITY_UPLOAD_ORIGINS` comme une liste d'origines séparées par des virgules avant d'exécuter le script. Exemple :

```powershell
$env:SOCIALITY_UPLOAD_ORIGINS = "https://sociality-drab.vercel.app,https://mon-autre-domaine.example,http://localhost:3000"
node --env-file=.env.local .\scripts\configure-neon-storage-cors.mjs
Remove-Item Env:\SOCIALITY_UPLOAD_ORIGINS
```

**Attention :** `PutBucketCors` remplace la configuration CORS du bucket. Ajoute donc toutes les origines qui doivent continuer à utiliser ce bucket avant de lancer le script. Le script configure uniquement les méthodes `PUT`, `GET`, `HEAD` et les en-têtes nécessaires au transfert direct.

## Variables Vercel à vérifier

Dans les variables serveur du projet Vercel, vérifier que ces variables existent pour l'environnement Production :

- `DATABASE_URL`
- `AWS_ENDPOINT_URL_S3`
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_REGION` (si nécessaire pour ton endpoint)
- `NEON_STORAGE_BUCKET` (facultatif si le nom du bucket est `uploads`)

Les clés `AWS_*` doivent rester des variables serveur privées : ne jamais les préfixer par `NEXT_PUBLIC_` et ne jamais les ajouter au dépôt GitHub. Le `.env.local` n'est pas inclus dans ce correctif.

## Publication vidéo : limites et fonctionnement

- Formats acceptés par le nouveau flux du Studio : MP4 et WebM.
- Taille maximale du fichier exporté : 50 Mio.
- Le navigateur téléverse vers une URL signée de courte durée émise par le serveur.
- Après transfert, l'API contrôle l'objet Neon et sa signature, puis enregistre la publication dans `sociality_posts` et `sociality_post_media` dans une transaction PostgreSQL.
- Le serveur ne répond `ok: true` qu'après relecture de la publication. Une erreur ne produit pas de faux message de réussite.
- Le nouveau flux évite de faire transiter les octets vidéo dans le corps d'une requête Vercel Function.

## Déploiement GitHub

1. Extraire ce correctif.
2. Dans le dépôt GitHub SOCIALITY, utiliser **Add file → Upload files**.
3. Téléverser les fichiers en conservant leur chemin relatif depuis la racine du dépôt.
4. Commit, puis vérifier que Vercel déploie le commit.
5. Après le déploiement, se connecter à SOCIALITY, ouvrir Studio vidéo, exporter un court montage WebM et le publier. Vérifier sa présence dans le fil et sa lecture après actualisation.

## Contrôles effectués sur ce correctif

- Vérification de syntaxe Node pour les routes serveur et le script CORS.
- Analyse syntaxique JSX de `src/app/page.js` et `src/app/video-studio-pro.jsx`.
- Test local des formats d'URL présignée PUT/GET, de la signature HMAC du ticket et des signatures de fichiers MP4/WebM avec variables de test non réelles.
- Le test de cohérence confirme que la page Favoris et la page Découvrir sont bien des destinations distinctes et restent raccordées à leur navigation.
- `scripts/check-sociality-integrity.mjs` : OK.

Le build Next.js complet et le test de publication réel sur le compte Neon/Vercel de production n'ont pas été exécutés depuis cet environnement. Ils nécessitent les dépendances installées et l'environnement privé de déploiement. Il faut donc effectuer le test final après déploiement ; ce correctif ne prétend pas qu'une vidéo a déjà été publiée en production.
