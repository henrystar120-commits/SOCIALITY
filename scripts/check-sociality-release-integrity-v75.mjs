import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const checkedImports = new Set();
const sourceExts = ['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.json', '.css'];

function existsAsModule(base) {
  const candidates = [base, ...sourceExts.map((ext) => `${base}${ext}`), ...sourceExts.map((ext) => path.join(base, `index${ext}`))];
  return candidates.some((candidate) => {
    try { return fs.statSync(candidate).isFile(); } catch { return false; }
  });
}

function walk(dir) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
  catch (error) { errors.push(`Dossier illisible ${path.relative(root, dir)}: ${error.message}`); return []; }
  const files = [];
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === '.git' || entry.name === '.vercel') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (/\.(?:js|jsx|mjs|cjs|ts|tsx)$/.test(entry.name)) files.push(full);
  }
  return files;
}

const pkgPath = path.join(root, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
for (const [name, command] of Object.entries(pkg.scripts || {})) {
  const matches = [...command.matchAll(/\bnode\s+(?:\.\/)?([^\s;&|]+)/g)];
  for (const match of matches) {
    const target = path.resolve(root, match[1]);
    if (!target.startsWith(`${root}${path.sep}`) && target !== root) {
      errors.push(`Script npm « ${name} » sort du dépôt: ${match[1]}`);
    } else if (!fs.existsSync(target)) {
      errors.push(`Script npm « ${name} » référence un fichier absent: ${match[1]}`);
    }
  }
}

const files = walk(path.join(root, 'src'));
for (const file of files) {
  let source;
  try { source = fs.readFileSync(file, 'utf8'); }
  catch (error) { errors.push(`Fichier illisible ${path.relative(root, file)}: ${error.message}`); continue; }
  const patterns = [
    /\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1];
      if (!(specifier.startsWith('./') || specifier.startsWith('../') || specifier.startsWith('@/'))) continue;
      let base;
      if (specifier.startsWith('@/')) base = path.join(root, specifier.slice(2));
      else base = path.resolve(path.dirname(file), specifier);
      const key = `${path.relative(root, file)} -> ${specifier}`;
      if (checkedImports.has(key)) continue;
      checkedImports.add(key);
      if (!existsAsModule(base)) errors.push(`Import local introuvable: ${key}`);
    }
  }
}

if (errors.length) {
  console.error(`SOCIALITY_RELEASE_INTEGRITY_V75: ${errors.length} erreur(s)`);
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log(`SOCIALITY_RELEASE_INTEGRITY_V75: OK — ${Object.keys(pkg.scripts || {}).length} scripts npm et ${checkedImports.size} imports locaux contrôlés (${files.length} fichiers source).`);
}
