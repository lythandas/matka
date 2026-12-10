// src/utils/exifGps.ts
// EXIF GPS extraction for the automatic pre-fill of a post's location: when
// photos carrying geolocation in their metadata are added to a post (creation
// or edition), the first photo with GPS fills the form coordinates. Pure
// read-and-return — never overwrites anything itself; callers guard against
// existing coordinates. Videos are skipped (exifr does not read mp4 GPS).
// Design: docs/superpowers/specs/2026-12-10-exif-gps-autolocation-design.md
import exifr from 'exifr';

export interface GpsCoordinates {
  lat: number;
  lng: number;
}

/** GPS of one file, or null when it has none / is not an image / can't be
 *  parsed. Silent on purpose: a photo without EXIF GPS is the normal case,
 *  not an error. */
export async function extractPhotoGps(file: File): Promise<GpsCoordinates | null> {
  if (!file.type.startsWith('image/')) return null;
  try {
    const gps = await exifr.gps(file);
    const lat = gps?.latitude;
    const lng = gps?.longitude;
    if (typeof lat !== 'number' || typeof lng !== 'number') return null;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng };
  } catch {
    return null;
  }
}

/** First GPS found among the files, in selection order. */
export async function firstPhotoGps(files: File[]): Promise<GpsCoordinates | null> {
  const results = await Promise.all(files.map(extractPhotoGps));
  return results.find((gps) => gps !== null) ?? null;
}
