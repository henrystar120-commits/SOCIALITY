import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const modulePath = path.resolve(root, "src/lib/server/sociality-media.js");
const checks = [];
const add = (name, condition) => checks.push([name, Boolean(condition)]);
const fail = (name, detail) => {
  console.error(`SOCIALITY_MEDIA_CLEANUP_V67_CHECK: FAILED — ${name}${detail ? ` (${detail})` : ""}`);
};

async function walk(directory) {
  let entries;
  try { entries = await readdir(directory, { withFileTypes: true }); }
  catch { return []; }
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(full));
    else if (/\.(?:js|jsx|mjs|ts|tsx)$/.test(entry.name)) files.push(full);
  }
  return files;
}

const media = await readFile(modulePath, "utf8");
const sourceFiles = await walk(path.join(root, "src"));
const exports = new Set();
for (const match of media.matchAll(/\bexport\s+(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g)) {
  exports.add(match[1]);
}
for (const match of media.matchAll(/\bexport\s*\{([^}]+)\}/g)) {
  for (const item of match[1].split(",")) {
    const name = item.trim().split(/\s+as\s+/)[0].trim();
    if (/^[A-Za-z_$][\w$]*$/.test(name)) exports.add(name);
  }
}

const missingImports = [];
for (const file of sourceFiles) {
  const text = await readFile(file, "utf8");
  const importerDirectory = path.dirname(file);
  for (const match of text.matchAll(/\bimport\s*\{([\s\S]*?)\}\s*from\s*(["'])([^"']+)\2/g)) {
    const specifier = match[3];
    if (!specifier.startsWith(".")) continue;
    const resolved = path.resolve(importerDirectory, specifier);
    const normalized = resolved.endsWith(".js") ? resolved : `${resolved}.js`;
    if (resolved !== modulePath && normalized !== modulePath) continue;
    const names = match[1].split(",").map((part) => part.trim()).filter(Boolean);
    for (const entry of names) {
      const importedName = entry.replace(/^type\s+/, "").split(/\s+as\s+/)[0].trim();
      if (/^[A-Za-z_$][\w$]*$/.test(importedName) && !exports.has(importedName)) {
        missingImports.push(`${path.relative(root, file)} → ${importedName}`);
      }
    }
  }
}

const purgeRoutePath = path.join(root, "src/app/api/admin/posts/purge/route.js");
let purgeRoute = "";
try { purgeRoute = await readFile(purgeRoutePath, "utf8"); } catch {}
const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));

add("deleteProcessedVideoObjects is exported", exports.has("deleteProcessedVideoObjects"));
add("S3 list/delete commands are imported", /\bListObjectsV2Command\b/.test(media) && /\bDeleteObjectCommand\b/.test(media));
add("processed cleanup validates a single five-part job prefix", /segments\.length\s*!==\s*5/.test(media) && /segments\[0\]\s*!==\s*["']processed["']/.test(media));
add("processed cleanup deletes only objects under the validated prefix", /key\.startsWith\(value\)/.test(media) && /new DeleteObjectCommand/.test(media));
add("processed cleanup paginates object listing", /ListObjectsV2Command/.test(media) && /ContinuationToken/.test(media));
add("original media namespace is not used by processed cleanup", !/deleteProcessedVideoObjects[\s\S]{0,1800}deleteMediaObject\(/.test(media));
add("existing global purge route uses the exported helper", !purgeRoute || /deleteProcessedVideoObjects/.test(purgeRoute));
add("V67 check is wired into prebuild", pkg.scripts?.prebuild?.includes("check-sociality-media-cleanup-v67.mjs"));
add("V67 check is wired into project-wide checks", pkg.scripts?.["check:sociality"]?.includes("check-sociality-media-cleanup-v67.mjs"));

let failures = 0;
for (const [label, ok] of checks) {
  process.stdout.write(`${ok ? "OK" : "FAIL"} ${label}\n`);
  if (!ok) failures += 1;
}
if (missingImports.length) {
  failures += missingImports.length;
  for (const item of missingImports) fail("unresolved named import from sociality-media.js", item);
} else {
  add("all named imports from sociality-media.js resolve", true);
  process.stdout.write("OK all named imports from sociality-media.js resolve\n");
}
process.stdout.write(`SOCIALITY_MEDIA_CLEANUP_V67_CHECK: ${checks.length - (failures - missingImports.length)}/${checks.length} checks passed; ${missingImports.length} unresolved media imports.\n`);
if (failures) process.exit(1);
