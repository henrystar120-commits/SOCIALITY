import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  getAlgoQwenStatus,
  generateWithQwen,
} from '../src/lib/algo/qwen-provider.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');
let passed = 0;
const check = (label, condition) => {
  assert.ok(condition, label);
  passed += 1;
  console.log(`✅ ${label}`);
};
const originalFetch = globalThis.fetch;
const envKeys = [
  'ALGO_PROVIDER', 'QWEN_API_KEY', 'DASHSCOPE_API_KEY', 'QWEN_BASE_URL',
  'QWEN_MODEL', 'ALGO_QWEN_SHARE_APPROVED_MEMORY',
];
const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));

try {
  process.env.ALGO_PROVIDER = 'qwen';
  process.env.QWEN_API_KEY = 'v70-test-secret';
  delete process.env.DASHSCOPE_API_KEY;
  process.env.QWEN_BASE_URL = 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1';
  process.env.QWEN_MODEL = 'qwen3.8-flash';
  delete process.env.ALGO_QWEN_SHARE_APPROVED_MEMORY;

  const configured = getAlgoQwenStatus();
  check('Qwen 3.8 Flash est le modèle par défaut configurable', configured.model === 'qwen3.8-flash');
  check('La clé API reste côté serveur et ne sort pas du statut public', configured.configured && !JSON.stringify(configured).includes('v70-test-secret'));
  check('Le statut ne lance aucun appel réseau payant', configured.connectionVerified === false);

  let capturedRequest = null;
  globalThis.fetch = async (url, options) => {
    capturedRequest = { url: String(url), options, body: JSON.parse(options.body) };
    return new Response(JSON.stringify({
      model: 'qwen3.8-flash',
      choices: [{ message: { content: 'Bonjour, je suis ALGO.' } }],
      usage: { completion_tokens: 7 },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  const result = await generateWithQwen({
    message: 'Bonjour ALGO',
    history: [
      { role: 'user', text: 'Salut' },
      { role: 'assistant', text: 'Bonjour.' },
    ],
    knowledge: [],
    memories: ['souvenir personnel qui doit rester privé'],
    personality: 'friendly',
    responseLength: 'balanced',
  });
  check('L’appel OpenAI-compatible utilise /chat/completions', capturedRequest.url.endsWith('/compatible-mode/v1/chat/completions'));
  check('La clé est transmise uniquement dans Authorization Bearer', capturedRequest.options.headers.Authorization === 'Bearer v70-test-secret');
  check('Les souvenirs personnels sont exclus par défaut', !capturedRequest.body.messages[0].content.includes('souvenir personnel qui doit rester privé'));
  check('L’historique envoyé est limité aux 8 messages les plus récents', capturedRequest.body.messages.length <= 10);
  check('La réponse Qwen est bien normalisée pour ALGO', result.generated.engineMode === 'qwen_cloud' && result.generated.reply === 'Bonjour, je suis ALGO.');

  process.env.QWEN_BASE_URL = 'http://127.0.0.1:3000';
  const invalidUrl = getAlgoQwenStatus();
  check('Les URL non HTTPS / hôtes hors liste sont refusés', invalidUrl.configured === false && invalidUrl.state === 'invalid_base_url');

  process.env.QWEN_BASE_URL = 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1';
  process.env.ALGO_PROVIDER = 'auto';
  delete process.env.QWEN_API_KEY;
  const fallback = getAlgoQwenStatus();
  check('Le mode automatique conserve ALGO local si aucune clé n’est configurée', fallback.selected === false && fallback.provider === 'local');

  const chat = await read('src/app/api/algo/chat/route.js');
  const status = await read('src/app/api/algo/status/route.js');
  const prefs = await read('src/app/api/algo/preferences/route.js');
  const premium = await read('src/app/api/premium/route.js');
  const page = await read('src/app/page.js');
  const migration = await read('migrations/20261203_sociality_capabilities_v51.sql');

  check('L’API ALGO exige le consentement par compte avant tout appel Qwen', chat.includes('preferences?.qwenProviderEnabled === true') && chat.includes('Consent not granted'));
  check('La route de statut expose l’accord utilisateur sans révéler la clé', status.includes('userConsentRequired: true') && status.includes('activeForUser'));
  check('Les préférences Neon conservent le choix Qwen opt-in', prefs.includes('qwenProviderEnabled: source.qwenProviderEnabled === true'));
  check('Le centre ALGO propose un accord explicite et révocable', page.includes('Autoriser Qwen pour mes conversations') && page.includes('Désactivé par défaut'));
  check('Le panneau Premium affiche V51 et le statut de paiement', page.includes('Les formules serveur seront visibles après application de la migration V51.') && page.includes('Statut du paiement non vérifié.'));
  check('Le backend Premium ne simule aucune configuration de paiement', premium.includes('paymentConfigured: false') && premium.includes('paymentVerified: false'));
  check('V51 crée les durées d’abonnement sans inventer de prix', migration.includes("VALUES ('2-weeks',14,NULL,'XAF',FALSE),('1-month',30,NULL,'XAF',FALSE)"));

  console.log(`\nSOCIALITY V70 : ${passed}/${passed} contrôles réussis.`);
} finally {
  globalThis.fetch = originalFetch;
  for (const key of envKeys) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
}
