# Audit — SOCIALITY FULL PATCH V73

## Composition vérifiée

| Couche | Fichiers livrés | Rôle |
|---|---|---|
| V72 mobile | `layout.js`, 4 feuilles CSS, contrôle V72 | Réutiliser sur téléphone les destinations du dock PC et corriger le menu étroit |
| V73 connexion | `api/auth/login/route.js`, `lib/server/identity-badges.js`, contrôle V73 | Corriger l'import inexistant `identityBadgesForUser` qui arrêtait Turbopack |
| Intégration contrôles | `package.json` | Exécuter les deux contrôles dans `prebuild` et `check:sociality` |

## Vérification de compatibilité avec le commit fourni

La source GitHub `src/app/page.js` du commit `b3db1dd` contient :
- les quatre destinations PC `Accueil`, `Réels`, `Messages`, `Profil` ;
- les classes `.sociality-desktop-dock-item` et `.sociality-mobile-dock-item` ;
- un groupe mobile parallèle avec `Découvrir` et `Notifications` ;
- `data-mobile-layout="native-v2"`.

Le layout du même commit importe déjà les feuilles V70 Top Bar, Mobile Native V1/V2
et le correctif unifié V72. Les fichiers CSS attendus sont fournis dans cette
archive pour que le patch soit autonome et cohérent.

## Défaut build ciblé

Le journal Vercel signale :
`Export identityBadgesForUser doesn't exist in target module`.

La route livrée importe maintenant la fonction depuis
`src/lib/server/identity-badges.js`, qui l'exporte. Le module renvoie une liste
vide lorsque la table ou une colonne facultative de badges n'est pas disponible,
mais laisse remonter les erreurs de connexion base de données non liées à ce
schéma optionnel.

## Garde-fous

- Aucun changement de mot de passe, session ou cookie n'est volontairement fait,
  hormis le raccordement de la donnée `identity_badges` déjà attendue par la réponse.
- Aucun rôle admin/modération n'est attribué par les badges ; ce sont des métadonnées d'affichage.
- Aucune migration SQL, purge ou suppression d'objet n'est incluse.
- Aucune dépendance du projet n'est ajoutée ou mise à jour.

## Limites des vérifications

Les tests des modules et les contrôles statiques sont inclus. Le build de production
complet, le déploiement Vercel et les essais réels Android/iOS doivent être validés
après l'application de cette archive sur le dépôt cible.
