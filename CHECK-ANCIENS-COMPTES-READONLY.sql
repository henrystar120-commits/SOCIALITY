-- Lecture seule : ne modifie aucune table ni aucun compte.
SELECT
  to_regclass('public.sociality_users') AS table_anciens_comptes,
  to_regclass('public.sociality_sessions') AS table_anciennes_sessions,
  to_regclass('public.users') AS table_starter_v1;

SELECT COUNT(*) AS nombre_anciens_comptes
FROM public.sociality_users;
