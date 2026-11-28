import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const srcRoot = path.join(root, "src");
const failures = [];
const sourceExtensions = new Set([".js", ".jsx", ".mjs", ".ts", ".tsx"]);

function walk(directory) {
  if (!fs.existsSync(directory)) return [];
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(fullPath));
    else if (sourceExtensions.has(path.extname(entry.name))) files.push(fullPath);
  }
  return files;
}

const sourceFiles = walk(srcRoot);
for (const file of sourceFiles) {
  const content = fs.readFileSync(file, "utf8");
  const relative = path.relative(root, file).replaceAll(path.sep, "/");
  if (/from\s*["']cloudflare:workers["']|import\s*["']cloudflare:workers["']/.test(content)) {
    failures.push(`${relative}: dépendance cloudflare:workers encore présente`);
  }
  if (/\benv\.HYPERDRIVE\b|\bprocess\.env\.HYPERDRIVE\b/.test(content)) {
    failures.push(`${relative}: accès Hyperdrive Cloudflare encore présent`);
  }
  if (relative.startsWith("src/app/api/") && relative.endsWith("/route.js")) {
    const usesDatabase = /lib\/server\/sociality\.js|from\s*["']pg["']/.test(content);
    if (usesDatabase && !/export\s+const\s+runtime\s*=\s*["']nodejs["']/.test(content)) {
      failures.push(`${relative}: runtime Node.js non déclaré`);
    }
  }
}

const nextConfigPath = path.join(root, "next.config.mjs");
if (fs.existsSync(nextConfigPath)) {
  const config = fs.readFileSync(nextConfigPath, "utf8");
  if (/output\s*:\s*["']export["']/.test(config)) {
    failures.push("next.config.mjs: output: 'export' désactive les API serveur");
  }
  if (!/serverExternalPackages\s*:\s*\[[^\]]*["']pg["']/.test(config)) {
    failures.push("next.config.mjs: pg n'est pas déclaré dans serverExternalPackages");
  }
} else {
  failures.push("next.config.mjs introuvable");
}

if (failures.length) {
  console.error("ÉCHEC — compatibilité Vercel à corriger :");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`OK — ${sourceFiles.length} fichiers source analysés : aucun import Cloudflare runtime, routes PostgreSQL en Node.js, export statique désactivé.`);
}
