"use client";

import React, { useRef, useEffect } from 'react';
import L from 'leaflet';
import { showError } from '@/utils/toast';
import { Post } from '@/types';
import { mapTilesUrl } from '@/config/constants';
import { cn } from '@/lib/utils';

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
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  // No zoom buttons anywhere in the article views (user directive): the map
  // keeps drag panning, double-click zoom and scroll/pinch, no chrome.
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapRef.current) {
      mapRef.current = L.map(mapContainerRef.current, {
        center: [0, 0], // Default center, will be adjusted by markers or coordinates
        zoom: zoom,
        zoomControl: false,
      });

      const tilesUrl = mapTilesUrl();
      if (tilesUrl) {
        // Configured provider (default MapTiler darkmatter) — attribution
        // required by the provider's terms.
        L.tileLayer(tilesUrl, {
          attribution:
            '&copy; <a href="https://www.maptiler.com/copyright">MapTiler</a> ' +
            '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(mapRef.current);
      } else {
        // No configured key: OpenStreetMap tiles, darkened by a CSS filter on
        // the tile pane (class on the container, see globals.css).
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        }).addTo(mapRef.current);
      }

      mapRef.current.on('error', (e: any) => {
        console.error('Leaflet Map Error:', e.error);
        showError('Failed to load map tiles.');
      });

      markersLayerRef.current = L.layerGroup().addTo(mapRef.current);
    }

    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markersLayerRef.current = null;
      }
    };
  }, []); // Empty dependency array means this runs once on mount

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
  }, [posts, coordinates, zoom, onMarkerClick]);

  // Effect for invalidating map size (runs when mapRefreshKey or map instance changes)
  useEffect(() => {
    const currentMap = mapRef.current;
    if (currentMap) {
      // A small delay can help if the container is still animating its size
      setTimeout(() => {
        currentMap.invalidateSize();
      }, 200);
    }
  }, [mapRefreshKey, mapRef.current]); // Dependencies: mapRefreshKey, mapRef.current

  return (
    <div
      ref={mapContainerRef}
      className={cn(
        'w-full h-64 rounded-md relative overflow-hidden z-0',
        // Darkened-OSM fallback look (no-op when a tile provider is configured)
        !mapTilesUrl() && 'matka-map-dark',
        className,
      )}
    />
  );
};

export default MapComponent;
