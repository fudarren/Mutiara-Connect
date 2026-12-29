"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef } from "react";
import type { Point, Position } from "geojson";
import { TILE_ATTRIBUTION, TILE_URL } from "@/components/construction/ConstructionMap";
import { alignmentSegments, officialStations } from "@/lib/officialMutiara";

const routeColor = "#087b84";
const toLatLng = ([longitude, latitude]: Position): L.LatLngTuple => [latitude, longitude];

/** Shows the LRT line and the reported place. Selecting a place on the map moves the pin. */
export default function FeedbackLocationMap({ point, onPick }: { point: Point | null; onPick: (position: Position) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const onPickRef = useRef(onPick);

  useEffect(() => {
    onPickRef.current = onPick;
  });

  useEffect(() => {
    if (!containerRef.current) return;
    // Leaflet fails if the map is removed during a zoom animation, for example when the form moves to the review step.
    const map = L.map(containerRef.current, { scrollWheelZoom: false, zoomSnap: 0.25, zoomAnimation: false });
    map.fitBounds(L.latLngBounds(officialStations.map(({ location }) => toLatLng(location.coordinates))), { padding: [16, 16] });
    L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 19 }).addTo(map);
    for (const { coordinates, provisional } of alignmentSegments) {
      L.polyline(coordinates.map(toLatLng), { color: routeColor, weight: 4, opacity: 0.8, dashArray: provisional ? "2 8" : undefined, interactive: false }).addTo(map);
    }
    for (const { location } of officialStations) {
      L.circleMarker(toLatLng(location.coordinates), { radius: 4, color: routeColor, weight: 2, fillColor: "#fff", fillOpacity: 1, interactive: false }).addTo(map);
    }
    map.on("click", ({ latlng }: L.LeafletMouseEvent) => {
      onPickRef.current([Number(latlng.lng.toFixed(5)), Number(latlng.lat.toFixed(5))]);
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !point) return;
    const position = toLatLng(point.coordinates);
    const pin = L.circleMarker(position, { radius: 10, color: "#fff", weight: 3, fillColor: "#c9222b", fillOpacity: 1, interactive: false }).addTo(map);
    map.setView(position, Math.max(map.getZoom(), 15));
    return () => {
      pin.remove();
    };
  }, [point]);

  return <div ref={containerRef} className="relative z-0 h-[320px] w-full" role="region" aria-label="Map of the LRT line. Select a place to put the pin there, or choose a station from the list below." />;
}
