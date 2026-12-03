import { db, json } from '../../../../../lib/server/sociality.js';
import { getMediaObject } from '../../../../../lib/server/sociality-media.js';
import { getVisibleVideo } from '../../../../../lib/server/sociality-video.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SAFE_RELATIVE_PATH = /^[a-zA-Z0-9._/-]{1,240}$/;

function streamResponse(bytes, contentType) {
  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(bytes.byteLength),
      'Cache-Control': 'private, max-age=60',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-site',
    },
  });
}

function rewritePlaylist(contents, mediaId, currentFile) {
  const base = currentFile.includes('/') ? currentFile.slice(0, currentFile.lastIndexOf('/') + 1) : '';
  return contents.split(/\r?\n/).map((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      return line.replace(/URI="([^"]+)"/g, (_match, uri) => `URI="/api/video/stream/${encodeURIComponent(mediaId)}?file=${encodeURIComponent(`${base}${uri}`)}"`);
    }
    return `/api/video/stream/${encodeURIComponent(mediaId)}?file=${encodeURIComponent(`${base}${trimmed}`)}`;
  }).join('\n');
}

export async function GET(request, context) {
  const { mediaId } = await context.params;
  const file = new URL(request.url).searchParams.get('file') || 'master.m3u8';
  if (!SAFE_RELATIVE_PATH.test(file) || file.startsWith('/') || file.split('/').some((part) => part === '..' || part === '.')) {
    return json({ ok: false, error: 'Chemin vidéo invalide.' }, 400);
  }

  try {
    return await db(async (client) => {
      const { row } = await getVisibleVideo(client, request, mediaId);
      if (!row || row.job_status !== 'completed' || !row.manifest_key) {
        return json({ ok: false, error: 'Version vidéo optimisée indisponible.' }, 404);
      }
      const marker = '/master.m3u8';
      if (!row.manifest_key.endsWith(marker)) return json({ ok: false, error: 'Manifeste vidéo invalide.' }, 503);
      const prefix = row.manifest_key.slice(0, -marker.length);
      const objectKey = `${prefix}/${file}`;
      if (!objectKey.startsWith(`${prefix}/`)) return json({ ok: false, error: 'Chemin vidéo hors périmètre.' }, 400);

      if (file.endsWith('.m3u8')) {
        const stored = await getMediaObject(objectKey);
        if (!stored || stored.bytes.byteLength > 512 * 1024) return json({ ok: false, error: 'Playlist vidéo introuvable.' }, 404);
        const playlist = new TextDecoder().decode(stored.bytes);
        if (!playlist.startsWith('#EXTM3U')) return json({ ok: false, error: 'Playlist HLS invalide.' }, 502);
        return streamResponse(rewritePlaylist(playlist, mediaId, file), 'application/vnd.apple.mpegurl; charset=utf-8');
      }

      if (!file.endsWith('.ts') && !file.endsWith('.m4s') && !file.endsWith('.mp4')) {
        return json({ ok: false, error: 'Segment vidéo non autorisé.' }, 415);
      }
      // HLS clients request each segment cross-origin. Proxy the relatively
      // small, fixed-duration segments through this same-origin route so the
      // stream does not depend on bucket CORS rules or expose signed URLs.
      const stored = await getMediaObject(objectKey);
      if (!stored) return json({ ok: false, error: 'Segment vidéo introuvable.' }, 404);
      if (stored.bytes.byteLength > 20 * 1024 * 1024) {
        return json({ ok: false, error: 'Segment vidéo anormalement volumineux.' }, 413);
      }
      const segmentType = file.endsWith('.ts') ? 'video/mp2t'
        : file.endsWith('.m4s') ? 'video/iso.segment' : 'video/mp4';
      return streamResponse(stored.bytes, segmentType);
    });
  } catch (error) {
    console.error('SOCIALITY_VIDEO_STREAM_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Flux vidéo indisponible pour le moment.' }, 503);
  }
}
