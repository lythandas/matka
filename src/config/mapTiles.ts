// src/config/mapTiles.ts
// Map tiles provider, served at runtime by the backend (GET /api/config,
// backed by the admin-configured app_settings table) — nothing is baked
// into the bundle at build time, and there is no separate key field:
// when the provider uses one, it is part of the stored URL (client-side
// by design, protected by the provider's domain restrictions). One fetch
// per page load, shared by every MapComponent instance.
import { API_BASE_URL } from '@/config/api';

export interface MapTilesRuntime {
  /** Light-theme tile URL template ({z}/{x}/{y}), provider key included. */
  light: string;
  /** Dark-theme tile URL template. */
  dark: string;
}

let configPromise: Promise<MapTilesRuntime> | null = null;

export function loadMapTilesConfig(): Promise<MapTilesRuntime> {
  if (!configPromise) {
    configPromise = fetch(`${API_BASE_URL}/config`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`config fetch failed: ${res.status}`);
        const data = await res.json();
        const tiles = data?.map?.tiles ?? {};
        return {
          light: (tiles.light || '').trim(),
          dark: (tiles.dark || '').trim(),
        } as MapTilesRuntime;
      })
      .catch(() => ({ light: '', dark: '' }));
  }
  return configPromise;
}

/** Resolved tile URL for a theme ("light" | "dark"), or "" → OSM fallback. */
export function resolveTilesUrl(config: MapTilesRuntime, theme: 'light' | 'dark'): string {
  return theme === 'light' ? config.light : config.dark;
}
