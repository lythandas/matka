// src/config/mapTiles.ts
// Map tiles provider, served at runtime by the backend (GET /api/config,
// backed by backend config.yaml + the maptiler_key docker secret) — nothing
// is baked into the bundle at build time anymore. One fetch per page load,
// shared by every MapComponent instance.
import { API_BASE_URL } from '@/config/api';

export interface MapTilesRuntime {
  /** Light-theme tile URL template ({z}/{x}/{y}, optional {key}). */
  light: string;
  /** Dark-theme tile URL template. */
  dark: string;
  /** Provider API key ("" → OpenStreetMap fallback). */
  key: string;
}

const DEFAULT_LIGHT = 'https://api.maptiler.com/maps/positron/{z}/{x}/{y}.png';
const DEFAULT_DARK = 'https://api.maptiler.com/maps/darkmatter/{z}/{x}/{y}.png';

let configPromise: Promise<MapTilesRuntime> | null = null;

export function loadMapTilesConfig(): Promise<MapTilesRuntime> {
  if (!configPromise) {
    configPromise = fetch(`${API_BASE_URL}/config`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`config fetch failed: ${res.status}`);
        const data = await res.json();
        const tiles = data?.map?.tiles ?? {};
        return {
          light: (tiles.light || '').trim() || DEFAULT_LIGHT,
          dark: (tiles.dark || '').trim() || DEFAULT_DARK,
          key: (tiles.key || '').trim(),
        } as MapTilesRuntime;
      })
      .catch(() => ({ light: DEFAULT_LIGHT, dark: DEFAULT_DARK, key: '' }));
  }
  return configPromise;
}

/** Resolved tile URL for a theme ("light" | "dark"), or "" → OSM fallback. */
export function resolveTilesUrl(config: MapTilesRuntime, theme: 'light' | 'dark'): string {
  if (!config.key) return '';
  const template = theme === 'light' ? config.light : config.dark;
  return template.replace('{key}', encodeURIComponent(config.key));
}
