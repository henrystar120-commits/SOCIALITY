# SOCIALITY V74 — Audit et correctif de durabilité

## Base analysée
Dépôt `SOCIALITY-main (6).zip` (551 entrées) et correctif V73.1 fourni. Analyse statique des sources, routes API, helpers et scripts.

## Correctifs effectivement intégrés

### 1. Neon / migrations
- La lecture des badges d'identité est maintenant séparée de la requête de session. Une table ou colonne de badges absente (`42P01`/`42703`) ne bloque plus une session valide.
- Les autres erreurs PostgreSQL continuent de remonter : le correctif ne masque pas une panne de connexion.
- Les migrations existantes sont conservées. Aucune migration n'est lancée automatiquement et aucune donnée n'est modifiée.

### 2. Médias orphelins
- Après une erreur pendant création/modification d'une publication, le serveur vérifie d'abord si Neon référence déjà chaque objet.
- Un objet référencé n'est jamais supprimé par le nettoyage compensatoire.
- Si Neon est indisponible ou si le résultat du commit est ambigu, les objets sont conservés et un avertissement est journalisé. Cela privilégie l'absence de perte de média ; un objet orphelin temporaire peut donc nécessiter un nettoyage ultérieur.

### 3. Publications / fil
- Les chemins de création et modification ne détruisent plus aveuglément les médias après une erreur de commit ambiguë.
- Le flux de suppression existant est conservé : masquage, nettoyage stockage, puis suppression transactionnelle des commentaires/réactions et lignes média. Les échecs de stockage restent réessayables.

### 4. Authentification
- Les badges sont des métadonnées d'affichage facultatives, non des permissions.
- La session et la connexion ne dépendent plus de la présence de la table de badges.

### 5. Confidentialité
- Les champs personnels déjà définis comme privés par défaut (éducation, profession, localisation, contacts, activité) sont conservés.
- Les routes Story/audio utilisent `mediaResponse`, dont le cache par défaut est `private, no-store, max-age=0`.
- Ce patch ne remplace pas un audit d'autorisation complet de chaque endpoint : les droits par audience doivent encore être testés avec des comptes réels.

### 6. Suppression
- Le mécanisme de suppression existant est conservé et contrôlé par le test V74 : il retire commentaires/réactions et conserve le tombstone de publication.
- Les opérations objet restent idempotentes et le statut `cleanupPending` permet de signaler un nettoyage incomplet.

## Contrôles exécutés dans l'environnement de préparation
- V73 Identity Badges : 16/16.
- V72 Mobile Unified : 14/14.
- V74 Hardening : 7/7.
- `node --check` sur les modules/routes modifiés : réussi.

## Points non certifiables depuis un ZIP
1. Ordre et réussite des migrations réellement appliquées sur la branche Neon de production.
2. Accès réel au bucket, permissions S3, objets existants et cohérence des tailles/ETags.
3. Build complet Next/Vercel avec les variables d'environnement du projet.
4. Essais multi-comptes de confidentialité, abonnements, Stories, audio et suppression.
5. Balayage périodique des objets orphelins : le correctif évite les suppressions dangereuses sur commit ambigu, mais ne déploie pas un worker de purge automatique.

Les contrôles historiques qui échouaient dans l'audit précédent ne sont pas supprimés ni désactivés. Certains contrôles sont obsolètes ou testent des contrats historiques ; ils doivent être mis à jour après validation fonctionnelle, pas masqués pour faire passer le build.

## Installation
Décompresser à la racine du dépôt et remplacer les fichiers portant les mêmes chemins. Commit GitHub puis vérifier le build Vercel. Ne lancer aucune migration SQL sans sauvegarde et vérification de la branche Neon ciblée.
