# Intégration V1 → SOCIALITY historique

Le starter `SOCIALITY V1 COMPLETE` est un projet autonome avec une autre organisation de tables et un autre parcours d'authentification. Ses endpoints ne doivent pas être copiés par-dessus ceux de SOCIALITY historique.

La bonne intégration consiste à conserver les fonctions natives et leurs contrats de données SOCIALITY : comptes `sociality_users`, sessions `sociality_sessions`, publications `sociality_posts`, relations, médias, stories, conversations et notifications. Les routes historiques existent déjà et sont restaurées par ce correctif.

L'interface historique est conservée. L'alias `/api/feed` appelle l'API `/api/posts` existante au lieu de créer un deuxième fil ou un deuxième schéma. Les migrations V1 ne sont pas exécutées.
