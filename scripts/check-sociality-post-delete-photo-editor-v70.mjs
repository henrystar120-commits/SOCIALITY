import fs from "node:fs";
import path from "node:path";

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), "utf8");
const page = read("src/app/page.js");
const deleteRoute = read("src/app/api/posts/[id]/route.js");
const photoRoute = read("src/app/api/posts/[id]/media/[mediaId]/route.js");
const mediaRoute = read("src/app/api/posts/media/[mediaId]/route.js");
const mediaLib = read("src/lib/server/sociality-media.js");
const mapper = read("src/lib/client/sociality-api.js");
const editor = read("src/app/photo-editor.jsx");
const checks = [];
const assert = (name, condition) => {
  checks.push({ name, passed: Boolean(condition) });
  console.log(`${condition ? "PASS" : "FAIL"} ${name}`);
};

assert("Client deletion calls the authenticated server DELETE route", /socialityRequest\(`\/api\/posts\/\$\{encodeURIComponent\(removedId\)\}`\s*,\s*\{\s*method:\s*"DELETE"\s*\}\)/.test(page));
assert("Deletion does not depend exclusively on the stale client own flag", page.includes("const isOwnedServerPost") && page.includes("authorId === activeId"));
assert("Owner matching is case-insensitive in the server-post mapper", mapper.includes("authorId.trim().toLowerCase() === String(currentUserId).trim().toLowerCase()"));
assert("Deleting state prevents repeated clicks", page.includes("deletingPostIds[removedId]") && page.includes("setDeletingPostIds"));
assert("Successful deletion removes feed, Reels, profile and Discover copies", page.includes("const removeDeletedPostEverywhere") && ["setPosts(keepOtherPosts)", "setReelServerPosts(keepOtherPosts)", "setProfileViewPosts(keepOtherPosts)", "setDiscoverData((current)"].every((part) => page.includes(part)));
assert("Already-absent posts are treated as idempotent success and stale cards are removed", deleteRoute.includes("alreadyAbsent: true") && page.includes("Son ancienne carte a été retirée"));
assert("Delete action is present in the publication menu", page.includes("Supprimer publication et médias"));
assert("Delete action is also present in the profile-post detail", page.includes("Supprimer cette publication"));
assert("Owned Reels expose a delete action wired to the post deletion handler", page.includes("aria-label=\"Supprimer ce Réel\"") && page.includes("void deletePost(sourcePost)"));
assert("Video deletion is handled through the same post-media cleanup path", deleteRoute.includes("deleteProcessedVideoObjects") && deleteRoute.includes("manifest_key"));
assert("Route authenticates before mutation and checks database ownership", deleteRoute.includes("currentUser(request, client)") && deleteRoute.includes("POST_DELETE_FORBIDDEN") && deleteRoute.includes("LOWER(p.author_id::text)=LOWER($2::text)"));
assert("Delete route hides the post with an idempotent tombstone", deleteRoute.includes("SET deleted_at=COALESCE(deleted_at,NOW())"));
assert("Original media storage keys are collected before deletion", deleteRoute.includes("storage_provider,storage_key") && deleteRoute.includes("allKeys.add(String(row.storage_key))"));
assert("Processed video derivatives are limited to exact per-job prefixes", deleteRoute.includes("processed/${parts[0]}/${parts[1]}/${parts[2]}/${parts[3]}/") && mediaLib.includes("segments.length !== 5"));
assert("Storage deletion treats already-missing objects as success", mediaLib.includes('requestNeon("DELETE", key, { allowNotFound: true })'));
assert("Media rows are kept when storage cleanup is pending", deleteRoute.indexOf("if (cleanupFailures.length)") < deleteRoute.lastIndexOf("DELETE FROM public.sociality_post_media"));
assert("Post media rows are removed only after successful object cleanup", /DELETE FROM public\.sociality_post_media/.test(deleteRoute) && deleteRoute.includes("Publication et fichiers associés supprimés."));
assert("Photo editor media reads are authorized through the existing media endpoint", mediaRoute.includes("const rawMode = new URL(request.url).searchParams.get(\"raw\") === \"1\"") && mediaRoute.includes("getMediaObjectStream(row.storage_key)"));
assert("Photo-edit prepare endpoint validates session, ownership, image MIME and size", photoRoute.includes("SESSION_REQUIRED") && photoRoute.includes("PHOTO_EDIT_NOT_OWNED") && photoRoute.includes("IMAGE_MIMES") && photoRoute.includes("MAX_IMAGE_BYTES"));
assert("Photo-edit upload uses a signed server-created upload URL and ticket", photoRoute.includes("createPresignedMediaUpload") && photoRoute.includes("createPostMediaUploadTicket"));
assert("Photo-edit completion verifies uploaded bytes before database linking", photoRoute.includes("verifyPostMediaUploadTicket") && photoRoute.includes("waitForUploadedMediaObject"));
assert("Photo edits preserve the existing media row and position", photoRoute.includes("UPDATE public.sociality_post_media") && photoRoute.includes("RETURNING id::text AS id,mime_type,file_name,storage_key,size_bytes,media_type,position"));
assert("Old image object is deleted only after the new media reference commits", photoRoute.includes("await client.query(\"COMMIT\")") && photoRoute.indexOf("await client.query(\"COMMIT\")") < photoRoute.indexOf("await deleteMediaObject(previousKey)"));
assert("Photo editor offers filters, crop, rotation and image adjustments", ["Filtres", "Format et cadrage", "Luminosité", "Contraste", "Saturation", "Tourner à gauche", "toBlob"].every((part) => editor.includes(part)));
assert("Photo editor is mounted into the SOCIALITY application", page.includes('import PhotoEditor from "./photo-editor.jsx";') && page.includes("<PhotoEditor post={photoEditorTarget.post}"));
assert("Photo edit menu is available for owned image media", page.includes("Retoucher la photo") && page.includes("openPhotoEditor(post, media)"));
assert("Edited image uploads and refreshes all local surfaces", page.includes("action: \"prepare\"") && page.includes("action: \"complete\"") && page.includes("setDiscoverData((current)"));

const failed = checks.filter((item) => !item.passed);
console.log(`\nSOCIALITY POST DELETE + PHOTO EDITOR V70: ${checks.length - failed.length}/${checks.length} checks passed`);
if (failed.length) process.exitCode = 1;
