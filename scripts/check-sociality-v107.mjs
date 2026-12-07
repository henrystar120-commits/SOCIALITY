import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const required = [
  'src/lib/server/request-security.js',
  'src/app/api/admin/beta/route.js',
  'src/app/api/auth/login/route.js',
  'src/app/api/auth/register/route.js',
  'migrations/20261207_sociality_hardening_v107.sql',
  'scripts/audit-sociality-source-duplicates.mjs',
  'src/app/inscription/page.js',
];
for (const file of required) assert.ok(fs.existsSync(path.join(root, file)), `Fichier V107 manquant: ${file}`);

const securityUrl = pathToFileURL(path.join(root, 'src/lib/server/request-security.js'));
const security = await import(securityUrl.href);
const same = new Request('https://sociality.example/api/test', { method: 'POST', headers: { Origin: 'https://sociality.example' } });
const absentOrigin = new Request('https://sociality.example/api/test', { method: 'POST' });
const nullOrigin = new Request('https://sociality.example/api/test', { method: 'POST', headers: { Origin: 'null' } });
const crossOrigin = new Request('https://sociality.example/api/test', { method: 'POST', headers: { Origin: 'https://evil.example' } });
assert.equal(security.isSameOriginRequest(same), true, 'Une origine identique doit être acceptée.');
assert.equal(security.isSameOriginRequest(absentOrigin), false, 'Une mutation sans Origin doit être refusée.');
assert.equal(security.isSameOriginRequest(nullOrigin), false, 'Une origine opaque doit être refusée.');
assert.equal(security.isSameOriginRequest(crossOrigin), false, 'Une origine externe doit être refusée.');
assert.ok(read('src/lib/server/request-security.js').includes('split(",").map((part) => part.trim()).filter(Boolean).at(-1)'), 'La limite IP doit utiliser le pair final ajouté par le proxy, pas le préfixe contrôlé par le client.');
assert.ok(read('src/lib/server/request-security.js').includes('sweepExpiredRateLimitRows'), 'Les anciens compteurs de limitation doivent être purgés par lots.');
const xffOnlyRequest = new Request('https://sociality.example/api/test', { method: 'POST', headers: { Origin: 'https://sociality.example', 'x-forwarded-for': '198.51.100.7' } });
assert.equal(security.isSameOriginRequest(xffOnlyRequest), true, 'Le contrôle CSRF dépend de Origin, pas de l IP.');
assert.equal(security.isWeakPassword('password123456'), true, 'Un mot de passe courant doit être refusé.');
assert.equal(security.isWeakPassword('123456789012'), true, 'Une suite numérique doit être refusée.');
assert.equal(security.isWeakPassword('T0uteUnePhrase!Longue-2026'), false, 'Une phrase secrète robuste doit être acceptée.');
const safePayload = security.sanitizePublicApiPayload({
  ok: false, code: '42P01', missingRelations: ['sociality_users'],
  diagnostic: { stage: 'query', column: 'token_hash' },
  error: 'relation \"sociality_users\" does not exist',
  message: 'Service indisponible', nested: { column: 'password_hash', keep: true },
});
assert.equal(safePayload.code, 'DATABASE_ERROR', 'Les SQLSTATE ne doivent pas être exposés aux clients.');
assert.equal(security.sanitizePublicApiPayload({ code: '22001' }).code, 'DATABASE_ERROR', 'Tous les SQLSTATE PostgreSQL doivent être masqués, pas seulement une liste partielle.');
assert.equal('missingRelations' in safePayload, false, 'Les noms de tables manquantes ne doivent pas être exposés.');
assert.equal('diagnostic' in safePayload, false, 'Les détails du diagnostic ne doivent pas être exposés.');
assert.equal(safePayload.error, 'Une erreur interne est survenue. Les détails ont été enregistrés côté serveur.', 'Les erreurs SQL brutes ne doivent pas être exposées.');
assert.equal('column' in safePayload.nested, false, 'Les colonnes internes ne doivent pas être exposées.');
assert.equal(safePayload.message, 'Service indisponible', 'Le message utilisateur doit être conservé.');
const safeMessage = security.sanitizePublicApiPayload({ message: 'column token_hash does not exist' });
assert.equal(safeMessage.message, 'Une erreur interne est survenue. Les détails ont été enregistrés côté serveur.', 'Les détails SQL ne doivent pas fuiter dans le champ message.');
assert.equal(safePayload.nested.keep, true, 'Les données fonctionnelles doivent être conservées.');
assert.ok(security.sanitizePublicApiPayload({ code: '42P01' }).code === 'DATABASE_ERROR', 'Les codes SQL internes doivent rester masqués.');

// Exercise the fixed-window limiter with a deterministic fake PostgreSQL client.
process.env.SOCIALITY_RATE_LIMIT_SECRET = 'V107_UNIT_TEST_SECRET_NOT_FOR_PRODUCTION';
const buckets = new Map();
const fakeClient = {
  async query(sql, values = []) {
    if (sql.includes('INSERT INTO public.sociality_auth_rate_limits')) {
      const [action, scopeHash] = values;
      const key = `${action}:${scopeHash}`;
      const attempts = (buckets.get(key) || 0) + 1;
      buckets.set(key, attempts);
      return { rows: [{ attempts, retry_after: 900 }] };
    }
    if (sql.includes('DELETE FROM public.sociality_auth_rate_limits')) {
      const [action, scopeHash] = values;
      buckets.delete(`${action}:${scopeHash}`);
      return { rows: [], rowCount: 1 };
    }
    throw new Error(`Requête inattendue dans le test du rate limiter: ${sql.slice(0, 80)}`);
  },
};
const loginRequest = new Request('https://sociality.example/api/auth/login', {
  method: 'POST',
  headers: { Origin: 'https://sociality.example', 'x-real-ip': '203.0.113.10' },
});
for (let attempt = 1; attempt <= 10; attempt += 1) {
  const result = await security.consumeAuthRateLimit(fakeClient, loginRequest, 'login', 'henry-test');
  assert.equal(result.limited, false, `La tentative ${attempt} ne doit pas être bloquée prématurément.`);
}
const limited = await security.consumeAuthRateLimit(fakeClient, loginRequest, 'login', 'henry-test');
assert.equal(limited.limited, true, 'Le 11e essai du même identifiant doit être limité.');
await security.clearIdentifierAuthRateLimit(fakeClient, loginRequest, 'login', 'henry-test');
const afterSuccessfulLogin = await security.consumeAuthRateLimit(fakeClient, loginRequest, 'login', 'henry-test');
assert.equal(afterSuccessfulLogin.limited, false, 'Le compteur identifiant doit pouvoir être remis à zéro après une connexion réussie.');
const sharedIpRequest = new Request('https://sociality.example/api/auth/login', {
  method: 'POST', headers: { Origin: 'https://sociality.example', 'x-real-ip': '203.0.113.20' },
});
for (let attempt = 0; attempt < 120; attempt += 1) {
  const result = await security.consumeAuthRateLimit(fakeClient, sharedIpRequest, 'login', `tester-${attempt}`);
  assert.equal(result.limited, false, `La tentative ${attempt + 1} sur IP partagée doit rester permise sous 120.`);
}
const sharedIpLimited = await security.consumeAuthRateLimit(fakeClient, sharedIpRequest, 'login', 'tester-over-limit');
assert.equal(sharedIpLimited.limited, true, 'La 121e tentative sur la même IP doit être limitée.');
const sharedRegisterIp = new Request('https://sociality.example/api/auth/register', {
  method: 'POST', headers: { Origin: 'https://sociality.example', 'x-real-ip': '203.0.113.30' },
});
for (let attempt = 0; attempt < 100; attempt += 1) {
  const result = await security.consumeAuthRateLimit(fakeClient, sharedRegisterIp, 'register', `new-tester-${attempt}`);
  assert.equal(result.limited, false, `L'inscription ${attempt + 1} sur IP partagée doit rester permise sous 100/h.`);
}
const sharedRegisterLimited = await security.consumeAuthRateLimit(fakeClient, sharedRegisterIp, 'register', 'new-tester-over-limit');
assert.equal(sharedRegisterLimited.limited, true, 'La 101e inscription sur la même IP doit être limitée.');
const noProxyIpRequest = new Request('https://sociality.example/api/auth/login', {
  method: 'POST', headers: { Origin: 'https://sociality.example' },
});
for (const identifier of ['local-user-a', 'local-user-b']) {
  const result = await security.consumeAuthRateLimit(fakeClient, noProxyIpRequest, 'login', identifier);
  assert.equal(result.limited, false, 'Sans IP fournie par un proxy de confiance, des identifiants distincts ne doivent pas partager un bucket IP global.');
}
const forwardedPeerA = new Request('https://sociality.example/api/auth/login', { method: 'POST', headers: { Origin: 'https://sociality.example', 'x-forwarded-for': '198.51.100.99, 203.0.113.44' } });
const forwardedPeerB = new Request('https://sociality.example/api/auth/login', { method: 'POST', headers: { Origin: 'https://sociality.example', 'x-forwarded-for': '192.0.2.77, 203.0.113.44' } });
for (let attempt = 0; attempt < 120; attempt += 1) {
  const result = await security.consumeAuthRateLimit(fakeClient, forwardedPeerA, 'login', `xff-user-${attempt}`);
  assert.equal(result.limited, false, 'Le pair réseau ajouté à droite doit rester sous la limite.');
}
const forwardedPeerLimited = await security.consumeAuthRateLimit(fakeClient, forwardedPeerB, 'login', 'xff-user-over-limit');
assert.equal(forwardedPeerLimited.limited, true, 'Le dernier pair X-Forwarded-For doit partager le bucket, même si le préfixe injecté change.');
assert.equal(security.sanitizePublicApiPayload({code:'LIMIT'}).code, 'LIMIT', 'Les codes applicatifs de cinq caractères ne doivent pas être classés comme SQLSTATE.');

const page = read('src/app/page.js');
assert.ok(page.includes('SOCIALITY_V107_HARDENING_APPLIED'), 'Le garde-fou anti-suppression abusive des publications manque.');
assert.ok(page.includes('data-sociality-v107-algo-composer="persistent"'), 'Le composer ALGO persistant manque.');
assert.ok(page.includes('const definitiveMissing'), 'La distinction entre publication supprimée et inaccessible manque.');
const postIdHelper = read('src/lib/server/sociality-post-ids.js');
assert.ok(postIdHelper.includes('export function canonicalSocialityPostId'), 'Le normaliseur canonique des identifiants de publication manque.');
for (const route of [
  'src/app/api/posts/[id]/reaction/route.js',
  'src/app/api/posts/[id]/comments/route.js',
  'src/app/api/posts/[id]/save/route.js',
  'src/app/api/posts/[id]/share/route.js',
  'src/app/api/posts/[id]/download-permissions/route.js',
  'src/app/api/posts/[id]/export/route.js',
  'src/app/api/posts/[id]/media/[mediaId]/route.js',
  'src/app/api/posts/[id]/route.js',
]) assert.ok(read(route).includes('canonicalSocialityPostId('), `Identifiant de publication non normalisé: ${route}`);
assert.ok(read('src/app/video-studio-pro.css').includes('SOCIALITY V107 — responsive video editor'), 'Les règles mobiles du studio vidéo sont absentes.');
const postMediaRoute = read('src/app/api/posts/media/[mediaId]/route.js');
if (postMediaRoute) {
  assert.ok(postMediaRoute.includes('SOCIALITY_POST_MEDIA_READ_FAILED'), 'La route média doit conserver les détails uniquement dans les logs.');
  assert.ok(!postMediaRoute.includes('code, relation }, { status: 503'), 'La route média ne doit pas exposer le nom interne de relation.');
}
const beta = read('src/app/api/admin/beta/route.js');
assert.ok(beta.includes('SOCIALITY_V107_OPTIONAL_VIDEO_QUERY'), 'La requête vidéo facultative du centre BETA manque.');
assert.ok(beta.includes('const video = videoStats;') && beta.includes('let videoStats = null;') && beta.includes('videoMetricsAvailable: Boolean(video)') && beta.includes('video ? Number(video.total || 0) : null'), 'Le centre BETA doit traiter les statistiques vidéo comme facultatives et renvoyer null quand elles sont absentes.');
assert.ok(!beta.includes('if (!["42P01", "42703"].includes(String(videoError?.code || ""))) throw videoError;'), 'Une erreur du worker vidéo ne doit jamais bloquer le centre de retours BETA.');
assert.ok(read('src/app/page.js').includes('SOCIALITY_V107_BETA_VIDEO_METRICS_NOTICE'), 'Le centre BETA doit signaler clairement si seules les statistiques vidéo sont indisponibles.');
const login = read('src/app/api/auth/login/route.js');
assert.ok(login.includes('consumeAuthRateLimit') && login.includes('verifyPasswordOrDummy') && login.includes('clearIdentifierAuthRateLimit(client, request, \"login\"'), 'La protection de connexion V107 manque.');
assert.ok(login.includes('LOWER(u.username) = $1') && login.includes('LOWER(u.email) = $1'), 'La requête de connexion doit correspondre aux index fonctionnels LOWER.');
const register = read('src/app/api/auth/register/route.js');
assert.ok(register.includes('isWeakPassword') && register.includes('consumeAuthRateLimit'), 'La protection d’inscription V107 manque.');
const registrationUi = read('src/app/inscription/page.js');
assert.ok(registrationUi.includes('value.length >= 12') && registrationUi.includes('minLength={12}') && registrationUi.includes('entre 12 et 128 caractères') && !registrationUi.includes('minLength={12} minLength={12}'), 'Le formulaire doit annoncer et appliquer la politique 12 caractères sans attribut dupliqué.');
const core = read('src/lib/server/sociality.js');
assert.ok(core.includes('SOCIALITY_V107_EXPIRED_SESSION_SWEEP'), 'Le nettoyage borné des anciennes sessions expirées manque.');
assert.ok(core.includes('sanitizePublicApiPayload(data)'), 'La redaction centralisée des diagnostics API manque.');
const sql = read('migrations/20261207_sociality_hardening_v107.sql');
assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.sociality_auth_rate_limits'), 'La table du rate limiter manque dans la migration.');
assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.sociality_beta_feedback'), 'Le correctif de stockage BETA/V49 manque dans la migration.');
assert.ok(sql.includes('ALTER TABLE public.sociality_beta_feedback ADD COLUMN IF NOT EXISTS'), 'La réparation d’une migration V49 partielle manque.');
assert.ok(sql.includes('sociality_users_username_lower_v107_idx') && sql.includes('sociality_users_email_lower_v107_idx'), 'Les index de recherche insensible à la casse manquent.');
const packageJson = JSON.parse(read('package.json'));
assert.ok(packageJson.scripts?.prebuild?.includes('check-sociality-v107.mjs'), 'Le contrôle V107 doit être dans prebuild.');
assert.ok(packageJson.scripts?.['check:sociality']?.includes('check-sociality-v107.mjs'), 'Le contrôle V107 doit aussi être dans check:sociality.');

const mutationRoutes = [];
const walkMutationRoutes = (dir) => {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { walkMutationRoutes(full); continue; }
    if (!entry.isFile() || entry.name !== 'route.js') continue;
    const relative = path.relative(root, full).replaceAll(path.sep, '/');
    if (/\/(?:webhooks?|cron|internal)\//i.test(`/${relative}`)) continue;
    const source = fs.readFileSync(full, 'utf8');
    const methods = [...source.matchAll(/export\s+async\s+function\s+(POST|PUT|PATCH|DELETE)\s*\(/g)];
    if (methods.length) mutationRoutes.push({ relative, source, methods });
  }
};
walkMutationRoutes(path.join(root, 'src/app/api'));
for (const route of mutationRoutes) {
  assert.ok(/import\s*\{[^}]*\bisSameOriginRequest\b[^}]*\}\s*from\s*["'][^"']*request-security\.js["']/.test(route.source), `Import du helper d’origine absent: ${route.relative}`);
  assert.ok(route.source.includes('isSameOriginRequest('), `Contrôle CSRF/origine central absent: ${route.relative}`);
  for (const method of route.methods) {
    const signature = method[0].match(/\(\s*([A-Za-z_$][\w$]*)?/);
    const requestName = signature?.[1] || 'request';
    const start = method.index + method[0].length;
    const bodyStart = route.source.indexOf('{', start) + 1;
    const earlyBody = route.source.slice(bodyStart, bodyStart + 700);
    const hasCentralGuard = earlyBody.includes(`isSameOriginRequest(${requestName})`);
    assert.ok(hasCentralGuard, `Garde d’origine centralisée absente dans ${method[1]} ${route.relative}`);
  }
}

const healthRoutes = [];
const healthRoot = path.join(root, 'src/app/api/health');
const walkHealth = (dir) => {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { walkHealth(full); continue; }
    if (entry.isFile() && entry.name === 'route.js') healthRoutes.push(path.relative(root, full).replaceAll(path.sep, '/'));
  }
};
walkHealth(healthRoot);
for (const file of healthRoutes) {
  const source = read(file);
  const protectedByExistingAdminGuard = source.includes('currentUser(request, client)') &&
    source.includes('super_admin') && source.includes('semi_admin') && source.includes('admin') &&
    (source.includes('isAdmin(') || source.includes('includes(v107Role)') || source.includes('includes(role)') || source.includes('role ==='));
  assert.ok(source.includes('SOCIALITY_V107_ADMIN_HEALTH_GUARD') || protectedByExistingAdminGuard, `Route de diagnostic non protégée: ${file}`);
}
const socialFeaturesHealth = read('src/app/api/health/social-features/route.js');
if (socialFeaturesHealth) {
  assert.ok(socialFeaturesHealth.includes('currentUser(request, client)'), 'Le diagnostic social-features doit exiger une session.');
  assert.ok(socialFeaturesHealth.includes('Diagnostic réservé à l’administration SOCIALITY') || socialFeaturesHealth.includes("Diagnostic réservé à l'administration SOCIALITY"), 'Le diagnostic social-features doit être réservé aux administrateurs.');
}

// Syntax-check every API/server JavaScript module; JSX is compiled by Next during the real build.
const jsFiles = [];
const walk = (dir) => {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile() && entry.name.endsWith('.js')) jsFiles.push(full);
  }
};
walk(path.join(root, 'src/app/api'));
walk(path.join(root, 'src/lib/server'));
for (const file of new Set(jsFiles)) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  assert.equal(result.status, 0, `Syntaxe JS invalide: ${path.relative(root, file)}\n${result.stderr || result.stdout}`);
}

// Parse the large client page as JSX when TypeScript is available in the build environment.
const jsxParserScript = `const fs=require("node:fs");const ts=require("typescript");const file=process.argv[1];const src=fs.readFileSync(file,"utf8");const out=ts.transpileModule(src,{fileName:file,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,allowJs:true}});const errors=(out.diagnostics||[]).filter(x=>x.category===ts.DiagnosticCategory.Error);if(errors.length){for(const d of errors)console.error(ts.flattenDiagnosticMessageText(d.messageText," "));process.exit(1)}console.log("SOCIALITY_PAGE_JSX_OK");`;
const jsxResult = spawnSync(process.execPath, ['-e', jsxParserScript, path.join(root, 'src/app/page.js')], { encoding: 'utf8' });
if (jsxResult.status === 0) {
  assert.ok(jsxResult.stdout.includes('SOCIALITY_PAGE_JSX_OK'), 'Le parseur JSX doit confirmer la page principale.');
  console.log('SOCIALITY page.js JSX: syntaxe validée par TypeScript.');
} else if (/Cannot find module ['\"]typescript['\"]/.test(jsxResult.stderr || '')) {
  console.log('SOCIALITY page.js JSX: contrôle local ignoré (TypeScript absent); Next.js effectuera le parsing pendant le build.');
} else {
  assert.fail(`Erreur de parsing JSX dans src/app/page.js\n${jsxResult.stderr || jsxResult.stdout}`);
}

console.log(`SOCIALITY V107: ${mutationRoutes.length} routes mutantes protégées par l’origine, rate limiting et remise à zéro, redaction des diagnostics, BETA/V49, publications, ALGO, sessions et ${new Set(jsFiles).size} modules API/serveur vérifiés.`);
