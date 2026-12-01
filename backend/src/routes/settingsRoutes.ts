// backend/src/routes/settingsRoutes.ts
// Admin-only application settings (map tiles). Registered inside the
// authenticated scope with the /settings prefix — every route here
// requires a valid token AND the admin flag.
import { FastifyInstance } from 'fastify';
import { getMapTilesSettings, setMapTilesSettings } from '../utils/appSettings';

export default async function settingsRoutes(fastify: FastifyInstance) {
  fastify.get('/map-tiles', async (request, reply) => {
    if (!request.user?.isAdmin) {
      return reply.code(403).send({ message: 'Forbidden: Only administrators can view settings.' });
    }
    return getMapTilesSettings();
  });

  fastify.put(
    '/map-tiles',
    {
      schema: {
        body: {
          type: 'object',
          properties: {
            light: { type: 'string' },
            dark: { type: 'string' },
          },
          required: ['light', 'dark'],
        },
      },
    },
    async (request, reply) => {
      if (!request.user?.isAdmin) {
        return reply.code(403).send({ message: 'Forbidden: Only administrators can update settings.' });
      }
      const { light, dark } = request.body as { light: string; dark: string };
      return setMapTilesSettings(light.trim(), dark.trim());
    }
  );
}
