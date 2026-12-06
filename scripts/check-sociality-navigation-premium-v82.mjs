import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const pagePath = path.join(root, "src/app/page.js");
const swPath = path.join(root, "public/sw.js");
const page = fs.readFileSync(pagePath, "utf8");
const sw = fs.readFileSync(swPath, "utf8");

const headerNav = page.match(/<nav className="sociality-header-primary-nav"[\s\S]*?<\/nav>/)?.[0] || "";
const startAt = page.indexOf("const startConversation = async (person) => {");
const endAt = page.indexOf("const updateCurrentProfile", startAt);
const startConversation = startAt >= 0 && endAt > startAt ? page.slice(startAt, endAt) : "";
const navBeforeCreate = startConversation.indexOf('setPage("Messages")') >= 0 && startConversation.indexOf('setPage("Messages")') < startConversation.indexOf('await socialityRequest("/api/conversations"');
const checks = [
  ["topbar primary navigation contains Discover", headerNav.includes('label: "Découvrir"')],
  ["topbar primary navigation no longer duplicates Home", !headerNav.includes('label: "Accueil"')],
  ["topbar primary navigation no longer duplicates Reels", !headerNav.includes('label: "Réels"')],
  ["startConversation navigates before waiting for API", navBeforeCreate],
  ["Messages error state is declared before it is used", /const \[messagesLoadError,\s*setMessagesLoadError\] = useState\(""\)/.test(page)],
  ["startConversation clears the modal and prepares Messages view", startConversation.includes('setModal("")') && startConversation.includes('setPage("Messages")')],
  ["Discover creator cards provide a direct Message action", page.includes('onClick={()=>void startConversation(person)}') && page.includes('aria-label={`Envoyer un message à ${person.name}`}')],
  ["Discover post cards provide a direct Message action", page.includes('onClick={()=>void startConversation({...post.author,serverBacked:true})}')],
  ["Premium toolkit includes 14 actionable module cards", page.includes('14 outils pour aller plus loin') && page.includes('Creator Insights') && page.includes('Story Vault') && page.includes('Inbox Plus') && page.includes('Privacy Center')],
  ["Premium information request opens authenticated in-app support", page.includes('setBetaCategory("idea")') && page.includes('setBetaMessage("Bonjour, je souhaite recevoir les informations officielles sur Sociality Premium') && page.includes('goTo("Bêta")')],
  ["No personal phone number is exposed in the public app", !page.includes("24165548933") && !page.includes("065548933")],
  ["Premium request does not process or activate payment", page.includes("ne déclenche aucun paiement et n’active pas automatiquement Premium")],
  ["Premium shortcuts use implemented destinations", page.includes('action:()=>goTo("Collections")') && page.includes('action:()=>goTo("Événements")') && page.includes('action:()=>goTo("Sécurité")') && page.includes('action:()=>goTo("Paramètres")')],
  ["service-worker cache namespace is bumped for V82", /sociality-unified-beta-v(?:8[2-9]|[9-9]\d+)-static-v1/.test(sw)],
];

let failed = 0;
for (const [label, passed] of checks) {
  console.log(`${passed ? "PASS" : "FAIL"} ${label}`);
  if (!passed) failed += 1;
}
if (failed) {
  console.error(`SOCIALITY_NAVIGATION_PREMIUM_V82: ${failed}/${checks.length} checks failed.`);
  process.exit(1);
}
console.log(`SOCIALITY_NAVIGATION_PREMIUM_V82: ${checks.length}/${checks.length} checks passed.`);
