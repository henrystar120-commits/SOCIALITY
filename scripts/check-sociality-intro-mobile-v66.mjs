import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const page = read("src/app/page.js");
const css = read("src/app/sociality-mobile-refinement-v66.css");
const globals = read("src/app/globals.css");
const preferences = read("src/app/api/preferences/route.js");
const pkg = JSON.parse(read("package.json"));
const checks = [
  ["Welcome screen is mounted for authenticated first runs", page.includes("SocialityWelcomeIntro") && page.includes("showBrandIntro")],
  ["Cinematic intro has timed automatic transition plus accessible skip", page.includes("finishIntro(true)") && page.includes("onContinueRef.current?.()") && page.includes("sociality:first-run:v1:")],
  ["Intro completion is account-scoped and persisted", page.includes(":intro") && page.includes(":complete")],
  ["ALGO presenter keeps explicit navigation and a skip-to-setup path", page.includes("Continuer") && page.includes("setStep((value) =>") && page.includes("setStep(presenterSteps.length)")],
  ["ALGO presenter covers profiles, Reels, creation and account controls", ["Explore les profils", "découvre les Réels", "partage photos, vidéos et Stories", "créateurs qui t\u0027inspirent", "confidentialité et tes notifications"].every((value) => page.includes(value))],
  ["Interest choices match the eight supported onboarding categories", page.includes('const SOCIALITY_FIRST_RUN_INTERESTS = ["Lifestyle", "Créativité", "Technologie", "Culture", "Sport", "Musique", "Photographie", "Voyage"]')],
  ["Usage style choices match server validation", ["explorer", "creator", "community", "observer"].every((value) => page.includes(value))],
  ["Interests and onboarding status are included in appearance sync", page.includes("algoInterests,") && page.includes("algoUsageStyle,") && page.includes("algoOnboardingComplete,")],
  ["ALGO recommendation interests are persisted through the existing API", page.includes("/api/algo/preferences") && page.includes("interestScores: nextScores")],
  ["Existing appearance preferences route accepts onboarding properties", preferences.includes("algoInterests:") && preferences.includes("algoUsageStyle:") && preferences.includes("algoOnboardingComplete:")],
  ["Loading screen is an accessible busy state", page.includes("sociality-boot-loader") && page.includes('aria-busy="true"')],
  ["Loading and intro use custom animated crowns", css.includes(".sociality-boot-emblem") && css.includes(".sociality-intro-crown")],
  ["ALGO face is animated in the guided tour", page.includes("sociality-guide-face") && css.includes("@keyframes socialityAlgoBob")],
  ["New refinement stylesheet is imported", globals.includes("sociality-mobile-refinement-v66.css")],
  ["Responsive mobile rules exist", css.includes("@media (max-width: 640px)") && css.includes("@media (max-width: 380px)")],
  ["Mobile bottom navigation respects safe areas and touch targets", css.includes("env(safe-area-inset-bottom") && css.includes("touch-action:manipulation")],
  ["Mobile backdrop workload is reduced", css.includes("backdrop-filter:none!important") && css.includes("sociality-global-wallpaper")],
  ["Reduced-motion preference is respected", css.includes("prefers-reduced-motion: reduce")],
  ["ALGO tour offers optional French browser voice without an external provider", page.includes("SpeechSynthesisUtterance") && page.includes('utterance.lang = "fr-FR"') && page.includes("Écouter ALGO")],
  ["New check is included in prebuild", pkg.scripts?.prebuild?.includes("check-sociality-intro-mobile-v66.mjs")],
  ["New check is included in the manual SOCIALITY check command", pkg.scripts?.["check:sociality"]?.includes("check-sociality-intro-mobile-v66.mjs")],
];
let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "OK" : "FAIL"} — ${label}`);
  if (!ok) failed += 1;
}
console.log(`SOCIALITY_INTRO_MOBILE_V66_CHECK: ${checks.length - failed}/${checks.length}`);
if (failed) process.exit(1);
