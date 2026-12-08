import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const required = [
  '@noble/hashes',
  'files-sdk',
  '@aws-sdk/client-s3',
  '@aws-sdk/s3-request-presigner',
  'bcryptjs',
  'jose',
  'zod',
  'lucide-react',
];
const missing = required.filter((name) => !pkg.dependencies?.[name]);
if (pkg.engines?.node !== '22.x') missing.push('engines.node must be 22.x');
if (!pkg.scripts?.prebuild?.includes('check-sociality-v1-build-fix.mjs')) {
  missing.push('prebuild must execute check-sociality-v1-build-fix.mjs');
}
const postcss = await readFile(path.join(root, 'postcss.config.mjs'), 'utf8');
if (!postcss.includes('@tailwindcss/postcss')) missing.push('PostCSS Tailwind 4 plugin');
const css = await readFile(path.join(root, 'src/app/globals.css'), 'utf8');
if (!css.includes('@import "tailwindcss"')) missing.push('Tailwind 4 CSS entry point');
if (css.includes('@tailwind base') || css.includes('@tailwind components')) {
  missing.push('legacy Tailwind 3 directives remain');
}
if (missing.length) {
  console.error('SOCIALITY V1 BUILD FIX : contrôles échoués :\n- ' + missing.join('\n- '));
  process.exit(1);
}
console.log('SOCIALITY V1 BUILD FIX : dépendances critiques, Node 22 et configuration Tailwind 4 vérifiés.');
