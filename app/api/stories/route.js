import { randomUUID } from "node:crypto";
import { getProfilePrivacyContexts, redactProfilePerson } from "../../../lib/server/profile-privacy.js";
import { db, json, currentUser } from "../../../lib/server/sociality.js";
import { putMediaObject, safeFileName, deleteMediaObject } from "../../../lib/server/sociality-media.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_MEDIA_BYTES = 50 * 1024 * 1024;
const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
const ALLOWED_MEDIA = new Set(["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime"]);
const ALLOWED_AUDIO = new Set(["audio/mpeg", "audio/mp4", "audio/m4a", "audio/x-m4a", "audio/ogg", "audio/webm", "audio/wav", "audio/x-wav"]);
const AUDIENCES = new Set(["public", "followers", "close_friends"]);
const INTERACTIVE_TYPES = new Set(["poll", "quiz", "question", "link"]);

function isSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; }
  catch { return false; }
}

function detectStoryMediaType(declaredType, filename, bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a].every((v,i) => bytes[i] === v)) return "image/png";
  if (bytes.length >= 12 && Buffer.from(bytes.slice(0,4)).toString("ascii") === "RIFF" && Buffer.from(bytes.slice(8,12)).toString("ascii") === "WEBP") return "image/webp";
  if (bytes.length >= 12 && Buffer.from(bytes.slice(4,8)).toString("ascii") === "ftyp") {
    return /\.mov$/i.test(String(filename || "")) || declaredType === "video/quicktime" ? "video/quicktime" : "video/mp4";
  }
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return "video/webm";
  return "";
}

function hasValidAudioSignature(type, bytes) {
  if (type === "audio/mpeg") return bytes.length >= 3 && (Buffer.from(bytes.slice(0, 3)).toString("ascii") === "ID3" || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0));
  if (["audio/mp4", "audio/m4a", "audio/x-m4a"].includes(type)) return bytes.length >= 12 && Buffer.from(bytes.slice(4, 8)).toString("ascii") === "ftyp";
  if (type === "audio/ogg") return bytes.length >= 4 && Buffer.from(bytes.slice(0, 4)).toString("ascii") === "OggS";
  if (type === "audio/webm") return bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  if (type === "audio/wav" || type === "audio/x-wav") return bytes.length >= 12 && Buffer.from(bytes.slice(0, 4)).toString("ascii") === "RIFF" && Buffer.from(bytes.slice(8, 12)).toString("ascii") === "WAVE";
  return false;
}

function cleanAppearance(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const hex = (raw, fallback) => /^#[0-9a-f]{6}$/i.test(String(raw || "")) ? String(raw).toLowerCase() : fallback;
  return {
    background: typeof source.background === "string" && source.background.length <= 180 && /^(?:linear|radial)-gradient\(/i.test(source.background) && !/(?:url|image-set|expression|var)\s*\(/i.test(source.background) && /^[a-z0-9#(),.%\s-]+$/i.test(source.background) ? source.background : "linear-gradient(135deg,#111827,#312e46,#111827)",
    textColor: hex(source.textColor, "#ffffff"),
    font: ["bold", "light", "serif", "mono"].includes(source.font) ? source.font : "bold",
    position: ["top", "center", "bottom"].includes(source.position) ? source.position : "center",
    align: ["left", "center", "right"].includes(source.align) ? source.align : "center",
  };
}

function cleanInteractive(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const type = String(value.type || "");
  if (!INTERACTIVE_TYPES.has(type)) return {};
  const prompt = String(value.prompt || "").trim().slice(0, 110);
  if (!prompt) return null;
  if (type === "question") return { type, prompt };
  if (type === "link") {
    let parsed;
    try { parsed = new URL(String(value.url || "").trim()); } catch { return null; }
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
    return { type, prompt, url: parsed.toString().slice(0, 500), label: String(value.label || "Ouvrir le lien").trim().slice(0, 36) || "Ouvrir le lien" };
  }
  const labels = Array.isArray(value.options) ? value.options : [];
  const options = labels.slice(0, 4).map((option, index) => ({
    id: `option-${index + 1}`,
    label: String(typeof option === "string" ? option : option?.label || "").trim().slice(0, 48),
  })).filter((option) => option.label);
  if (options.length < 2) return null;
  const correct = type === "quiz" ? String(value.correctOptionId || "") : "";
  if (type === "quiz" && !options.some((option) => option.id === correct)) return null;
  return { type, prompt, options, ...(type === "quiz" ? { correctOptionId: correct } : {}) };
}

function publicInteractive(value, isOwner) {
  if (!value || typeof value !== "object") return {};
  const clean = { type: value.type, prompt: value.prompt };
  if (Array.isArray(value.options)) clean.options = value.options;
  if (value.type === "link") { clean.url = value.url; clean.label = value.label; }
  if (isOwner && value.type === "quiz") clean.correctOptionId = value.correctOptionId;
  return clean;
}

export async function GET(request) {
  const archiveMode = new URL(request.url).searchParams.get("archive") === "1";
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      const viewerId = user ? String(user.id) : "";
      if (archiveMode && !user) return json({ ok: false, error: "Connexion requise pour consulter ton archive." }, 401);
      const result = archiveMode ? await client.query(
        `SELECT s.id, s.author_id, s.content, s.created_at, s.expires_at,
                s.media_id, s.media_type, s.audio_id, s.audience, s.appearance, s.interactive,
                u.username, u.display_name, u.avatar_url,u.role,u.account_type,u.subscription_tier,u.verification_status,
                COALESCE((SELECT json_agg(b.badge_key ORDER BY b.granted_at ASC)
                  FROM sociality_user_identity_badges b WHERE b.user_id=u.id
                    AND (b.expires_at IS NULL OR b.expires_at>NOW())), '[]'::json) AS identity_badges,
                (SELECT COUNT(*)::int FROM sociality_story_views v WHERE v.story_id = s.id::text) AS views_count,
                TRUE AS seen_by_me
           FROM sociality_stories s JOIN sociality_users u ON u.id=s.author_id
          WHERE s.author_id::text=$1 AND u.status='active' AND s.expires_at<=NOW() AND s.created_at>NOW()-INTERVAL '30 days'
          ORDER BY s.created_at DESC LIMIT 100`, [viewerId]) : await client.query(
        `SELECT s.id, s.author_id, s.content, s.created_at, s.expires_at,
                s.media_id, s.media_type, s.audio_id, s.audience, s.appearance, s.interactive,
                u.username, u.display_name, u.avatar_url,u.role,u.account_type,u.subscription_tier,u.verification_status,
                COALESCE((SELECT json_agg(b.badge_key ORDER BY b.granted_at ASC)
                  FROM sociality_user_identity_badges b WHERE b.user_id=u.id
                    AND (b.expires_at IS NULL OR b.expires_at>NOW())), '[]'::json) AS identity_badges,
                CASE WHEN s.author_id::text = $1 THEN
                  (SELECT COUNT(*)::int FROM sociality_story_views v WHERE v.story_id = s.id::text)
                ELSE 0 END AS views_count,
                EXISTS (SELECT 1 FROM sociality_story_views v WHERE v.story_id = s.id::text AND v.viewer_id = $1) AS seen_by_me
           FROM sociality_stories s JOIN sociality_users u ON u.id = s.author_id
          WHERE s.expires_at > NOW() AND u.status = 'active'
            AND (s.audience = 'public' OR s.author_id::text = $1
              OR (s.audience = 'followers' AND $1 <> '' AND EXISTS (
                SELECT 1 FROM sociality_follows f WHERE f.follower_id::text = $1 AND f.following_id::text = s.author_id::text
              ))
              OR (s.audience = 'close_friends' AND $1 <> '' AND EXISTS (
                SELECT 1 FROM sociality_close_friends cf WHERE cf.owner_id::text = s.author_id::text AND cf.friend_id::text = $1
              )))
          ORDER BY s.created_at DESC LIMIT 100`, [viewerId]);
      const privacyByAuthor = await getProfilePrivacyContexts(client, viewerId, result.rows.map((row) => row.author_id));
      const stories = result.rows.map((row) => {
        const privacy = privacyByAuthor.get(String(row.author_id));
        const isOwner = String(row.author_id) === viewerId;
        const hydratedStory = {
          ...row,
          interactive: publicInteractive(row.interactive, isOwner),
          is_archived: archiveMode,
          // Media links must be attached for every story, including authors without
          // a custom per-field privacy context. The viewer uses these URLs to render
          // the same full-frame composition shown in the creator preview.
          media_url: row.media_id ? `/api/stories/media/${encodeURIComponent(row.media_id)}${archiveMode ? "?archive=1" : ""}` : "",
          audio_url: row.audio_id ? `/api/stories/audio/${encodeURIComponent(row.audio_id)}${archiveMode ? "?archive=1" : ""}` : "",
        };
        if (!privacy) return hydratedStory;
        const safeAuthor = redactProfilePerson({ id: row.author_id, username: row.username, display_name: row.display_name, avatar_url: row.avatar_url }, privacy);
        return {
          ...hydratedStory,
          username: safeAuthor.username,
          display_name: safeAuthor.display_name,
          avatar_url: safeAuthor.avatar_url,
          account_type: privacy.canView("account_type") ? row.account_type : "personal",
        };
      });
      return json({ ok: true, stories });
    });
  } catch (error) {
    console.error("SOCIALITY_STORIES_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42703" || error?.code === "42P01"
      ? "Le schéma Stories est incomplet. Exécute la migration consolidée V35 dans Neon."
      : "Stories indisponibles." }, 503);
  }
}

export async function POST(request) {
  if (!isSameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > (MAX_MEDIA_BYTES * 2) + 180 * 1024) return json({ ok: false, error: "Médias trop volumineux. Limite : 50 Mo par média et 15 Mo pour un audio." }, 413);

  let content = "", audience = "followers", appearance = cleanAppearance({}), interactive = {}, file = null, audioFile = null;
  try {
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      content = String(form.get("content") || "").trim();
      audience = String(form.get("audience") || "followers");
      const rawAppearance = form.get("appearance");
      if (typeof rawAppearance === "string") {
        try { appearance = cleanAppearance(JSON.parse(rawAppearance)); } catch { return json({ ok: false, error: "Réglages de story invalides." }, 400); }
      }
      const rawInteractive = form.get("interactive");
      if (typeof rawInteractive === "string" && rawInteractive.trim()) {
        try { interactive = cleanInteractive(JSON.parse(rawInteractive)); } catch { return json({ ok: false, error: "Sticker interactif invalide." }, 400); }
      }
      const candidate = form.get("media");
      if (candidate && typeof candidate.arrayBuffer === "function" && candidate.size > 0) file = candidate;
      const audioCandidate = form.get("audio");
      if (audioCandidate && typeof audioCandidate.arrayBuffer === "function" && audioCandidate.size > 0) audioFile = audioCandidate;
    } else {
      const body = await request.json();
      content = String(body.content || "").trim();
      audience = String(body.audience || "followers");
      appearance = cleanAppearance(body.appearance);
      interactive = cleanInteractive(body.interactive);
    }
  } catch {
    return json({ ok: false, error: "Données de story invalides." }, 400);
  }
  if (!AUDIENCES.has(audience)) return json({ ok: false, error: "Audience de story invalide." }, 400);
  if (!content && !file && !audioFile && (!interactive || !Object.keys(interactive).length)) return json({ ok: false, error: "Ajoute du texte, un média ou un sticker avant de publier." }, 400);
  if (content.length > 500) return json({ ok: false, error: "Le texte de la story est trop long (500 caractères maximum)." }, 400);
  if (interactive === null) return json({ ok: false, error: "Le sticker doit comporter une question, des choix valides ou un lien HTTPS." }, 400);

  let bytes = null;
  let mediaMimeType = "";
  if (file) {
    if (file.size < 16 || file.size > MAX_MEDIA_BYTES) return json({ ok: false, error: "Le média de story doit faire 50 Mo maximum." }, 413);
    try { bytes = new Uint8Array(await file.arrayBuffer()); }
    catch { return json({ ok: false, error: "Lecture du média impossible. Réimporte le fichier." }, 400); }
    mediaMimeType = detectStoryMediaType(file.type, file.name, bytes);
    if (bytes.byteLength !== file.size || !ALLOWED_MEDIA.has(mediaMimeType)) return json({ ok: false, error: "Le fichier ne correspond pas à un JPG, PNG, WebP, MP4, MOV ou WebM valide." }, 415);
  }
  let audioBytes = null;
  if (audioFile) {
    if (!ALLOWED_AUDIO.has(audioFile.type)) return json({ ok: false, error: "Audio accepté : MP3, M4A, OGG, WebM ou WAV." }, 415);
    if (audioFile.size < 16 || audioFile.size > MAX_AUDIO_BYTES) return json({ ok: false, error: "Le fichier audio doit faire 15 Mo maximum." }, 413);
    audioBytes = new Uint8Array(await audioFile.arrayBuffer());
    if (audioBytes.byteLength !== audioFile.size || !hasValidAudioSignature(audioFile.type, audioBytes)) return json({ ok: false, error: "Le fichier audio ne correspond pas à un format valide." }, 415);
  }

  const uploadedKeys = [];
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const storyId = randomUUID();
      const mediaId = file ? randomUUID() : null;
      const audioId = audioFile ? randomUUID() : null;
      let storedMedia = null;
      let storedAudio = null;
      if (file) {
        const key = `stories/${String(user.id)}/${storyId}/${mediaId}-${safeFileName(file.name)}`;
        storedMedia = await putMediaObject({ key, bytes, mimeType: mediaMimeType, metadata: { ownerId: user.id, storyId, mediaId, kind: "story" } });
        uploadedKeys.push(key);
      }
      if (audioFile) {
        const key = `stories/${String(user.id)}/${storyId}/audio-${audioId}-${safeFileName(audioFile.name)}`;
        storedAudio = await putMediaObject({ key, bytes: audioBytes, mimeType: audioFile.type, metadata: { ownerId: user.id, storyId, audioId, kind: "story-audio" } });
        uploadedKeys.push(key);
      }
      await client.query("BEGIN");
      try {
        if (file) {
          await client.query(
            `INSERT INTO sociality_story_media (id,owner_id,mime_type,media_data,size_bytes,storage_provider,storage_key,etag)
             VALUES ($1,$2,$3,NULL,$4,'r2',$5,$6)`,
            [mediaId, String(user.id), mediaMimeType, bytes.byteLength, storedMedia.storageKey, storedMedia.etag],
          );
        }
        const inserted = await client.query(
          `INSERT INTO sociality_stories (id, author_id, content, media_id, media_type, audio_id, audience, appearance, interactive)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
           RETURNING id, author_id, content, created_at, expires_at, media_id, media_type, audio_id, audience, appearance, interactive`,
          [storyId, user.id, content, mediaId, file ? (mediaMimeType.startsWith("video/") ? "video" : "image") : "text", audioId, audience, JSON.stringify(appearance), JSON.stringify(interactive || {})],
        );
        if (audioFile) {
          await client.query(
            `INSERT INTO sociality_story_audio (id,story_id,owner_id,mime_type,audio_data,size_bytes,storage_provider,storage_key,etag)
             VALUES ($1,$2,$3,$4,NULL,$5,'r2',$6,$7)`,
            [audioId, storyId, String(user.id), audioFile.type, audioBytes.byteLength, storedAudio.storageKey, storedAudio.etag],
          );
        }
        await client.query("COMMIT");
        uploadedKeys.length = 0;
        const row = inserted.rows[0];
        return json({ ok: true, story: {
          ...row, username: user.username, display_name: user.display_name, avatar_url: user.avatar_url,
          views_count: 0, seen_by_me: false, media_url: mediaId ? `/api/stories/media/${encodeURIComponent(mediaId)}` : "",
          audio_url: audioId ? `/api/stories/audio/${encodeURIComponent(audioId)}` : "",
        } }, 201);
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    for (const key of uploadedKeys) await deleteMediaObject(key).catch(() => {});
    const code = error?.code || "UNKNOWN";
    console.error("SOCIALITY_STORIES_POST_FAILED", { code });
    if (code === "MEDIA_STORAGE_NOT_CONFIGURED") return json({ ok: false, error: error.message, code }, 503);
    if (code === "42703" || code === "42P01") {
      return json({ ok: false, error: "Le schéma Stories est incomplet dans Neon. Vérifie les colonnes de stockage de la migration V35." }, 503);
    }
    if (code === "23514" || code === "22001" || code === "22003") {
      return json({ ok: false, error: "Le média ou ses données dépassent une limite de la base. Réessaie avec un fichier plus léger." }, 413);
    }
    if (code === "23503") return json({ ok: false, error: "La story référence un compte ou un média manquant. Actualise ta session puis réessaie." }, 409);
    return json({ ok: false, error: "La base SOCIALITY n'a pas confirmé la publication. Vérifie le diagnostic /api/health/social-features et réessaie." }, 503);
  }
}
