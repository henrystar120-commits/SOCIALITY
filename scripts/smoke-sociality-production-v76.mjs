const base = String(process.env.SOCIALITY_BASE_URL || '').replace(/\/+$/, '');
if (!base) {
  console.error('SOCIALITY_BASE_URL est requis. Exemple: https://votre-domaine.vercel.app');
  process.exit(2);
}

const checks = [
  { path: '/api/health', validate: (data) => data?.ok === true && data?.database === 'connected' && data?.tables?.users && data?.tables?.posts },
  { path: '/api/health/schema', validate: (data) => data?.ok === true && data?.database?.connected === true && data?.authentication?.ready === true && data?.discover?.ready === true },
  { path: '/api/health/social-core', validate: (data) => data?.ok === true && data?.ready === true && data?.features?.authentication?.ready === true && data?.features?.follows?.ready === true && data?.features?.messaging?.ready === true && data?.features?.discover?.ready === true },
];

const adminCookie = process.env.SOCIALITY_ADMIN_COOKIE;
if (adminCookie) {
  checks.push(
    { path: '/api/health/feed', admin: true, validate: (data) => data?.ok === true && data?.ready === true && data?.features?.homeFeed === true && data?.features?.reels === true },
    { path: '/api/health/social-features', admin: true, validate: (data) => data?.ok === true && data?.ready === true },
  );
}

let failed = 0;
for (const check of checks) {
  try {
    const response = await fetch(`${base}${check.path}`, {
      method: 'GET',
      headers: check.admin ? { cookie: adminCookie, accept: 'application/json' } : { accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
    });
    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await response.json() : null;
    const ok = response.status === 200 && check.validate(data);
    console.log(`${ok ? 'PASS' : 'FAIL'} ${check.path} — HTTP ${response.status}`);
    if (!ok) {
      failed++;
      console.log(JSON.stringify(data ?? { error: 'Réponse non JSON' }).slice(0, 1400));
    }
  } catch (error) {
    failed++;
    console.log(`FAIL ${check.path} — ${error.message}`);
  }
}

if (failed) {
  console.error(`SOCIALITY_PRODUCTION_SMOKE_V76: ${failed}/${checks.length} échec(s)`);
  process.exitCode = 1;
} else {
  console.log(`SOCIALITY_PRODUCTION_SMOKE_V76: ${checks.length}/${checks.length} contrôles de santé réussis.`);
  if (!adminCookie) console.log('NOTE: diagnostics feed/social-features ignorés (SOCIALITY_ADMIN_COOKIE non fourni).');
}
