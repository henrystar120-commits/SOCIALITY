# SOCIALITY — Correctif cumulatif V71

## Objet

V71 poursuit la reconstruction du SOCIALITY existant, sans remplacer l'application ni retirer ALGO, F&T ID, les fonctions existantes, le connecteur Qwen ou les règles Premium. Cette livraison apporte en priorité le centre de notifications persistant, des champs de profil complémentaires soumis à la confidentialité et la gestion des sessions connectées.

## Nouveautés de cette passe

- Notifications persistantes pour suivis, demandes de suivi, acceptations, réactions, commentaires et messages.
- Paramètres de notifications synchronisés au serveur.
- Les notifications de messages n'enregistrent pas le texte privé du message.
- Révocation d'une session spécifique ou de toutes les autres sessions depuis le centre Sécurité.
- Enregistrement du type d'appareil et de la dernière activité de session.
- Champs de profil facultatifs pour pronoms et anniversaire ; privés par défaut.
- Présentation des pronoms sur le profil uniquement si les règles de confidentialité autorisent leur affichage.
- Vérifications V71 ajoutées au contrôle global et au prébuild.

## État réel

Les contrôles automatisés de projet ont réussi : V69 15/15, V70 17/17 et V71 23/23, en plus des contrôles antérieurs inclus dans `npm run check:sociality`. Les routes JavaScript concernées passent `node --check` et la page JSX principale passe la transpilation TypeScript sans diagnostic.

Cela ne remplace pas un test de bout en bout sur Neon ou dans un navigateur. Le build Next.js complet, les migrations sur la vraie base, les scénarios entre plusieurs comptes et les tests mobiles sur appareils réels restent à exécuter dans l'environnement de déploiement.

## Qwen

Le connecteur Qwen demeure dans le patch cumulatif V70 et est couvert par 17 vérifications statiques. Il n'est pas activé ni testé en direct dans V71 : la clé serveur et le test fournisseur seront faits dans l'étape suivante, après validation de ce patch.

## Limites globales du projet à conserver visibles

- Le SSO F&T entre SOCIALITY, SHOFT, WAVE et les autres applications n'est pas établi par cette livraison.
- Premium affiche les formules depuis le serveur, mais nécessite V51 appliquée, des prix administrés et un prestataire de paiement ; aucun paiement réel n'est activé.
- Le nettoyage général de contenu n'est pas exécuté.
- La couverture exhaustive de Deep Personalization, la refonte complète de la navigation supérieure, l'analytics avancé, l'accessibilité et la localisation restent des chantiers à valider/compléter.
- La messagerie ne doit pas être présentée comme chiffrée de bout en bout sans implémentation et audit dédiés.

Voir `AUDIT-SOCIALITY-V71-FR.md` pour le détail et `SOCIALITY_V71_INSTALLATION_FR.md` pour l'installation.
