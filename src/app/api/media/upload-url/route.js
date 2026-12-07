import { randomUUID } from 'node:crypto';
import { currentUser, json, query, sameOrigin, safeError } from '../../../../lib/social';
import { cleanFileName, createUploadUrl } from '../../../../lib/media-storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const POLICIES = {
  post: { max: 50 * 1024 * 1024, mime: ['image/jpeg','image/png','image/webp','image/avif','image/gif','video/mp4','video/webm'] },
  story: { max: 50 * 1024 * 1024, mime: ['image/jpeg','image/png','image/webp','image/avif','image/gif','video/mp4','video/webm'] },
  message: { max: 30 * 1024 * 1024, mime: ['image/jpeg','image/png','image/webp','video/mp4','video/webm','audio/mpeg','audio/mp4','audio/wav','audio/ogg','audio/webm'] },
  avatar: { max: 8 * 1024 * 1024, mime: ['image/jpeg','image/png','image/webp','image/avif'] },
  cover: { max: 12 * 1024 * 1024, mime: ['image/jpeg','image/png','image/webp','image/avif'] },
};

export async function POST(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine refusée.' }, 403);
  const user = await currentUser();
  if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
  try {
    const body = await request.json();
    const purpose = String(body?.purpose || 'post');
    const fileName = cleanFileName(body?.fileName || 'sociality-media');
    const mimeType = String(body?.mimeType || '').split(';')[0].trim().toLowerCase();
    const sizeBytes = Number(body?.sizeBytes);
    const policy = POLICIES[purpose];
    if (!policy) return json({ ok: false, error: 'Type de média non autorisé.' }, 400);
    if (!policy.mime.includes(mimeType)) return json({ ok: false, error: 'Format de fichier non autorisé.' }, 415);
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 16 || sizeBytes > policy.max) return json({ ok: false, error: `Fichier trop volumineux. Limite : ${Math.round(policy.max / 1024 / 1024)} Mo.` }, 413);
    const extension = fileName.includes('.') ? fileName.split('.').pop().toLowerCase() : 'bin';
    const id = randomUUID();
    const key = `${purpose}s/${user.user_id || user.id}/${id}.${extension}`;
    const signed = await createUploadUrl(key, mimeType);
    await query(
      `INSERT INTO media_assets(id,owner_id,storage_key,original_name,mime_type,size_bytes,purpose,status)
       VALUES($1,$2,$3,$4,$5,$6,$7,'pending')`,
      [id, user.user_id || user.id, key, fileName, mimeType, sizeBytes, purpose],
    );
    return json({ ok: true, media: { id, fileName, mimeType, sizeBytes, status: 'pending' }, upload: signed }, 201);
  } catch (error) {
    return safeError(error, error?.message || 'Préparation du téléversement impossible.');
  }
}
