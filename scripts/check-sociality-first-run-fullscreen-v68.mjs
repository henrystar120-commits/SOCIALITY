import fs from "node:fs";
import path from "node:path";

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), "utf8");
const page = read("src/app/page.js");
const css = read("src/app/sociality-mobile-refinement-v66.css");
const pkg = JSON.parse(read("package.json"));
const checks = [
  ["React DOM portal is imported", page.includes('import { createPortal } from "react-dom";')],
  ["Fullscreen portal mounts into document.body", page.includes("return createPortal(children, document.body);")],
  ["Fullscreen portal locks and restores page scrolling", page.includes('body.style.overflow = "hidden"') && page.includes("body.style.overflow = previous.bodyOverflow") && page.includes("html.style.overflow = previous.htmlOverflow")],
  ["Brand intro is rendered through the fullscreen portal", /showBrandIntro\s*&&\s*<SocialityFullscreenPortal>\s*<SocialityWelcomeIntro/.test(page)],
  ["ALGO first-run guide is rendered through the fullscreen portal", /showAlgoFirstRun\s*&&\s*<SocialityFullscreenPortal>\s*<SocialityAlgoFirstRun/.test(page)],
  ["Intro overlay covers the viewport and escapes width constraints", css.includes(".sociality-intro-screen,\n.sociality-algo-first-run") && css.includes("inset: 0 !important") && css.includes("width: 100vw !important") && css.includes("height: 100vh !important")],
  ["ALGO panel fills the viewport instead of a 700px card", css.includes(".sociality-guide-panel") && css.includes("max-width: none !important") && css.includes("border-radius: 0 !important") && css.includes("height: 100dvh !important")],
  ["Intro heading contrast is explicitly dark on pearl background", css.includes(".sociality-intro-content h1 span { color: #121318 !important; }")],
  ["Mobile guide layout remains responsive with safe-area handling", css.includes("@media (max-width: 640px)") && css.includes("env(safe-area-inset-top)") && css.includes("grid-template-columns: repeat(2, minmax(0, 1fr)) !important")],
  ["Feed video stage preserves the natural portrait/landscape video proportions", css.includes(".sociality-feed-video-stage") && css.includes("width: auto !important") && css.includes("object-fit: contain !important")],
  ["Previous first-run experience and ALGO onboarding remain intact", page.includes("SOCIALITY_FIRST_RUN_INTERESTS") && page.includes("SOCIALITY_FIRST_RUN_STYLES") && page.includes("SpeechSynthesisUtterance") && page.includes("await onComplete({ interests, usageStyle, accountType, isPrivate: privateAccount })")],
  ["All earlier feed/storage/build checks remain in prebuild", ["check-sociality-feed-sync-v62.mjs", "check-sociality-storage-confirm-v63.mjs", "check-sociality-build-repair-v64.mjs", "check-sociality-feed-sync-v65.mjs", "check-sociality-intro-mobile-v66.mjs", "check-sociality-media-cleanup-v67.mjs"].every((name) => pkg.scripts?.prebuild?.includes(name))],
  ["V68 check is included in prebuild and manual project checks", pkg.scripts?.prebuild?.includes("check-sociality-first-run-fullscreen-v68.mjs") && pkg.scripts?.["check:sociality"]?.includes("check-sociality-first-run-fullscreen-v68.mjs")],
];
let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "OK" : "FAIL"} — ${label}`);
  if (!ok) failed += 1;
}
console.log(`SOCIALITY_FIRST_RUN_FULLSCREEN_V68_CHECK: ${checks.length - failed}/${checks.length}`);
if (failed) process.exit(1);
