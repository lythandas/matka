import Fastify, { FastifyPluginCallback, FastifyReply, FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import path from 'path';
import fs from 'fs/promises';

import { connectDbAndCreateTables, closeDb } from './db';
import { ALLOWED_ORIGINS } from './config';
import userRoutes from './routes/userRoutes';
import protectedUserRoutes from './routes/protectedUserRoutes';
import journeyRoutes from './routes/journeyRoutes';
import postRoutes from './routes/postRoutes';
import mediaRoutes from './routes/mediaRoutes';
import publicJourneyRoutes from './routes/publicJourneyRoutes';
import configRoutes from './routes/configRoutes';
import settingsRoutes from './routes/settingsRoutes';
import thumbnailRoutes from './routes/thumbnailRoutes';
import uploadRoutes from './routes/uploadRoutes';
import { authenticate } from './auth';

const fastify = Fastify({
  logger: {
    level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
  },
  // 14 MB: media uploads are sent as base64 JSON (~+33% over the raw file),
  // and the per-file cap is 10 MB — 12 MB rejected valid uploads at the
  // content-type parser before the route could answer properly.
  bodyLimit: 14 * 1024 * 1024,
});

// Register rate limiting — scoped to the API only. Static media delivery
// (/uploads, /thumbs) and frontend assets stay unlimited: a media-heavy wall
// legitimately fires dozens of image requests in a burst, and counting them
// against the API budget turned a slow page into 429 cascades on the
// placeholder (incident 2026-11-30).
fastify.register(async (apiScope) => {
  apiScope.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
  });
  apiScope.register(userRoutes);
  apiScope.register(publicJourneyRoutes);
  apiScope.register(configRoutes);
  apiScope.register(async (authenticatedInstance) => {
    authenticatedInstance.addHook('preHandler', authenticate);
    authenticatedInstance.register(protectedUserRoutes, { prefix: '/users' });
    authenticatedInstance.register(journeyRoutes, { prefix: '/journeys' });
    authenticatedInstance.register(postRoutes, { prefix: '/posts' });
    authenticatedInstance.register(mediaRoutes, { prefix: '/media' });
    authenticatedInstance.register(settingsRoutes, { prefix: '/settings' });
  });
}, { prefix: '/api' });

// Register CORS plugin
fastify.register(cors, {
  origin: ALLOWED_ORIGINS,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
});

// Health check endpoint for Docker
fastify.get('/health', async (request, reply) => {
  return reply.code(200).send({ status: 'ok' });
});

// 1b. Public thumbnail route — same exposure model as the /uploads route
// below (UUID as capability token), so it must not sit behind auth.
fastify.register(thumbnailRoutes);

// 1c. Public upload serving — extension-tolerant custom route (legacy media
// rows store extensionless URLs), replacing the previous @fastify/static
// registration which could only match exact file names.
fastify.register(uploadRoutes);

// 4. Serve static frontend assets (files are known at build time, so no wildcard needed)
fastify.register(fastifyStatic, {
  root: path.join(__dirname, '../../frontend-dist'),
  prefix: '/',
  decorateReply: true,
  wildcard: false,
});

// 5. SPA fallback
fastify.setNotFoundHandler((request: FastifyRequest, reply: FastifyReply) => {
  if (request.method === 'GET' && !request.url.startsWith('/api') && !request.url.startsWith('/uploads') && !request.url.startsWith('/thumbs')) {
    reply.sendFile('index.html', path.join(__dirname, '../../frontend-dist'));
  } else {
    reply.code(404).send({ message: 'Route not found' });
  }
});

// Run the server
const start = async () => {
  try {
    await connectDbAndCreateTables(fastify.log);
    await fastify.listen({ port: 8080, host: '0.0.0.0' });
    fastify.log.info(`Server listening on ${fastify.server.address()}`);
  } catch (err: unknown) {
    fastify.log.error(err as Error, 'Failed to start Fastify server or connect to database');
    process.exit(1);
  }
};

// Graceful shutdown
const shutdown = async (signal: string) => {
  fastify.log.info(`Received ${signal}, shutting down gracefully...`);
  try {
    await fastify.close();
    await closeDb();
    fastify.log.info('Server and database connections closed.');
    process.exit(0);
  } catch (err) {
    fastify.log.error(err as Error, 'Error during graceful shutdown');
    process.exit(1);
  }
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start();
