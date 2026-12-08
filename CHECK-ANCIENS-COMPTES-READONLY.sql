-- Vérification strictement en lecture seule : aucune table ni donnée n'est modifiée.
SELECT
  to_regclass('public.sociality_users') AS table_des_anciens_comptes,
  to_regclass('public.sociality_sessions') AS table_des_anciennes_sessions,
  to_regclass('public.users') AS table_generique_du_starter_v1;

-- Si sociality_users existe, ce compteur indique les comptes conservés dans
-- l'architecture SOCIALITY historique.
SELECT COUNT(*) AS nombre_anciens_comptes
FROM public.sociality_users;
