import { randomUUID } from 'node:crypto';
import { db, json, currentUser } from '../../../../lib/server/sociality.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CATEGORIES = new Set(['bug', 'video', 'connection', 'display', 'idea', 'other']);
const IMPACTS = new Set(['normal', 'blocking']);

function sameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

export async function POST(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: 'Origine de requête non autorisée.' }, 403);
  try {
    const body = await request.json();
    const category = String(body?.category || 'bug').trim().toLowerCase();
    const impact = String(body?.impact || 'normal').trim().toLowerCase();
    const message = String(body?.message || '').trim();
    const pagePath = String(body?.pagePath || '').trim().slice(0, 120);
    if (!CATEGORIES.has(category)) return json({ ok: false, error: 'Catégorie de retour invalide.' }, 400);
    if (!IMPACTS.has(impact)) return json({ ok: false, error: 'Niveau d’impact invalide.' }, 400);
    if (message.length < 10 || message.length > 3000) return json({ ok: false, error: 'Le message doit contenir entre 10 et 3 000 caractères.' }, 400);

    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: 'Connecte-toi pour envoyer un retour BETA.' }, 401);
      const recent = await client.query(
        `SELECT COUNT(*)::int AS total FROM public.sociality_beta_feedback
          WHERE user_id=$1 AND created_at > NOW() - INTERVAL '10 minutes'`,
        [String(user.id)],
      );
      if (Number(recent.rows[0]?.total || 0) >= 4) {
        return json({ ok: false, error: 'Limite temporaire atteinte. Réessaie dans quelques minutes.' }, 429);
      }
      const id = randomUUID();
      await client.query(
        `INSERT INTO public.sociality_beta_feedback
          (id,user_id,category,impact,message,app_version,page_path)
         VALUES($1,$2,$3,$4,$5,'SOCIALITY BETA 1.0',$6)`,
        [id, String(user.id), category, impact, message, pagePath || null],
      );
      return json({ ok: true, feedback: { id, category, impact, status: 'new' } }, 201);
    });
  } catch (error) {
    console.error('SOCIALITY_BETA_FEEDBACK_POST_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Le retour n’a pas pu être enregistré. Vérifie que la migration BETA V49 est appliquée.' }, 503);
  }
}
