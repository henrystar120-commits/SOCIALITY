import { db, json } from '../../../../../lib/server/sociality.js';
import { createPresignedMediaDownload, getMediaObject, getMediaObjectRange, getMediaObjectStream, headMediaObject } from '../../../../../lib/server/sociality-media.js';
import { postgresDiagnostic } from '../../../../../lib/server/sociality-diagnostics.js';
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
      if (!row) {
        return json({ ok: false, error: 'Publication vidéo introuvable ou accès non autorisé.', code: 'VIDEO_NOT_FOUND' }, 404);
      }
      if (row.job_status !== 'completed' || !row.manifest_key) {
        // A missing/unfinished transcode is not proof that the original is gone.
        // Serve the durable source object until an optimized HLS rendition exists.
        if (row.storage_provider === 'legacy_bytea' || (row.storage_key && await headMediaObject(row.storage_key))) {
          return Response.redirect(new URL(`/api/posts/media/${encodeURIComponent(mediaId)}`, request.url), 307);
        }
        return json({ ok: false, error: 'La version optimisée et le fichier source sont introuvables.', code: 'MEDIA_OBJECT_NOT_FOUND', stage: 'source_and_variant' }, 404);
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

        // Prefer a short-lived Neon Object Storage URL for the progressive MP4.
        // The browser follows the redirect and performs byte-range requests
        // directly against the object store, avoiding a Vercel bandwidth proxy.
        // The authorization check above (getVisibleVideo) always runs first.
        const playbackObject = await headMediaObject(objectKey);
        if (playbackObject) {
          try {
            const signed = await createPresignedMediaDownload({ key: objectKey, expiresIn: 900 });
            if (signed?.url && /^https:\/\//i.test(signed.url)) {
              return new Response(null, { status: 302, headers: {
                Location: signed.url,
                'Cache-Control': 'private, no-store, max-age=0',
                'Referrer-Policy': 'no-referrer',
                'X-Content-Type-Options': 'nosniff',
                'Vary': 'Cookie, Authorization',
              }});
            }
          } catch (signError) {
            // Keep the existing same-origin streaming path as a resilience
            // fallback if presigning is temporarily unavailable.
            console.warn('SOCIALITY_VIDEO_PRESIGN_FALLBACK', { code: signError?.code || 'PRESIGN_FAILED' });
          }
        }

        const stored = range ? await getMediaObjectRange(objectKey, range) : await getMediaObjectStream(objectKey);
        if (!stored || !stored.body) {
          // A stale completed-job row must not make a still-existing original
          // appear deleted. Fall back to the original media endpoint.
          if (row.storage_provider === 'legacy_bytea' || (row.storage_key && await headMediaObject(row.storage_key))) {
            return Response.redirect(new URL(`/api/posts/media/${encodeURIComponent(mediaId)}`, request.url), 307);
          }
          return json({ ok: false, error: 'Version MP4 optimisée introuvable et fichier source absent.', code: 'MEDIA_OBJECT_NOT_FOUND', stage: 'compatible_variant' }, 404);
        }
        const headers = new Headers({
          'Content-Type': 'video/mp4',
          'Accept-Ranges': stored.acceptRanges || 'bytes',
          'Cache-Control': 'private, max-age=300',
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
        if (!stored) {
          if (file === 'master.m3u8' && row.storage_key && await headMediaObject(row.storage_key)) {
            return Response.redirect(new URL(`/api/posts/media/${encodeURIComponent(mediaId)}`, request.url), 307);
          }
          return json({ ok: false, error: 'Playlist vidéo introuvable.', code: 'HLS_PLAYLIST_NOT_FOUND', stage: 'hls_playlist' }, 404);
        }
        if (stored.bytes.byteLength > 512 * 1024) return json({ ok: false, error: 'Playlist vidéo anormalement volumineuse.', code: 'HLS_PLAYLIST_TOO_LARGE' }, 413);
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
      if (!stored) return json({ ok: false, error: 'Segment vidéo introuvable.', code: 'HLS_SEGMENT_NOT_FOUND', stage: 'hls_segment' }, 404);
      if (stored.bytes.byteLength > 20 * 1024 * 1024) {
        return json({ ok: false, error: 'Segment vidéo anormalement volumineux.' }, 413);
      }
      const segmentType = file.endsWith('.ts') ? 'video/mp2t'
        : file.endsWith('.m4s') ? 'video/iso.segment' : 'video/mp4';
      return streamResponse(stored.bytes, segmentType);
    });
  } catch (error) {
    const diagnostic = postgresDiagnostic(error);
    console.error('SOCIALITY_VIDEO_STREAM_FAILED', diagnostic);
    return json({ ok: false, error: 'Flux vidéo indisponible pour le moment.', ...diagnostic }, 503);
  }
}

export async function HEAD(request, context) {
  const { mediaId } = await context.params;
  try {
    return await db(async (client) => {
      const { row } = await getVisibleVideo(client, request, mediaId);
      if (!row) return new Response(null, { status: 404 });
      if (row.job_status !== 'completed' || !row.manifest_key) {
        const source = row.storage_provider === 'legacy_bytea'
          ? { size: Number(row.size_bytes) || null }
          : row.storage_key ? await headMediaObject(row.storage_key) : null;
        if (!source) return new Response(null, { status: 404 });
        const headers = new Headers({
          'Content-Type': row.mime_type || 'video/mp4',
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Cross-Origin-Resource-Policy': 'same-site',
        });
        if (source.size != null) headers.set('Content-Length', String(source.size));
        return new Response(null, { status: 200, headers });
      }
      const marker = '/master.m3u8';
      if (!row.manifest_key.endsWith(marker)) return new Response(null, { status: 503 });
      const prefix = row.manifest_key.slice(0, -marker.length);
      const info = await headMediaObject(`${prefix}/compatibility/playback.mp4`);
      if (!info) {
        const source = row.storage_provider === 'legacy_bytea'
          ? { size: Number(row.size_bytes) || null }
          : row.storage_key ? await headMediaObject(row.storage_key) : null;
        if (!source) return new Response(null, { status: 404 });
        const headers = new Headers({
          'Content-Type': row.mime_type || 'video/mp4',
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Cross-Origin-Resource-Policy': 'same-site',
        });
        if (source.size != null) headers.set('Content-Length', String(source.size));
        return new Response(null, { status: 200, headers });
      }
      return new Response(null, { status: 200, headers: {
        'Content-Type': 'video/mp4', 'Content-Length': String(info.size || 0),
        'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-site',
      }});
    });
  } catch (error) {
    console.error('SOCIALITY_VIDEO_STREAM_HEAD_FAILED', postgresDiagnostic(error));
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
