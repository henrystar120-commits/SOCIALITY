import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const patchDirectory = path.dirname(fileURLToPath(import.meta.url));
const marker = 'SOCIALITY_V107_HARDENING_APPLIED';
const securitySource = path.join(root, 'src/lib/server/request-security.js');
const changed = [];
const changedSet = new Set();
const skipped = [];
const snapshots = new Map();

function read(rel) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) return null;
  return { file, text: fs.readFileSync(file, 'utf8') };
}
function write(rel, text) {
  const file = path.join(root, rel);
  if (!snapshots.has(rel)) snapshots.set(rel, fs.existsSync(file) ? fs.readFileSync(file) : null);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
  if (!changedSet.has(rel)) { changedSet.add(rel); changed.push(rel); }
}
function relativeImport(fromRel, toRel = 'src/lib/server/request-security.js') {
  let value = path.posix.relative(path.posix.dirname(fromRel), toRel);
  if (!value.startsWith('.')) value = `./${value}`;
  return value;
}
function addImport(source, statement) {
  if (source.includes(statement)) return source;
  const parsed = statement.match(/^import\s*\{([^}]+)\}\s*from\s*(["'])([^"']+)\2;$/);
  if (!parsed) return `${statement}\n${source}`;
  const requestedNames = parsed[1].split(',').map((value) => value.trim()).filter(Boolean);
  const modulePath = parsed[3];
  const existing = [...source.matchAll(/import\s*\{([^}]+)\}\s*from\s*(["'])([^"']+)\2\s*;?/g)]
    .find((match) => match[3] === modulePath);
  if (existing) {
    const present = new Set(existing[1].split(',').map((value) => value.trim()).filter(Boolean));
    const missing = requestedNames.filter((name) => !present.has(name));
    if (!missing.length) return source;
    const replacement = `import { ${[...present, ...missing].join(', ')} } from ${JSON.stringify(modulePath)};`;
    return source.replace(existing[0], replacement);
  }
  return `${statement}\n${source}`;
}
function insertMutationGuards(rel, methods) {
  const item = read(rel);
  if (!item) { skipped.push(`${rel} (absent dans ce dépôt)`); return; }
  let source = item.text;
  const importPath = relativeImport(rel);
  source = addImport(source, `import { isSameOriginRequest } from ${JSON.stringify(importPath)};`);
  let insertions = 0;
  let matchedHandlers = 0;
  for (const method of methods) {
    const regex = new RegExp(`export\\s+async\\s+function\\s+${method}\\s*\\(\\s*([A-Za-z_$][\\w$]*)?[^)]*\\)\\s*\\{`);
    const match = regex.exec(source);
    if (!match) continue;
    matchedHandlers += 1;
    const requestName = match[1] || 'request';
    const open = match.index + match[0].length;
    const nearby = source.slice(open, open + 1400);
    // Require the centralized helper at the route boundary. Even if a legacy
    // sameOrigin() helper exists later in the handler, it must not bypass this guard.
    if (nearby.includes(`isSameOriginRequest(${requestName})`)) continue;
    const guard = `\n  if (!isSameOriginRequest(${requestName})) {\n    return new Response(JSON.stringify({ ok: false, error: "Origine de requête non autorisée.", code: "ORIGIN_FORBIDDEN" }), { status: 403, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });\n  }\n`;
    source = source.slice(0, open) + guard + source.slice(open);
    insertions += 1;
  }
  if (insertions) write(rel, source);
  else if (source !== item.text) write(rel, source);
  else if (!matchedHandlers) skipped.push(`${rel} (signature de handler non reconnue)`);
}

function patchPage() {
  const item = read('src/app/page.js');
  if (!item) throw new Error('src/app/page.js introuvable. Le patch attend la source canonique src/.');
  let source = item.text;
  if (source.includes(marker)) return;

  const reconcileStart = source.indexOf('  const reconcileMissingPost = async (postOrId, error) => {');
  const reconcileEnd = source.indexOf('\n  const deletePost = async (post) => {', reconcileStart);
  if (reconcileStart < 0 || reconcileEnd < 0) throw new Error('Ancrage reconcileMissingPost introuvable : arrêt sans modifier page.js.');
  const reconcile = `  // ${marker}: a generic 404 can mean private/inaccessible, not deleted.\n  const reconcileMissingPost = async (postOrId, error) => {\n    const status = Number(error?.status || error?.response?.status || 0);\n    const code = String(error?.code || error?.payload?.code || "").toUpperCase();\n    const definitiveMissing = ["POST_NOT_FOUND", "PUBLICATION_NOT_FOUND"].includes(code);\n    if (status !== 404 && !definitiveMissing && !["RESOURCE_NOT_FOUND"].includes(code)) return false;\n    const rawId = typeof postOrId === "object" ? postOrId?.id : postOrId;\n    const id = String(rawId || "").replace(/^post-/, "");\n\n    // Only an explicit post-specific server code can remove a card locally.\n    // A bare 404 from a reaction/comment endpoint may be a visibility denial.\n    if (id && definitiveMissing) removeDeletedPostEverywhere(id);\n    void refreshServerFeed({ silent: true }).catch(() => false);\n    setDiscoverRefresh((value) => value + 1);\n    setReelsRetryToken((value) => value + 1);\n    notify(definitiveMissing\n      ? "Cette publication a été supprimée. Le fil a été actualisé."\n      : "Cette publication est momentanément inaccessible. Elle est conservée pendant la vérification du fil.");\n    return true;\n  };\n`;
  source = source.slice(0, reconcileStart) + reconcile + source.slice(reconcileEnd);

  const sendNeedle = '  const sendAlgoMessage = async (event) => {\n    event?.preventDefault();';
  if (!source.includes(sendNeedle)) throw new Error('Ancrage sendAlgoMessage introuvable : arrêt sans modifier ALGO.');
  source = source.replace(sendNeedle, `${sendNeedle}\n    // ${marker}: sending from Brain/Personality/Lab returns to the live conversation.\n    if (algoPanelTab !== "chat") setAlgoPanelTab("chat");`);

  const labNeedle = '{algoPanelTab === "lab" && String(profile.role || "").toLowerCase().replace(/[\\s-]+/g,"_") === "super_admin" && <SocialityAlgoLab/>}';
  if (!source.includes(labNeedle)) throw new Error('Ancrage ALGO Lab introuvable : arrêt sans insérer le composer.');
  const composer = `${labNeedle}\n            {algoPanelTab !== "chat" && <div className="sociality-algo-composer shrink-0 border-t border-white/[.10] bg-[#111420] px-3 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 sm:px-6" data-sociality-v107-algo-composer="persistent">\n              <form onSubmit={sendAlgoMessage} className="mx-auto flex max-w-5xl items-end gap-2 rounded-[19px] border border-white/[.14] bg-[#1a1e2c] p-2 focus-within:border-violet-300/70">\n                <textarea maxLength={4000} value={algoInput} onChange={(event)=>{setAlgoInput(event.target.value);setAlgoFaceExpression(event.target.value.trim()?"writing":"idle");}} onKeyDown={(event)=>{if(event.key==="Enter"&&!event.shiftKey){event.preventDefault();sendAlgoMessage(event);}}} rows={1} aria-label="Écrire à ALGO" placeholder="Écris à ALGO…" className="max-h-28 min-h-11 min-w-0 flex-1 resize-y bg-transparent px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/40" />\n                <button type="submit" disabled={!algoInput.trim()||algoIsTyping} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-violet-400 text-white disabled:opacity-40" aria-label="Envoyer à ALGO"><Icon name={algoIsTyping ? "spark" : "send"} size={17}/></button>\n              </form>\n              <p className="mx-auto mt-1 max-w-5xl text-center text-[9px] text-white/40">Entrée pour envoyer · Maj + Entrée pour une nouvelle ligne</p>\n            </div>}`;
  source = source.replace(labNeedle, composer);
  source = source.replace('  const reconcileMissingPost = async', `  // ${marker}\n  const reconcileMissingPost = async`);
  write('src/app/page.js', source);
}

function patchBeta() {
  const rel = 'src/app/api/admin/beta/route.js';
  const item = read(rel);
  if (!item) { skipped.push(`${rel} (absent)`); return; }
  let source = item.text;
  if (source.includes('SOCIALITY_V107_OPTIONAL_VIDEO_QUERY')) return;
  const declaration = 'const [summaryResult, rowsResult, accountsResult, videoResult] = await Promise.all([';
  const start = source.indexOf(declaration);
  const arrayEnd = source.indexOf('\n      ]);', start);
  const videoStart = source.lastIndexOf('        client.query(`SELECT COUNT(*)::int AS total,', arrayEnd);
  if (start < 0 || videoStart < 0 || arrayEnd < 0) throw new Error('Ancrage Promise.all du centre BETA introuvable.');
  const videoQueryMatch = source.slice(videoStart, arrayEnd).match(/client\.query\((`[\s\S]*?`)\),?\s*$/);
  if (!videoQueryMatch) throw new Error('La requête sociality_video_jobs du centre BETA n’a pas été reconnue.');
  const videoSql = videoQueryMatch[1];
  let prefix = source.slice(start, videoStart).replace(/,\s*$/, '');
  prefix = prefix.replace(/const \[summaryResult,\s*rowsResult,\s*accountsResult,\s*videoResult\] = await Promise\.all\(\[/, 'const [summaryResult, rowsResult, accountsResult] = await Promise.all([');
  const replacement = `${prefix}
      ]);
      // SOCIALITY_V107_OPTIONAL_VIDEO_QUERY: V48 worker metrics cannot block V49 feedback.
      let videoStats = null;
      try {
        const videoResult = await client.query(${videoSql});
        videoStats = videoResult.rows[0] || null;
      } catch (videoError) {
        console.warn("SOCIALITY_ADMIN_BETA_VIDEO_METRICS_UNAVAILABLE", { code: videoError?.code || "UNKNOWN" });
        videoStats = null;
      }`;
  source = source.slice(0, start) + replacement + source.slice(arrayEnd + '\n      ]);'.length);
  source = source.replace('const video = videoResult.rows[0] || {};', 'const video = videoStats;');
  source = source.replace(
    `videoJobs: Number(video.total || 0), videoQueued: Number(video.queued || 0),
          videoProcessing: Number(video.processing || 0), videoFailed: Number(video.failed || 0),
          videoCompleted: Number(video.completed || 0),`,
    `videoMetricsAvailable: Boolean(video),
          videoJobs: video ? Number(video.total || 0) : null, videoQueued: video ? Number(video.queued || 0) : null,
          videoProcessing: video ? Number(video.processing || 0) : null, videoFailed: video ? Number(video.failed || 0) : null,
          videoCompleted: video ? Number(video.completed || 0) : null,`,
  );
  source = source.replace("return json({ ok: false, error: 'Les données BETA sont indisponibles. Vérifie la migration V49.' }, 503);", "return json({ ok: false, error: 'Le centre BETA est momentanément indisponible. Consulte les journaux serveur SOCIALITY_ADMIN_BETA_GET_FAILED (migrations V48/V49).' }, 503);");
  source = source.replace("return json({ ok: false, error: 'Les données BETA sont indisponibles. Vérifie la migration V49.' },503);", "return json({ ok: false, error: 'Le centre BETA est momentanément indisponible. Consulte les journaux serveur SOCIALITY_ADMIN_BETA_GET_FAILED (migrations V48/V49).' },503);");
  write(rel, source);
}


function patchBetaUi() {
  const rel = 'src/app/page.js';
  const item = read(rel);
  if (!item) throw new Error('page.js absent pendant la correction du centre BETA.');
  let source = item.text;
  const marker = 'SOCIALITY_V107_BETA_VIDEO_METRICS_NOTICE';
  if (source.includes(marker)) return;
  const needle = `<div className="space-y-2">{(adminBetaData?.feedback || []).filter((item)=>adminBetaFilter==='all'||item.status===adminBetaFilter).map((item)=>`;
  if (!source.includes(needle)) { skipped.push('src/app/page.js (affichage de la notice BETA vidéo non inséré : ancrage UI V106 différent)'); return; }
  source = source.replace(needle, `{adminBetaData?.summary?.videoMetricsAvailable===false && <p className="${marker} mb-3 rounded-xl border border-amber-300/15 bg-amber-300/[.06] p-3 text-[9px] leading-5 text-amber-100/80">La file des retours BETA est disponible. Les statistiques du moteur vidéo sont momentanément indisponibles ; elles ne bloquent pas les retours.</p>}\n                    ${needle}`);
  write(rel, source);
}

function patchPostActionIds() {
  const helperRel = 'src/lib/server/sociality-post-ids.js';
  const existingHelper = read(helperRel);
  if (!existingHelper) {
    write(helperRel, `/** Canonicalize legacy client post IDs before PostgreSQL lookups. */
export function canonicalSocialityPostId(value) {
  const id = String(value ?? "").trim();
  return id.startsWith("post-") ? id.slice(5).trim() : id;
}
`);
  } else if (!existingHelper.text.includes('export function canonicalSocialityPostId')) {
    // Preserve any existing exports/helpers rather than replacing the module.
    write(helperRel, `${existingHelper.text.trimEnd()}

/** Canonicalize legacy client post IDs before PostgreSQL lookups. */
export function canonicalSocialityPostId(value) {
  const id = String(value ?? "").trim();
  return id.startsWith("post-") ? id.slice(5).trim() : id;
}
`);
  }
  const routes = [
    'src/app/api/posts/[id]/reaction/route.js',
    'src/app/api/posts/[id]/comments/route.js',
    'src/app/api/posts/[id]/save/route.js',
    'src/app/api/posts/[id]/share/route.js',
    'src/app/api/posts/[id]/download-permissions/route.js',
    'src/app/api/posts/[id]/export/route.js',
    'src/app/api/posts/[id]/media/[mediaId]/route.js',
    'src/app/api/posts/[id]/route.js',
  ];
  for (const rel of routes) {
    const item = read(rel);
    if (!item) { skipped.push(`${rel} (route d’action absente)`); continue; }
    let source = item.text;
    if (source.includes('SOCIALITY_V107_CANONICAL_POST_ID')) continue;
    source = addImport(source, `import { canonicalSocialityPostId } from ${JSON.stringify(relativeImport(rel, helperRel))};`);
    let changedRoute = false;
    source = source.replace(/(^[ \t]*)const \{\s*id\s*\}\s*=\s*await context\.params\s*;/gm, (_match, indent) => {
      changedRoute = true;
      return `${indent}const { id: rawId } = await context.params;\n${indent}const id = canonicalSocialityPostId(rawId); // SOCIALITY_V107_CANONICAL_POST_ID`;
    });
    source = source.replace(/(^[ \t]*)const \{\s*id\s*:\s*postId\s*\}\s*=\s*await context\.params\s*;/gm, (_match, indent) => {
      changedRoute = true;
      return `${indent}const { id: rawPostId } = await context.params;\n${indent}const postId = canonicalSocialityPostId(rawPostId); // SOCIALITY_V107_CANONICAL_POST_ID`;
    });
    source = source.replace(/(^[ \t]*)const \{\s*id\s*,\s*mediaId\s*\}\s*=\s*await context\.params\s*;/gm, (_match, indent) => {
      changedRoute = true;
      return `${indent}const { id: rawPostId, mediaId } = await context.params;\n${indent}const id = canonicalSocialityPostId(rawPostId); // SOCIALITY_V107_CANONICAL_POST_ID`;
    });
    if (!changedRoute && !source.includes('canonicalSocialityPostId(')) {
      throw new Error(`Ancrage d’identifiant de publication inconnu dans ${rel}; arrêt sans laisser de route non corrigée.`);
    }
    if (changedRoute || source !== item.text) write(rel, source);
  }
}

function patchVideoStudioMobileStyles() {
  const rel = 'src/app/video-studio-pro.css';
  const item = read(rel);
  if (!item) { skipped.push(`${rel} absent`); return; }
  if (item.text.includes('SOCIALITY V107 — responsive video editor')) return;
  const rules = `\n\n/* SOCIALITY V83 — responsive mobile editor ergonomics. */
/* SOCIALITY V107 — responsive video editor. Codec, HDR and export pipeline remain untouched. */\n@media (max-width: 767px) {\n  .svs-root { min-width: 0; width: 100%; padding-bottom: calc(88px + env(safe-area-inset-bottom)); }\n  .svs-step-grid, .svs-editor-layout { grid-template-columns: minmax(0, 1fr); }\n  .svs-settings { position: static; min-width: 0; }\n  .svs-stage { width: min(100%, 360px); max-height: 54dvh; }\n  .svs-track { grid-template-columns: minmax(0, 1fr); gap: 6px; }\n  .svs-track-items { max-width: 100%; overflow-x: auto; overscroll-behavior-x: contain; }\n  .svs-header-actions { width: 100%; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }\n  .svs-field input:not([type=range]):not([type=color]), .svs-field select, .svs-field textarea { min-height: 44px; font-size: 16px; }\n}\n`;
  write(rel, `${item.text.trimEnd()}${rules}`);
}

function patchLogin() {
  const rel = 'src/app/api/auth/login/route.js';
  const item = read(rel);
  if (!item) throw new Error(`${rel} introuvable.`);
  let source = item.text;
  source = addImport(source, `import { consumeAuthRateLimit, clearIdentifierAuthRateLimit, verifyPasswordOrDummy, isSameOriginRequest } from ${JSON.stringify(relativeImport(rel))};`);
  const rateAnchor = '    return await db(async (client) => {\n      stage = "find-user";';
  if (source.includes(rateAnchor)) {
    source = source.replace(rateAnchor, `    return await db(async (client) => {\n      stage = "rate-limit";\n      const rateLimit = await consumeAuthRateLimit(client, request, "login", identifier);\n      if (rateLimit.limited) return json({ ok: false, error: "Trop de tentatives. Réessaie plus tard." }, 429, { "Retry-After": String(rateLimit.retryAfter) });\n      stage = "find-user";`);
  } else if (!source.includes('consumeAuthRateLimit(client, request, "login"')) {
    throw new Error('Ancrage rate-limit login introuvable.');
  }
  source = source.replace("LOWER(COALESCE(to_jsonb(u)->>'username', '')) = $1", "LOWER(u.username) = $1");
  source = source.replace("LOWER(COALESCE(to_jsonb(u)->>'email', '')) = $1", "LOWER(u.email) = $1");
  source = source.replace('  verifyPassword,\n', '');
  const oldCondition = `      if (\n        !user ||\n        (user.status !== "active" && user.status !== "suspended") ||\n        typeof user.password_hash !== "string" ||\n        !(await verifyPassword(password, user.password_hash))\n      ) {`;
  const newCondition = `      const passwordMatches = await verifyPasswordOrDummy(password, user?.password_hash);\n      if (\n        !user ||\n        !passwordMatches ||\n        (user.status !== "active" && user.status !== "suspended")\n      ) {`;
  if (source.includes(oldCondition)) source = source.replace(oldCondition, newCondition);
  else if (!source.includes('verifyPasswordOrDummy(password')) throw new Error('Condition de vérification du mot de passe login introuvable.');
  const createSessionAnchor = '      stage = "create-session";';
  if (source.includes(createSessionAnchor) && !source.includes('clearIdentifierAuthRateLimit(client, request, "login"')) {
    source = source.replace(createSessionAnchor, `      await clearIdentifierAuthRateLimit(client, request, "login", identifier).catch((error) => {\n        console.warn("SOCIALITY_LOGIN_RATE_LIMIT_CLEAR_SKIPPED", { code: error?.code || "UNKNOWN" });\n      });\n      stage = "create-session";`);
  }
  source = source.replace(/\n\s*diagnostic: \{ stage, code, name, column: error\?\.column \|\| null \},/, '');
  if (source !== item.text) write(rel, source);
}

function patchRegister() {
  const rel = 'src/app/api/auth/register/route.js';
  const item = read(rel);
  if (!item) throw new Error(`${rel} introuvable.`);
  let source = item.text;
  source = addImport(source, `import { consumeAuthRateLimit, isWeakPassword, isSameOriginRequest } from ${JSON.stringify(relativeImport(rel))};`);
  const oldValidation = '  if (password.length < 10 || password.length > 128) {\n    return json({ ok: false, error: "Le mot de passe doit contenir entre 10 et 128 caractères." }, 400);\n  }';
  const newValidation = `  if (password.length < 12 || password.length > 128 || isWeakPassword(password)) {\n    return json({ ok: false, error: "Choisis un mot de passe d’au moins 12 caractères, qui ne figure pas parmi les mots de passe courants." }, 400);\n  }\n\n  // Limit attempts before the CPU-intensive PBKDF2 password hash.\n  try {\n    const registrationLimit = await db((client) => consumeAuthRateLimit(client, request, "register", email || username));\n    if (registrationLimit.limited) return json({ ok: false, error: "Trop de tentatives d’inscription. Réessaie plus tard." }, 429, { "Retry-After": String(registrationLimit.retryAfter) });\n  } catch (error) {\n    console.error("SOCIALITY_REGISTER_RATE_LIMIT_FAILED", { code: error?.code || "UNKNOWN" });\n    return json({ ok: false, error: "Inscription momentanément indisponible. Réessaie après vérification de la migration V107." }, 503);\n  }`;
  if (source.includes(oldValidation)) source = source.replace(oldValidation, newValidation);
  else if (!source.includes('isWeakPassword(password)')) throw new Error('Validation du mot de passe inscription introuvable.');
  if (source !== item.text) write(rel, source);
}

function patchRegistrationUi() {
  const rel = 'src/app/inscription/page.js';
  const item = read(rel);
  if (!item) { skipped.push(`${rel} (formulaire absent)`); return; }
  let source = item.text;
  source = source.replaceAll('value.length >= 10', 'value.length >= 12');
  source = source.replaceAll('password.length < 10 || password.length > 128', 'password.length < 12 || password.length > 128');
  source = source.replaceAll('Le mot de passe doit contenir entre 10 et 128 caractères.', 'Le mot de passe doit contenir entre 12 et 128 caractères.');
  source = source.replace('<small>10 caractères minimum</small>', '<small>12 caractères minimum</small>');
  if (!source.includes('minLength={12}')) source = source.replace('autoComplete="new-password" name="password" type={showPassword ? "text" : "password"}', 'autoComplete="new-password" name="password" type={showPassword ? "text" : "password"} minLength={12}');
  if (source !== item.text) write(rel, source);
}

function scrubPublicDiagnostics() {
  const apiRoot = path.join(root, 'src/app/api');
  if (!fs.existsSync(apiRoot)) return;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (!entry.isFile() || !entry.name.endsWith('.js')) continue;
      const rel = path.relative(root, full).replaceAll(path.sep, '/');
      const old = fs.readFileSync(full, 'utf8');
      let next = old;
      // Keep detailed SQL diagnostics in server logs, never in API JSON payloads.
      next = next.replace(/,\s*diagnostic\s*:\s*\{[^{}]*\}\s*,?/g, '');
      next = next.replace(/,\s*diagnostic\s*:\s*(?:ready\s*\?\s*null\s*:\s*['"][^'"]+['"]|code)\s*,?/g, '');
      next = next.replace(/,\s*diagnostic\s*,/g, ',');
      if (rel === 'src/app/api/posts/media/[mediaId]/route.js') {
        const unsafeMediaError = /return Response\.json\(\{\s*ok:\s*false,\s*error:\s*error\?\.code === "MEDIA_STORAGE_NOT_CONFIGURED" \? error\.message : "Média de publication indisponible\.",\s*code,\s*relation\s*\},\s*\{\s*status:\s*503\s*\}\);/;
        next = next.replace(unsafeMediaError, `console.error("SOCIALITY_POST_MEDIA_READ_FAILED", { code: error?.code || "UNKNOWN", relation: error?.table || null });\n    return Response.json({ ok: false, error: "Média de publication indisponible.", code: "MEDIA_UNAVAILABLE" }, { status: 503 });`);
      }
      if (next !== old) {
        write(rel, next);
      }
    }
  };
  walk(apiRoot);
}

function patchStorageAndOriginCopies() {
  const storageRel = 'src/lib/server/sociality-storage.js';
  const storage = read(storageRel);
  if (storage) {
    let source = storage.text.replace('if (!origin) return true;', 'if (!origin) return false;');
    if (source !== storage.text) write(storageRel, source);
  }
  const apiRoot = path.join(root, 'src/app/api');
  if (!fs.existsSync(apiRoot)) return;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith('.js')) {
        const old = fs.readFileSync(full, 'utf8');
        const next = old.replace(/if\s*\(!origin\)\s*return\s+true\s*;/g, 'if (!origin) return false;');
        if (next !== old) {
          const rel = path.relative(root, full).replaceAll(path.sep, '/');
          write(rel, next);
        }
      }
    }
  };
  walk(apiRoot);
}

function patchHealthRoute(rel) {
  const item = read(rel);
  if (!item) { skipped.push(`${rel} (absent)`); return; }
  let source = item.text;
  if (source.includes('SOCIALITY_V107_ADMIN_HEALTH_GUARD')) return;
  // Several health routes were already admin-protected before V107. Preserve
  // their existing guard rather than stacking a second session lookup.
  if (source.includes('currentUser(request, client)') &&
      source.includes('super_admin') && source.includes('semi_admin') && source.includes('admin')) {
    skipped.push(`${rel} (déjà réservé à l’administration)`);
    return;
  }
  const importFrom = source.match(/import\s*\{([^}]+)\}\s*from\s*(["'])([^"']*sociality\.js)\2;/);
  if (!importFrom) { skipped.push(`${rel} (import sociality.js non reconnu)`); return; }
  if (!/\bcurrentUser\b/.test(importFrom[1])) {
    const changedImport = `import {${importFrom[1].trim()}, currentUser } from ${JSON.stringify(importFrom[3])};`;
    source = source.replace(importFrom[0], changedImport);
  }
  const getHandler = source.match(/export\s+async\s+function\s+GET\s*\(\s*([A-Za-z_$][\w$]*)?[^)]*\)\s*\{/);
  if (!getHandler) throw new Error(`Handler GET introuvable dans ${rel}.`);
  const requestName = getHandler[1] || 'request';
  if (!getHandler[1]) source = source.replace(getHandler[0], 'export async function GET(request) {');
  const dbAnchor = 'return await db(async (client) => {';
  const idx = source.indexOf(dbAnchor);
  if (idx < 0) throw new Error(`Ouverture db() introuvable dans ${rel}.`);
  const insertAt = idx + dbAnchor.length;
  const guard = `\n      // SOCIALITY_V107_ADMIN_HEALTH_GUARD: schema diagnostics are private.\n      const v107Actor = await currentUser(${requestName}, client).catch(() => null);\n      if (!v107Actor) return json({ ok: false, error: "Connexion requise." }, 401);\n      const v107Role = String(v107Actor.role || "").toLowerCase().replace(/[\\s-]+/g, "_");\n      if (!["admin", "semi_admin", "super_admin"].includes(v107Role)) return json({ ok: false, error: "Diagnostic réservé à l’administration SOCIALITY." }, 403);\n`;
  source = source.slice(0, insertAt) + guard + source.slice(insertAt);
  write(rel, source);
}

function patchSocialityCore() {
  const rel = 'src/lib/server/sociality.js';
  const item = read(rel);
  if (!item) { skipped.push(`${rel} absent`); return; }
  let source = item.text;
  if (!source.includes('async function getPool') && !source.includes('function getPool')) return;
  source = addImport(source, 'import { sanitizePublicApiPayload } from "./request-security.js";');
  source = source.replace(
    'return new Response(JSON.stringify(data), { status, headers: responseHeaders });',
    'return new Response(JSON.stringify(sanitizePublicApiPayload(data)), { status, headers: responseHeaders });',
  );
  const createAnchor = 'export async function createSession(client, userId) {\n  const token = createSessionToken();';
  if (source.includes(createAnchor) && !source.includes('SOCIALITY_V107_EXPIRED_SESSION_SWEEP')) {
    const cleanupLines = [
      '  // SOCIALITY_V107_EXPIRED_SESSION_SWEEP: bounded cleanup at most once per warm instance/hour.',
      '  if (Date.now() - lastSocialitySessionSweepAt > 60 * 60 * 1000) {',
      '    lastSocialitySessionSweepAt = Date.now();',
      '    await client.query(',
      "      `DELETE FROM public.sociality_sessions",
      "        WHERE ctid IN (",
      "          SELECT ctid FROM public.sociality_sessions",
      "           WHERE expires_at < NOW() - INTERVAL '7 days'",
      '           ORDER BY expires_at ASC LIMIT 200',
      '        )`',
      '    ).catch((error) => {',
      '      console.warn("SOCIALITY_EXPIRED_SESSION_SWEEP_SKIPPED", { code: error?.code || "UNKNOWN" });',
      '    });',
      '  }',
    ].join('\n');
    source = source.replace(createAnchor, `${createAnchor}\n${cleanupLines}`);
    source = source.replace(
      'export async function createSession(client, userId) {',
      'let lastSocialitySessionSweepAt = 0;\n\nexport async function createSession(client, userId) {',
    );
  } else if (!source.includes('SOCIALITY_V107_EXPIRED_SESSION_SWEEP')) {
    skipped.push(`${rel} (nettoyage des sessions déjà présent ou ancrage différent)`);
  }
  if (source !== item.text) write(rel, source);
}

function patchLegacySecurityChecks() {
  const rel = 'scripts/check-sociality-identity-v41.mjs';
  const item = read(rel);
  if (!item) { skipped.push(`${rel} (contrôle historique absent)`); return; }
  const oldAssertion = 'api.includes("if (!origin) return false")';
  const newAssertion = 'api.includes("return isSameOriginRequest(request)")';
  if (item.text.includes(oldAssertion)) {
    write(rel, item.text.replace(oldAssertion, newAssertion));
  }
}

function patchLegacyV83Check() {
  const rel = 'scripts/check-sociality-mobile-da-v83.mjs';
  const item = read(rel);
  if (!item) { skipped.push(`${rel} (contrôle V83 absent)`); return; }
  let source = item.text;
  if (source.includes('Post stale-item reconciliation preserves cards on a bare 404')) return;
  const lines = source.split(/\r?\n/);
  const index = lines.findIndex((line) => line.includes('Post stale-item reconciliation is wired'));
  if (index < 0) { skipped.push(`${rel} (assertion historique non reconnue)`); return; }
  lines[index] = 'ok("Post stale-item reconciliation preserves cards on a bare 404", page.includes("SOCIALITY_V107_HARDENING_APPLIED") && page.includes("const definitiveMissing") && page.includes("Cette publication est momentanément inaccessible."));';
  write(rel, lines.join('\n'));
}

function patchPackageScripts() {
  const item = read('package.json');
  if (!item) throw new Error('package.json introuvable à la racine.');
  const pkg = JSON.parse(item.text);
  pkg.scripts ||= {};
  const checker = 'node scripts/check-sociality-v107.mjs';
  if (typeof pkg.scripts.prebuild !== 'string') throw new Error('package.json: script prebuild absent ou invalide.');
  if (!pkg.scripts.prebuild.includes(checker)) pkg.scripts.prebuild = `${checker} && ${pkg.scripts.prebuild}`;
  if (typeof pkg.scripts['check:sociality'] === 'string' && !pkg.scripts['check:sociality'].includes(checker)) {
    pkg.scripts['check:sociality'] = `${checker} && ${pkg.scripts['check:sociality']}`;
  }
  pkg.scripts['check:sociality:v107'] = checker;
  pkg.scripts['apply:sociality:v107'] = 'node scripts/apply-sociality-v107.mjs';
  pkg.scripts['audit:sociality:source'] = 'node scripts/audit-sociality-source-duplicates.mjs';
  const serialized = `${JSON.stringify(pkg, null, 2)}\n`;
  if (serialized !== item.text) write('package.json', serialized);
}

function protectHealthRoutes() {
  const healthRoot = path.join(root, 'src/app/api/health');
  if (!fs.existsSync(healthRoot)) return;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (entry.isFile() && entry.name === 'route.js') {
        patchHealthRoute(path.relative(root, full).replaceAll(path.sep, '/'));
      }
    }
  };
  walk(healthRoot);
}

function normalizeLocalSameOriginHelpers(source) {
  const pattern = /function\s+sameOrigin\s*\(\s*([A-Za-z_$][\w$]*)\s*\)\s*\{[\s\S]*?\n\}/g;
  return source.replace(pattern, (_full, parameter) => `function sameOrigin(${parameter}) {\n  return isSameOriginRequest(${parameter});\n}`);
}

function patchAuthAndMutationRoutes() {
  patchLogin();
  patchRegister();
  patchRegistrationUi();
  const apiRoot = path.join(root, 'src/app/api');
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (!entry.isFile() || entry.name !== 'route.js') continue;
      const rel = path.relative(root, full).replaceAll(path.sep, '/');
      if (/\/(?:webhooks?|cron|internal)\//i.test(`/${rel}`)) continue;
      const original = fs.readFileSync(full, 'utf8');
      const methods = [...new Set([...original.matchAll(/export\s+async\s+function\s+(POST|PUT|PATCH|DELETE)\s*\(/g)].map((match) => match[1]))];
      if (!methods.length) continue;
      const normalized = normalizeLocalSameOriginHelpers(original);
      if (normalized !== original) write(rel, normalized);
      insertMutationGuards(rel, methods);
    }
  };
  walk(apiRoot);
}

function preflight() {
  const requireFile = (rel) => {
    if (!fs.existsSync(path.join(root, rel))) throw new Error(`Précontrôle impossible : ${rel} est absent.`);
  };
  for (const rel of [
    'package.json',
    'src/app/page.js',
    'src/app/api/admin/beta/route.js',
    'src/app/api/auth/login/route.js',
    'src/app/api/auth/register/route.js',
    'src/lib/server/sociality.js',
    'src/app/api/posts/[id]/reaction/route.js',
    'src/app/api/posts/[id]/comments/route.js',
    'src/app/api/posts/[id]/save/route.js',
    'src/app/api/posts/[id]/share/route.js',
    'src/app/api/posts/[id]/download-permissions/route.js',
    'src/app/api/posts/[id]/export/route.js',
    'src/app/api/posts/[id]/media/[mediaId]/route.js',
    'src/app/api/posts/[id]/route.js',
    'src/app/video-studio-pro.css',
  ]) requireFile(rel);

  const page = read('src/app/page.js').text;
  if (!page.includes(marker)) {
    for (const anchor of [
      'const reconcileMissingPost = async (postOrId, error) => {',
      'const sendAlgoMessage = async (event) => {',
      '{algoPanelTab === "lab" && String(profile.role || "").toLowerCase().replace(/[\\s-]+/g,"_") === "super_admin" && <SocialityAlgoLab/>}',
    ]) if (!page.includes(anchor)) throw new Error(`Ancrage page.js absent (${anchor.slice(0, 70)}). Aucune modification appliquée.`);
  }
  const beta = read('src/app/api/admin/beta/route.js').text;
  if (!beta.includes('SOCIALITY_V107_OPTIONAL_VIDEO_QUERY') && !beta.includes('const [summaryResult, rowsResult, accountsResult, videoResult] = await Promise.all([')) {
    throw new Error('Structure du centre BETA inconnue. Aucune modification appliquée.');
  }
  const login = read('src/app/api/auth/login/route.js').text;
  if (!login.includes('consumeAuthRateLimit(client, request, "login"') && !login.includes('stage = "find-user"')) {
    throw new Error('Structure de la route de connexion inconnue. Aucune modification appliquée.');
  }
  const register = read('src/app/api/auth/register/route.js').text;
  if (!register.includes('isWeakPassword(password)') && !register.includes('password.length < 10 || password.length > 128')) {
    throw new Error('Structure de la route d’inscription inconnue. Aucune modification appliquée.');
  }
  const core = read('src/lib/server/sociality.js').text;
  if (!core.includes('export function json(data, status = 200, headers = {})') || (!core.includes('JSON.stringify(data)') && !core.includes('sanitizePublicApiPayload(data)'))) {
    throw new Error('Sérialiseur API de sociality.js non reconnu. Aucune modification appliquée.');
  }
  if (!core.includes('SOCIALITY_V107_EXPIRED_SESSION_SWEEP') && !core.includes('export async function createSession(client, userId)')) {
    throw new Error('Structure de gestion des sessions inconnue. Aucune modification appliquée.');
  }
  const pkg = JSON.parse(read('package.json').text);
  if (typeof pkg.scripts?.prebuild !== 'string') throw new Error('Script prebuild absent de package.json. Aucune modification appliquée.');
}

function main() {
  if (!fs.existsSync(path.join(root, 'src/app/page.js')) || !fs.existsSync(path.join(root, 'package.json'))) {
    throw new Error('Place le ZIP à la racine du projet SOCIALITY V106, au niveau de package.json, puis relance le script.');
  }
  preflight();
  fs.mkdirSync(path.dirname(securitySource), { recursive: true });
  const helperFromZip = path.resolve(patchDirectory, '../src/lib/server/request-security.js');
  if (fs.existsSync(helperFromZip) && path.resolve(helperFromZip) !== path.resolve(securitySource)) {
    write('src/lib/server/request-security.js', fs.readFileSync(helperFromZip, 'utf8'));
  }
  if (!fs.existsSync(securitySource)) throw new Error('request-security.js absent de l’archive V107.');

  patchPage();
  patchBeta();
  patchBetaUi();
  patchPostActionIds();
  patchVideoStudioMobileStyles();
  patchSocialityCore();
  patchStorageAndOriginCopies();
  scrubPublicDiagnostics();
  patchAuthAndMutationRoutes();
  protectHealthRoutes();
  patchLegacySecurityChecks();
  patchLegacyV83Check();
  patchPackageScripts();

  // Run the dedicated V107 checker before committing the file changes. If a
  // V106 branch differs from the expected API shape, the catch block below
  // restores every touched file instead of leaving a half-applied patch.
  const verification = spawnSync(process.execPath, ['scripts/check-sociality-v107.mjs'], {
    cwd: root,
    encoding: 'utf8',
    stdio: 'inherit',
  });
  if (verification.status !== 0) {
    throw new Error(`Les contrôles V107 ont échoué (${verification.status ?? 'processus interrompu'}). Les fichiers vont être restaurés.`);
  }

  console.log(`SOCIALITY V107 : ${changed.length} fichier(s) modifié(s).`);
  for (const file of changed) console.log(`  UPDATED ${file}`);
  if (skipped.length) {
    console.log('Éléments non modifiés (à contrôler selon l’arborescence V106) :');
    for (const line of skipped) console.log(`  SKIP ${line}`);
  }
  console.log('Terminé. Exécute maintenant npm run check:sociality:v107, puis npm run build.');
}

try { main(); }
catch (error) {
  // Restore every touched file if any anchor/step fails; never leave a half-patch.
  for (const [rel, original] of [...snapshots.entries()].reverse()) {
    const file = path.join(root, rel);
    if (original === null) { try { fs.rmSync(file, { force: true }); } catch {} }
    else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, original); }
  }
  console.error('SOCIALITY V107 APPLY FAILED — modifications annulées:', error?.message || error);
  process.exitCode = 1;
}
