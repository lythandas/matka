// src/config/constants.ts
export const MAX_PROFILE_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_CONTENT_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

// No image/heic|heif here on purpose: iOS Safari delivers the original HEIC
// file when the accept attribute lists it — and the backend (magic-byte
// sniffing + ALLOWED_FILE_EXTENSIONS) rejects HEIC, so every photo picked
// from an iPhone failed to upload (reported on prod 2026-12-01). Without
// heic in the accept list, iOS transcodes to JPEG automatically.
export const SUPPORTED_IMAGE_TYPES = "image/jpeg,image/png,image/gif,image/webp,image/svg+xml,image/bmp,image/tiff";
export const SUPPORTED_VIDEO_TYPES = "video/mp4,video/webm,video/ogg,video/quicktime"; // Common video types
export const SUPPORTED_MEDIA_TYPES = `${SUPPORTED_IMAGE_TYPES},${SUPPORTED_VIDEO_TYPES}`;

export const PUBLIC_JOURNEY_PASSPHRASE_SESSION_DURATION_SECONDS = 3600; // 1 hour