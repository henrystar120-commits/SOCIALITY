SOCIALITY — PACK CUMULATIF V27 → V35
Réparation des fonds, préférences synchronisées, médias, Stories et Discover

OBJECTIF
Ce ZIP est un patch cumulatif à fusionner dans le dépôt SOCIALITY existant. Il reprend les fichiers utiles des évolutions V27, V29, V30, V31, V32, V33 et V34, puis ajoute la réparation V35. Il ne s'agit pas d'un nouveau projet et il ne remplace pas la configuration de déploiement.

CORRECTIONS EFFECTUÉES
1. Fond d'écran et thèmes
- Les ambiances globales reprennent la priorité sur les anciennes surfaces de page qui pouvaient cacher le fond.
- Les choix « Couronne », « City », « Minimal », « City Night » et les styles prêts à l'emploi deviennent explicitement globaux lorsqu'ils sont sélectionnés.
- Le style « Minimal » utilisait une simple variante de dégradé au lieu du fond architectural ; la branche image est réparée. Les deux fonds statiques réellement référencés par la page (ville et couronne) sont maintenant inclus dans le ZIP.
- La palette de surfaces est harmonisée : clair (#F3F4F5 / #FFFFFF / #F7F8FA, texte #17191D, secondaire #646B75, bordure #DFE2E7) et sombre (#08090B / #101216 / #15191F, texte #F8F9FA, secondaire #A3A9B2, bordure #292F38).
- Le téléversement d'un fond détecte le vrai format depuis la signature binaire du fichier, au lieu de dépendre uniquement du type MIME annoncé par le navigateur.
- La lecture du fond vérifie le type, la taille et la signature avant de servir les octets.

2. Stories
- Le ZIP réintègre les routes de lecture des médias et des pistes audio Stories qui manquaient au paquet V34.
- Il conserve les routes de publication, consultation, vues, amis proches, réponses interactives, audio, suppression et Stories à la une.
- Les routes signalent désormais la migration consolidée V35 lorsqu'une table ou une colonne requise manque.

3. Discover et PostgreSQL
- La route Discover et sa route de masquage sont incluses.
- Le diagnostic `/api/health/social-features` vérifie les tables et colonnes des médias, des Stories, de Discover et des tables de base posts/réactions/commentaires/abonnements.
- Le diagnostic donne le nom de la base, le schéma SQL courant et le search_path (aucun secret n'est exposé).
- V35 répare une lacune importante des migrations V32/V34 : elles utilisaient `sociality_stories.expires_at` et `created_at` sans garantir que ces colonnes existaient. V35 les ajoute avant de créer les index.
- V35 crée aussi un petit registre `sociality_schema_migrations` pour signaler que cette réparation consolidée a bien été appliquée.

4. Conservation des données
- Les migrations V27/V29/V31/V32/V33/V34 historiques sont conservées dans le ZIP avec V35.
- V35 est additive et idempotente : `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS` et index `IF NOT EXISTS`.
- Aucune instruction DROP ou TRUNCATE n'est présente. Aucun compte, post, message, story ou média existant n'est effacé.
- Les anciens horodatages non nuls sont conservés. Les timestamps nuls des Stories sont complétés de façon déterministe.

INSTALLATION — NE PAS REPARTIR DE ZÉRO
A. GitHub
1. Fais une sauvegarde du dépôt actuel (ou crée une branche de sauvegarde).
2. Ouvre le dépôt SOCIALITY sur GitHub.
3. Choisis « Add file → Upload files ».
4. Extrais le ZIP sur ton ordinateur, puis téléverse tous les fichiers et dossiers en gardant exactement leur arborescence.
5. Valide avec « Commit changes ». Ne supprime pas les autres fichiers du dépôt.

B. Neon — étape obligatoire
1. Ouvre le projet Neon réellement utilisé par le déploiement Vercel de SOCIALITY (même projet, même branche et même base).
2. Ouvre le SQL Editor.
3. Exécute uniquement, pour cette réparation, le fichier :
   `migrations/20261129_sociality_storage_integrity_v35.sql`
4. Vérifie que la requête se termine par `COMMIT` sans erreur.
5. Ne lance pas les anciennes migrations V27/V29/V31/V32/V33/V34 après V35 : leur schéma est couvert par V35. Elles sont conservées dans le ZIP comme historique et pour retrouver l'ordre des évolutions.
6. V30 concerne les métadonnées des conversations de groupe. Ne l'exécute que si cette fonctionnalité est utilisée et que cette migration n'a jamais été appliquée. Elle est indépendante de la réparation V35.

C. Vérification
1. Attends la fin du déploiement GitHub/Vercel.
2. Connecte-toi à SOCIALITY dans le même navigateur.
3. Ouvre `/api/health/social-features`.
4. Vérifie `migrationV35Ready`, `profileMedia.ready`, `deepPersonalizationMedia.ready`, `stories.ready` et `discover.ready`.
5. Si `missingTables` ou `missingColumns` mentionne `sociality_posts`, `sociality_reactions`, `sociality_comments` ou `sociality_follows`, le schéma de base V1–V26 est incomplet dans cette base : V35 ne fabrique volontairement pas ces tables métier et ne doit pas inventer ou réinitialiser leur contenu.

PRÉREQUIS ET LIMITES À CONNAÎTRE
- La migration V35 requiert les tables de base `sociality_users` et `sociality_stories`. Les tables de base de Discover (`sociality_posts`, `sociality_reactions`, `sociality_comments`, `sociality_follows`) doivent aussi exister pour que Discover fonctionne.
- Les API du projet doivent déjà utiliser le helper serveur existant `src/lib/server/sociality.js` et la connexion PostgreSQL/Neon existante. Ce fichier, les variables d'environnement et la configuration Vercel/Cloudflare ne sont volontairement pas remplacés par ce ZIP.
- Les médias binaires restent stockés en PostgreSQL BYTEA dans cette version : fonds 3 Mo, avatar/bannière 5 Mo, médias Stories/audio 4 Mo. Cela convient à une bêta de petite taille, mais ne remplace pas un stockage objet R2/S3 à grande échelle.
- Le Video Studio conserve ses fonctions locales et son export local. La publication vidéo serveur n'est pas activée artificiellement : elle nécessite un stockage objet réellement configuré.
- Les fichiers de déploiement ne contiennent ni `.env`, ni clé privée, ni `node_modules`, ni `.git`.

TESTS ET TRANSPARENCE
Le ZIP inclut les contrôles V34 existants et un nouveau contrôle statique V35. Les routes et le SQL ont été revus dans le cadre de cette livraison. Le build Next/Vercel, l'application de la migration sur ta base Neon et les stories/discover en production doivent encore être validés dans TON environnement : je n'ai pas accès à tes identifiants Neon/Vercel et je ne peux donc pas prétendre avoir appliqué la migration ou déployé le site.
