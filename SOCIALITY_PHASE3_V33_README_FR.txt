SOCIALITY — PHASE 3 / V33
Stories & Discover : finalisation du socle fonctionnel
=====================================================

PRÉREQUIS
---------
Ce patch est INCRÉMENTAL et s'applique sur le projet qui contient déjà la livraison V32.
La migration 20261129_sociality_stories_discover_v32.sql doit avoir été exécutée avant la migration V33.
Ne remplace pas le projet entier : téléverse uniquement les fichiers de cette archive à la racine du dépôt, en conservant leur arborescence.

FONCTIONNALITÉS STORIES AJOUTÉES / FINALISÉES
---------------------------------------------
- Sondages avec plusieurs choix, comptage serveur et possibilité de modifier son vote.
- Quiz avec réponse correcte conservée côté serveur et cachée aux autres participants jusqu'à leur réponse.
- Sticker « Boîte à questions » : réponses texte persistées ; seul le propriétaire de la story peut consulter la liste des réponses.
- Sticker de lien externe : URL HTTPS uniquement, sans identifiants intégrés dans l'URL.
- Ajout d'un fichier audio personnel à la story (MP3/M4A/OGG/WebM/WAV acceptés selon le navigateur).
- Audio servi par une route authentifiée qui vérifie l'audience de la story et empêche la mise en cache publique.
- Stories à la une persistantes : ajout, affichage public selon l'audience de la story, renommage et suppression.
- Les médias des stories à la une restent consultables après l'expiration de 24 h tant que la story est mise à la une et que le visiteur respecte les permissions.
- Suppression transactionnelle d'une story : réponses, vues, média, audio et mise à la une associés sont nettoyés ensemble.

Limites Stories de cette version :
- Taille maximale par image/vidéo : 4 Mo ; taille maximale par piste audio : 4 Mo.
- Les médias audio et vidéo de stories sont stockés en BYTEA PostgreSQL pour la bêta. Ce choix est adapté à une petite bêta seulement ; il faudra migrer vers un stockage objet privé/CDN avant une montée en charge.
- L'audio est un fichier fourni par l'utilisateur ; il n'y a pas de catalogue musical sous licence. L'utilisateur doit disposer des droits nécessaires sur le son qu'il importe.
- Pas encore de sous-titrage automatique, filtres avancés, montage de story multipiste, musique synchronisée au timecode ou stickers de sondage avancés.

FONCTIONNALITÉS DISCOVER AJOUTÉES / FINALISÉES
-----------------------------------------------
- Recherche dans les publications publiques, noms de créateurs et pseudos.
- Recherche et comptage de hashtags issus des publications publiques des 30 derniers jours.
- Créateurs classés à partir du nombre réel d'abonnés.
- Trois modes de fil : recommandations simples (comptes suivis d'abord), populaires (réactions + commentaires réels) et récents.
- Pagination serveur par curseur stable, 24 publications par page, sans recharger les pages précédentes.
- Masquer une publication pour son propre compte, conserver cette préférence sur le serveur, retirer le masquage ou réinitialiser tous les masquages.
- Les publications masquées ne réapparaissent pas dans le fil ni dans les sujets proposés de cet utilisateur.

Limites Discover de cette version :
- Le schéma de publication serveur actuellement disponible persiste le texte, le type et la visibilité, mais ne fournit pas encore de table/API de médias de publication. Le flux Discover expose donc les publications texte persistées ; il ne prétend pas afficher les fichiers image/vidéo qui ne sont pas enregistrés dans le backend.
- Le classement « À découvrir » est volontairement simple et explicable : les publications des comptes suivis sont prioritaires, puis l'ordre chronologique. Ce n'est pas encore un moteur de recommandation IA.
- Les tendances affichées sont des hashtags calculés depuis les vraies publications publiques récentes ; aucun contenu fictif n'est injecté.

MIGRATION NEON
--------------
1. Ouvre Neon → SQL Editor.
2. Vérifie que la migration V32 a déjà été appliquée.
3. Exécute le fichier : migrations/20261129_sociality_stories_discover_v33.sql
4. Ne supprime ni ne réinitialise aucune table existante.

Cette migration V33 est additive et idempotente pour les colonnes et tables qu'elle introduit.

INSTALLATION GITHUB
-------------------
1. Extrais le ZIP.
2. Ouvre le dépôt SOCIALITY, branche main.
3. Add file → Upload files.
4. Dépose les fichiers extraits à la racine du dépôt, en conservant src/, migrations/ et scripts/.
5. Commit changes.
6. Vercel lancera le déploiement automatiquement.

Ne supprime pas les fichiers existants, en particulier src/lib/server/sociality.js et les routes déjà présentes.

VÉRIFICATIONS RÉALISÉES DANS L'ENVIRONNEMENT DE PRÉPARATION
---------------------------------------------------------
- Contrôle statique V32 : réussi.
- Contrôle statique V33 : réussi.
- Analyse syntaxique JavaScript/JSX : 19 fichiers, 0 erreur de parsing.
- Vérification de présence des endpoints, migrations et raccordements frontend : réussie.

VÉRIFICATIONS NON RÉALISÉES
---------------------------
- Build Next.js complet sur le dépôt de production.
- Connexion réelle à Neon et exécution de la migration en production.
- Tests navigateur multi-comptes sur le site déployé.
- Tests de charge réels et vérification des quotas de stockage.

La copie source disponible pour préparer ce patch ne contient pas le helper serveur privé src/lib/server/sociality.js ni une connexion à la base Neon de production. Les routes s'appuient sur ce helper déjà présent dans le dépôt de production ; il ne doit pas être écrasé. Un build complet et les tests d'intégration doivent être faits après téléversement sur le dépôt complet.
