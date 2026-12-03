import { randomUUID } from 'node:crypto';
import { db, json, currentUser } from '../../../../lib/server/sociality.js';
import { sameOriginRequest } from '../../../../lib/server/sociality-storage.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
      const result = await client.query(
        `SELECT id,memory_text,created_at,updated_at FROM public.sociality_algo_user_memory
          WHERE user_id=$1 AND approved=TRUE ORDER BY updated_at DESC LIMIT 20`, [user.id]);
      return json({ ok: true, memories: result.rows.map((row) => ({ id: row.id, text: row.memory_text, createdAt: row.created_at, updatedAt: row.updated_at })) });
    });
  } catch (error) {
    console.error('SOCIALITY_ALGO_MEMORY_GET_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Mémoire ALGO indisponible.' }, 503);
  }
}

export async function POST(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: 'Origine de requête refusée.' }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Mémoire invalide.' }, 400); }
  const text = String(body?.text || '').trim();
  if (text.length < 3 || text.length > 1000 || body?.explicitConsent !== true) {
    return json({ ok: false, error: 'Une mémoire doit contenir 3 à 1 000 caractères et être enregistrée avec ton accord explicite.' }, 400);
  }
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
      const count = await client.query('SELECT COUNT(*)::int AS count FROM public.sociality_algo_user_memory WHERE user_id=$1', [user.id]);
      if (Number(count.rows[0]?.count || 0) >= 20) return json({ ok: false, error: 'La mémoire ALGO est limitée à 20 éléments. Supprime une entrée avant d’en ajouter une.' }, 409);
      const result = await client.query(
        `INSERT INTO public.sociality_algo_user_memory(id,user_id,memory_text,approved)
         VALUES($1,$2,$3,TRUE) RETURNING id,memory_text,created_at,updated_at`,
        [randomUUID(), user.id, text]);
      const row = result.rows[0];
      return json({ ok: true, memory: { id: row.id, text: row.memory_text, createdAt: row.created_at, updatedAt: row.updated_at } }, 201);
    });
  } catch (error) {
    console.error('SOCIALITY_ALGO_MEMORY_CREATE_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Enregistrement de la mémoire impossible.' }, 503);
  }
}

export async function DELETE(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: 'Origine de requête refusée.' }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Suppression invalide.' }, 400); }
  const id = String(body?.id || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ ok: false, error: 'Identifiant de mémoire invalide.' }, 400);
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
      const result = await client.query('DELETE FROM public.sociality_algo_user_memory WHERE id=$1 AND user_id=$2 RETURNING id', [id, user.id]);
      return result.rowCount ? json({ ok: true, deleted: true }) : json({ ok: false, error: 'Mémoire introuvable.' }, 404);
    });
  } catch (error) {
    console.error('SOCIALITY_ALGO_MEMORY_DELETE_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Suppression de la mémoire impossible.' }, 503);
  }
}
