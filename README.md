# SOCIALITY — restauration de l'ancienne interface + réparation interne

## Ce correctif fait exactement quoi

Cette mise à jour raccorde le système interne à l'application SOCIALITY historique. Elle ne remplace pas SOCIALITY par le starter autonome V1. Elle restaure les fichiers historiques qui ont été écrasés par le starter et conserve l'architecture Neon `sociality_*`.

**L'interface originale reste la référence.** Le grand `src/app/page.js`, les styles, le layout, les écrans de connexion, la navigation PC/mobile, Discover, Reels, Stories, la messagerie, Premium, ALGO, les profils et le centre d'administration sont restaurés depuis `SOCIALITY-main (8).zip`.

## Corrections correspondant aux erreurs Vercel

Le contrôle Vercel signalait dix régressions. Le patch restaure les fichiers historiques qui corrigent ces points :

1. Le fil et les Stories démarrent sans données fictives.
2. Le fil recharge les publications via `/api/posts`.
3. Les Stories rechargent les données via `/api/stories`.
4. La déconnexion appelle `/api/auth/logout` côté serveur.
5. Les réactions sérialisent les écritures concurrentes avec un verrou PostgreSQL transactionnel.
6. Les abonnements sont protégés contre les écritures concurrentes.
7. La création des conversations directes évite les doublons concurrents.
8. L'API messages vérifie l'appartenance à la conversation avant lecture/écriture.
9. Les styles historiques `sociality-v24.css` sont réimportés.
10. Les routes/API d'authentification, profils, publications, stories, notifications et administration natives sont restaurées.

Un alias `/api/feed` est également fourni pour rediriger vers le handler SOCIALITY historique `/api/posts`. Il n'utilise pas une autre base.

## Pourquoi les anciens comptes semblaient avoir disparu

Le starter V1 utilise des tables génériques comme `users` et `sessions`. L'application historique utilise `sociality_users` et `sociality_sessions`. Lorsqu'on remplace les API historiques par celles du starter, le code peut regarder dans une table vide et donner l'impression que les comptes ont été supprimés.

Le patch revient à l'authentification historique et à ses tables. Les migrations V1 inspectées ne contiennent pas de `DROP` ni de `TRUNCATE` des tables historiques. **Je ne peux toutefois pas lire ta base Neon de production depuis ce ZIP**, donc je ne peux pas certifier l'état réel des lignes. Si les données `sociality_users` existent encore, elles seront à nouveau utilisées par l'application restaurée. Il peut être nécessaire de te reconnecter avec ton ancien identifiant et ton mot de passe.

## Très important — ne touche pas à Neon

- Ne lance pas `migrations/001_initial_schema.sql` ou `migrations/002_social_platform.sql` du starter V1.
- Ne supprime ni ne renomme les tables `sociality_*`.
- Ne réinitialise pas la base ou la branche Neon.
- Ne change pas les variables d'environnement Vercel/Neon.
- Ce patch n'exécute aucune migration et ne modifie aucune donnée.

Le fichier `CHECK-ANCIENS-COMPTES-READONLY.sql` est facultatif et strictement en lecture seule. Ne l'exécute que si tu veux vérifier la présence des tables et le nombre de comptes.

## Déploiement GitHub — moins de 100 fichiers

1. Télécharge et décompresse cette archive.
2. Ouvre le dépôt `henrystar120-commits/SOCIALITY`, branche `main`.
3. Choisis **Add file → Upload files**.
4. Glisse le contenu décompressé en gardant exactement les chemins `src/...`, `scripts/...` et les fichiers racine. N'envoie pas un dossier parent.
5. Accepte le remplacement des fichiers de mêmes noms et commit.
6. Laisse Vercel lancer le déploiement.

Cette archive est un patch d'overlay : elle ne demande pas de supprimer les autres fichiers du dépôt. Elle est composée de moins de 100 fichiers. Le `package-lock.json` est restauré en cohérence avec le `package.json` historique ; laisse Vercel faire l'installation habituelle.

## Vérifications

La chaîne `npm run check:sociality` a été exécutée sur la base originale avec le nettoyage V1 et le correctif de compatibilité. Les contrôles statiques historiques V41 à V83, y compris le test d'intégrité qui échouait dans tes logs, sont passés.

Le build Next.js complet et la connexion réelle à Neon/Vercel ne sont pas certifiés ici : seul le prochain déploiement peut les confirmer.
