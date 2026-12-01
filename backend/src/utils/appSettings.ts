// backend/src/utils/appSettings.ts
// Key/value application settings stored in the app_settings table.
// Map tiles: the two tile URL templates (light/dark theme), configured in
// the admin UI. The provider key, if any, is part of the URL itself —
// client-side by design (see the provider's domain restrictions).
import { dbClient } from '../db';

export interface MapTilesSettings {
  light: string;
  dark: string;
}

export async function getMapTilesSettings(): Promise<MapTilesSettings> {
  const res = await dbClient!.query(
    "SELECT key, value FROM app_settings WHERE key IN ('map_tiles_light', 'map_tiles_dark')"
  );
  const values: Record<string, string> = {};
  for (const row of res.rows) values[row.key] = row.value;
  return { light: values['map_tiles_light'] ?? '', dark: values['map_tiles_dark'] ?? '' };
}

export async function setMapTilesSettings(light: string, dark: string): Promise<MapTilesSettings> {
  await dbClient!.query(
    `INSERT INTO app_settings (key, value) VALUES ('map_tiles_light', $1), ('map_tiles_dark', $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [light, dark]
  );
  return { light, dark };
}
