"use client";

import React, { useRef, useEffect, useState } from 'react';
import L from 'leaflet';
import { showError } from '@/utils/toast';
import { Post } from '@/types';
import { cn } from '@/lib/utils';
import { useTheme } from 'next-themes';
import { loadMapTilesConfig, resolveTilesUrl, MapTilesRuntime } from '@/config/mapTiles';

const MAPTILER_ATTRIBUTION =
  '&copy; <a href="https://www.maptiler.com/copyright">MapTiler</a> ' +
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const OSM_TILES_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

function addTileLayer(map: L.Map, url: string): L.TileLayer {
  return L.tileLayer(url, {
    attribution: url.includes('maptiler') ? MAPTILER_ATTRIBUTION : OSM_ATTRIBUTION,
  }).addTo(map);
}

// Halo pastille marker (dark-theme pin, replaces Leaflet's default red pin
// that clashed with the app's dark UI). Rendered as a divIcon: an indigo dot
// with a soft halo ring, dropping a tiny stem.
const MARKER_HTML = `
<div style="position:relative;width:26px;height:26px">
  <div style="position:absolute;inset:0;border-radius:50%;background:rgba(99,102,241,.28);
              filter:blur(2px)"></div>
  <div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);
              width:12px;height:12px;border-radius:50%;
              background:#818cf8;border:2px solid #0b1220;
              box-shadow:0 2px 8px rgba(0,0,0,.6)"></div>
</div>`;

const PIN_ICON = L.divIcon({
  className: 'matka-pin',
  html: MARKER_HTML,
  iconSize: [26, 26],
  iconAnchor: [13, 13],
});

interface MapComponentProps {
  posts?: Post[];
  coordinates?: { lat: number; lng: number };
  zoom?: number;
  className?: string;
  onMarkerClick?: (post: Post, index: number) => void;
  mapRefreshKey?: number; // Used for invalidateSize
}

const MapComponent: React.FC<MapComponentProps> = ({
  posts,
  coordinates,
  zoom = 7,
  className,
  onMarkerClick,
  mapRefreshKey = 0,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const { resolvedTheme } = useTheme();
  // Runtime tiles config (admin-configured, served by GET /api/config —
  // one fetch shared by every instance). null while loading — the map is
  // created once known.
  const [tiles, setTiles] = useState<MapTilesRuntime | null>(null);
  // Bumped when the map instance is (re)created, so the marker/size effects
  // re-run against the new instance (they read mapRef, which is not reactive).
  const [mapReady, setMapReady] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadMapTilesConfig().then((t) => {
      if (!cancelled) setTiles(t);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // No zoom buttons anywhere in the article views (user directive): the map
  // keeps drag panning, double-click zoom and scroll/pinch, no chrome.
  useEffect(() => {
    if (!mapContainerRef.current || !tiles) return;

    if (!mapRef.current) {
      mapRef.current = L.map(mapContainerRef.current, {
        center: [0, 0], // Default center, will be adjusted by markers or coordinates
        zoom: zoom,
        zoomControl: false,
      });

      const theme = resolvedTheme === 'light' ? 'light' : 'dark';
      const tilesUrl = resolveTilesUrl(tiles, theme);
      // No configured key: OpenStreetMap tiles, darkened by a CSS filter on
      // the tile pane (class on the container, see globals.css).
      tileLayerRef.current = addTileLayer(mapRef.current, tilesUrl || OSM_TILES_URL);

      mapRef.current.on('error', (e: L.LeafletEvent & { error?: Error }) => {
        console.error('Leaflet Map Error:', e.error);
        showError('Failed to load map tiles.');
      });

      markersLayerRef.current = L.layerGroup().addTo(mapRef.current);
      setMapReady((n) => n + 1);
    }

    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        tileLayerRef.current = null;
        markersLayerRef.current = null;
      }
    };
    // resolvedTheme is read at creation only — theme changes afterwards are
    // handled by the tile-swap effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tiles]);

  // Theme change (light/dark tiles from the server config): swap the tile
  // layer in place, keeping markers and view.
  useEffect(() => {
    if (!mapRef.current || !tileLayerRef.current || !tiles) return;
    const theme = resolvedTheme === 'light' ? 'light' : 'dark';
    const target = resolveTilesUrl(tiles, theme) || OSM_TILES_URL;
    mapRef.current.removeLayer(tileLayerRef.current);
    tileLayerRef.current = addTileLayer(mapRef.current, target);
  }, [resolvedTheme, tiles]);

  // Effect for managing markers (runs when posts or coordinates change)
  useEffect(() => {
    const currentMap = mapRef.current;
    const currentMarkersLayer = markersLayerRef.current;

    if (!currentMap || !currentMarkersLayer) return;

    currentMarkersLayer.clearLayers(); // Clear existing markers

    const latLngs: L.LatLngExpression[] = [];

    if (posts && posts.length > 0) {
      posts.forEach((post, index) => {
        if (post.coordinates) {
          const latLng: L.LatLngExpression = [post.coordinates.lat, post.coordinates.lng];
          const marker = L.marker(latLng, { icon: PIN_ICON });

          marker.on('click', () => {
            onMarkerClick?.(post, index);
          });

          currentMarkersLayer.addLayer(marker);
          latLngs.push(latLng);
        }
      });

      if (latLngs.length > 0) {
        if (latLngs.length === 1) {
          currentMap.setView(latLngs[0], zoom);
        } else {
          const bounds = L.latLngBounds(latLngs);
          currentMap.fitBounds(bounds, { padding: [50, 50], maxZoom: zoom });
        }
      }
    } else if (coordinates) {
      const latLng: L.LatLngExpression = [coordinates.lat, coordinates.lng];
      const marker = L.marker(latLng, { icon: PIN_ICON });
      currentMarkersLayer.addLayer(marker);
      currentMap.setView(latLng, zoom);
    }
  }, [posts, coordinates, zoom, onMarkerClick, mapReady]);

  // Effect for invalidating map size (runs when mapRefreshKey or map instance changes)
  useEffect(() => {
    const currentMap = mapRef.current;
    if (currentMap) {
      // A small delay can help if the container is still animating its size
      setTimeout(() => {
        currentMap.invalidateSize();
      }, 200);
    }
  }, [mapRefreshKey, mapReady]); // Dependencies: mapRefreshKey, mapReady

  return (
    <div
      ref={mapContainerRef}
      className={cn(
        'w-full h-64 rounded-md relative overflow-hidden z-0',
        // Darkened-OSM fallback look (no-op when a tile URL is configured,
        // and only in dark theme — light keeps OSM tiles as-is)
        tiles && resolvedTheme !== 'light' && !resolveTilesUrl(tiles, 'dark') && 'matka-map-dark',
        className,
      )}
    />
  );
};

export default MapComponent;
