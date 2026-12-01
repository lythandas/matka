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
// Configured server-side (backend config.yaml + docker secret) and fetched at
// runtime — see src/config/mapTiles.ts. Nothing here at build time anymore.