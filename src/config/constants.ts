// src/config/constants.ts
export const MAX_PROFILE_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_CONTENT_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

// Client-renderable images only (used for the profile image, which is
// cropped client-side in an <img>): no image/heic|heif — only Safari can
// render HEIC in an <img>, so it must not reach the cropper.
export const SUPPORTED_IMAGE_TYPES = "image/jpeg,image/png,image/gif,image/webp,image/svg+xml,image/bmp,image/tiff";
export const SUPPORTED_VIDEO_TYPES = "video/mp4,video/webm,video/ogg,video/quicktime"; // Common video types

// Post media additionally accepts HEIC/HEIF (default on iPhone, an
// increasingly common standard on Android and recent cameras): the backend
// detects the container by magic bytes and transcodes to JPEG at upload
// time, so previews and thumbnails come back as JPEG everywhere.
export const SUPPORTED_MEDIA_TYPES = `${SUPPORTED_IMAGE_TYPES},image/heic,image/heif,${SUPPORTED_VIDEO_TYPES}`;

export const PUBLIC_JOURNEY_PASSPHRASE_SESSION_DURATION_SECONDS = 3600; // 1 hour

// ── Map tiles ────────────────────────────────────────────────────────────────
// Provider URL template (overridable via VITE_MAP_TILES_URL to switch style or
// provider at will) and its API key (VITE_MAP_TILES_KEY). With no key the map
// falls back to OpenStreetMap tiles darkened by a CSS filter — no provider
// dependency, no key leak. Default: MapTiler "darkmatter" raster style.
// NB: `||`, not `??` — build args arrive as EMPTY STRINGS when unset (docker
// compose / CI), and an empty string must fall back to the default too.
export const MAP_TILES_URL_TEMPLATE: string =
  (import.meta.env.VITE_MAP_TILES_URL || "").trim() ||
  "https://api.maptiler.com/maps/darkmatter/{z}/{x}/{y}.png?key={key}";
export const MAP_TILES_KEY: string =
  (import.meta.env.VITE_MAP_TILES_KEY || "").trim();

/** Resolved tile URL (template with {key} substituted), or "" → darkened OSM. */
export function mapTilesUrl(): string {
  if (!MAP_TILES_KEY) return "";
  return MAP_TILES_URL_TEMPLATE.replace("{key}", encodeURIComponent(MAP_TILES_KEY));
}