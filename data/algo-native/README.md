# Données ALGO — corpus vide volontairement

Aucun message privé, aucune conversation SOCIALITY et aucun texte tiers non vérifié n'est inclus dans ce dossier.

Chaque ligne de `train.jsonl` ou `validation.jsonl` doit être un objet JSON :

```json
{"text":"Texte dont SOCIALITY possède les droits d'utilisation.","source":"nom du corpus ou référence", "license":"CC-BY-4.0 ou licence documentée"}
```

Ne charge pas de données personnelles, de conversations privées, de mots de passe, d'adresses ou de contenus dont la licence n'autorise pas l'entraînement. Garde un registre externe des licences, versions, dates de collecte et opérations de nettoyage.
