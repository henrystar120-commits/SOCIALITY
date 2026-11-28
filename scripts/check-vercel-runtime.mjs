import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = path.join(root, "src");
const apiDir = path.join(srcDir, "app", "api");

async function listFiles(directory) {
  const found = [];
  let entries;
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error?.code === "ENOENT") return found;
    throw error;
  }
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...await listFiles(fullPath));
    else if (entry.isFile()) found.push(fullPath);
  }
  return found;
}

if (!(await fs.stat(srcDir).catch(() => null))) {
  throw new Error("SOCIALITY_VERCEL_CHECK: dossier src introuvable.");
}

const routeFiles = (await listFiles(apiDir)).filter((file) => /^route\.(?:js|jsx|ts|tsx)$/.test(path.basename(file)));
if (!routeFiles.length) {
  throw new Error("SOCIALITY_VERCEL_CHECK: aucune route API trouvée sous src/app/api.");
}

// Check the server entry points and their central auth/DB helpers. Ignore unused
// legacy files that may remain in the repository but are not imported by Vercel.
const criticalFiles = [
  ...routeFiles,
  path.join(srcDir, "lib", "server", "sociality.js"),
  path.join(srcDir, "lib", "server", "auth-crypto.js"),
].filter((file, index, all) => all.indexOf(file) === index);
const cloudflareImports = [];
for (const file of criticalFiles) {
  const content = await fs.readFile(file, "utf8").catch((error) => {
    if (error?.code === "ENOENT" && file.endsWith("auth-crypto.js")) return "";
    throw error;
  });
  const lines = content.split(/\r?\n/);
  lines.forEach((line, index) => {
    if (/(?:from\s*|import\s*\()\s*["']cloudflare:workers["']/.test(line)) {
      cloudflareImports.push(`${path.relative(root, file)}:${index + 1}`);
    }
  });
}
if (cloudflareImports.length) {
  throw new Error(
    `SOCIALITY_VERCEL_CHECK: imports Cloudflare incompatibles avec le runtime Node détectés : ${cloudflareImports.join(", ")}.`,
  );
}

let changed = 0;
for (const file of routeFiles) {
  let content = await fs.readFile(file, "utf8");
  const runtimePattern = /export\s+const\s+runtime\s*=\s*(["'])([^"']+)\1\s*;?/;
  const match = content.match(runtimePattern);
  if (match) {
    if (match[2] !== "nodejs") {
      content = content.replace(runtimePattern, 'export const runtime = "nodejs";');
      await fs.writeFile(file, content, "utf8");
      changed += 1;
    }
  } else {
    content = `export const runtime = "nodejs";\n${content}`;
    await fs.writeFile(file, content, "utf8");
    changed += 1;
  }
}

const nextConfig = await fs.readFile(path.join(root, "next.config.mjs"), "utf8");
if (/(^|\n)\s*output\s*:\s*["']export["']/m.test(nextConfig)) {
  throw new Error("SOCIALITY_VERCEL_CHECK: output:'export' est interdit pour les API dynamiques SOCIALITY.");
}
if (!/serverExternalPackages\s*:\s*\[[^\]]*["']pg["']/.test(nextConfig)) {
  throw new Error('SOCIALITY_VERCEL_CHECK: next.config.mjs doit externaliser le paquet "pg" via serverExternalPackages.');
}

const databaseHelper = await fs.readFile(path.join(srcDir, "lib", "server", "sociality.js"), "utf8");
if (!/new\s+pg\.Pool/.test(databaseHelper)) {
  throw new Error("SOCIALITY_VERCEL_CHECK: le helper Neon doit utiliser un pool PostgreSQL réutilisable (pg.Pool).");
}
if (/HYPERDRIVE_CONNECTION_STRING|cloudflare:workers/.test(databaseHelper)) {
  throw new Error("SOCIALITY_VERCEL_CHECK: le helper PostgreSQL référence encore Cloudflare/Hyperdrive.");
}

console.log(`SOCIALITY_VERCEL_CHECK: OK — ${criticalFiles.length} points d’entrée serveur contrôlés, ${routeFiles.length} routes API configurées en Node.js, ${changed} route(s) ajustée(s).`);
