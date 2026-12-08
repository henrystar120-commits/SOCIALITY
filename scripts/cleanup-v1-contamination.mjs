/**
 * Restore guard for repositories where the standalone Sociality V1 starter
 * was uploaded over the established SOCIALITY application.
 *
 * Only exact V1-only paths are removed. The established SOCIALITY app, its
 * existing API routes, auth modules, assets, migrations, and user data are
 * not modified. This runs before `next build` via the npm prebuild hook.
 */
import { rm, lstat } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const v1OnlyPaths = [
  "src/components",
  "src/lib/auth.js",
  "src/lib/client-upload.js",
  "src/lib/db.js",
  "src/lib/feed.js",
  "src/lib/http.js",
  "src/lib/media-storage.js",
  "src/lib/social.js",
  "src/app/api/admin/reports",
  "src/app/api/admin/users",
  "src/app/api/comments",
  "src/app/api/media/[id]/complete",
  "src/app/api/users/[id]",
  "migrations/001_initial_schema.sql",
  "migrations/002_social_platform.sql",
  "scripts/check-sociality-v1-build-fix.mjs",
  "scripts/check-sociality-v1.mjs",
  "scripts/migrate.js",
  "public/icon.svg",
  "public/manifest.json",
  "tailwind.config.js",
  "DELIVERY-NOTES-FR.md",
  ".env.example",
];

const removed = [];
for (const relative of v1OnlyPaths) {
  const absolute = path.join(root, relative);
  try {
    await lstat(absolute);
    await rm(absolute, { recursive: true, force: true });
    removed.push(relative);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
}

console.log(
  removed.length
    ? `SOCIALITY_RECOVERY_CLEANUP: ${removed.length} artefact(s) V1 isolés retirés.`
    : "SOCIALITY_RECOVERY_CLEANUP: aucun artefact V1 isolé détecté.",
);
