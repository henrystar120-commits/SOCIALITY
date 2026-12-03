# SOCIALITY — UNIFIED BETA V50

Patch cumulatif destiné au dépôt SOCIALITY existant. Il reprend les développements V47 (Reels), V48 (Video Engine), V49 (Centre BETA) et ajoute les corrections d'unification V50.

## 1. Contenu de cette livraison

### Reels et moteur vidéo — code V47/V48/V49 conservé

- Route de flux Réels `/api/reels` avec récupération serveur, visibilité et pagination par curseur.
- Lecteur partagé qui privilégie le HLS natif lorsqu'il est pris en charge et utilise le MP4 H.264/AAC dérivé pour les navigateurs qui ne lisent pas HLS nativement.
- Chargement limité : vidéo active en priorité, suivante en métadonnées, autres vidéos sans préchargement.
- Repli entre source compatible et source originale, état d'erreur individuel et nouvelle tentative.
- Bouton Retour visible dans l'expérience Réels.
- Queue vidéo persistante, routes de suivi et de contrôle, variantes HLS/MP4 et worker FFmpeg/FFprobe.
- Les originaux ne sont ni écrasés ni supprimés par le worker.

### Centre BETA et administration vidéo — code V49/V48 conservé

- Retours BETA avec catégories, priorité et statut.
- Routes de consultation et de gestion protégées par les permissions serveur.
- Centre de contrôle vidéo, file de jobs, commandes de relance/annulation autorisées, diagnostics et journal d'audit.
- L'API `/api/health` renvoie désormais des indicateurs de disponibilité de schéma et indique si un heartbeat de worker a été observé au cours des deux dernières minutes. Ces indicateurs ne remplacent pas un test réel de lecture ou de transcodage.

### Unification de l'expérience — ajouts V50

- L'accueil utilise trois flux principaux : **Pour toi**, **Abonnements** et **Amis**. Découvrir reste une destination distincte.
- Le flux **Amis** filtre sur l'intersection des abonnements et des abonnés récupérés depuis `/api/follows` ; les propres publications restent visibles.
- Le composeur photo/vidéo/story reste disponible dans chacun des trois flux.
- La liste des options du panneau ALGO est alignée sur les trois flux principaux ; Découvrir et l'ordre chronologique sont des actions séparées.
- Les distinctions de profil sont compactées en affichant la distinction prioritaire et un indicateur `+N` pour les autres. La liste complète reste accessible dans les vues non compactes.
- Le type de compte **Étudiant** est ajouté comme catégorie de profil. Les rôles administratifs, la vérification et l'abonnement restent des systèmes distincts.
- L'API profil enregistre et relit les liens HTTPS, la personnalisation, le type de compte et les références de médias de profil dans les colonnes/tables existantes. Elle vérifie l'appartenance des médias, contrôle l'origine des écritures et empêche un compte ordinaire de s'attribuer ou de retirer le type « Compte officiel ».
- Le guide d'installation PWA propose des instructions selon l'appareil et le navigateur, utilise `beforeinstallprompt` lorsqu'il est réellement fourni et détecte le mode standalone.
- Le manifest et le cache statique du service worker sont identifiés comme Unified Beta V50. Les API privées, les messages et les médias dynamiques ne sont pas mis en cache.

## 2. Installation GitHub

1. Fais une sauvegarde du dépôt et de la base Neon.
2. Télécharge et extrais ce ZIP.
3. Depuis la racine du dépôt GitHub, utilise **Add file → Upload files**.
4. Téléverse les fichiers en conservant leurs chemins (`src/...`, `scripts/...`, `migrations/...`, `public/...`). Les fichiers existants doivent être remplacés par leurs versions du patch.
5. Fais le commit. Ce patch ne contient ni `node_modules`, ni `.git`, ni fichier `.env`, ni secret.

Ce ZIP est un patch de fichiers modifiés/ajoutés, pas une archive de remplacement de toute l'application.

## 3. Migrations Neon — à exécuter une seule fois si elles manquent

La base doit déjà contenir le schéma principal, notamment les migrations historiques qui créent les utilisateurs et les médias. V48 exige explicitement la table `public.sociality_post_media` créée par V38 ; V50 exige la colonne `account_type` créée par V41.

Après sauvegarde, vérifie l'état réel de ta base :

- Si V38 ou V41 manque, applique d'abord les migrations historiques correspondantes dans l'ordre du projet.
- Si V48 manque, applique `migrations/20261203_sociality_video_engine_v48.sql`.
- Si V49 manque, applique `migrations/20261203_sociality_beta_center_v49.sql`.
- Applique ensuite `migrations/20261203_sociality_unified_beta_v50.sql`.

Si V48/V49 ont déjà été appliquées avec succès, ne les réapplique pas par réflexe : applique uniquement V50. Les migrations V48/V49 sont additives et V50 recrée sa contrainte de type de compte, mais il faut toujours vérifier l'état de la base avant exécution.

Après déploiement, consulte `/api/health`. `readiness.videoEngineSchema`, `readiness.betaCenterSchema` et `readiness.identitySchema` indiquent la présence de tables requises. `readiness.videoWorkerSeenRecently` ne passe à `true` que lorsqu'un worker a envoyé un heartbeat récent.

## 4. Démarrage du worker vidéo

Le worker V48 est un processus Node persistant ; il ne peut pas être remplacé par une simple fonction serverless ou par un Cloudflare Worker standard. Il doit tourner sur un hôte Node persistant disposant de FFmpeg et FFprobe installés et accessibles dans le `PATH`.

Variables nécessaires, à configurer dans l'environnement du serveur — jamais dans GitHub :

- `DATABASE_URL`
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_ENDPOINT_URL_S3` (endpoint HTTPS du stockage objet Neon/S3)
- `NEON_STORAGE_BUCKET` (facultatif, défaut `uploads`)
- `AWS_REGION` (facultatif si déductible de l'endpoint)
- `FFMPEG_PATH` et `FFPROBE_PATH` (facultatifs si les exécutables sont dans le `PATH`)

Sur l'hôte worker :

```bash
npm ci
npm run video:worker
```

Le worker réclame les jobs en base, inspecte le média avec FFprobe, produit des dérivés MP4/HLS, écrit les dérivés dans le stockage objet et met à jour le statut. Il conserve la source originale.

**Important :** tant que ce processus n'est pas déployé, que les identifiants de stockage ne sont pas configurés et que le heartbeat n'est pas visible, le traitement vidéo en file n'est pas opérationnel en production. Le code de worker livré ne signifie pas que le worker est déjà installé sur ton infrastructure.

## 5. Installation, contrôles et build

Utilise Node.js 22 et installe les dépendances depuis la racine du projet :

```bash
npm ci
npm run check:sociality
npm run build
```

Le script `prebuild` rejoue automatiquement les contrôles d'intégrité existants V40–V49 ainsi que les contrôles V50.

La PWA doit être servie en HTTPS pour que le service worker puisse être enregistré. Sur iPhone/iPad, l'ajout à l'écran d'accueil reste une action manuelle depuis le menu Partager de Safari. Les autres navigateurs n'exposent pas tous l'événement natif d'installation.

## 6. Ce qui n'est pas inclus ou pas encore validé

Cette livraison n'est pas une déclaration d'ouverture publique de la BETA. Les éléments suivants nécessitent encore du développement ou une validation sur l'infrastructure réelle :

- Le build Next.js de production et les tests navigateur n'ont pas été exécutés dans l'environnement de préparation : le binaire `next` n'y était pas installé (`next: not found`).
- Les migrations n'ont pas été exécutées sur ta base Neon depuis cet environnement ; aucune connexion ni aucun identifiant de base/stockage n'était fourni.
- Le worker n'a pas été démarré contre ta base et ton bucket réels ; aucun heartbeat de production n'a été vérifié.
- Les essais manuels Chrome/Edge/Firefox sur PC, Android, Galaxy S10 et Safari iOS restent à faire.
- Le traitement V48 utilise des filtres FFmpeg. Ce n'est pas un modèle neuronal de super-résolution IA. Un profil de sortie 2160p issu d'une source moins définie est un rééchantillonnage estimé, pas de la 4K native ni une reconstruction garantie des détails.
- L'acceptation des demandes de messages limitée à trois messages, les nouvelles règles de contact, les nouveaux avantages Premium/durées de paiement, les campagnes publicitaires, le filigrane de téléchargement et les contrôles de confidentialité détaillés par champ ne sont pas implémentés par V50.
- Les interactions Reels qui affichent encore une notification indiquant que likes/commentaires doivent être raccordés à leur API ne sont pas transformées en interactions serveur par ce patch.
- Les nouvelles catégories de compte décrivent le profil ; elles ne créent pas à elles seules les outils métiers distincts d'un compte professionnel, étudiant ou publicitaire.

## 7. Résultat des tests effectués ici

- `npm run check:sociality` : **réussi**, tous les contrôles historiques V40–V49 et V50 passent.
- `node --check` sur les routes API, le worker et les scripts modifiés : **réussi**.
- Contrôles statiques V50 : **17/17 réussis**.
- `npm run build` : **non exécuté jusqu'au bout** ; les contrôles `prebuild` passent, puis la commande s'arrête car `next` est absent de l'environnement (`sh: next: not found`).
- Tests de base Neon, stockage objet, worker de production, navigateur et appareils : **non exécutés**.

SOCIALITY UNIFIED BETA V50 est donc un patch cumulatif préparé et contrôlé statiquement, pas encore une version certifiée en production.
