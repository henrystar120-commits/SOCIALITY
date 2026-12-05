import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const page = read('src/app/page.js');
const layout = read('src/app/layout.js');
const css = read('src/app/sociality-topbar-v70-refresh.css');
const checks = [
  ['global header component exists', page.includes('className="sociality-global-header sticky top-0 z-40"')],
  ['brand is a home link', page.includes('aria-label="SOCIALITY · Accueil"') && page.includes('onClick={() => goTo("Accueil")}')],
  ['main navigation has home, discover and reels', ['Accueil', 'Découvrir', 'Réels'].every((name) => page.includes(`label: "${name}"`))],
  ['desktop search keeps live search flow', page.includes('ref={headerSearchRef}') && page.includes('setSearchFocused(true)')],
  ['Ctrl/Command+K shortcut is implemented', page.includes('event.metaKey || event.ctrlKey') && page.includes('headerSearchRef.current.focus()')],
  ['create action uses existing create hub', page.includes('onClick={openCreateHub}')],
  ['message unread count remains connected', page.includes('{totalUnread > 0 && <span className="sociality-header-badge">')],
  ['notifications panel remains accessible', page.includes('aria-label="Notifications"') && page.includes('Gérer les notifications')],
  ['account menu includes Ton Centre and F&T ID', page.includes('label: "Ton Centre"') && page.includes('label: "F&T ID"')],
  ['account menu includes customization, settings and Premium', ['Personnalisation','Paramètres','Sociality Premium'].every((name) => page.includes(`label: "${name}"`))],
  ['logout still requires a confirmation and server action', page.includes('window.confirm("Te déconnecter de SOCIALITY ?")') && page.includes('void logoutSociality()')],
  ['logout icon exists', /logout:\s*</.test(page)],
  ['topbar stylesheet is loaded by app layout', layout.includes('sociality-topbar-v70-refresh.css')],
  ['mobile breakpoints are present', css.includes('@media (max-width:640px)') && css.includes('@media (max-width:360px)')],
  ['tablet and desktop breakpoints are present', css.includes('@media (min-width:768px)') && css.includes('@media (min-width:1120px)')],
  ['full-screen Reels mode remains unobstructed', css.includes('.sociality-shell[data-page="Réels"] .sociality-global-header { display:none !important; }')],
  ['reduced-motion preference is respected', css.includes('@media (prefers-reduced-motion:reduce)')],
  ['obsolete cluttered header markup is removed', !page.includes('SOCIALITY · YOUR UNIVERSE : ouvrir le menu') && !page.includes('aria-label="Mode sombre actif"')],
];
let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failed++;
}
console.log(`\nSOCIALITY V70 TOPBAR REFRESH: ${checks.length - failed}/${checks.length} checks passed.`);
if (failed) process.exitCode = 1;
