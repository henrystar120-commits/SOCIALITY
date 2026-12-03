-- SOCIALITY V44 — ALGO CORE procedural engine
-- Migration additive, idempotente et sans suppression de données existantes.
BEGIN;

DO $$
DECLARE
  user_id_type TEXT;
BEGIN
  IF to_regclass('public.sociality_users') IS NULL THEN
    RAISE EXCEPTION 'ALGO CORE V44 prerequisite missing: public.sociality_users';
  END IF;

  SELECT format_type(a.atttypid, a.atttypmod)
    INTO user_id_type
    FROM pg_attribute a
   WHERE a.attrelid = 'public.sociality_users'::regclass
     AND a.attname = 'id'
     AND NOT a.attisdropped;

  IF user_id_type IS NULL THEN
    RAISE EXCEPTION 'ALGO CORE V44 cannot determine sociality_users.id type';
  END IF;

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_algo_threads (
      id UUID PRIMARY KEY,
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      title VARCHAR(120) NOT NULL DEFAULT 'Nouvelle discussion',
      last_topic VARCHAR(100),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      archived_at TIMESTAMPTZ
    )
  $ddl$, user_id_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_algo_messages (
      id UUID PRIMARY KEY,
      thread_id UUID NOT NULL REFERENCES public.sociality_algo_threads(id) ON DELETE CASCADE,
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('user','assistant')),
      content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 6000),
      intent TEXT,
      confidence NUMERIC(4,3),
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  $ddl$, user_id_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_algo_preferences (
      user_id %1$s PRIMARY KEY REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
      revision INTEGER NOT NULL DEFAULT 1,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  $ddl$, user_id_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_algo_knowledge (
      knowledge_key TEXT PRIMARY KEY,
      title VARCHAR(160) NOT NULL,
      category VARCHAR(60) NOT NULL DEFAULT 'SOCIALITY',
      content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 6000),
      keywords TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      source_type TEXT NOT NULL DEFAULT 'official',
      created_by %1$s REFERENCES public.sociality_users(id) ON DELETE SET NULL,
      updated_by %1$s REFERENCES public.sociality_users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  $ddl$, user_id_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS public.sociality_algo_feedback (
      id UUID PRIMARY KEY,
      user_id %1$s NOT NULL REFERENCES public.sociality_users(id) ON DELETE CASCADE,
      message_id UUID REFERENCES public.sociality_algo_messages(id) ON DELETE SET NULL,
      rating TEXT NOT NULL CHECK (rating IN ('helpful','not_helpful')),
      note VARCHAR(500),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  $ddl$, user_id_type);
END $$;

CREATE INDEX IF NOT EXISTS sociality_algo_threads_user_updated_idx
  ON public.sociality_algo_threads(user_id, updated_at DESC)
  WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS sociality_algo_messages_thread_created_idx
  ON public.sociality_algo_messages(thread_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sociality_algo_knowledge_enabled_idx
  ON public.sociality_algo_knowledge(enabled, category, updated_at DESC);
CREATE INDEX IF NOT EXISTS sociality_algo_feedback_user_created_idx
  ON public.sociality_algo_feedback(user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS sociality_algo_feedback_user_message_uidx
  ON public.sociality_algo_feedback(user_id, message_id);
CREATE INDEX IF NOT EXISTS sociality_algo_messages_user_rate_idx
  ON public.sociality_algo_messages(user_id, role, created_at DESC);

INSERT INTO public.sociality_algo_knowledge
  (knowledge_key, title, category, content, keywords, source_type)
VALUES
  ('sociality-overview', 'SOCIALITY : présentation générale', 'SOCIALITY',
   'SOCIALITY est le réseau social de l’écosystème F&T. Les espaces principaux comprennent le fil d’actualité, Découvrir, les Réels, les profils et la messagerie. Les fonctions visibles peuvent évoluer selon la version déployée et les droits du compte.',
   ARRAY['sociality','réseau social','accueil','découvrir','réels','profil','messagerie','application'], 'official'),
  ('publishing-video', 'Publier une vidéo', 'PUBLICATION',
   'Pour publier une vidéo, prépare-la dans le compositeur ou le Video Studio, puis sélectionne le média et l’audience avant de confirmer. La publication réelle nécessite une session active, un transfert terminé vers le stockage configuré et une confirmation positive de l’API. Un aperçu local ou un export vidéo ne signifie pas que le contenu est publié. En cas d’échec, relève le message affiché et l’étape concernée ; ne partage jamais de jeton ou de secret.',
   ARRAY['vidéo','video','publier','publication','réel','reel','mp4','webm','stockage','neon','transfert'], 'official'),
  ('publishing-photo', 'Publier une photo', 'PUBLICATION',
   'Pour publier une photo, sélectionne le fichier dans le compositeur, ajoute éventuellement un texte ou des hashtags, choisis l’audience et confirme. Le média n’est publié que lorsque le serveur a confirmé son enregistrement et renvoyé une publication accessible. Si l’envoi échoue, vérifie le format, la taille et le message d’erreur.',
   ARRAY['photo','image','publier','publication','compositeur','audience'], 'official'),
  ('reels-playback', 'Réels : lecture et affichage', 'VIDEO',
   'Les Réels sont des vidéos courtes affichées dans un espace de lecture adapté. Le lecteur peut proposer lecture, pause, son, progression et plein écran selon l’interface déployée. Si une vidéo ne s’affiche pas, vérifie d’abord que sa publication est bien présente dans le fil et que son URL média répond correctement.',
   ARRAY['réels','reels','vidéo','lecteur','lecture','son','plein écran'], 'official'),
  ('stories-publishing', 'Stories : publier et consulter', 'STORIES',
   'Une story est un contenu temporaire. Pour diagnostiquer un souci, distingue la sélection du fichier, l’envoi, la confirmation de création et la lecture. La disponibilité et la durée de conservation dépendent des règles actuellement activées dans SOCIALITY.',
   ARRAY['story','stories','storys','publication story','story vidéo','story photo'], 'official'),
  ('profile-management', 'Profil : photo, bannière et informations', 'PROFIL',
   'Le profil regroupe le nom affiché, le pseudo, la biographie et les médias de profil. Les photos et bannières utilisent des flux de stockage distincts des simples champs de texte. Après un changement, vérifie l’aperçu puis actualise la page pour confirmer que la préférence est bien conservée côté serveur.',
   ARRAY['profil','avatar','photo de profil','bannière','bio','biographie','pseudo'], 'official'),
  ('recommendation-controls', 'Personnaliser les recommandations', 'ALGO',
   'Le classement des recommandations peut utiliser les centres d’intérêt explicitement choisis, les comptes suivis, les interactions dans SOCIALITY, la fraîcheur des publications et la diversité des créateurs. L’utilisateur peut réduire certains sujets ou choisir un affichage chronologique. Les préférences ne doivent pas inférer de données sensibles.',
   ARRAY['recommandation','algorithme','fil','pour toi','centres d’intérêt','personnalisation','chronologique'], 'official'),
  ('messaging-basics', 'Messagerie et conversations', 'MESSAGERIE',
   'La messagerie SOCIALITY distingue les conversations et leurs messages. Pour diagnostiquer un problème, précise si la conversation ne s’ouvre pas, si l’envoi échoue ou si les nouveaux messages n’apparaissent pas. Ne partage pas les messages privés d’autres personnes ni leurs informations personnelles.',
   ARRAY['message','messagerie','conversation','chat','envoyer','réception','réception message'], 'official'),
  ('account-security', 'Sécurité du compte', 'SÉCURITÉ',
   'Ne partage jamais ton mot de passe, tes codes de connexion, tes cookies de session ou les clés d’environnement. Pour un problème de connexion, utilise uniquement les écrans officiels de SOCIALITY. Les rôles administratifs et les badges publics sont attribués côté serveur et ne doivent pas être modifiables depuis l’inscription publique.',
   ARRAY['sécurité','confidentialité','mot de passe','connexion','session','administrateur','badge','rôle'], 'official'),
  ('algo-how-it-works', 'ALGO : moteur procédural', 'ALGO',
   'ALGO CORE fonctionne sans fournisseur IA externe. Il combine classification d’intentions, recherche dans une base de connaissances, contexte limité aux messages récents, préférences de personnalité et réponses composées à partir de règles. Il ne possède pas les capacités générales d’un grand modèle de langage et doit demander une précision lorsqu’il ne trouve pas de connaissance fiable.',
   ARRAY['algo','assistant','intelligence artificielle','moteur procédural','base de connaissances','contexte','personnalité'], 'official'),
  ('algo-privacy', 'ALGO : mémoire et confidentialité', 'ALGO',
   'Les conversations ALGO sont associées au compte connecté et stockées dans les tables dédiées à ALGO. L’utilisateur peut démarrer une nouvelle discussion. Les préférences de recommandations doivent rester limitées aux signaux nécessaires à cette fonction. Les conversations ne doivent pas servir à déduire des attributs sensibles ni à entraîner un modèle externe.',
   ARRAY['mémoire','conversation','historique','confidentialité','données','préférences'], 'official'),
  ('support-diagnostic', 'Préparer un diagnostic utile', 'ASSISTANCE',
   'Pour diagnostiquer un problème, indique la section utilisée, l’action tentée, le résultat attendu, le résultat observé et le texte exact de l’erreur. Ne transmets pas de mots de passe, clés privées, cookies, codes de sécurité ni données privées d’autres membres.',
   ARRAY['aide','support','erreur','diagnostic','bug','bloqué','bloquée','problème'], 'official')
ON CONFLICT (knowledge_key) DO NOTHING;

COMMENT ON TABLE public.sociality_algo_threads IS 'Conversations ALGO privées par compte SOCIALITY.';
COMMENT ON TABLE public.sociality_algo_messages IS 'Historique conversationnel ALGO ; accès limité au propriétaire du thread.';
COMMENT ON TABLE public.sociality_algo_preferences IS 'Préférences ALGO explicites et modifiables par le membre.';
COMMENT ON TABLE public.sociality_algo_knowledge IS 'Base de connaissances procédurale contrôlée ; modifications réservées au super-administrateur.';
COMMENT ON TABLE public.sociality_algo_feedback IS 'Retours explicites des utilisateurs sur les réponses ALGO.';

CREATE TABLE IF NOT EXISTS public.sociality_algo_migration_ledger (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  description TEXT NOT NULL
);
INSERT INTO public.sociality_algo_migration_ledger (version, description)
VALUES ('V44_ALGO_CORE', 'Moteur procédural, conversations, préférences, connaissances et retours')
ON CONFLICT (version) DO NOTHING;

COMMIT;
