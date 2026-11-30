SOCIALITY — RÉPARATION DU STOCKAGE DES MÉDIAS (V35 CONSOLIDÉE)
================================================================

BUT
---
Ce patch remplace les nouvelles écritures binaires dans PostgreSQL par un stockage objet Cloudflare R2 privé. Neon conserve les identifiants, propriétaires, types MIME, tailles, ETags, clés R2 et relations entre contenus. Les anciennes lignes BYTEA restent lisibles pendant la transition.

AUDIT DES FICHIERS DISPONIBLES
------------------------------
1. Les routes Avatar/Bannière, fonds personnels et Stories écrivaient le contenu binaire dans des colonnes BYTEA de Neon.
2. Le module Publications n'avait pas de table media relationnelle ni de route de lecture des médias. Le compositeur frontend refusait explicitement de publier lorsqu'un média était sélectionné.
3. Le diagnostic V35 contrôlait les tables SQL mais ne vérifiait pas l'existence ni la capacité d'écriture/lecture du stockage objet.
4. Le registre `sociality_schema_migrations` indiquant V35 ne suffisait donc pas à prouver que la chaîne complète Neon + stockage objet était opérationnelle.
5. L'archive fournie dans cette conversation contenait le prompt de réparation et sa notice, pas le dépôt source complet. Le patch a donc été construit à partir des fichiers V35 et des extraits d'architecture SOCIALITY déjà disponibles ici. Il doit être fusionné dans le dépôt réel et compilé dans son environnement de déploiement avant publication.

ARCHITECTURE APRÈS PATCH
------------------------
- Cloudflare R2 (bucket privé `sociality-media`) : octets des avatars, bannières, fonds, médias de publications, photos/vidéos Stories et audio Stories.
- Neon : tables de métadonnées et relations, propriétaire, type, taille, ETag, clé R2, position des médias et permissions.
- Ancien BYTEA : conservé comme `legacy_bytea` et toujours lisible tant que la migration de transfert n'a pas été lancée.
- Nouveaux uploads : écriture R2 vérifiée, puis écriture des métadonnées Neon. Si Neon refuse l'opération, le nouvel objet R2 est supprimé autant que possible et aucune publication n'est annoncée comme réussie.
- Lecture : API serveur qui vérifie la session et les règles de visibilité avant de servir les objets privés. Le bucket ne doit pas être rendu public.

FICHIERS PRINCIPAUX
-------------------
- `migrations/20261129_sociality_storage_integrity_v35.sql` : même migration consolidée V35, enrichie de façon additive. Il n'y a pas de deuxième migration V35 concurrente.
- `src/lib/server/sociality-media.js` : interface centrale vers R2, lecture de l'ancien BYTEA, suppression et test de santé.
- `src/app/api/profile/media/**` : upload, remplacement, lecture et suppression des médias de profil.
- `src/app/api/preferences/media/**` : stockage privé des fonds personnels.
- `src/app/api/posts/**` : création, lecture, mise à jour, suppression et récupération des médias des publications.
- `src/app/api/stories/**` : stockage et lecture R2 des médias et pistes audio Stories, suppression des objets au retrait d'une Story.
- `src/app/api/admin/media/migrate-legacy/route.js` : transfert administrateur des anciens BYTEA vers R2, par lots vérifiés.
- `src/app/api/health/social-features/route.js` : diagnostic Neon + schéma + registre V35 + test réel R2 PUT/GET/DELETE.
- `cloudflare.config.ts` : binding `SOCIALITY_MEDIA` lié au bucket R2 `sociality-media`.
- `scripts/check-sociality-media-v35.mjs` : vérifications statiques et syntaxe des routes.

INSTALLATION
------------
1. Cloudflare R2
   - Créer un bucket privé nommé exactement `sociality-media` dans le compte Cloudflare ciblé.
   - Ne pas activer l'accès public du bucket.
   - Le fichier `cloudflare.config.ts` ajoute `SOCIALITY_MEDIA: bindings.r2({ name: "sociality-media" })` au Worker `sociality`.
   - Vérifier que le Worker déployé possède le binding `SOCIALITY_MEDIA`. Le binding doit être présent dans l'environnement de production, pas seulement dans la configuration locale.

2. GitHub
   - Créer une branche ou une sauvegarde du dépôt avant fusion.
   - Extraire le ZIP et téléverser tous les chemins en conservant l'arborescence.
   - Choisir `Add file → Upload files → Commit changes`.
   - Ne supprimer aucun fichier du dépôt. Ce ZIP est un patch incrémental : il ne remplace pas les migrations antérieures qui ne sont pas modifiées.

3. Neon — migration V35 définitive
   - Ouvrir le projet, la branche et la base réellement utilisés par le Worker de production.
   - Exécuter le contenu exact de `migrations/20261129_sociality_storage_integrity_v35.sql`.
   - Si une ancienne V35 avait déjà été exécutée, réexécuter cette version enrichie : elle ajoute les colonnes/table manquantes et met à jour la description du registre V35. Elle est conçue pour être relancée.
   - Vérifier la fin `COMMIT` sans erreur. La migration ne supprime aucune table, colonne ni ligne. Elle remplace uniquement les anciennes contraintes de taille Story trop restrictives et rend les colonnes BYTEA nullables pour les nouvelles lignes R2.

4. Déploiement et diagnostic
   - Déployer l'application avec le pipeline existant qui exécute le Worker Cloudflare configuré dans `cloudflare.config.ts`.
   - Ouvrir `/api/health/social-features` en étant connecté avec un compte Admin ou Semi-Admin.
   - Le diagnostic réalise un vrai test R2 : petit objet temporaire, lecture, comparaison des octets, suppression. Il renvoie séparément l'état de Neon, du schéma, de V35 et de R2.

5. Transfert des anciens médias BYTEA
   - Le patch ne supprime pas immédiatement les octets historiques de Neon. Une route réservée à Admin/Semi-Admin transfère les données vers R2, vérifie que l'objet est relisible et identique octet par octet, puis vide la colonne BYTEA correspondante dans la même transaction Neon. En cas d'échec de la validation, la transaction est annulée et les anciennes données BYTEA restent en place.
   - Depuis une session Admin/Semi-Admin, exécuter dans la console développeur du navigateur :

     fetch('/api/admin/media/migrate-legacy', {
       method: 'POST',
       credentials: 'same-origin',
       headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({ limit: 10 })
     }).then(r => r.json()).then(console.log)

   - Répéter tant que `complete` n'est pas `true`. Chaque lot est limité à 10 par défaut, 25 maximum. En cas d'erreur de vérification, la transaction Neon est annulée et les objets R2 du lot sont supprimés autant que possible ; les données BYTEA restent la source de secours.
   - Cette opération ne touche pas les médias des publications déjà inexistants dans le schéma antérieur. Les nouveaux médias de publications sont créés directement dans R2.

CONFIGURATION ET SECRETS
------------------------
- `HYPERDRIVE` : binding déjà utilisé par la connexion PostgreSQL Neon dans le helper SOCIALITY existant. Le patch ne remplace pas sa configuration.
- `SOCIALITY_MEDIA` : nouveau binding R2, défini dans `cloudflare.config.ts`.
- Aucune clé R2 S3, aucun jeton Cloudflare et aucun mot de passe Neon ne doivent être ajoutés au dépôt ou au ZIP.
- Les API importent `cloudflare:workers` via le helper R2. Elles doivent être exécutées sur le Worker Cloudflare portant ce binding. Si le domaine `sociality-drab.vercel.app` exécute actuellement ses API sur Vercel plutôt que via ce Worker, le binding R2 ne sera pas disponible sur Vercel : il faudra router les requêtes `/api/*` vers le Worker existant ou déployer le backend avec le runtime Cloudflare prévu. Le patch ne prétend pas que le seul déploiement Vercel crée ce binding.

LIMITES DE TÉLÉVERSEMENT
-----------------------
- Avatar : 4,7 Mo maximum.
- Bannière : 5 Mo maximum.
- Fond personnel : 3 Mo maximum.
- Story photo/vidéo : 50 Mo maximum.
- Audio Story : 15 Mo maximum.
- Publication : 6 médias maximum, 20 Mo par image, 50 Mo par vidéo, 80 Mo au total.
- Formats vérifiés par signature binaire : JPEG, PNG et WebP pour profils/fonds ; JPEG, PNG, WebP, MP4 et WebM pour publications ; JPEG, PNG, WebP, MP4, QuickTime et WebM pour Stories. Les formats audio pris en charge sont contrôlés par leur signature lorsque le module le permet. Le MIME déclaré par le navigateur n'est pas considéré comme une preuve suffisante.

CONTRÔLES EFFECTUÉS ICI
-----------------------
- `node scripts/check-sociality-media-v35.mjs` : 18 contrôles d'intégration statiques et 16 vérifications de syntaxe JavaScript réussis.
- Analyse JSX/TSX de `src/app/page.js` par le parseur TypeScript : aucune erreur de parsing.
- Vérification syntaxique individuelle des routes API et modules : réussie.
- ZIP : seuls les fichiers du patch sont inclus ; aucun `.git`, `node_modules` ou secret.
- Aucun test de compilation complète n'a été possible : l'archive jointe ne contenait pas le dépôt source ni ses dépendances.

NON TESTÉ DEPUIS CET ENVIRONNEMENT
----------------------------------
- Connexion à ton compte Neon réel, exécution de la migration en production et lecture de la table de migrations.
- Présence effective du bucket R2 dans ton compte Cloudflare et permissions du binding du Worker de production.
- Upload réel via navigateur, persistance entre appareils, vérification des permissions avec deux comptes distincts et lecture après reconnexion.
- Build de production du dépôt complet : les sources complètes et `node_modules` du dépôt cible n'étaient pas inclus dans l'archive jointe. Les tests disponibles ici sont statiques/syntaxiques, pas un test d'intégration Neon/R2.

Ne considère pas le stockage comme « opérationnel » tant que `/api/health/social-features` n'indique pas `ok: true` et que les imports réels de profil, publication et Story n'ont pas été testés avec deux comptes.

DURÉE DE VIE DES STORIES
------------------------
Les Stories ne sont plus listées dans le flux actif après 24 heures. L'archive serveur conserve leur accès au propriétaire pendant 30 jours. Ce patch ne configure pas de Cron de purge R2 après ces 30 jours : les objets expirés restent physiquement stockés jusqu'à leur suppression explicite ou à l'ajout d'une tâche de nettoyage.
