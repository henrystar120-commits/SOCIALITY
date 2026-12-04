# SOCIALITY — correctif publication V55

## Pourquoi ce correctif

Le correctif V54 protégeait les objets lors des erreurs de transaction, mais ne traitait pas deux cas visibles dans l'interface : le navigateur pouvait perdre la référence JavaScript du fichier exporté alors que son URL locale de téléchargement existait encore, et SOCIALITY vérifiait parfois l'objet Neon immédiatement après le PUT sans attendre que la lecture HEAD/GET le voie.

## Correctifs V55

- **Attente de disponibilité Neon :** la confirmation d'une photo ou vidéo effectue maintenant plusieurs vérifications HEAD/lecture avec temporisation progressive (jusqu'à environ 8 secondes). Un objet temporairement non visible n'est plus immédiatement pris pour un fichier absent.
- **Vérification stricte :** la taille exacte et la signature binaire du fichier sont vérifiées avant l'insertion des métadonnées de publication.
- **Diagnostic réel :** les erreurs XML S3 renvoyées lors du PUT affichent maintenant le code et le message Neon, par exemple `NoSuchBucket`, `AccessDenied` ou `SignatureDoesNotMatch`, au lieu d'un simple statut HTTP.
- **Téléchargement Studio :** si la référence `File` a été perdue mais que l'URL locale de l'export existe toujours, le Studio reconstruit le fichier à partir de cette URL avant de déclarer l'export introuvable.
- **Message d'erreur lisible :** les notifications restent visibles 9 secondes, s'adaptent aux longs messages et peuvent être fermées manuellement.
- **Lecture après publication :** l'API distingue maintenant un objet réellement absent d'un objet présent dont la taille diffère des métadonnées PostgreSQL.
- **Contrôle V55 :** ajouté aux commandes `prebuild` et `check:sociality`.

## Fichiers à envoyer sur GitHub

Le ZIP contient uniquement les fichiers nouveaux ou modifiés et conserve les chemins exacts du projet. Extrais le ZIP dans le dépôt, puis téléverse les dossiers/fichiers fusionnés avec **Add file → Upload files** et commit.

## Configuration Neon à vérifier si le nouveau diagnostic l'indique

Le code utilise `NEON_STORAGE_BUCKET=uploads` par défaut. Si le bucket réel porte un autre nom, la variable `NEON_STORAGE_BUCKET` doit contenir exactement ce nom dans l'environnement de déploiement. `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` et `AWS_REGION` doivent correspondre à la même branche Neon. Le credential serveur doit avoir les droits `storage:write` (qui incluent la lecture utilisée pour confirmer les fichiers). Ne mets jamais ces secrets dans le ZIP ou GitHub.

Le CORS du bucket doit autoriser l'origine exacte du domaine SOCIALITY, la méthode `PUT` et les en-têtes utilisés (`Content-Type`). Le dépôt contient déjà `scripts/configure-neon-storage-cors.mjs` pour la configuration CORS depuis un environnement serveur sécurisé, avec `SOCIALITY_CORS_ORIGINS` défini sur l'origine exacte de l'application.

Après déploiement, `/api/health/social-features` reste le diagnostic général du schéma et du stockage Neon. Fais ensuite un essai avec une petite photo puis une petite vidéo MP4. Si l'envoi échoue, le message détaillé devrait maintenant révéler le vrai code S3/Neon.

## Vérifications effectuées ici

- Contrôle ciblé V55 : 11/11 réussis.
- Contrôle V54 : 9/9 réussis.
- Contrôle médias V53 : 11/11 réussis.
- Analyse syntaxique Node des routes serveur et des scripts de contrôle : réussie.
- Les fichiers modifiés JSX/JSX ont été contrôlés avec le parseur JSX installé dans l'environnement lorsqu'il était disponible.

Le build Next/Vercel complet et un transfert réel vers le bucket de production ne peuvent pas être certifiés depuis le ZIP seul : ces opérations nécessitent les dépendances et les variables secrètes de ton déploiement.
