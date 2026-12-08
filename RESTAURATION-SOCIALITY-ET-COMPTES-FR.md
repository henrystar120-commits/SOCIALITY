# Restauration SOCIALITY et anciens comptes

Le déploiement V1 a remplacé des fichiers de l'application, mais les tables historiques sont distinctes des tables génériques du starter. Ce correctif restaure les routes et l'interface de l'application principale, ainsi que l'authentification connectée à `sociality_users` et `sociality_sessions`.

Aucune migration n'est nécessaire pour cette restauration. Ne lance pas les migrations SQL du starter et ne réinitialise pas Neon. Une fois le déploiement terminé, essaie de te reconnecter avec ton ancien identifiant et ton mot de passe. Le cookie de session peut avoir changé lors du passage par le starter.

La présence réelle des comptes doit être confirmée dans Neon ; elle ne peut pas être déduite du ZIP. Le correctif n'efface aucune donnée et n'envoie aucune requête à la base au moment du build.
