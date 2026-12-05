# SOCIALITY — Patch V69

## Contenu

Ce patch ajoute et raccorde :
- la fin du guide de première visite enregistrée sur le compte ;
- le choix du type de compte (personnel, professionnel ou créateur), séparé du réglage public/privé ;
- les demandes d'abonnement pour les profils privés ;
- les signalements de comptes, publications, vidéos, Réels et commentaires ;
- le centre de modération, le retrait des publications/vidéos, la suspension temporaire, le bannissement et la réactivation ;
- un journal d'audit des interventions ;
- des ajustements mobiles dédiés pour le guide, les profils et la modération ;
- des contrôles de cohérence V69 intégrés aux scripts du projet.

Les contenus et comptes présents ne sont pas effacés par ce patch. La migration est additive.

## Installation

1. Extraire les fichiers de cette archive à la racine du dépôt SOCIALITY existant, en conservant exactement les dossiers.
2. Dans l'éditeur SQL de Neon, exécuter une seule fois : `migrations/20261205_sociality_account_privacy_moderation_v69.sql`.
3. Vérifier que la migration s'est terminée sans erreur, puis envoyer les fichiers modifiés sur GitHub et lancer le déploiement habituel.
4. Dans PowerShell, depuis le dossier du projet, exécuter :

```powershell
npm.cmd run check:sociality
npm.cmd run build
```

## Sécurité et limites connues

- Aucune purge générale n'a été exécutée. Le nettoyage massif doit rester une opération distincte, après examen de l'aperçu et confirmation explicite dans le centre administratif.
- Le retrait normal par modération est logique : le contenu disparaît des flux et les traitements vidéo en cours sont annulés. Le fichier original dans le stockage objet n'est pas détruit immédiatement.
- Les sanctions sont vérifiées côté serveur. Les semi-administrateurs peuvent examiner et retirer des contenus, mais ne peuvent pas bannir ni suspendre ; ces sanctions sont réservées aux administrateurs autorisés.
- Les écrans SOCIALITY Premium, Creator Pro, Video Studio+ et Deep Personalization déjà présents dans le projet sont conservés. Le patch ne fabrique pas de paiement : le paiement réel reste dépendant d'un fournisseur de paiement configuré.
- Le centre F&T ID/SIS existant est conservé. L'authentification réellement partagée entre toutes les applications F&T exige encore le backend central F&T ID ; ce patch ne prétend pas l'avoir déployé.
- Les vérifications statiques du projet sont exécutées dans l'environnement de préparation. Une compilation Next.js complète et des tests avec la base Neon réelle restent à effectuer dans l'environnement du dépôt, après installation des dépendances et application de la migration.
