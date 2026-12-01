// backend/src/routes/configRoutes.ts
import { FastifyPluginCallback } from 'fastify';
import { MAP_TILES_CONFIG } from '../config';

// Public runtime configuration for the frontend (map tile provider). The
// MapTiler key is client-side by design: free tier, domain-restricted in the
// provider console — it is baked into tile URLs in the browser anyway.
const configRoutes: FastifyPluginCallback = async (fastify) => {
  fastify.get('/config', async () => {
    return { map: { tiles: MAP_TILES_CONFIG } };
  });
};

export default configRoutes;
