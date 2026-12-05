-- SOCIALITY — diagnostic Discover V35 (LECTURE SEULE)
-- À exécuter dans Neon SQL Editor après la migration V35.
-- Ne lit aucune ligne utilisateur et ne modifie aucune donnée.

WITH required_tables(table_name, purpose) AS (
  VALUES
    ('sociality_posts', 'Posts'),
    ('sociality_reactions', 'Réactions'),
    ('sociality_comments', 'Commentaires'),
    ('sociality_follows', 'Abonnements'),
    ('sociality_users', 'Profils auteurs'),
    ('sociality_sessions', 'Sessions'),
    ('sociality_discover_hidden_posts', 'Masquage Discover'),
    ('sociality_profile_field_privacy', 'Confidentialité des profils'),
    ('sociality_user_identity_badges', 'Badges publics')
)
SELECT r.purpose,
       r.table_name,
       to_regclass('public.' || r.table_name) IS NOT NULL AS table_present
  FROM required_tables r
 ORDER BY r.table_name;

WITH required_columns(table_name, column_name, purpose) AS (
  VALUES
    ('sociality_posts','id','Posts'),
    ('sociality_posts','author_id','Posts'),
    ('sociality_posts','content','Posts'),
    ('sociality_posts','post_type','Posts'),
    ('sociality_posts','visibility','Posts'),
    ('sociality_posts','status','Posts'),
    ('sociality_posts','deleted_at','Posts'),
    ('sociality_posts','created_at','Posts'),
    ('sociality_reactions','post_id','Réactions'),
    ('sociality_reactions','user_id','Réactions'),
    ('sociality_reactions','reaction','Réactions'),
    ('sociality_reactions','created_at','Réactions'),
    ('sociality_comments','post_id','Commentaires'),
    ('sociality_follows','follower_id','Abonnements'),
    ('sociality_follows','following_id','Abonnements'),
    ('sociality_users','username','Profils'),
    ('sociality_users','display_name','Profils'),
    ('sociality_users','avatar_url','Profils'),
    ('sociality_users','bio','Profils'),
    ('sociality_users','status','Profils'),
    ('sociality_users','account_type','Profils'),
    ('sociality_users','subscription_tier','Profils'),
    ('sociality_users','verification_status','Profils'),
    ('sociality_users','is_private','Profils'),
    ('sociality_discover_hidden_posts','user_id','Masquage Discover'),
    ('sociality_discover_hidden_posts','post_id','Masquage Discover'),
    ('sociality_profile_field_privacy','user_id','Confidentialité'),
    ('sociality_profile_field_privacy','field_key','Confidentialité'),
    ('sociality_profile_field_privacy','visibility','Confidentialité'),
    ('sociality_user_identity_badges','user_id','Badges'),
    ('sociality_user_identity_badges','badge_key','Badges'),
    ('sociality_user_identity_badges','granted_at','Badges'),
    ('sociality_user_identity_badges','expires_at','Badges')
)
SELECT r.purpose,
       r.table_name,
       r.column_name,
       (c.column_name IS NOT NULL) AS column_present
  FROM required_columns r
  LEFT JOIN information_schema.columns c
    ON c.table_schema = 'public'
   AND c.table_name = r.table_name
   AND c.column_name = r.column_name
 ORDER BY r.table_name, r.column_name;

SELECT current_database() AS database_name,
       current_schema() AS active_schema,
       current_setting('transaction_read_only') AS read_only,
       to_regclass('public.sociality_neon_migration_ledger') AS migration_ledger;
