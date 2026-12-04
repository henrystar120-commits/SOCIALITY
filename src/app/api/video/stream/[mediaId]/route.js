import { db, json } from '../../../../../lib/server/sociality.js';
import { getMediaObject, getMediaObjectRange, getMediaObjectStream, headMediaObject } from '../../../../../lib/server/sociality-media.js';
import { getVisibleVideo } from '../../../../../lib/server/sociality-video.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SAFE_RELATIVE_PATH = /^[a-zA-Z0-9._/-]{1,240}$/;

function streamResponse(bytes, contentType, cacheControl = 'private, max-age=3600, immutable') {
  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(bytes.byteLength),
      'Cache-Control': cacheControl,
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

      if (file === 'compatibility/playback.mp4') {
        const range = request.headers.get('range');
        if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) {
          return new Response(null, { status: 416, headers: { 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes */*' } });
        }
        const stored = range ? await getMediaObjectRange(objectKey, range) : await getMediaObjectStream(objectKey);
        if (!stored || !stored.body) return json({ ok: false, error: 'Vidéo MP4 compatible introuvable.' }, 404);
        const headers = new Headers({
          'Content-Type': 'video/mp4',
          'Accept-Ranges': stored.acceptRanges || 'bytes',
          'Cache-Control': 'private, max-age=86400, immutable',
          'X-Content-Type-Options': 'nosniff',
          'Cross-Origin-Resource-Policy': 'same-site',
          'Content-Disposition': 'inline; filename="sociality-video.mp4"',
        });
        if (stored.contentRange) headers.set('Content-Range', stored.contentRange);
        if (stored.contentLength != null) headers.set('Content-Length', String(stored.contentLength));
        if (stored.etag) headers.set('ETag', `"${stored.etag}"`);
        return new Response(stored.body, { status: stored.status || (range ? 206 : 200), headers });
      }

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
      const stored = await getMediaObjectStream(objectKey);
      if (!stored || !stored.body) return json({ ok: false, error: 'Segment vidéo introuvable.' }, 404);
      if (stored.contentLength != null && stored.contentLength > 20 * 1024 * 1024) {
        return json({ ok: false, error: 'Segment vidéo anormalement volumineux.' }, 413);
      }
      const segmentType = file.endsWith('.ts') ? 'video/mp2t'
        : file.endsWith('.m4s') ? 'video/iso.segment' : 'video/mp4';
      const headers = new Headers({
        'Content-Type': segmentType,
        'Cache-Control': 'private, max-age=86400, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-site',
      });
      if (stored.contentLength != null) headers.set('Content-Length', String(stored.contentLength));
      if (stored.etag) headers.set('ETag', `"${stored.etag}"`);
      return new Response(stored.body, { status: stored.status || 200, headers });
    });
  } catch (error) {
    console.error('SOCIALITY_VIDEO_STREAM_FAILED', { code: error?.code || 'UNKNOWN' });
    return json({ ok: false, error: 'Flux vidéo indisponible pour le moment.' }, 503);
  }
}

export async function HEAD(request, context) {
  const { mediaId } = await context.params;
  try {
    return await db(async (client) => {
      const { row } = await getVisibleVideo(client, request, mediaId);
      if (!row || row.job_status !== 'completed' || !row.manifest_key) return new Response(null, { status: 404 });
      const marker = '/master.m3u8';
      if (!row.manifest_key.endsWith(marker)) return new Response(null, { status: 503 });
      const prefix = row.manifest_key.slice(0, -marker.length);
      const info = await headMediaObject(`${prefix}/compatibility/playback.mp4`);
      if (!info) return new Response(null, { status: 404 });
      return new Response(null, { status: 200, headers: {
        'Content-Type': 'video/mp4', 'Content-Length': String(info.size || 0),
        'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-site',
      }});
    });
  } catch (error) {
    console.error('SOCIALITY_VIDEO_STREAM_HEAD_FAILED', { code: error?.code || 'UNKNOWN' });
    return new Response(null, { status: 503 });
  }
}
