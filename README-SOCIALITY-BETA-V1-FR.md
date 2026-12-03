# SOCIALITY — Bêta 1 (patch d'intégration)

Ce patch est basé sur l'archive GitHub `SOCIALITY-main` fournie dans cette conversation. Il réunit les corrections de publication vidéo Neon, les améliorations conversationnelles ALGO V46, la correction visuelle des Notes et l'installation PWA de SOCIALITY Bêta 1.

## Ce que contient le patch

### 1. Publication vidéo réelle
- Le texte provisoire « publication serveur volontairement désactivée » est retiré.
- Le Video Studio utilise enfin le callback `onPublish` déjà raccordé dans `page.js`.
- Après export, le bouton « Publier sur SOCIALITY » appelle le flux serveur : préparation du ticket, transfert direct vers Neon Object Storage, vérification du fichier, enregistrement PostgreSQL et relecture de la publication.
- Le bouton reste indisponible si le membre n'est pas connecté ou si aucun export n'existe.
- Une publication n'est annoncée comme réussie qu'après une réponse serveur contenant la publication relue.
- Les erreurs d'envoi restent visibles et l'export local est conservé.

### 2. Compatibilité Neon Object Storage
- Ajout dans `package.json` des paquets déjà présents dans le `package-lock.json` : `files-sdk`, `@aws-sdk/client-s3`, `@aws-sdk/s3-presigned-post` et `@aws-sdk/s3-request-presigner`, ainsi que les paquets Neon attendus par l'adaptateur.
- Ajout des fonctions S3 présignées et des contrôles d'intégrité média utilisés par les routes vidéo.
- Correction des `await` sur la création des URL présignées d'envoi et de lecture.
- Alignement du `package-lock.json` sur les dépendances déclarées.

Variables serveur Vercel à vérifier (ne jamais mettre leurs valeurs dans GitHub) :
- `DATABASE_URL`
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_ENDPOINT_URL_S3`
- `AWS_REGION`
- `NEON_STORAGE_BUCKET` (valeur habituelle : `uploads`)

Le navigateur envoie directement la vidéo vers Neon. Le bucket doit donc autoriser l'origine exacte du domaine SOCIALITY avec les méthodes `PUT`, `GET` et `HEAD`, ainsi que l'en-tête `Content-Type`. Si le CORS du bucket a déjà été configuré pour le domaine de production, ne le remplace pas. Le script `scripts/configure-neon-storage-cors.mjs` remplace toute la configuration CORS du bucket : ne le relancer qu'en sachant quelles origines doivent être conservées.

### 3. Notes dans Messages
- Le diagnostic de la vidéo montre une bande claire appliquée au dernier bloc de la section Messages par une ancienne règle globale de thème.
- La correction cible explicitement `.sociality-notes-panel` et sa bande `.sociality-note-strip` dans le style global de Messages : fond graphite, sans dégradé clair.
- Les cartes sont compactes (76 px), sombres, avec textes gris clairs ; le bouton « Ajouter une note + » et la fenêtre d'édition gardent leur fonction.
- La feuille Bêta 1 est importée après les styles de redesign afin que ses règles soient prises en compte.

### 4. ALGO conversationnel V46
- Le moteur V46 et les améliorations conversationnelles sont inclus : salutations, small talk, remerciements, rires, fins de conversation, contexte et réponses courtes.
- La mémoire Neon V44, ALGO Lab et les connaissances existantes sont conservés.
- Aucun fournisseur IA externe n'est appelé.

### 5. SOCIALITY PWA — Bêta 1
- Manifeste PWA avec nom, thème sombre, écran autonome, icônes de lancement et icône Apple Touch.
- Métadonnées Apple Web App pour l'ajout à l'écran d'accueil sur iPhone/iPad.
- Service worker et page hors ligne minimale.
- Invitation « Installer SOCIALITY · Bêta 1 » avec le vrai prompt d'installation des navigateurs compatibles.
- Instructions « Ajouter à l'écran d'accueil » pour Safari sur iPhone/iPad.
- Le service worker ne met jamais en cache `/api/`, les pages de connexion/inscription, ni les réponses privées. Les messages et les publications continuent de dépendre du serveur et d'une connexion Internet.

La PWA s'installe depuis le site HTTPS via le navigateur ; sur Edge/Chrome, utilise le bouton « Installer » ou le menu du navigateur. Sur Safari iPhone/iPad, le panneau guide vers « Partager → Sur l’écran d’accueil ». Ce patch ne crée pas un APK Android ni une application publiée dans un store.

## Installation GitHub

1. Extraire ce ZIP.
2. Ouvrir le dépôt GitHub SOCIALITY.
3. Choisir **Add file → Upload files**.
4. Déposer les fichiers extraits en conservant exactement leurs chemins (`src/...`, `public/...`, `scripts/...`).
5. Vérifier que `.env.local`, `node_modules`, `.next`, `.git` et les sauvegardes ne sont pas dans l'archive.
6. Commit les changements. Vercel lancera le build connecté à la branche configurée.

## Vérifications

Le patch ajoute `npm run check:beta:v1` et étend `check:sociality` / `prebuild` aux contrôles média V45, conversation ALGO V46 et Bêta 1.

Aucune migration Neon supplémentaire n'est introduite par ce patch : les migrations V38, V41 et V44 déjà appliquées restent la base. La disponibilité réelle de l'envoi en production dépend toutefois des variables Vercel et du CORS du bucket Neon.

## Limites de validation de cette archive

Les contrôles structurels et l'analyse de syntaxe JavaScript/JSX ont été exécutés. La tentative d'installation complète des dépendances dans l'environnement de préparation a été interrompue par une erreur DNS du registre npm (`EAI_AGAIN`), donc le build Next.js complet n'a pas pu être reproduit ici. Le build final Vercel et un essai de publication avec un compte SOCIALITY restent à confirmer après le commit.
