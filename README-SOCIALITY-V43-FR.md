# SOCIALITY V43 — Responsive, Dark UI & ALGO

## Objectif

Correctif incrémental construit sur la base SOCIALITY V42/V41. Il harmonise les tailles des blocs, améliore l'adaptation aux petits écrans, garde un thème sombre unique pour cette version, corrige l'apparence du bouton « + », assombrit la zone Notes et le studio de fonds, et rend les interactions d'ALGO plus vivantes.

## Fichiers inclus

- `src/app/page.js` — logique de thème sombre, paramètres d'apparence, Notes, ALGO et petits comportements associés.
- `src/app/globals.css` — import du nouveau système responsive V43.
- `src/app/sociality-control-center-v42.css` — feuille V42 requise par `globals.css`, incluse pour rendre le patch cumulatif si elle manque dans le projet cible.
- `src/app/sociality-responsive-v43.css` — règles responsive et harmonisation sombre V43.

## Installation

1. Fais une copie de sauvegarde du dossier du projet.
2. Extrais ce ZIP.
3. Copie le contenu en conservant les chemins sous la racine du projet SOCIALITY.
4. Accepte le remplacement des fichiers portant le même nom.
5. Dans PowerShell, depuis la racine du projet, exécute :

```powershell
npm.cmd run check:sociality
npm.cmd run build
```

6. Si les deux commandes réussissent, envoie les fichiers modifiés sur GitHub avec `Add file → Upload files`, puis laisse Vercel déployer le commit.

## Changements

- Thème de l'application forcé sur sombre dans les composants et préférences appliqués par le client. L'ancien choix de thème stocké n'est pas effacé ; il est simplement ignoré pendant cette version.
- Contrôle de thème remplacé par un indicateur « Mode sombre » dans les réglages. Le voile du fond d'écran conserve ses réglages de contraste séparés : ils ne changent pas le thème de l'interface.
- Règles de mise en page flexibles pour les pages, cartes, grilles, panneaux d'administration, Notes, modales et ALGO.
- Navigation flottante adaptée aux petits écrans et zones de sécurité iOS/Android.
- Bouton de création simplifié : surface argentée unique, cercle net, symbole plus centré ; suppression des pseudo-éléments et du double dégradé qui donnaient l'effet bicolore.
- Panneau Notes et éditeur de note assombris et contrastés.
- Studio de fonds et écrans de personnalisation réharmonisés pour éviter les surfaces blanches en thème sombre.
- ALGO affiche un état « réfléchit » animé, bloque les envois doublons, et ajoute des réponses locales plus naturelles aux salutations, remerciements et demandes d'aide.

## Limites à connaître

- Aucun schéma Neon n'est modifié : aucune migration SQL n'est nécessaire.
- ALGO utilise toujours son moteur de commandes et de réponses locales existant. Ce correctif n'ajoute pas de modèle d'IA générative, de fournisseur externe ou de clé API. Pour des réponses libres comparables à ChatGPT, il faudra construire et sécuriser une intégration IA côté serveur.
- Le build Next.js complet et les essais sur appareils physiques ne sont pas exécutés dans cet environnement. Les contrôles JSX/JavaScript, CSS/PostCSS et les scripts structurels du projet ont été exécutés avec succès.
