// backend/src/routes/configRoutes.ts
import { FastifyPluginCallback } from 'fastify';
import { getMapTilesSettings } from '../utils/appSettings';

// Public runtime configuration for the frontend: the map tile URL
// templates (light/dark), admin-configured in the app_settings table.
// No separate key field — when the provider uses one, it is part of the
// URL stored by the admin (client-side by design, protected by the
// provider's domain restrictions). Empty values → the frontend falls
// back to OpenStreetMap.
const configRoutes: FastifyPluginCallback = async (fastify) => {
  fastify.get('/config', async () => {
    const tiles = await getMapTilesSettings();
    return { map: { tiles } };
  });
};

export default configRoutes;
