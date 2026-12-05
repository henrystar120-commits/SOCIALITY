import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const page = read('src/app/page.js');
const globalCss = read('src/app/globals.css');
const css = read('src/app/sociality-cinematic-intro-v70.css');
const pkg = JSON.parse(read('package.json'));

const checks = [
  ['cinematic stylesheet is imported once', (globalCss.match(/sociality-cinematic-intro-v70\.css/g) || []).length === 1],
  ['first-run intro has three timed scenes', page.includes('setScene(1); playAccent(784); }, 1450') && page.includes('setScene(2); playAccent(988); }, 3550') && page.includes('playAccent(1174); finishIntro(false); }, 5650')],
  ['intro automatically transitions after the cinematic sequence', page.includes('onContinueRef.current?.()') && page.includes('data-scene={scene}')],
  ['intro includes an immediate skip action', page.includes('onClick={() => finishIntro(true)}') && page.includes('onSkipRef.current?.()')],
  ['original sound is optional and persisted on this device', page.includes('sociality:welcome:sound:v1') && page.includes('AudioContextClass') && page.includes('SON INDISPONIBLE') && page.includes('disabled={!soundSupported}')],
  ['intro respects reduced-motion preferences', page.includes('prefers-reduced-motion: reduce') && page.includes('if (reduced)') && css.includes('@media (prefers-reduced-motion: reduce)')],
  ['ALGO keeps the existing AlgoFace component', /<AlgoFace expression=\{speaking \? \"speaking\" : current\.expression\}/.test(page) && page.includes('sociality-presenter-face') && page.includes('sociality-presenter-led-ring')],
  ['ALGO has three concise presenter scripts', page.includes('Bonjour. Je suis ALGO.') && page.includes('Tout commence par une connexion.') && page.includes('À toi de lui donner vie.')],
  ['ALGO voice remains user-initiated', page.includes('speechSynthesis.speak(utterance)') && page.includes('Écouter ALGO')],
  ['setup keeps interests, use style, account type and privacy', ['SOCIALITY_FIRST_RUN_INTERESTS.map', 'SOCIALITY_FIRST_RUN_STYLES.map', 'accountTypes.map', 'setPrivateAccount(true)'].every((item) => page.includes(item))],
  ['skip path reaches the compact setup step', page.includes('setAlgoFirstRunInitialStep(3)') && page.includes('initialStep={algoFirstRunInitialStep}')],
  ['empty-interest setup is allowed with neutral recommendations', !page.includes('if (!selectedInterests.length) return;') && page.includes('personalizationEnabled: selectedInterests.length > 0')],
  ['first-run completion markers remain account-scoped for authenticated users', page.includes('sociality:first-run:v1:${serverUserId}') && page.includes('onboardingCompleted: true') && page.includes('localIntroSeen = window.localStorage.getItem(`${firstRunPrefix}:intro`) === \"1\";')],
  ['settings contain a replay action', page.includes('Revoir l’accueil de SOCIALITY') || page.includes("Revoir l'accueil de SOCIALITY")],
  ['replaying the presentation never rewrites account preferences', page.includes('algoFirstRunReplayOnly') && page.includes('onPresentationComplete') && page.includes('isReplayEnd ?') && page.includes('setAlgoFirstRunReplayOnly(false)')],
  ['ALGO expressions react while its optional voice is speaking', page.includes('speaking ? \"speaking\" : current.expression') && css.includes('.sociality-presenter-character.is-speaking')],
  ['presenter speech has a visual typewriter reveal and cursor', page.includes('setVisibleBody(message.slice(0, position))') && css.includes('.sociality-presenter-caret')],
  ['mobile cinematic layout has safe-area and compact breakpoints', css.includes('env(safe-area-inset-top)') && css.includes('@media (max-width: 640px)') && css.includes('@media (max-width: 360px)')],
  ['ALGO presenter and preference panels have responsive rules', css.includes('.sociality-presenter-stage') && css.includes('.sociality-presenter-preferences') && css.includes('.sociality-presenter-footer') && css.includes('.sociality-presenter-replay-end')],
  ['new validation command is registered', pkg.scripts?.['check:intro:algo:v70']?.includes('check-sociality-cinematic-intro-v70.mjs')],
];

let failures = 0;
for (const [label, passed] of checks) {
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${label}`);
  if (!passed) failures += 1;
}
console.log(`\n${checks.length - failures}/${checks.length} checks passed`);
if (failures) process.exit(1);
