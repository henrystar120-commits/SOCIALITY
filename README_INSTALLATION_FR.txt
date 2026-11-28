SOCIALITY V21 — DESIGN OG, GLASS & PERSONNALISATION

Fichiers du patch :
- src/app/page.js : intégration du fond couronne, contrôles de personnalisation (thème, palette, transparence/flou de navigation, typographie, densité, arrondi), sauvegarde locale de ces préférences et compétences supplémentaires d’ALGO. Le bouton central garde sa fonction de création mais son style rose est remplacé par un verre neutre. ALGO est masqué dans Réels.
- src/app/sociality-redesign.css : contrastes clair/sombre, accents OG, dock verre transparent, responsive mobile, apparence des icônes en lignes.
- public/sociality-crown-wallpaper.jpg : fond fourni, installé comme fond initial et modifiable depuis Personnalisation > Fond d’écran.

INSTALLATION GITHUB
1. Extraire le ZIP.
2. Dans le dépôt SOCIALITY, branche main, cliquer Add file > Upload files.
3. Téléverser les 3 fichiers en conservant leur arborescence exacte, puis Commit changes.

PRÉSERVATION
Aucune migration SQL, aucun changement Neon, aucune suppression de compte ou de publication. Les préférences visuelles se sauvegardent dans la sauvegarde locale actuelle du navigateur. Les comptes/posts de démonstration ne sont pas touchés par ce patch.

ALGO
ALGO reste le moteur local existant, sans fournisseur IA externe. Ce patch ajoute des commandes de personnalisation et des réponses ciblées. Il ne remplace pas le moteur existant par un faux chatbot et ne prétend pas être un LLM généraliste comparable à ChatGPT.

TESTS EFFECTUÉS
- Parse JSX/JavaScript via TypeScript transpileModule : aucun diagnostic de syntaxe.
- Analyse syntaxique CSS via PostCSS : réussie.
- Le build Next.js complet n’a pas pu être exécuté : l’installation npm hors-ligne n’avait pas les dépendances disponibles et la tentative en ligne a expiré.
