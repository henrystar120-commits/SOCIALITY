# SOCIALITY V77 — STARTUP / BOOT REPAIR

Correctif ciblé à appliquer **sur le dépôt SOCIALITY V76 déjà installé**.

## Symptôme traité
L'application reste bloquée sur « Connexion sécurisée et synchronisation du fil… ».

## Changements
- L'écran de démarrage n'attend plus la fin du chargement du fil et des conversations : l'interface s'affiche dès que l'hydratation locale et la vérification de session sont terminées.
- La restauration locale dispose d'un délai de secours de 3 secondes si IndexedDB ou un média local ne répond pas.
- Les requêtes API ont un délai maximal par défaut de 12 secondes. Une requête lente échoue proprement au lieu de laisser l'interface attendre indéfiniment. Les appels peuvent remplacer `timeoutMs` ou fournir leur propre `signal`.
- Les chargements de données continuent en arrière-plan ; ce correctif ne supprime ni les routes ni les données.

## Installation
Décompresser à la racine du projet SOCIALITY, en conservant les chemins `SOCIALITY-main/src/...`, remplacer les deux fichiers, puis envoyer les modifications sur GitHub pour déclencher Vercel.

## Fichiers modifiés
- `src/app/page.js`
- `src/lib/client/sociality-api.js`

## Validation locale effectuée
- `node --check src/lib/client/sociality-api.js` : réussi.
- Le build Next.js complet n'a pas été exécuté dans cet environnement. Après installation, vérifier le build Vercel puis le chargement réel avec session connectée et déconnectée.

Ce correctif empêche l'écran de démarrage de rester affiché à cause de plusieurs chargements secondaires bloqués. Il ne peut pas réparer une panne réelle de Neon ou de Vercel ; dans ce cas, l'interface s'ouvre et les données indisponibles affichent une erreur au lieu de bloquer tout le site.
