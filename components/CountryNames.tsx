"use client";

import { Marker, createCoordinates, useMapContext } from "@vnedyalk0v/react19-simple-maps";
import { geoArea, geoBounds, geoCentroid } from "d3-geo";
import type { Feature, Geometry, Polygon } from "geojson";
import { useMemo } from "react";
import { useSettledZoom } from "@/components/useSettledZoom";

type CountryNamesProps = {
  features: Feature<Geometry>[];
  compact?: boolean;
};

type PlacedName = {
  key: string;
  name: string;
  longitude: number;
  latitude: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  size: number;
};

function featureName(feature: Feature<Geometry>) {
  const name = feature.properties && "name" in feature.properties ? feature.properties.name : "";
  return typeof name === "string" && name ? name : "";
}

function largestPolygon(geometry: Geometry): Polygon | null {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
  let best: Polygon | null = null;
  let bestArea = -1;
  for (const coordinates of polygons) {
    const piece: Polygon = { type: "Polygon", coordinates };
    const area = geoArea(piece);
    if (area > bestArea) {
      best = piece;
      bestArea = area;
    }
  }
  return best;
}

function labelPoint(feature: Feature<Geometry>): [number, number] | null {
  const piece = largestPolygon(feature.geometry);
  if (!piece) return null;
  const centroid = geoCentroid(piece);
  if (Number.isFinite(centroid[0]) && Number.isFinite(centroid[1])) return [centroid[0], centroid[1]];
  const [[west, south], [east, north]] = geoBounds(piece);
  return [(west + east) / 2, (south + north) / 2];
}

function screenBox(
  piece: Polygon,
  projection: (point: [number, number]) => [number, number] | null,
  k: number,
  x: number,
  y: number,
) {
  const ring = piece.coordinates[0] ?? [];
  const step = Math.max(1, Math.floor(ring.length / 48));
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let index = 0; index < ring.length; index += step) {
    const point = ring[index];
    const projected = projection([point[0], point[1]]);
    if (!projected || !Number.isFinite(projected[0]) || !Number.isFinite(projected[1])) continue;
    const screenX = projected[0] * k + x;
    const screenY = projected[1] * k + y;
    minX = Math.min(minX, screenX);
    minY = Math.min(minY, screenY);
    maxX = Math.max(maxX, screenX);
    maxY = Math.max(maxY, screenY);
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return { width: 0, height: 0 };
  return { width: Math.max(0, maxX - minX), height: Math.max(0, maxY - minY) };
}

function labelSize(name: string, boxWidth: number, boxHeight: number) {
  const byWidth = (boxWidth * 0.78) / Math.max(1, name.length * 0.56);
  const byHeight = boxHeight * 0.22;
  const room = Math.min(22, byWidth, byHeight);
  return Math.max(11, room);
}

function halfWidth(name: string, size: number) {
  return name.length * size * 0.3 + 4;
}

function overlaps(x: number, y: number, name: string, size: number, placed: PlacedName[]) {
  const half = halfWidth(name, size);
  return placed.some((other) => {
    const otherHalf = halfWidth(other.name, other.size);
    return Math.abs(other.x - x) < half + otherHalf && Math.abs(other.y - y) < (size + other.size) * 0.7;
  });
}

function placeKey(feature: Feature<Geometry>, name: string) {
  const iso = feature.properties && "iso2" in feature.properties ? feature.properties.iso2 : "";
  const id = feature.id == null ? "" : String(feature.id);
  return `${typeof iso === "string" ? iso : ""}:${id}:${name}`;
}

export default function CountryNames({ features, compact = false }: CountryNamesProps) {
  const { projection, width, height } = useMapContext();
  const { live, settled } = useSettledZoom();
  const { x, y, k } = settled;
  const prepared = useMemo(
    () =>
      features.flatMap((feature) => {
        const name = featureName(feature);
        const point = labelPoint(feature);
        const piece = largestPolygon(feature.geometry);
        if (!name || !point || !piece) return [];
        return [{ key: placeKey(feature, name), name, point, piece, area: geoArea(piece) }];
      }),
    [features],
  );

  const placed = useMemo(() => {
    const ranked = prepared
      .map((feature) => {
        const projected = projection(feature.point);
        if (!projected || !Number.isFinite(projected[0]) || !Number.isFinite(projected[1])) return null;
        const screenX = projected[0] * k + x;
        const screenY = projected[1] * k + y;
        if (screenX < -80 || screenY < -80 || screenX > width + 80 || screenY > height + 80) return null;
        const box = screenBox(feature.piece, projection, k, x, y);
        const minWidth = compact ? 52 : 36;
        const minHeight = compact ? 22 : 16;
        if (box.width < minWidth || box.height < minHeight) return null;
        return { key: feature.key, name: feature.name, point: feature.point, area: feature.area, size: labelSize(feature.name, box.width, box.height) };
      })
      .filter((item): item is { key: string; name: string; point: [number, number]; area: number; size: number } => item !== null)
      .sort((a, b) => b.area - a.area);

    const next: PlacedName[] = [];
    const leftover: { item: { key: string; name: string; point: [number, number]; size: number }; screenX: number; screenY: number }[] = [];
    const offsets: [number, number][] = [
      [0, 0],
      [0, -12],
      [0, 12],
      [-14, 0],
      [14, 0],
      [0, -22],
      [0, 22],
      [-20, -10],
      [20, 10],
      [-20, 10],
      [20, -10],
    ];
    for (const item of ranked) {
      const projected = projection(item.point);
      if (!projected || !Number.isFinite(projected[0]) || !Number.isFinite(projected[1])) continue;
      const screenX = projected[0] * k + x;
      const screenY = projected[1] * k + y;
      if (screenX < 16 || screenY < 16 || screenX > width - 16 || screenY > height - 16) continue;
      const scale = item.size / 11;
      const spot = offsets.find(([dx, dy]) => {
        const labelX = screenX + dx * scale;
        const labelY = screenY + dy * scale;
        if (labelX < 12 || labelY < 12 || labelX > width - 12 || labelY > height - 12) return false;
        return !overlaps(labelX, labelY, item.name, item.size, next);
      });
      if (!spot) {
        leftover.push({ item, screenX, screenY });
        continue;
      }
      next.push({
        key: item.key,
        name: item.name,
        longitude: item.point[0],
        latitude: item.point[1],
        x: screenX + spot[0] * scale,
        y: screenY + spot[1] * scale,
        dx: spot[0] * scale,
        dy: spot[1] * scale,
        size: item.size,
      });
    }
    if (compact) return next;
    const farOffsets: [number, number][] = [
      ...offsets,
      [0, -34],
      [0, 34],
      [-32, 0],
      [32, 0],
      [-32, -18],
      [32, 18],
      [-32, 18],
      [32, -18],
      [0, -48],
      [0, 48],
      [-48, 0],
      [48, 0],
      [0, -64],
      [0, 64],
      [-64, 0],
      [64, 0],
      [-56, 28],
      [56, -28],
    ];
    for (const pending of leftover) {
      const size = 9;
      const spot = farOffsets.find(([dx, dy]) => {
        const labelX = pending.screenX + dx;
        const labelY = pending.screenY + dy;
        if (labelX < 12 || labelY < 12 || labelX > width - 12 || labelY > height - 12) return false;
        return !overlaps(labelX, labelY, pending.item.name, size, next);
      });
      if (!spot) continue;
      next.push({
        key: pending.item.key,
        name: pending.item.name,
        longitude: pending.item.point[0],
        latitude: pending.item.point[1],
        x: pending.screenX + spot[0],
        y: pending.screenY + spot[1],
        dx: spot[0],
        dy: spot[1],
        size,
      });
    }
    return next;
  }, [compact, height, k, prepared, projection, width, x, y]);

  return (
    <g className="country-names" pointerEvents="none">
      {placed.map((item) => (
        <Marker key={item.key} coordinates={createCoordinates(item.longitude, item.latitude)}>
          <text
            className="country-name"
            dx={item.dx / live.k}
            dy={item.dy / live.k}
            style={{ fontSize: item.size / live.k, strokeWidth: Math.max(3, item.size * 0.18) / live.k }}
          >
            {item.name}
          </text>
        </Marker>
      ))}
    </g>
  );
}
