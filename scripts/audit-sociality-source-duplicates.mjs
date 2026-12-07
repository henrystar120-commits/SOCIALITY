import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root = process.cwd();
const hash = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const lines = [
  '# SOCIALITY — audit des sources dupliquées (lecture seule)',
  '',
  `Date : ${new Date().toISOString()}`,
  'Source canonique proposée : `src/`.',
  'Ce script ne supprime, ne déplace et ne modifie aucun fichier.',
  '',
];

const canonical = path.join(root, 'src');
const mirror = path.join(root, 'SOCIALITY-main', 'src');
if (fs.existsSync(canonical) && fs.existsSync(mirror)) {
  const walk = (dir, base, out) => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      if (item.isDirectory()) walk(full, base, out);
      else if (item.isFile()) out.set(path.relative(base, full).replaceAll(path.sep, '/'), full);
    }
  };
  const a = new Map(); const b = new Map();
  walk(canonical, canonical, a); walk(mirror, mirror, b);
  const shared = [...a.keys()].filter((key) => b.has(key)).sort();
  lines.push(`## Comparaison src/ ↔ SOCIALITY-main/src (${shared.length} chemins communs)`, '');
  for (const key of shared) {
    const same = hash(a.get(key)) === hash(b.get(key));
    lines.push(`- ${same ? 'IDENTIQUE' : 'DIVERGENT'} — \`${key}\``);
  }
  const onlyCanonical = [...a.keys()].filter((key) => !b.has(key)).length;
  const onlyMirror = [...b.keys()].filter((key) => !a.has(key)).length;
  lines.push('', `Fichiers seulement dans src/: ${onlyCanonical}.`, `Fichiers seulement dans SOCIALITY-main/src/: ${onlyMirror}.`, '');
} else {
  lines.push('Comparaison `src/` ↔ `SOCIALITY-main/src/` impossible : un des deux dossiers est absent.', '');
}

const candidates = [
  'layout.js', 'route.js', 'identity-badges.js',
  'lib/client/sociality-api.js',
  'sociality-mobile-native-v1.css', 'sociality-mobile-native-v2.css',
  'sociality-mobile-unified-v72.css',
];
lines.push('## Copies à la racine', '');
for (const rel of candidates) {
  const rootFile = path.join(root, rel);
  const srcFile = path.join(root, 'src', rel);
  if (fs.existsSync(rootFile) && fs.existsSync(srcFile)) {
    lines.push(`- ${hash(rootFile) === hash(srcFile) ? 'IDENTIQUE' : 'DIVERGENT'} — \`${rel}\` / \`src/${rel}\``);
  } else if (fs.existsSync(rootFile)) lines.push(`- COPIE RACINE SEULE — \`${rel}\``);
  else if (fs.existsSync(srcFile)) lines.push(`- SOURCE CANONIQUE SEULE — \`src/${rel}\``);
}

for (const directory of ['SOCIALITY_NEON_GITHUB_PATCH', 'incoming']) {
  const full = path.join(root, directory);
  if (fs.existsSync(full)) {
    let count = 0;
    const walkCount = (dir) => {
      for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, item.name);
        if (item.isDirectory()) walkCount(p);
        else if (item.isFile()) count += 1;
      }
    };
    walkCount(full);
    lines.push(`- Dossier \`${directory}/\` présent (${count} fichier(s)); vérifier manuellement avant archivage.`);
  }
}


// Count version notes in the repository root and report deployment-tool coupling
// without deleting files or dependencies.
const rootEntries = fs.readdirSync(root, { withFileTypes: true });
const rootVersionDocs = rootEntries.filter((item) => item.isFile() && /^(README|AUDIT|MANIFEST|FILES_INCLUDED|SHA256|VERIFICATION|PATCH_CONTENTS)/i.test(item.name)).length;
lines.push('', `## Encombrement documentaire à la racine`, '', `Fichiers README/AUDIT/MANIFEST/VERIFICATION/PATCH_CONTENTS repérés : ${rootVersionDocs}.`, 'Ils ne sont pas supprimés par cet audit; déplacer/archiver après validation du dépôt canonique.', '');
try {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const tools = Object.entries({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) })
    .filter(([name]) => /^(next|vite|vinext|@vinext\/|wrangler|@cloudflare\/)/.test(name))
    .map(([name, version]) => `- ${name}: ${version}`);
  lines.push('## Outils de build/déploiement déclarés', '', `Nom du package : ${pkg.name || '(absent)'}.`, `Scripts build : ${Object.entries(pkg.scripts || {}).filter(([name]) => /^(build|dev|deploy|pages|worker|preview)/i.test(name)).map(([name, command]) => `\`${name}\` = \`${command}\``).join('; ') || '(aucun)'}.`, ...(tools.length ? tools : ['- Aucun outil Next/Vite/Vinext/Cloudflare détecté.']), '', 'Aucune dépendance n’est retirée automatiquement : séparer le frontend Vercel et les workers de traitement dans un chantier dédié après vérification de leurs usages.');
} catch (error) {
  lines.push('Lecture de package.json impossible; vérifier manuellement les outils de déploiement.', String(error?.message || error));
}

const output = path.join(root, 'SOCIALITY-V107-SOURCE-DUPLICATES-AUDIT.md');
fs.writeFileSync(output, `${lines.join('\n')}\n`, 'utf8');
console.log(`Audit structurel écrit dans ${path.relative(root, output)}. Lecture seule : aucune suppression effectuée.`);
