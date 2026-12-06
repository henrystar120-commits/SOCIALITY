# SOCIALITY V83 — Mobile / Desktop Unification

## Objectif
Rendre l'expérience mobile cohérente avec l'expérience ordinateur, simplifier les interactions courantes et appliquer la nouvelle direction artistique monochrome fournie.

## Changements
- Fond 2 est le fond global par défaut ; les neuf images fournies sont intégrées à la bibliothèque. Les anciens choix City Night / crown sont migrés vers Fond 2.
- Interactions : les contenus locaux ne sont plus envoyés par erreur aux routes serveur ; les identifiants historiques `post-<id>` sont normalisés côté client et côté API pour réactions, commentaires, favoris, partage, permissions de téléchargement, export, édition photo, modification et suppression ; les 404 réellement reçues retirent les cartes obsolètes et déclenchent une resynchronisation du fil.
- Programmation : les publications programmées restent clairement marquées comme locales à cet appareil ; elles ne sont pas présentées comme des publications serveur partagées.
- Discover → Message : ouverture immédiate de l'espace Messages et sélection/création de la conversation, avec un état de progression visible.
- Réels : action Créer plus visible, repères d'utilisation, boutons plus faciles à toucher, plein écran réel sans barre globale, et média portrait en plein écran sur mobile sans réencodage de la source.
- Profil : avatar avec cadre fixe, recadrage propre et mise en page mobile plus stable.
- ALGO : plein écran sur l'ensemble du viewport ; la barre de navigation et le bouton flottant sont masqués pendant son ouverture ; bouton Retour en haut à droite ; intentions de navigation simples intégrées à ALGO Core.
- F&T ID : panneau de préférences d'association pour F&T House, SHOFT, Rêve IA et WAVE, avec avertissement clair.
- Studio vidéo : ergonomie mobile revue (panneaux, étapes, pistes, boutons), sans changer le pipeline vidéo.
- Cache PWA renouvelé ; les neuf fonds publics sont ajoutés au cache statique ; aucune API, conversation ou donnée privée n'est mise en cache.

## Installation
1. Sauvegarder le projet actuel.
2. Extraire le ZIP à la racine du dépôt, à côté de `package.json`.
3. Fusionner les dossiers et remplacer les fichiers correspondants.
4. Commit / push sur GitHub puis laisser Vercel déployer.
5. Après déploiement, recharger avec Ctrl+Maj+R ; sur la PWA installée, fermer puis relancer l'application si nécessaire.

Aucune migration Neon n'est requise.

## Contrôles de livraison
- Les scripts historiques V73/V74/V75/V76/V80 absents alors qu’ils étaient appelés par `prebuild` ont été restaurés ; les contrôles V81/V82 acceptent le nouveau cache versionné.
- `npm run prebuild` a terminé avec succès dans l’environnement de préparation.
- Le build Next.js complet et les tests réels sur Vercel n’ont pas été confirmés dans cet environnement.

## Limites explicites
- Les boutons F&T ID enregistrent des préférences locales de liaison ; le vrai SSO multi-applications nécessite le backend central F&T ID et le raccordement de chaque produit. Aucun faux SSO n'est simulé.
- Qwen3 n'est pas intégré dans cette version : ALGO reçoit des intentions de navigation locales en attendant cette évolution.
- Les interactions sur contenu strictement local restent locales à cet appareil ; elles ne sont pas présentées comme des interactions serveur persistées. La normalisation des identifiants ne transforme pas un contenu absent ou non autorisé en contenu accessible : une réponse 404 serveur doit toujours être examinée selon les permissions et l'existence réelle de la publication.
- Le build de production, les tests sur Neon/Vercel et les parcours multi-comptes doivent encore être confirmés dans ton environnement.
