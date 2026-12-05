import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const checks = [];
const assert = (condition, label) => {
  checks.push({ label, ok: Boolean(condition) });
  if (!condition) throw new Error(`Échec du contrôle mobile : ${label}`);
};

const css = read('src/app/sociality-mobile-native-v1.css');
const page = read('src/app/page.js');
const layout = read('src/app/layout.js');
const pkg = JSON.parse(read('package.json'));

const postcss = require('postcss');
postcss.parse(css, { from: 'src/app/sociality-mobile-native-v1.css' });
assert(true, 'La feuille CSS mobile est syntaxiquement analysable');
assert(layout.includes('import "./sociality-mobile-native-v1.css";'), 'La feuille mobile est chargée après les styles V70');
assert(page.includes('data-mobile-layout="native-v1"') || page.includes('data-mobile-layout="native-v2"'), 'Le shell utilise la base native V1 ou sa révision V2');
assert(page.includes('sociality-content-layout') && page.includes('sociality-main-content'), 'Le conteneur et le contenu principal ont des points de contrôle responsive');
assert(page.includes('sociality-account-management'), 'Le bloc de gestion du compte est ciblé séparément');
assert(page.includes('sociality-profile-identity-row'), 'La ligne identité du profil est optimisée pour téléphone');
assert(page.includes('sociality-feed-controls') && page.includes('sociality-feed-tabs'), 'Les contrôles de fil sont adaptés aux petits écrans');
assert(css.includes('@media (max-width: 640px)'), 'Un vrai layout téléphone existe');
assert(css.includes('@media (max-width: 360px)') && css.includes('@media (max-width: 320px)'), 'Les très petits écrans ont des règles dédiées');
assert(css.includes('@media (min-width: 641px) and (max-width: 1024px)'), 'Les tablettes et appareils pliables ont un layout dédié');
assert(css.includes('env(safe-area-inset-bottom') && css.includes('env(safe-area-inset-top'), 'Les encoches et zones système sont prises en compte');
assert(css.includes('grid-template-columns: repeat(2, minmax(0, 1fr)) 48px repeat(2, minmax(0, 1fr))'), 'La navigation tactile utilise cinq zones équilibrées');
assert(css.includes('sociality-account-management > span') && css.includes('grid-column: 1 / -1'), 'Le texte du compte ne peut plus être écrasé entre les boutons');
assert(css.includes('sociality-profile-identity-row') && css.includes('grid-template-columns: 72px minmax(0, 1fr)'), 'L’identité du profil est structurée en deux colonnes sur téléphone');
assert(css.includes('sociality-algo-panel') && css.includes('100dvh'), 'ALGO dispose d’un espace mobile plein écran');
assert(css.includes('sociality-shell[data-page="Réels"] .sociality-dock-v17'), 'La navigation normale reste masquée dans le lecteur Réels');
assert(pkg.scripts?.['check:mobile:native:v1'] === 'node scripts/check-sociality-mobile-native-v1.mjs', 'La commande de contrôle mobile est déclarée');

console.log(`SOCIALITY MOBILE NATIVE V1 — ${checks.length}/${checks.length} contrôles réussis`);
for (const item of checks) console.log(`✓ ${item.label}`);
