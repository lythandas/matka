import { FastifyInstance, FastifyReply } from 'fastify';
import fs from 'fs';
import { resolveUploadFile } from '../utils/resolveUpload';

/**
 * Public upload serving, replacing the previous @fastify/static registration
 * for /uploads: media files are unauthenticated today (the UUID in the file
 * name is the capability token).
 *
 * Unlike a static file server, the lookup is extension-tolerant (see
 * utils/resolveUpload): a legacy URL stored without an extension resolves to
 * the same name with an extension appended, so pre-extension media rows keep
 * displaying instead of 404ing.
 *
 * Files are UUID-named and immutable in practice, so responses carry the same
 * immutable one-year cache policy as the /thumbs route.
 */

const CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
};

export default async function uploadRoutes(fastify: FastifyInstance) {
  fastify.get('/uploads/:fileName', async (request, reply: FastifyReply) => {
    const { fileName } = request.params as { fileName: string };

    // Path traversal guard: no separators and no dot-dot fragments.
    if (fileName.includes('/') || fileName.includes('\\') || fileName.includes('..') || fileName.startsWith('.')) {
      return reply.code(400).send({ message: 'Invalid file name' });
    }

    const resolved = await resolveUploadFile(decodeURIComponent(fileName));
    if (!resolved) {
      return reply.code(404).send({ message: 'File not found' });
    }

    const contentType = CONTENT_TYPES[resolved.ext] || 'application/octet-stream';
    reply.headers({
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
    return reply.send(fs.createReadStream(resolved.filePath));
  });
}
