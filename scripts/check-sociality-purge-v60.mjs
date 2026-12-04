import { readFile } from "node:fs/promises";

const route = await readFile(new URL("../src/app/api/admin/posts/purge/route.js", import.meta.url), "utf8");
const page = await readFile(new URL("../src/app/admin/purge-publications/page.js", import.meta.url), "utf8");
const checks = [
  ["API réservée aux rôles admin", route.includes('new Set(["admin", "super_admin"])')],
  ["Contrôle d'origine des requêtes destructrices", route.includes("if (!sameOrigin(request))")],
  ["Phrase de confirmation obligatoire", route.includes('"SUPPRIMER TOUTES LES PUBLICATIONS"')],
  ["Protection contre un décompte périmé", route.includes("POST_COUNT_CHANGED") && route.includes("postIds.length !== expectedPostCount")],
  ["Suppression physique de toutes les publications", route.includes("DELETE FROM public.sociality_posts")],
  ["Suppression des commentaires et réactions", route.includes("DELETE FROM public.sociality_comments") && route.includes("DELETE FROM public.sociality_reactions")],
  ["Suppression des médias originaux", route.includes("DELETE FROM public.sociality_post_media")],
  ["Nettoyage des fichiers originaux et dérivés", route.includes("deleteMediaObject") && route.includes("deleteProcessedVideoObjects")],
  ["Journalisation administrative", route.includes("writeAdminAudit") && route.includes("all_publications_purged")],
  ["Écran d'aperçu et double confirmation", page.includes("Actualiser le décompte") && page.includes("window.confirm")],
  ["Préservation explicite des Stories et des comptes", page.includes("Stories seront conservés")],
];

for (const [label, passed] of checks) {
  process.stdout.write(`${passed ? "PASS" : "FAIL"} ${label}\n`);
}
const failed = checks.filter(([, passed]) => !passed);
process.stdout.write(`\n${checks.length - failed.length}/${checks.length} contrôles réussis.\n`);
if (failed.length) process.exitCode = 1;
