# SOCIALITY V107 — Full Repair (GitHub, sans PowerShell)

Ce ZIP est un **patch à déposer dans le dépôt SOCIALITY existant**. Ce n'est pas une archive qui remplace tout le projet. Les chemins sont relatifs à la racine du dépôt (`package.json`, `src/`, `scripts/`). Il cible la branche `main` et le code SOCIALITY V106 actuellement présent sur GitHub.

## Installation — deux opérations

### 1. Neon d'abord

1. Ouvre le projet Neon utilisé par Vercel, sur la branche `production`.
2. Ouvre **SQL Editor**.
3. Copie tout le contenu de `migrations/20261207_sociality_hardening_v107.sql` (ou du fichier séparé `SOCIALITY-V107-NEON.sql`) et exécute-le.
4. Vérifie que Neon indique que la requête s'est terminée sans erreur.

La migration est transactionnelle et conçue pour être rejouée. Elle ajoute le limiteur d'authentification, répare/complète le stockage BETA V49 et crée des index. Elle ne supprime pas les comptes, publications, messages ou médias.

### 2. GitHub ensuite

1. Télécharge et **extrais** ce ZIP sur ton ordinateur.
2. Ouvre le dépôt `henrystar120-commits/SOCIALITY` sur GitHub, branche `main`.
3. Choisis **Add file → Upload files**.
4. Fais glisser les fichiers et dossiers extraits (`.github`, `scripts`, `src`, `migrations`, ainsi que les fichiers README/AUDIT) à la racine du dépôt. Accepte la fusion des dossiers existants et le remplacement des fichiers portant le même chemin.
5. Valide le commit. Ne téléverse pas uniquement le ZIP : GitHub doit recevoir les fichiers et conserver leur arborescence.

Le workflow GitHub Actions `SOCIALITY V107 — apply patch` se lance automatiquement. Il applique les changements aux fichiers V106, exécute le contrôle V107, puis enregistre les modifications dans un commit `fix(sociality): apply V107 full repair`. Aucun script PowerShell ni commande locale n'est requis.

## Si GitHub refuse le commit automatique

Dans le dépôt : **Settings → Actions → General → Workflow permissions → Read and write permissions → Save**. Puis ouvre **Actions**, sélectionne `SOCIALITY V107 — apply patch` et lance **Run workflow**.

## Contenu du correctif

- Limitation des tentatives de connexion et d'inscription, avec empreintes HMAC des identifiants/IP, avant le calcul PBKDF2.
- Refus des mots de passe courants/faibles pour les nouvelles inscriptions et réponse d'authentification plus uniforme.
- Contrôle strict de l'origine sur les routes API qui modifient des données.
- Protection des diagnostics de santé et masquage des détails PostgreSQL dans les réponses publiques.
- Centre BETA : les retours V49 ne dépendent plus des statistiques du worker vidéo V48.
- Fil : un 404 générique d'une réaction/commentaire ne supprime plus automatiquement la publication.
- ALGO : le compositeur reste accessible depuis Brain, Personnalité et Lab.
- Nettoyage borné des sessions expirées, index de recherche insensible à la casse et index complémentaires.
- Audit en lecture seule des copies divergentes du dépôt.

## Limites connues

Le rapport source signale aussi des chantiers plus larges : découpage complet de `src/app/page.js`, fusion des CSS, suppression des copies historiques, choix définitif entre outils de build et augmentation du pool PostgreSQL. Ils ne sont pas faits automatiquement dans V107 : les modifier sans tests navigateur/charge risquerait de casser des fonctionnalités existantes.

Le contrôle V107 vérifie la structure, plusieurs comportements ciblés et la syntaxe JavaScript des routes/modules. Le build Next.js complet, les tests sur Neon réel et les tests navigateur ne sont pas exécutés par ce ZIP ; Vercel devra effectuer son build après le commit V107.

**Ordre impératif : exécuter la migration Neon avant de déposer le patch GitHub**, car les routes V107 utilisent la nouvelle table `sociality_auth_rate_limits`.
