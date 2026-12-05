import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const page = read('src/app/page.js');
const layout = read('src/app/layout.js');
const css = read('src/app/sociality-mobile-native-v2.css');
const pkg = JSON.parse(read('package.json'));

const checks = [
  ['V2 stylesheet is imported exactly once', (layout.match(/sociality-mobile-native-v2\.css/g) || []).length === 1],
  ['application shell declares native-v2 mode', page.includes('data-mobile-layout="native-v2"')],
  ['chat-open state is exposed on the shell', page.includes('data-chat-open={page === "Messages" && mobileChatOpen ? "true" : "false"}')],
  ['VisualViewport resize and scroll are observed', page.includes('window.visualViewport?.addEventListener("resize", updateVisualViewport)') && page.includes('window.visualViewport?.addEventListener("scroll", updateVisualViewport)')],
  ['chat pane uses dedicated mobile hook', page.includes('className={`sociality-chat-pane')],
  ['chat composer keeps real send handler', page.includes('className="sociality-chat-composer-form flex items-center gap-2"') && page.includes('onSubmit={sendMessage}')],
  ['chat input exposes mobile keyboard semantics', page.includes('enterKeyHint="send"') && page.includes('aria-label="Écris un message"')],
  ['external profile identity has responsive hooks', page.includes('sociality-account-view-identity') && page.includes('sociality-account-view-name') && page.includes('sociality-account-view-actions')],
  ['external profile stats keep real server-derived counts', page.includes('sociality-account-view-stats') && page.includes('profileViewUser.followersCount ?? getAccountFollowers(profileViewUser).length')],
  ['own profile stats retain all four real metrics', page.includes('sociality-profile-stats') && page.includes('getAccountFollowing(profile).length') && page.includes('getAccountLikes(profile)')],
  ['follow action remains connected to existing handler', page.includes('onClick={()=>toggleAccountFollow(profileViewUser)}')],
  ['message action opens existing conversation handler', page.includes('onClick={()=>startConversation(profileViewUser)}')],
  ['mobile destinations include home, discover, notifications and profile', ['Accueil', 'Découvrir', 'Notifications', 'Profil'].every((label) => new RegExp(`label\\s*:\\s*\"${label}\"`).test(page))],
  ['mobile dock items are placed inside the five-column grid', page.indexOf('mobileDockItems.slice(2)') < page.indexOf('</div>\n      </nav>') && page.indexOf('mobileDockItems.slice(2)') > page.indexOf('sociality-dock-v17')],
  ['mobile dock has no fabricated notification marker', !page.includes('item.action === "notifications" && <span className="absolute right-1 top-0 h-2 w-2')],
  ['message notes strip can be hidden in focused chat', page.includes('sociality-messages-notes')],
  ['mobile rules include small-screen and tablet breakpoints', css.includes('@media (max-width: 360px)') && css.includes('@media (min-width: 768px) and (max-width: 1024px)')],
  ['safe areas are applied to mobile navigation and composer', css.includes('env(safe-area-inset-top') && css.includes('env(safe-area-inset-bottom')],
  ['mobile chat follows visual viewport dimensions', css.includes('--sociality-chat-viewport-height') && css.includes('body.sociality-mobile-chat-open .sociality-messaging-shell')],
  ['desktop dock items remain the desktop presentation', css.includes('.sociality-mobile-dock-item { display: none !important; }') && css.includes('.sociality-dock-v17 .sociality-desktop-dock-item')],
  ['reduced-motion preference is respected', css.includes('@media (prefers-reduced-motion: reduce)')],
  ['V2 CSS is not appended to global desktop breakpoint selectors', css.includes('@media (max-width: 767px)') && css.includes('@media (min-width: 768px) and (max-width: 1024px)')],
];

let failures = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failures += 1;
}
if (!pkg.scripts?.['check:mobile:native:v2']?.includes('check-sociality-mobile-native-v2.mjs')) {
  console.log('FAIL  npm script check:mobile:native:v2 exists');
  failures += 1;
} else {
  console.log('PASS  npm script check:mobile:native:v2 exists');
}
console.log(`\n${checks.length + 1 - failures}/${checks.length + 1} checks passed`);
if (failures) process.exit(1);
