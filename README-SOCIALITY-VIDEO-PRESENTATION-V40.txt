SOCIALITY — PATCH V40 · PRÉSENTATION DES VIDÉOS
================================================

PATCH INCRÉMENTAL
-----------------
Ce correctif est prévu pour être ajouté après SOCIALITY V39 (patch vidéo / arrière-plan).
Il ne remplace pas le projet complet et ne modifie ni les routes de publication, ni Neon,
ni le schéma de base de données, ni les paramètres de stockage.

FICHIERS À REMPLACER
--------------------
src/app/page.js
src/app/sociality-redesign.css

MODIFICATIONS
-------------
1. Fil d'actualité : les publications vidéo disposent maintenant d'un lecteur intégré au
   design SOCIALITY : média au premier plan, barre de lecture discrète, temps écoulé,
   contrôle du son, lecture/pause et plein écran.
2. Lecture automatique uniquement lorsque la vidéo est suffisamment visible dans le fil.
   La lecture démarre sans son, boucle, puis s'arrête quand la publication sort de l'écran.
   Une seule vidéo du fil peut être lancée automatiquement à la fois.
3. Les commandes du lecteur restent utilisables manuellement. Le lecteur respecte le choix
   système « réduire les animations » en ne lançant pas la lecture automatique.
4. Les vidéos conservent leur cadrage : le lecteur utilise object-fit: contain et une hauteur
   maximale adaptée à l'écran au lieu de couper systématiquement l'image.
5. Pour les publications vidéo, la légende, le lieu et les tags apparaissent sous le média,
   selon une hiérarchie de fil social plus naturelle. Les publications photo gardent leur
   présentation actuelle.
6. Le fil Réels et la fenêtre de lecture des Réels préservent également l'image complète
   de la vidéo au lieu de la recadrer avec object-fit: cover.
7. Le lecteur utilise l'URL du premier média comme solution de repli lorsque post.image
   n'est pas renseigné mais que post.mediaItems[0].url existe.

INSTALLATION
------------
1. Ouvre le dépôt GitHub SOCIALITY.
2. Choisis Add file → Upload files.
3. Extrais ce ZIP puis téléverse les deux fichiers en conservant exactement les chemins.
4. Accepte le remplacement des deux fichiers existants et valide le commit.
5. Laisse Vercel effectuer le déploiement automatique.

TESTS EFFECTUÉS ICI
-------------------
- Analyse syntaxique JSX / JavaScript : OK (0 erreur de syntaxe).
- scripts/check-vercel-runtime.mjs : OK (39 points d'entrée contrôlés).
- scripts/check-sociality-integrity.mjs : OK.
- Contrôle de l'équilibre des blocs CSS : OK.

LIMITES DE VALIDATION
---------------------
Le build Next.js complet et les essais de lecture dans un navigateur connecté à la production
n'ont pas été exécutés dans cet environnement. La lecture automatique dépend des règles du
navigateur ; elle est donc muette au départ et un bouton de lecture manuel est toujours fourni.
