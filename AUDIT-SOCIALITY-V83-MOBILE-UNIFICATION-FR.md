# AUDIT SOCIALITY V83 — Mobile / Desktop Unification

## Sources graphiques consultées
- `fond 9.pdf` : planche de neuf fonds monochromes. Fond 2 est l'image principale ; les huit autres restent disponibles dans la bibliothèque.
- `fond 9 (2).pdf` : références visuelles pour le fil d'accueil, les Réels, la liste et l'intérieur des messages, le profil, ainsi que les éditeurs vidéo PC et mobile.
- Vidéo mobile fournie : parcours de l'accueil, profil, pages de services, création, messages et identité F&T. La densité, les petites cibles tactiles et les ruptures d'espace guident les styles responsives ajoutés.

## Correctifs techniques
1. Les actions like/comment/save distinguent les publications serveur des cartes locales. Les ID `post-<id>` historiques sont normalisés côté client et dans toutes les routes API d'action d'une publication.
2. Les erreurs 404 de publications obsolètes déclenchent la suppression de la carte et une resynchronisation du fil plutôt qu'une carte fantôme.
3. Les programmations restent explicitement locales à l’appareil et n’inventent pas de publication serveur ni de faux état de succès ; elles ne sont pas converties en publication partagée dans cette version.
4. Le passage Discover → Messages ouvre tout de suite l'écran de discussion ; le contact direct est ajouté à l'inbox avant l'affichage.
5. Le mode Réels masque le header global et le dock et utilise son propre bandeau de retour/contrôles en plein écran.
6. ALGO occupe le viewport quand ouvert et masque le chrome principal. Les intentions d'ouverture de Messages, Profil, Réels, Discover, Accueil et Paramètres sont prises en charge localement.
7. La sélection de Fond 2 devient le défaut global et les neuf images sont exposées dans la bibliothèque.
8. F&T ID expose les préférences des produits annoncés par F&T House, sans prétendre implémenter une fédération de sessions que le backend ne fournit pas encore.

## Tests
- Normalisation serveur vérifiée sur les routes réaction, commentaires, favoris, partage, permissions, export, édition et suppression.
- Cinq scripts de contrôle V73/V74/V75/V76/V80 manquants alors qu’ils étaient référencés par `prebuild` ont été recréés ; le contrôle V75 vérifie maintenant réellement l’existence de chaque script référencé.
- Les contrôles V81/V82 ont été adaptés pour accepter un cache PWA plus récent, sans rejeter une version V83.
- `scripts/check-sociality-mobile-da-v83.mjs` vérifie les prérequis structurels de cette version.
- `npm run prebuild` a été exécuté et a terminé avec succès sur le code source fusionné.
- Les fichiers JavaScript côté serveur et les scripts modifiés ont passé `node --check`.
- Le ZIP est généré comme patch overlay avec chemins du dépôt.
- Le build Next.js complet n’a pas été exécuté dans cet environnement : l’installation des dépendances a dépassé la fenêtre d’exécution disponible. Les tests visuels sur téléphone réel, la persistance serveur, les interactions à deux comptes et la charge doivent encore être validés après déploiement.

## Non-modifié
- Schéma / migrations Neon.
- Le pipeline vidéo et l'encodage de source, y compris la chaîne 4K/HDR : laissés intacts ; seul le garde-fou d'optimisation d'image est vérifié.
- Qwen3 : non ajouté dans V83.
- Dépendances externes et fournisseur d'IA.
- Algorithmes d'encodage, export 4K, HDR, originaux vidéo et moteur de traitement.
