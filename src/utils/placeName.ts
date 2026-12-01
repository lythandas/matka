// src/utils/placeName.ts
// Reverse geocoding of a post's coordinates into a short place name
// ("Pont Neuf", "Locronan", …) for the article-view chips. Nominatim public
// API, on demand when an article with coordinates is displayed, cached in
// localStorage + memory by rounded coordinates (posts move by meters, not
// more). Unresolved (error, no result) → null → the chip shows the icon only.
import { useEffect, useState } from 'react';

const CACHE_PREFIX = 'matka:place:';
const FETCH_TIMEOUT_MS = 5000;

const memoryCache = new Map<string, string | null>();

function cacheKey(lat: number, lng: number): string {
  return `${lat.toFixed(4)},${lng.toFixed(4)}`;
}

function readStoredCache(key: string): string | null | undefined {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (raw === null) return undefined;
    return JSON.parse(raw) as string | null;
  } catch {
    return undefined;
  }
}

function writeStoredCache(key: string, value: string | null): void {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value));
  } catch {
    /* quota or private mode: memory cache still applies */
  }
}

/** Nominatim reverse-geocode response (jsonv2) — only the fields we use. */
interface NominatimReverse {
  name?: string;
  display_name?: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    hamlet?: string;
    municipality?: string;
  };
}

/** Shortest sensible name for the point: POI name, else locality, else first
 *  segment of the display name. Returns null when nothing resolves. */
function pickName(data: NominatimReverse): string | null {
  const direct: string | undefined = data?.name || data?.address?.city || data?.address?.town ||
    data?.address?.village || data?.address?.hamlet || data?.address?.municipality;
  if (direct && typeof direct === 'string' && direct.trim()) return direct.trim();
  const display: string | undefined = data?.display_name;
  if (display) {
    const first = display.split(',')[0]?.trim();
    if (first) return first;
  }
  return null;
}

export async function resolvePlaceName(lat: number, lng: number, language?: string): Promise<string | null> {
  const key = cacheKey(lat, lng);
  if (memoryCache.has(key)) return memoryCache.get(key) ?? null;
  const stored = readStoredCache(key);
  if (stored !== undefined) {
    memoryCache.set(key, stored);
    return stored;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const params = new URLSearchParams({
      format: 'jsonv2',
      lat: String(lat),
      lon: String(lng),
      zoom: '14',
    });
    if (language) params.set('accept-language', language);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?${params.toString()}`,
      { signal: controller.signal },
    );
    if (!res.ok) throw new Error(`reverse geocode failed: ${res.status}`);
    const name = pickName(await res.json());
    memoryCache.set(key, name);
    writeStoredCache(key, name);
    return name;
  } catch {
    // Not cached on failure: a later attempt may succeed (network blip).
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Place name for a post's coordinates.
 * undefined = resolving (show the icon alone), null = unresolved (icon only,
 * per directive no placeholder text), string = resolved name.
 */
export function usePlaceName(coordinates?: { lat: number; lng: number } | null): string | null | undefined {
  const [name, setName] = useState<string | null | undefined>(undefined);
  const lat = coordinates?.lat;
  const lng = coordinates?.lng;

  useEffect(() => {
    let cancelled = false;
    if (lat === undefined || lng === undefined) {
      setName(undefined);
      return;
    }
    setName(undefined);
    resolvePlaceName(lat, lng).then((n) => {
      if (!cancelled) setName(n);
    });
    return () => {
      cancelled = true;
    };
  }, [lat, lng]);

  return name;
}
