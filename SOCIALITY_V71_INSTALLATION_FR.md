# SOCIALITY — Installation du patch cumulatif V71

Cette archive contient les correctifs V69, V70 et V71 avec leurs chemins d'origine. Elle est destinée au dépôt SOCIALITY existant. Ce n'est pas une nouvelle application ni une archive complète du dépôt.

## Ordre d'installation

1. **Sauvegarde Neon** : exporte la base avant toute modification.
2. **V51 Premium** : vérifie si `migrations/20261203_sociality_capabilities_v51.sql` a déjà été appliquée. Si elle ne l'est pas, examine ses prérequis et applique-la avant de tester le catalogue Premium.
3. **V69** : si elle n'a pas déjà été appliquée, exécute `migrations/20261205_sociality_account_privacy_moderation_v69.sql`.
4. **V71** : exécute `migrations/20261205_sociality_notifications_profile_sessions_v71.sql`. La migration est additive et rejouable. Elle nécessite les tables `sociality_users` et `sociality_sessions`.
5. Extrais le ZIP à la racine du dépôt SOCIALITY, en conservant les dossiers et en remplaçant les fichiers concernés.
6. Dans le dépôt avec ses dépendances installées, lance :

```powershell
npm.cmd run check:sociality
npm.cmd run build
```

7. Déploie d'abord sur un environnement de préproduction et teste avec plusieurs comptes et rôles avant la production.

## Ce que V71 ajoute

- Centre de notifications persistant côté Neon : abonnements, demandes, acceptations, réactions, commentaires et nouveaux messages.
- Préférences de notification enregistrées par compte.
- Notifications de message sans recopier le texte du message dans la notification.
- Contrôle de confidentialité des identités d'auteurs affichées dans les notifications.
- Champs facultatifs « pronoms » et « date d'anniversaire », privés par défaut et soumis aux règles de visibilité du profil.
- Centre Sécurité listant les sessions de l'utilisateur et permettant de révoquer les autres sessions.
- Activité récente et libellé d'appareil des sessions.

## Qwen : étape suivante, pas dans cette installation

Le code du connecteur Qwen ajouté en V70 est conservé, mais **ne configure pas encore la clé API et n'active pas l'envoi à Qwen pendant cette étape**. Nous procéderons à l'installation et au test réel du fournisseur après l'installation et la vérification de ce patch. Ne place jamais une clé API dans le frontend, dans GitHub ou dans cette conversation. Elle devra être ajoutée plus tard aux secrets du serveur uniquement.

Tant que Qwen n'est pas configuré et autorisé par l'utilisateur, ALGO reste sur son moteur local. L'option Qwen doit rester opt-in par compte.

## Premium et paiement

Le panneau Premium et le texte relatif à V51 sont conservés. Les tarifs doivent provenir de la base serveur ; aucun tarif fictif n'est ajouté. Le message « Statut du paiement non vérifié » est conservé. Aucun prestataire de paiement n'est raccordé par ce patch, donc aucun débit ne peut être effectué.

## Opérations qui ne sont PAS effectuées automatiquement

- Aucune publication, vidéo, Story ou compte n'est supprimé.
- Aucun bannissement n'est lancé.
- Aucun abonnement ni paiement n'est créé.
- Aucune clé Qwen n'est ajoutée.
- Aucune migration n'est exécutée automatiquement sur ta base Neon.

Avant une purge générale de contenu, effectue une sauvegarde, consulte l'inventaire et confirme explicitement la suppression depuis le centre de modération.
