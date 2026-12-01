# SOCIALITY — bascule du stockage média vers Neon Object Storage

Patch minimal destiné au dépôt GitHub `henrystar120-commits/SOCIALITY`, branche `main`, commit de base `33d78a62c29febd7f1b0f77f42594e9c08bfcc3b` (30 novembre 2026).

## Fichier remplacé

- `src/lib/server/sociality-media.js`

Aucun fichier de l'interface n'est remplacé. Dans la version GitHub de base, les routes média des profils, préférences, publications et stories utilisent déjà les fonctions `putMediaObject`, `getMediaObject`, `deleteMediaObject` et `readMediaRow` de ce module. Le patch change le fournisseur S3 utilisé par ces fonctions : Cloudflare R2 devient Neon Object Storage.

## Variables requises

Le serveur doit avoir les variables suivantes :

- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_ENDPOINT_URL_S3`
- `AWS_REGION` (facultative si la région peut être déduite de l'endpoint)
- `NEON_STORAGE_BUCKET` (facultative, valeur par défaut `uploads`)

Les clés restent côté serveur. Ne pas les ajouter à un composant client ni les publier dans le dépôt.

## Compatibilité avec le schéma V35

Le schéma média actuel utilise des contraintes `storage_provider` qui acceptent `r2` et `legacy_bytea`. Pour éviter une migration SQL et ne pas casser les enregistrements existants, ce patch conserve temporairement la valeur historique `r2` comme marqueur « objet S3 externe » dans PostgreSQL. Cela **ne signifie pas** que les octets sont envoyés à Cloudflare : l'endpoint et les identifiants employés sont ceux de Neon Object Storage.

Les lignes `legacy_bytea` restent lues depuis PostgreSQL. Les anciens objets qui se trouvent réellement dans un ancien bucket Cloudflare R2 ne sont pas copiés automatiquement vers Neon par ce patch ; s'il en existe, leur transfert doit être effectué séparément avant de désactiver cet ancien stockage.

## Installation GitHub

1. Extraire ce ZIP.
2. À la racine du dépôt GitHub, remplacer `src/lib/server/sociality-media.js` par le fichier du même chemin dans l'archive.
3. Ajouter le présent README si souhaité.
4. Faire un commit sur une branche de travail ou sur `main` après revue.

Aucune migration SQL supplémentaire n'est incluse.

## Vérification après installation

Depuis le projet local synchronisé avec le nouveau commit :

```powershell
npm.cmd run build
```

Puis vérifier `/api/health` et tester séparément l'envoi, la lecture et la suppression d'un média via les routes SOCIALITY. Un test du SDK ou du bucket seul ne suffit pas à prouver que les routes de l'application fonctionnent en production.

## Limites de validation

Le fichier a été contrôlé syntaxiquement avec Node.js. Le build Next.js complet et les requêtes réseau contre le bucket de production n'ont pas été exécutés dans l'environnement de préparation de ce patch. Effectuer le build et les essais de médias dans un environnement de test avant tout déploiement de production.
