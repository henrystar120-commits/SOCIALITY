# SOCIALITY BETA V49 — correctif Reels, PWA et centre Bêta

Cette livraison est un **correctif cumulatif** construit sur l'archive SOCIALITY fournie dans cette conversation. Elle regroupe les changements V47, V48 et V49 qui diffèrent du projet source, sans inclure `node_modules`, `.git`, les fichiers `.env` ni les secrets. Les fichiers sont à fusionner à la racine du dépôt GitHub, en conservant exactement leurs chemins.

## 1. Installation du correctif GitHub

1. Téléchargez et extrayez le ZIP.
2. Ouvrez le dossier extrait qui contient directement `package.json`, `src/`, `scripts/` et `migrations/`.
3. Dans le dépôt GitHub, choisissez **Add file → Upload files**.
4. Téléversez les dossiers/fichiers en conservant leur arborescence, puis faites **Commit changes**.
5. Vérifiez le diff GitHub avant de déployer.

Ne remplacez pas tout le dépôt et ne téléversez pas de fichiers `.env`. Le ZIP ne contient que les nouveaux fichiers et ceux modifiés par rapport à l'archive source fournie.

## 2. Ordre des migrations Neon

Effectuez une sauvegarde de la base et vérifiez les migrations déjà exécutées avant toute opération.

- **Si le schéma média V38 n'est pas déjà présent :** exécutez d'abord la migration V38 existante du projet, qui crée notamment `public.sociality_post_media`.
- **Si V48 n'a pas déjà été appliquée :** exécutez `migrations/20261203_sociality_video_engine_v48.sql` dans Neon. Cette migration dépend de V38 ainsi que des tables `users` et `posts`.
- Exécutez ensuite `migrations/20261203_sociality_beta_center_v49.sql`.
- Si V48 a déjà été appliquée avec succès, ne la réexécutez pas ; exécutez uniquement V49.

Ne lancez pas aveuglément une migration antérieure : vérifiez d'abord l'état de la base. La migration V49 crée la table de retours Bêta et ses index.

## 3. Worker vidéo requis pour la lecture PC compatible

Le traitement vidéo est asynchrone et le worker est un processus persistant distinct de Next.js/Vercel. Il doit tourner sur un hôte Node avec FFmpeg et FFprobe accessibles dans le `PATH`.

Variables requises dans l'environnement sécurisé du worker :

- `DATABASE_URL`
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_ENDPOINT_URL_S3`

Variables facultatives :

- `AWS_REGION` (déduite du endpoint quand possible)
- `NEON_STORAGE_BUCKET` (défaut : `uploads`)
- `FFMPEG_PATH` et `FFPROBE_PATH` si les binaires ne sont pas dans le `PATH`
- `SOCIALITY_VIDEO_WORKER_ID`, `SOCIALITY_VIDEO_POLL_MS`, `SOCIALITY_VIDEO_MAX_SOURCE_BYTES`

Installez les dépendances dans l'environnement de déploiement, puis démarrez le worker :

```bash
npm ci
npm run video:worker
```

**N'ajoutez jamais les identifiants S3/Neon au dépôt GitHub.** Configurez-les dans les variables secrètes du fournisseur qui héberge le worker. Ne lancez pas le worker dans une fonction serverless courte durée.

Le worker V49 produit les sorties HLS et un MP4 progressif H.264/AAC (`compatibility/playback.mp4`) afin que les navigateurs Chromium/Firefox sur ordinateur puissent lire une version plus largement compatible. Les originaux sont préservés. Les nouveaux fichiers doivent être traités par le worker pour bénéficier de cette sortie.

Les vidéos déjà traitées par le worker V48 ne possèdent pas automatiquement ce MP4 de compatibilité : relancez leur traitement depuis le centre vidéo, ou soumettez-les à un nouveau traitement selon les contrôles disponibles. Ne supprimez jamais manuellement les originaux pour forcer la conversion.

### Limites vidéo connues

- Le pipeline actuel exécute FFmpeg et des filtres d'image ; il ne contient **pas** de modèle neuronal d'amélioration IA. L'interface ne doit donc pas être interprétée comme une super-résolution neuronale.
- Une sortie 2160p rééchantillonnée n'est pas une récupération de détails 4K natifs.
- Safari peut lire HLS nativement. Chrome, Edge et Firefox utilisent le MP4 progressif de compatibilité ; le lecteur adaptatif HLS via HLS.js n'est pas inclus dans cette version.
- Sans worker actif et sans MP4 de compatibilité généré, un navigateur peut retomber sur le média d'origine, dont le codec peut ne pas être lisible sur tous les appareils.

## 4. Reels — comportement V49

- Récupération via `/api/reels` avec pagination par curseur et déduplication côté client.
- Une vidéo en erreur ne doit pas empêcher les autres éléments du flux de continuer.
- Lecteur vidéo commun avec commandes HTML5, maintien du ratio, silence initial et gestion du plein écran natif.
- HLS natif lorsque le navigateur le prend en charge ; source MP4 progressive compatible en priorité sur les navigateurs sans HLS natif.
- Préchargement limité : vidéo visible en lecture, vidéo suivante en métadonnées, ressources libérées pour les éléments hors écran.
- Nouvelle tentative de récupération du flux sans rechargement global de l'application.

## 5. Installation PWA

L'accès **Installer SOCIALITY** est ajouté à la navigation et aux paramètres, avec le centre Bêta. Sur les navigateurs qui exposent `beforeinstallprompt`, le bouton appelle le véritable dialogue d'installation après action utilisateur. Sur iOS et sur les navigateurs qui ne donnent pas accès à ce dialogue, l'interface présente les étapes manuelles d'ajout à l'écran d'accueil.

Un navigateur n'expose pas toujours une installation automatique : la disponibilité dépend de la plateforme, de la version, du contexte HTTPS et des critères PWA. Le service worker existant conserve ses règles de cache prudentes ; les API et contenus privés ne doivent pas être mis en cache comme des ressources publiques.

## 6. Centre Bêta et droits

- Le formulaire de retour nécessite une session connectée et valide côté serveur la catégorie, l'impact et la longueur du message.
- Les soumissions sont limitées en fréquence ; aucune capture d'écran, adresse IP ou chaîne User-Agent n'est collectée automatiquement par cette API.
- L'API d'administration affiche les retours, les compteurs de statut, les contributeurs, les comptes récents et les statistiques des tâches vidéo réellement présentes.
- Admin/Super-Admin peuvent modifier le statut d'un retour ; Semi-Admin dispose d'un accès de consultation seule.
- Les changements de statut sont journalisés dans l'audit administratif V48.
- L'accès aux API est contrôlé côté serveur ; masquer une commande dans l'interface ne remplace pas ces contrôles.

## 7. Vérifications réalisées sur cette livraison

Depuis le dossier du projet :

```bash
npm run check:sociality
```

Résultat observé dans l'environnement de préparation : **tous les contrôles structurels V40 à V49 passent**, notamment les contrôles Reels, PWA, permissions, migrations, routes, worker et centre Bêta. Les fichiers JavaScript modifiés ont aussi été vérifiés avec Node, et les composants JSX modifiés ont passé une analyse syntaxique TypeScript. Une conversion locale de démonstration FFmpeg a produit un MP4 H.264/AAC lisible par FFprobe.

### Ce qui n'a pas pu être validé ici

- Le build Next.js complet n'a pas abouti dans cet environnement : les dépendances n'étaient pas installées (`next: not found`). La tentative d'installation des dépendances n'a pas pu être terminée. Le lockfile contient une dépendance `cf` qui déclare Node `^22.23.0 || ^24.22.0 || ^26.12.0` ; utilisez un runtime compatible avant `npm ci`, `npm run build` et le déploiement.
- Aucun accès à votre base Neon, vos secrets de stockage, au worker de production ou à votre session déployée n'était disponible pour tester les appels réels de bout en bout.
- Les tests de navigateur réels sur Windows/macOS/Android/iOS, Chrome/Edge/Firefox/Safari n'ont pas été exécutés depuis cet environnement.

Après le déploiement, exécutez `npm run check:sociality`, `npm run build`, publiez une vidéo de test, vérifiez l'état de son job dans le centre vidéo, puis testez les Reels sur Chrome/Edge/Firefox PC et Safari/mobile. Ne considérez pas la Bêta publique comme validée avant ces essais sur l'environnement réel.

## 8. Préservation des médias d'origine

Le worker lit les sources et écrit les médias dérivés sous `processed/`. Il ne supprime ni ne remplace l'objet original. Les opérations de nettoyage de stockage doivent rester ciblées sur les fichiers temporaires expirés et jamais sur les originaux des publications.
