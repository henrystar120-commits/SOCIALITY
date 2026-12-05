import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');
let passed = 0;
const check = (label, condition) => {
  assert.ok(condition, label);
  passed += 1;
  console.log(`✅ ${label}`);
};

const [migration, notifications, notificationApi, sessionsApi, server, privacy, profileApi,
  publicProfileApi, clientApi, follows, followRequests, reactions, comments, messages, page] = await Promise.all([
  read('migrations/20261205_sociality_notifications_profile_sessions_v71.sql'),
  read('src/lib/server/notifications.js'),
  read('src/app/api/notifications/route.js'),
  read('src/app/api/account/sessions/route.js'),
  read('src/lib/server/sociality.js'),
  read('src/lib/server/profile-privacy.js'),
  read('src/app/api/profile/route.js'),
  read('src/app/api/users/[username]/route.js'),
  read('src/lib/client/sociality-api.js'),
  read('src/app/api/follows/route.js'),
  read('src/app/api/follow-requests/route.js'),
  read('src/app/api/posts/[id]/reaction/route.js'),
  read('src/app/api/posts/[id]/comments/route.js'),
  read('src/app/api/conversations/[id]/messages/route.js'),
  read('src/app/page.js'),
]);

check('V71 est additive et protège les tables centrales requises', migration.includes('BEGIN;') && migration.includes('COMMIT;') && migration.includes('to_regclass(\'public.sociality_users\')') && migration.includes('to_regclass(\'public.sociality_sessions\')'));
check('Les champs facultatifs pronoms et anniversaire sont créés côté serveur', migration.includes('ADD COLUMN IF NOT EXISTS pronouns TEXT') && migration.includes('ADD COLUMN IF NOT EXISTS birthday DATE'));
check('Les champs personnels sont privés par défaut', privacy.includes("pronouns: 'private'") && privacy.includes("birthday: 'private'"));
check('Les champs personnels sont soumis aux règles de confidentialité lors de la lecture publique', privacy.includes("privacy.canView('pronouns')") && privacy.includes("privacy.canView('birthday')") && publicProfileApi.includes('u.pronouns, u.birthday'));
check('La modification du profil valide les champs et les enregistre dans Neon', profileApi.includes('pronouns=$10, birthday=$11::date') && profileApi.includes('birthdayValid') && profileApi.includes('pronouns.length > 40'));
check('Le client normalise les champs pronoms et anniversaire', clientApi.includes('pronouns: user.pronouns || ""') && clientApi.includes('birthday: user.birthday'));
check('Le centre de notifications est persistant et indexé', migration.includes('CREATE TABLE IF NOT EXISTS public.sociality_notifications') && migration.includes('sociality_notifications_recipient_created_v71_idx'));
check('Les préférences de notifications sont conservées par compte', migration.includes('CREATE TABLE IF NOT EXISTS public.sociality_notification_preferences') && notifications.includes('defaultNotificationSettings'));
check('Les écritures de notifications utilisent un savepoint et ne cassent pas l’action sociale principale', notifications.includes('SAVEPOINT sociality_notification_write') && notifications.includes('ROLLBACK TO SAVEPOINT sociality_notification_write'));
check('Les routes de notifications protègent le compte connecté et autorisent lecture, préférences et nettoyage', notificationApi.includes('currentUser(request, client)') && notificationApi.includes('action === "read_all"') && notificationApi.includes('action === "preferences"') && notificationApi.includes('action === "clear_read"'));
check('Les identités des auteurs de notifications sont filtrées selon leur confidentialité', notificationApi.includes('getProfilePrivacyContexts') && notificationApi.includes('redactProfilePerson'));
check('Les événements de suivi créent les notifications correspondantes', follows.includes('type: "follow_request"') && follows.includes('type: "follow"') && followRequests.includes('type: "follow_accepted"'));
check('Les réactions, commentaires et messages génèrent des notifications sans copier le contenu privé du message', reactions.includes('type: "reaction"') && comments.includes('type: "comment"') && messages.includes('type: "message"') && migration.includes('Message bodies are never copied'));
check('Les notifications n’affichent pas le contenu des messages privés', !notifications.includes('input.message') && !notifications.includes('input.content'));
check('Les sessions enregistrent un libellé et une dernière activité côté serveur', migration.includes('device_label TEXT') && migration.includes('last_seen_at TIMESTAMPTZ') && server.includes('s.id::text AS session_id') && server.includes('last_seen_at=NOW()'));
check('Les sessions du compte sont listables et révocables uniquement par leur propriétaire', sessionsApi.includes('WHERE user_id=$1') && sessionsApi.includes('DELETE FROM public.sociality_sessions WHERE id=$1::uuid AND user_id=$2') && sessionsApi.includes('Utilise le bouton de déconnexion'));
check('Le profil expose pronoms et anniversaire avec contrôle de visibilité dans Modifier le profil', page.includes('Date d\'anniversaire') && page.includes('profileDraft.pronouns') && page.includes('profileDraft.birthday') && page.includes('["birthday", "Date d\'anniversaire"]'));
check('Le menu notifications est connecté au backend et propose un compteur non lus', page.includes('loadNotifications') && page.includes('/api/notifications?limit=30') && page.includes('notificationUnreadCount'));
check('Une page complète de notifications est accessible depuis le menu', page.includes('page === "Notifications"') && page.includes('Tout marquer comme lu'));
check('Les réglages de notification se synchronisent sur le serveur', page.includes('saveNotificationPreference') && page.includes('action: "preferences"'));
check('Le centre Sécurité présente les sessions connectées et la fermeture à distance', page.includes('Appareils et sessions connectés') && page.includes('revokeAccountSession') && page.includes('revokeOtherAccountSessions'));
check('L’intégration Qwen reste présente mais non activée par cette migration V71', page.includes('Autoriser Qwen pour mes conversations') && !migration.includes('QWEN_API_KEY'));
check('Les messages Premium V51 et le statut de paiement non vérifié sont conservés', page.includes('Les formules serveur seront visibles après application de la migration V51.') && page.includes('Statut du paiement non vérifié.'));

console.log(`\nSOCIALITY V71 : ${passed}/${passed} contrôles réussis.`);
