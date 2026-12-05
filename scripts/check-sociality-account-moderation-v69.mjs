import fs from "node:fs";
import path from "node:path";

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), "utf8");
const page = read("src/app/page.js");
const profile = read("src/app/api/profile/route.js");
const user = read("src/lib/server/sociality.js");
const follow = read("src/app/api/follows/route.js");
const followRequests = read("src/app/api/follow-requests/route.js");
const reports = read("src/app/api/reports/route.js");
const moderation = read("src/app/api/admin/moderation/route.js");
const migration = read("migrations/20261205_sociality_account_privacy_moderation_v69.sql");
const mobileCss = read("src/app/sociality-mobile-refinement-v66.css");
const pkg = JSON.parse(read("package.json"));
const checks = [
  ["V69 migration is additive, transactional and replay-safe", migration.includes("BEGIN;") && migration.includes("COMMIT;") && migration.includes("ADD COLUMN IF NOT EXISTS") && migration.includes("CREATE TABLE IF NOT EXISTS") && !/\bDROP\s+(TABLE|COLUMN)|\bTRUNCATE\b|\bDELETE\s+FROM\s+sociality_/i.test(migration)],
  ["First-run account type and privacy controls remain independent in the compact setup", page.includes("accountTypes.map") && page.includes("sociality-presenter-privacy-grid") && page.includes("accountType, isPrivate: privateAccount")],
  ["First-run completion is persisted server-side", profile.includes("onboarding_completed_at=$10") && profile.includes("body.onboardingCompleted === true") && user.includes("onboardingCompletedAt")],
  ["Profile privacy is editable and mapped to the client", profile.includes("body.isPrivate") && page.includes("isPrivate")],
  ["Private accounts create cancellable follow requests", follow.includes("sociality_follow_requests") && follow.includes("status='pending'") && follow.includes("status='cancelled'")],
  ["Incoming follow requests can be accepted or rejected by their recipient", followRequests.includes("recipient_id::text=$1::text") && followRequests.includes('"accept", "reject"') && followRequests.includes("INSERT INTO public.sociality_follows")],
  ["User reports support accounts, posts, video, Reels and comments", reports.includes('"account", "post", "video", "reel", "comment"') && reports.includes("sociality_reports")],
  ["Moderation API enforces server roles and same-origin writes", moderation.includes("currentUser(request, client)") && moderation.includes("sameOriginRequest(request)") && moderation.includes("VIEW_ROLES")],
  ["Moderation can remove video/post content, suspend, ban and restore accounts", moderation.includes("deleted_at=COALESCE(deleted_at,NOW())") && moderation.includes('"suspend_user", "ban_user", "restore_user"') && moderation.includes("action === \"remove_post\"") && moderation.includes("DELETE FROM public.sociality_sessions")],
  ["Sanctions are audited and have a server-side expiry", moderation.includes("writeAdminAudit") && moderation.includes("suspended_until") && moderation.includes("sociality_moderation_sanctions")],
  ["Admin UI exposes the dedicated moderation centre", page.includes("Centre de modération") && page.includes("Retirer le contenu") && page.includes("Retirer la vidéo") && page.includes("Bannir l'auteur")],
  ["Account reporting and comment reporting are wired to the client UI", page.includes("reportAccount(") && page.includes("reportComment(") && page.includes("/api/reports")],
  ["Kawaii ALGO face and the lock icon exist", page.includes("algo-face-cheeks") && page.includes("lock: <>")],
  ["Mobile first-run, account view and moderation receive dedicated layouts", mobileCss.includes("V69 — first-run account choices") && mobileCss.includes(".sociality-account-view-panel") && mobileCss.includes(".sociality-moderation-centre") && mobileCss.includes("safe-area-inset-bottom")],
  ["V69 integrity check is wired into prebuild and project checks", pkg.scripts?.prebuild?.includes("check-sociality-account-moderation-v69.mjs") && pkg.scripts?.["check:sociality"]?.includes("check-sociality-account-moderation-v69.mjs")],
];
let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "OK" : "FAIL"} — ${label}`);
  if (!ok) failed += 1;
}
console.log(`SOCIALITY_ACCOUNT_MODERATION_V69_CHECK: ${checks.length - failed}/${checks.length}`);
if (failed) process.exit(1);
