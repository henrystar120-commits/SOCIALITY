# SOCIALITY V82 — Navigation Discover, messages et espace Premium

## Changements

- Le bouton « Message » des cartes de créateurs et de publications de Discover appelle directement `startConversation`.
- `startConversation` ouvre immédiatement l’espace Messages avant d’attendre la création/lecture de la conversation côté API. En cas d’erreur, l’utilisateur reste dans Messages et voit le détail au lieu de rester dans Discover.
- Ajout de l’état React `messagesLoadError`, utilisé par les effets et l’interface de messagerie mais absent de la déclaration précédente.
- La navigation principale de la topbar ne conserve que « Découvrir ». Le logo continue d’ouvrir Accueil ; les autres accès existants à Réels restent inchangés.
- Le kit Premium présente 14 raccourcis vers des modules déjà présents dans SOCIALITY et utilise des destinations de page existantes. Ces cartes ne créent pas artificiellement de droits payants côté navigateur.
- La demande d’informations Premium passe par le formulaire Bêta déjà authentifié et connecté à l’API de retours. Aucun numéro personnel n’est exposé dans l’application.
- Le paiement reste désactivé tant qu’un prestataire de paiement et l’activation serveur ne sont pas configurés.
- Cache Service Worker renouvelé en V82.

## Installation

Décompresser le ZIP à la racine du dépôt (même niveau que `package.json`) en fusionnant les dossiers, puis envoyer le commit sur GitHub pour déclencher Vercel. Aucun SQL ni migration Neon n’est requis.

## Validation

Exécuter `npm run prebuild`. Le build Next.js complet doit ensuite être réalisé par Vercel. Tester avec deux comptes : bouton Message depuis Discover, ouverture de la conversation, envoi et réception.
