# SOCIALITY — ALGO CORE V46 · Intelligence conversationnelle

## Ce que contient cette mise à jour

Ce patch ajoute une couche conversationnelle procédurale à ALGO CORE V44, sans fournisseur IA externe et sans nouvelle migration Neon.

### ALGO CORE V46

- Reconnaît davantage d'ouvertures de conversation : « yo », « salut », « bonjour », « comment tu vas ? », « quoi de neuf ? », « tu fais quoi ? », « je veux discuter », etc.
- Gère les remerciements, compliments, excuses, rires, formules de départ et échanges de courtoisie.
- Distingue certaines réponses de bien-être positives ou négatives et répond avec tact, sans prétendre diagnostiquer l'état émotionnel de la personne.
- Suit les réponses courtes « oui », « non », « d'accord » lorsqu'ALGO vient de poser une question.
- Conserve le sujet récent et produit des relances adaptées aux messages de suivi.
- Varie les formulations selon la personnalité et l'historique de la conversation.
- Conserve la recherche de connaissances, les réponses techniques, les calculs simples et le mode de clarification lorsqu'une demande est trop vague.
- Fusionne les connaissances officielles embarquées avec les connaissances Neon actives. Une entrée désactivée explicitement dans Neon reste désactivée.
- Expose la version `2.0.0-conversational` dans la réponse de l'API.

Le moteur reste procédural : il combine intentions, règles explicables, variantes de réponse et contexte récent. Ce n'est pas un grand modèle de langage et il ne s'entraîne pas automatiquement sur les conversations. Les connaissances contrôlées restent modifiables dans ALGO LAB.

### Compatibilité vidéo V45 incluse

Ce patch reprend aussi les corrections nécessaires au précédent déploiement vidéo :

- dépendances `files-sdk` et AWS déclarées dans `package.json` et `package-lock.json` ;
- fonctions de transfert, signatures de tickets, URL présignées et vérification des médias dans `sociality-media.js` ;
- routes `video-upload` et `posts/media/[mediaId]` alignées sur ces exports ;
- contrôle structurel `check-sociality-media-v45.mjs` exécuté avant le build.

Cela corrige les erreurs de modules et d'exports observées dans les logs Vercel. Cela ne remplace pas un test réel de publication vidéo en production.

## Installation GitHub

1. Extraire le ZIP dans un dossier temporaire.
2. Ouvrir le dépôt GitHub `SOCIALITY`.
3. Choisir **Add file → Upload files**.
4. Glisser les fichiers extraits en conservant leur arborescence (`package.json` et `package-lock.json` à la racine, les autres dans `scripts/`, `src/`, etc.).
5. Valider avec **Commit changes**.

Ne téléverser aucun `.env.local`, secret, fichier `node_modules`, dossier `.git` ou archive de sauvegarde.

## Vérifications après extraction locale

Depuis la racine du projet :

```powershell
npm.cmd run check:sociality
npm.cmd run build
```

`check:sociality` inclut le contrôle V45 des médias et le contrôle conversationnel V46. Le build complet doit réussir avant de considérer le déploiement comme validé.

## Neon et configuration

- Aucune migration Neon V46 n'est nécessaire.
- Les tables et l'historique ALGO V44 sont réutilisés.
- Les messages continuent d'être enregistrés dans les tables ALGO existantes ; le mode de dialogue et la version du moteur sont ajoutés aux métadonnées JSONB déjà prévues.
- Les variables d'environnement Neon Object Storage déjà configurées dans Vercel doivent rester présentes. Ne partage jamais leurs valeurs.

## Limites de validation

Les contrôles structurels V41, V44, V45 et V46 ainsi que les vérifications syntaxiques JS/JSX ont été exécutés avec succès lors de la préparation du patch. Le build Next.js complet et un test de publication/lecture vidéo sur le déploiement Vercel n'ont pas été exécutés dans cet environnement. Ils doivent être confirmés après installation et déploiement.
