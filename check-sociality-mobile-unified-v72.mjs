import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const page = read('src/app/page.js');
const layout = read('src/app/layout.js');
const css = read('src/app/sociality-mobile-unified-v72.css');
const checks = [
  ['mobile V1 stylesheet remains loaded', layout.includes('sociality-mobile-native-v1.css')],
  ['mobile V2 stylesheet remains loaded', layout.includes('sociality-mobile-native-v2.css')],
  ['V72 corrective stylesheet is loaded exactly once', (layout.match(/sociality-mobile-unified-v72\.css/g) || []).length === 1],
  ['shared PC navigation retains Accueil, Réels, Messages and Profil', ['Accueil', 'Réels', 'Messages', 'Profil'].every((x) => page.includes(`label: "${x}"`))],
  ['desktop dock items have a dedicated selector', page.includes('sociality-desktop-dock-item')],
  ['mobile dock items have a dedicated selector', page.includes('sociality-mobile-dock-item')],
  ['mobile-only destination group is hidden on phones', /@media\s*\(max-width:\s*767px\)[\s\S]*?sociality-mobile-dock-item[\s\S]*?display:\s*none\s*!important/.test(css)],
  ['PC destination group is explicitly enabled on phones', /@media\s*\(max-width:\s*767px\)[\s\S]*?sociality-desktop-dock-item[\s\S]*?display:\s*flex\s*!important/.test(css)],
  ['phone dock keeps five columns and a central create action', css.includes('grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 48px minmax(0, 1fr) minmax(0, 1fr)')],
  ['PC navigation items receive phone-sized touch and label styling', css.includes('min-height: 51px !important') && css.includes('font-size: 8px !important')],
  ['narrow menu quick links are arranged in two columns', css.includes('grid-template-columns: repeat(2, minmax(0, 1fr))') && css.includes('Menu principal SOCIALITY')],
  ['mobile dock labels stay compact on very narrow phones', css.includes('.sociality-desktop-dock-item > span:last-child') && css.includes('font-size: 7.5px !important')],
  ['desktop dock visibility is preserved at tablet/desktop widths', /@media\s*\(min-width:\s*768px\)[\s\S]*?sociality-desktop-dock-item[\s\S]*?display:\s*flex\s*!important/.test(css)],
  ['native mobile layout mode remains present', page.includes('data-mobile-layout="native-v2"')],
];
let failures = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failures++;
}
console.log(`\n${checks.length - failures}/${checks.length} checks passed`);
if (failures) process.exit(1);
