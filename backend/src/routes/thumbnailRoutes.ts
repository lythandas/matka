// backend/src/routes/thumbnailRoutes.ts
import { FastifyInstance, FastifyReply } from 'fastify';
import fs from 'fs/promises';
import path from 'path';
import sharp from 'sharp';
import {
  THUMBS_PATH,
  THUMBNAIL_WIDTHS,
  THUMBNAIL_WEBP_QUALITY,
} from '../config';
import { resolveUploadFile } from '../utils/resolveUpload';

/**
 * Public thumbnail serving, mirroring the /uploads static route: media files
 * are unauthenticated today (the UUID in the file name is the capability
 * token), so thumbnails must not be more protected than the originals they
 * derive from. Registering this outside the authenticated scope keeps the
 * model coherent.
 *
 * URL shape: /thumbs/<original-file-name>.w<width>.webp — e.g. a request for
 * a downscaled version of /uploads/abc-original.jpg is
 * /thumbs/abc-original.w800.webp (the source extension is dropped: the
 * variant is always WebP). Only the widths configured in THUMBNAIL_WIDTHS
 * are served (see config.ts for why).
 *
 * Output format by source extension:
 *   - svg  → 302 to the original (vector, scales by itself)
 *   - gif  → 302 to the original (sharp would flatten animation to one frame)
 *   - everything else (jpg/jpeg/png/webp/bmp/tiff) → WebP quality 75 — WebP
 *     carries alpha natively, so PNG transparency survives and no flatten is
 *     needed.
 *
 * Generated thumbnails are cached in THUMBS_PATH under the requested file
 * name and served with immutable caching (the name embeds the source UUID and
 * width, so it can never change meaning). Generation is write-to-temp +
 * rename, so two concurrent requests for the same thumbnail race safely.
 */

/** Character set of a valid thumbnail file name (no path separators possible). */
const THUMB_NAME_PATTERN = /^(.+)\.w(\d{1,4})\.webp$/;

const WEBP_CONTENT_TYPE = 'image/webp';

function serveThumbnail(reply: FastifyReply, buffer: Buffer, contentType: string): void {
  reply.headers({
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Content-Length': String(buffer.length),
  });
  reply.send(buffer);
}

export default async function thumbnailRoutes(fastify: FastifyInstance) {
  fastify.get('/thumbs/:fileName', async (request, reply) => {
    const { fileName } = request.params as { fileName: string };

    const match = THUMB_NAME_PATTERN.exec(fileName);
    if (!match) {
      return reply.code(400).send({ message: 'Invalid thumbnail file name' });
    }
    const sourceName = match[1];
    const requestedWidth = parseInt(match[2], 10);

    // Path traversal guard: the pattern charset allows dots, so reject the
    // ".."-style names explicitly on top of it.
    if (sourceName.includes('..') || sourceName.startsWith('.')) {
      return reply.code(400).send({ message: 'Invalid thumbnail file name' });
    }

    if (!THUMBNAIL_WIDTHS.includes(requestedWidth)) {
      return reply.code(404).send({ message: 'Unknown thumbnail width' });
    }

    const thumbPath = path.join(THUMBS_PATH, fileName);

    // Cache hit: no sharp work, no source resolution, at all.
    try {
      const cached = await fs.readFile(thumbPath);
      serveThumbnail(reply, cached, WEBP_CONTENT_TYPE);
      return reply;
    } catch {
      // Miss (or unreadable) — resolve the source and regenerate below.
    }

    // Extension-tolerant resolution: legacy URLs name the source without its
    // extension, so match on the file that actually exists on disk.
    const resolved = await resolveUploadFile(sourceName);
    if (!resolved) {
      // No source file under any spelling: degrade to the original URL so a
      // broken thumbnail never blocks a card (the original will 404 → the
      // frontend placeholder takes over).
      fastify.log.warn(`Thumbnail source not found for ${sourceName}, falling back to the original`);
      return reply.redirect(`/uploads/${encodeURIComponent(sourceName)}`);
    }

    if (resolved.ext === 'svg' || resolved.ext === 'gif') {
      // Not rasterisable usefully (vector / animated): the original scales
      // fine, let the browser fetch it directly — under its on-disk name so
      // legacy extensionless URLs still resolve.
      return reply.redirect(`/uploads/${encodeURIComponent(resolved.fileName)}`);
    }

    const sourcePath = resolved.filePath;
    let buffer: Buffer;
    try {
      // rotate() applies the EXIF orientation before resizing, so a phone
      // photo keeps its upright orientation; withoutEnlargement keeps an
      // already-small image at its natural size instead of blurring it up.
      // WebP carries alpha natively: PNG transparency survives without a
      // flatten, and a transparent source no longer risks turning black.
      buffer = await sharp(sourcePath)
        .rotate()
        .resize({
          width: requestedWidth,
          withoutEnlargement: true,
        })
        .webp({ quality: THUMBNAIL_WEBP_QUALITY })
        .toBuffer();
    } catch (error: unknown) {
      // Unprocessable file: degrade to the original instead of a hard error,
      // so a broken thumbnail never blocks a card.
      fastify.log.warn(error, `Thumbnail generation failed for ${resolved.fileName}, falling back to the original`);
      return reply.redirect(`/uploads/${encodeURIComponent(resolved.fileName)}`);
    }

    // Persist for the next request. Temp file + rename is atomic on the same
    // volume (THUMBS_PATH defaults to a subdirectory of UPLOADS_PATH), so
    // concurrent generations of the same name cannot serve a half-written
    // file; the rename loser just gets overwritten.
    try {
      await fs.mkdir(THUMBS_PATH, { recursive: true });
      const tempPath = path.join(THUMBS_PATH, `.${process.pid}-${Math.random().toString(36).slice(2)}.tmp`);
      await fs.writeFile(tempPath, buffer);
      await fs.rename(tempPath, thumbPath);
    } catch (error: unknown) {
      // Serving works even when persisting fails (e.g. read-only volume).
      fastify.log.warn(error, `Failed to cache thumbnail ${fileName}`);
    }

    serveThumbnail(reply, buffer, WEBP_CONTENT_TYPE);
    return reply;
  });
}
