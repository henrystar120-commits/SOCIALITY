import fs from "node:fs/promises";

const read = (file) => fs.readFile(new URL(file, import.meta.url), "utf8");
const [authUi, authCss, page] = await Promise.all([
  read("../src/app/auth-ui.jsx"),
  read("../src/app/auth.css"),
  read("../src/app/page.js"),
]);
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

check(authUi.includes("function ThemeArtwork") && authUi.includes("<svg className=\"sa-artwork-illustration\""), "Les scènes illustrées intégrées ne sont pas présentes.");
check(authUi.includes("Cyberpunk") && authUi.includes("Lumière dorée") && authUi.includes("Forêt bleue"), "Les trois ambiances de connexion ne sont pas définies.");
check(!authUi.includes("backgroundImage:") && !authUi.includes("/auth/scene-"), "Une image floutée externe est encore utilisée comme fond de connexion.");
check(authUi.includes("/connexion") && authUi.includes("/inscription"), "Les liens connexion/inscription sont absents.");
check(authCss.includes(".sa-auth-layout") && authCss.includes("@media (max-width: 520px)"), "La nouvelle disposition responsive est absente.");
check(authCss.includes(".sa-theme-feminin .sa-auth-card") && authCss.includes(".sa-theme-non-precise .sa-auth-card"), "Les surfaces spécifiques aux thèmes ne sont pas définies.");
check(page.includes('goTo("Paramètres")') && page.includes('aria-label="Paramètres"'), "Le raccourci direct vers les paramètres est absent.");
check(page.includes('socialityRequest("/api/auth/logout"') && page.includes("Changer de compte") && page.includes("Se déconnecter"), "Les commandes de session déjà présentes ont disparu.");

if (failures.length) {
  console.error("SOCIALITY_AUTH_V28_CHECK: FAILED");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("SOCIALITY_AUTH_V28_CHECK: OK — scènes graphiques intégrées, thèmes, responsive et accès direct aux paramètres contrôlés.");
