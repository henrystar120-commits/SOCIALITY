# SOCIALITY — Publication photo/vidéo V53

## Problème corrigé

Le compositeur envoyait les fichiers binaires directement à `/api/posts` sous forme multipart. Sur Vercel, le corps d'une requête à une Function est limité à 4,5 Mo dans le parcours standard ; Vercel propose aussi un opt-in distinct jusqu'à 20 MiB en bêta, mais cela ne couvre toujours pas les vidéos de SOCIALITY jusqu'à 50 Mo ni un carrousel jusqu'à 80 Mo.

V53 remplace ce transport par un envoi direct sécurisé vers Neon Object Storage :

1. Le navigateur demande des URL PUT présignées au serveur.
2. Le navigateur envoie les fichiers directement au bucket Neon, sans traverser le corps d'une Function Vercel.
3. Le serveur vérifie les tickets, la taille réelle et la signature binaire des fichiers.
4. Le serveur enregistre la publication et tous ses médias dans une transaction PostgreSQL.
5. En cas d'échec, les objets non liés à une publication sont nettoyés ; une publication déjà confirmée n'est pas supprimée lors d'une nouvelle tentative.

Le parcours couvre les nouvelles publications et le remplacement des médias d'une publication existante.

## Limites prises en charge

- Jusqu'à 6 médias par publication.
- Images JPEG, PNG et WebP : 20 Mo maximum par fichier.
- Vidéos MP4 et WebM : 50 Mo maximum par fichier.
- 80 Mo maximum au total pour une publication.

## Fichiers du patch

- `src/app/page.js` — envoi direct des photos, carrousels et vidéos depuis le compositeur ; le pied de fenêtre et le bouton de publication fixes sont conservés.
- `src/app/api/posts/media-upload/route.js` — préparation, validation, finalisation transactionnelle et nettoyage des téléversements.
- `src/lib/server/sociality-media.js` — tickets signés limités au propriétaire, à la publication, à la clé, au type MIME et à la taille.
- `scripts/check-sociality-media-upload-v53.mjs` — contrôles statiques V53.
- `package.json` — ajout du contrôle V53 dans `prebuild` et `check:sociality`.

## Installation GitHub

1. Extraire le ZIP.
2. Dans le dépôt `SOCIALITY`, utiliser **Add file → Upload files**.
3. Téléverser les fichiers en conservant les chemins exacts.
4. Faire un commit : `SOCIALITY V53 — Direct media publishing`.
5. Attendre le déploiement Vercel.

V53 n'ajoute aucune migration SQL. La route utilise les colonnes de `sociality_post_media` créées par V38 (`id`, `post_id`, `owner_id`, `media_type`, `mime_type`, `file_name`, `storage_provider`, `storage_key`, `etag`, `size_bytes`, `position`) ainsi que les colonnes d'identité créées par V41. Le ZIP source examiné ne contient pas de fichier de migration V52 : ne considère donc pas V52 comme une dépendance vérifiable de cette livraison. Pour le traitement ALGO du Studio vidéo, la migration V48 reste nécessaire.

## Configuration de stockage requise

Le navigateur envoie désormais les fichiers directement vers les URL présignées Neon. Le bucket Neon Object Storage doit donc autoriser en CORS les origines exactes du site SOCIALITY et la méthode `PUT`, avec l'en-tête `Content-Type`. Le parcours vidéo du Studio utilisait déjà ce même mécanisme de transfert direct.

Les variables serveur existantes du stockage Neon doivent rester configurées dans Vercel : `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3` et `AWS_REGION`. Le bucket est `uploads` par défaut ; définis `NEON_STORAGE_BUCKET` uniquement si tu utilises un autre nom. `AWS_REGION` est aussi requise par les routes génériques qui utilisent le Files SDK. Ne copie jamais ces secrets dans GitHub ni dans un fichier du ZIP.

## Vérifications effectuées pour cette livraison

- `node --check` : route V53 et helper média sans erreur de syntaxe.
- Parse JSX/TSX TypeScript de `src/app/page.js` : réussi.
- Contrôles SOCIALITY existants : réussis, dont 17/17 V50 et 20/20 V51.
- Contrôle V53 : 11/11 assertions statiques réussies.

Le build Next.js hébergé et les transferts réels sur le bucket de production doivent encore être confirmés par le déploiement Vercel et un essai depuis le site.
