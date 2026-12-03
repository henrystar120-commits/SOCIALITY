import { db, json, currentUser } from '../../../../lib/server/sociality.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: 'Connexion requise.' }, 401);
      const result = await client.query(
        `SELECT j.id,j.media_id,j.mode,j.status,j.stage,j.progress,j.error_code,j.error_message,
                j.source_metadata,j.output_metadata,j.created_at,j.updated_at,j.completed_at,
                m.file_name,m.size_bytes AS source_bytes,m.processing_status
           FROM public.sociality_video_jobs j
           JOIN public.sociality_post_media m ON m.id=j.media_id
          WHERE j.owner_id::text=$1
          ORDER BY j.created_at DESC LIMIT 30`,
        [String(user.id)],
      );
      return json({ ok: true, jobs: result.rows });
    });
  } catch (error) {
    console.error('SOCIALITY_USER_VIDEO_JOBS_READ_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Tes traitements vidéo ne sont pas disponibles. Vérifie que la migration V48 est appliquée.' }, 503);
  }
}
