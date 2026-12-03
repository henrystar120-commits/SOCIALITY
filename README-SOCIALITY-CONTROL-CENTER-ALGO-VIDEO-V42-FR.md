# SOCIALITY V42 — Control Center, ALGO et vidéo

## Ce que contient ce correctif

- Refonte de l'espace Administration en tableau de bord de gestion inspiré des références visuelles fournies : navigation latérale, indicateurs, courbe d'activité, membres récents, publications récentes, journal SIS et état des services.
- Ajout d'une API `GET /api/admin/overview` protégée par les rôles serveur `admin`, `semi_admin` et `super_admin`. Les statistiques sont lues depuis PostgreSQL/Neon ; aucune valeur de démonstration n'est inventée.
- Ajout d'un export CSV des indicateurs visibles.
- Le test Neon Object Storage est déclenché uniquement lorsque l'administrateur clique sur le bouton de vérification. Il effectue un test temporaire d'écriture/lecture/suppression et ne renvoie aucune clé secrète.
- Refonte visuelle de l'espace ALGO en interface de travail inspirée des assistants modernes, tout en conservant les interactions et outils locaux déjà présents. Cette version ne connecte pas de fournisseur IA externe.
- Remplacement du bouton de création à couronne par un bouton circulaire « + » épuré.
- Correction de la contrainte du logo dans le panneau « SOCIALITY · YOUR UNIVERSE » afin qu'il reste contenu dans son emplacement.
- Ajustements responsives du lecteur vidéo existant : conservation du ratio d'origine, lecture en boucle, lecture/pause, son, progression et plein écran conservés.

## Fichiers du correctif

1. `src/app/page.js`
2. `src/app/globals.css`
3. `src/app/sociality-control-center-v42.css` (nouveau)
4. `src/app/api/admin/overview/route.js` (nouveau)

Aucune migration SQL n'est nécessaire. Aucun script de bootstrap ni changement de rôle n'est inclus.

## Installation

1. Faire une sauvegarde de ces fichiers dans le projet local.
2. Extraire le ZIP.
3. Copier les quatre fichiers dans la racine du projet en conservant exactement leur arborescence et en remplaçant les deux fichiers existants (`page.js` et `globals.css`).
4. Vérifier que V41 est déjà installé et que la session de l'administrateur est active.
5. Lancer les vérifications locales, puis le build et le déploiement habituels.
6. Dans SOCIALITY, ouvrir **Administration**. Le nouvel aperçu doit charger les données du serveur.

## Tests et limites

- Les vérifications structurelles Vercel, intégrité SOCIALITY et SIS V41 passent dans l'environnement de préparation.
- Les fichiers JavaScript/JSX modifiés passent une vérification de syntaxe.
- Le build Next.js complet et les tests navigateur sur Vercel ne sont pas exécutés dans cet environnement. La validation finale doit donc être faite après installation.
- Le lecteur vidéo est conservé et contrôlé dans le code, mais une lecture réelle sur les navigateurs de production reste à tester.
- Le panneau présente les informations réellement disponibles. Les actions de modération destructives ne sont pas ajoutées sans API de modération dédiée ; aucun bouton factice de suppression ou de bannissement n'est affiché.

## Sécurité

- L'API d'aperçu ne répond qu'aux rôles administratifs autorisés côté serveur.
- Les badges publics ne confèrent pas de permissions.
- Aucune adresse e-mail, clé ou donnée d'authentification n'est renvoyée par l'API d'aperçu.
- N'ajoute jamais `.env.local`, des clés Neon ou des secrets dans GitHub ou dans ce ZIP.
