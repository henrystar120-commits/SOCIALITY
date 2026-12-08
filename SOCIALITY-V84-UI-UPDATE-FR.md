# SOCIALITY V84 — Interface Accueil simplifiée

Ce patch est conçu pour être déposé sur le dépôt GitHub SOCIALITY existant. Il contient uniquement 3 fichiers et ne remplace pas le projet complet.

## Changements visibles

- Fil d'accueil légèrement élargi sur ordinateur.
- Stories plus grandes, mieux espacées et plus faciles à toucher.
- Zone « Quoi de neuf aujourd'hui, [nom du compte] ? » agrandie et plus lisible.
- Actions Photo / Vidéo / Story transformées en trois grandes zones de même largeur.
- Onglets « Pour toi / Abonnements / Amis » élargis et plus faciles à sélectionner.
- Actions Actualiser / Découvrir plus visibles.
- Cartes de publications et commandes tactiles harmonisées.
- Barre de navigation mobile plus confortable.
- Direction visuelle sobre, claire et professionnelle, inspirée des usages des grands réseaux sociaux sans reprendre leurs logos ou leur identité exacte.

## Ce qui reste inchangé

- La photo de profil, y compris son URL média dynamique (ex. `/api/profile/media/...`).
- Le nom du compte affiché dans le composeur.
- Les anciens comptes, sessions, tables Neon, médias et publications.
- Les appels API, les actions React, les formulaires et les composants fonctionnels.
- Discover, Réels, Premium, ALGO, messagerie, administration et toutes les autres pages.
- Les préférences de thème clair/sombre et la personnalisation du compte.

Le patch est principalement visuel : aucune migration SQL et aucun changement de données ne sont requis.

## Installation GitHub

1. Décompresser l'archive.
2. Ouvrir le dépôt `SOCIALITY` et choisir **Add file → Upload files**.
3. Déposer les fichiers en conservant exactement les dossiers `src/app/`.
4. Remplacer `src/app/layout.js` par celui fourni et ajouter `src/app/sociality-home-simplify-v84.css`.
5. Ajouter le fichier de documentation à la racine, puis commit sur `main`.

Ne supprime aucun autre fichier. Ne lance aucune migration Neon et ne modifie pas les variables Vercel pour cette mise à jour.

## Contrôles effectués ici

- Archive ZIP et chemins contrôlés.
- Import CSS vérifié dans `layout.js`.
- Équilibre des accolades CSS contrôlé.
- Les changements sont limités à la page Accueil et à son style responsive.

Le build Next.js complet et le rendu réel en production restent à valider par Vercel.
