SOCIALITY V75 — FULL STABILIZATION PATCH

Ceci est un PATCH OVERLAY : décompresse à la racine du dépôt SOCIALITY et accepte le remplacement des fichiers correspondants.
Ne supprime pas les autres fichiers du projet.

V75 ajoute un contrôle automatique de cohérence des scripts npm et des imports locaux de production. Il est lancé automatiquement avant le build via prebuild.

Contrôle manuel facultatif :
  npm run check:release:v75

Puis commit/push sur GitHub et vérifie le build Vercel.
Aucune migration SQL n'est lancée par ce patch.

Limite : les contrôles statiques réussis ne prouvent pas que Neon, le stockage et tous les parcours utilisateurs fonctionnent en production. Le build Next/Vercel et les tests réels restent nécessaires.
Voir AUDIT-SOCIALITY-V75-STABILISATION-FR.md.
