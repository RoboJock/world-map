"use client";

import { createCoordinates, type Coordinates } from "@vnedyalk0v/react19-simple-maps";
import { geoArea, geoCentroid, geoMercator, geoPath } from "d3-geo";
import type { Feature, Geometry, Position } from "geojson";
import { useMemo } from "react";

type DistantAreasProps = {
  features: Feature<Geometry>[];
  selectedName: string | null;
  onSelect: (feature: Feature<Geometry>, point: Coordinates) => void;
};

function featureName(feature: Feature<Geometry>): string {
  const name = feature.properties && "name" in feature.properties ? feature.properties.name : "";
  return typeof name === "string" && name ? name : "Area";
}

function areaKey(feature: Feature<Geometry>, index: number): string {
  const [longitude, latitude] = geoCentroid(feature);
  const id = feature.id == null ? "" : String(feature.id);
  return `${id}:${featureName(feature)}:${longitude.toFixed(4)}:${latitude.toFixed(4)}:${index}`;
}

function shiftCoordinates(coordinates: Position | Position[] | Position[][] | Position[][][], origin: number): unknown {
  if (typeof coordinates[0] === "number") {
    const point = coordinates as Position;
    let longitude = point[0] - origin;
    if (longitude > 180) longitude -= 360;
    if (longitude < -180) longitude += 360;
    return [longitude, point[1]];
  }
  return (coordinates as unknown[]).map((part) =>
    shiftCoordinates(part as Position | Position[] | Position[][] | Position[][][], origin),
  );
}

function withoutTinyIslands(feature: Feature<Geometry>): Feature<Geometry> {
  if (feature.geometry?.type !== "MultiPolygon") return feature;
  const parts = feature.geometry.coordinates.map((coordinates) => ({
    type: "Feature" as const,
    properties: {},
    geometry: { type: "Polygon" as const, coordinates },
  }));
  const areas = parts.map((part) => geoArea(part));
  const largest = Math.max(...areas);
  const kept = feature.geometry.coordinates.filter((_, index) => areas[index] >= largest * 0.02);
  if (kept.length === 0) return feature;
  return { ...feature, geometry: { type: "MultiPolygon", coordinates: kept } };
}

function centered(feature: Feature<Geometry>): Feature<Geometry> {
  const focused = withoutTinyIslands(feature);
  const [origin] = geoCentroid(focused);
  if (!Number.isFinite(origin) || !focused.geometry || !("coordinates" in focused.geometry)) return focused;
  return {
    ...focused,
    geometry: {
      ...focused.geometry,
      coordinates: shiftCoordinates(focused.geometry.coordinates, origin),
    } as Geometry,
  };
}

function AreaShape({ feature }: { feature: Feature<Geometry> }) {
  const outline = useMemo(() => {
    const shifted = centered(feature);
    const projection = geoMercator();
    projection.fitExtent(
      [
        [6, 4],
        [110, 60],
      ],
      shifted,
    );
    return geoPath(projection)(shifted) ?? "";
  }, [feature]);

  return (
    <svg viewBox="0 0 116 64" aria-hidden="true">
      <path d={outline} />
    </svg>
  );
}

export default function DistantAreas({ features, selectedName, onSelect }: DistantAreasProps) {
  const areas = [...features].sort((a, b) => featureName(a).localeCompare(featureName(b)));
  if (areas.length === 0) return null;

  return (
    <div className="distant-areas" aria-label="Areas away from the main map">
      {areas.map((feature, index) => {
        const name = featureName(feature);
        const [longitude, latitude] = geoCentroid(feature);
        return (
          <button
            key={areaKey(feature, index)}
            type="button"
            className={name === selectedName ? "distant-area selected" : "distant-area"}
            aria-pressed={name === selectedName}
            onClick={() => onSelect(feature, createCoordinates(longitude, latitude))}
          >
            <AreaShape feature={feature} />
            <span>{name}</span>
          </button>
        );
      })}
    </div>
  );
}
