"use client";

import { useMapContext, useZoomPanContext } from "@vnedyalk0v/react19-simple-maps";
import { geoArea, geoBounds, geoCentroid } from "d3-geo";
import type { Feature, Geometry, Polygon } from "geojson";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useSettledZoom } from "@/components/useSettledZoom";
import { copyScreenX, useWorldCopy } from "@/components/WorldCopies";
import { shortPlaceName } from "@/lib/placeNames";

type CountryNamesProps = {
  features: Feature<Geometry>[];
  compact?: boolean;
  worldView?: boolean;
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

function featureIso(feature: Feature<Geometry>) {
  const iso = feature.properties && "iso2" in feature.properties ? feature.properties.iso2 : "";
  return typeof iso === "string" ? iso : "";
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
  copy: number,
  worldWidth: number,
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
    const screenX = copyScreenX(projected[0] * k + x, k, copy, worldWidth);
    const screenY = projected[1] * k + y;
    minX = Math.min(minX, screenX);
    minY = Math.min(minY, screenY);
    maxX = Math.max(maxX, screenX);
    maxY = Math.max(maxY, screenY);
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

function visibleBox(
  box: { minX: number; minY: number; maxX: number; maxY: number },
  width: number,
  height: number,
  top = 8,
  bottom = 8,
) {
  const minX = Math.max(box.minX, 8);
  const minY = Math.max(box.minY, top);
  const maxX = Math.min(box.maxX, width - 8);
  const maxY = Math.min(box.maxY, height - bottom);
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

function fittedSize(name: string, boxWidth: number, boxHeight: number, compact: boolean) {
  const byWidth = (boxWidth * 0.8) / Math.max(1, name.length * 0.56);
  const byHeight = boxHeight * 0.32;
  return Math.min(compact ? 16 : 22, byWidth, byHeight);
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
  const iso = featureIso(feature);
  const id = feature.id == null ? "" : String(feature.id);
  return `${iso}:${id}:${name}`;
}

function chosenName(full: string, iso: string, boxWidth: number, boxHeight: number, compact: boolean) {
  const fullSize = fittedSize(full, boxWidth, boxHeight, compact);
  const minReadable = compact ? 9 : 10;
  if (fullSize >= minReadable) return { name: full, size: Math.max(minReadable, fullSize) };
  const short = shortPlaceName(full, iso);
  if (short && short !== full) {
    const shortSize = fittedSize(short, boxWidth, boxHeight, compact);
    if (shortSize >= minReadable) return { name: short, size: Math.max(minReadable, shortSize) };
  }
  return null;
}

export default function CountryNames({ features, compact = false, worldView = false }: CountryNamesProps) {
  const { projection, width, height } = useMapContext();
  const { x, y, k } = useSettledZoom();
  const live = useZoomPanContext();
  const { copy, worldWidth } = useWorldCopy();
  const [host, setHost] = useState<Element | null>(null);

  useEffect(() => {
    setHost(document.querySelector(".map-frame"));
  }, []);
  const prepared = useMemo(
    () =>
      features.flatMap((feature) => {
        const name = featureName(feature);
        const point = labelPoint(feature);
        const piece = largestPolygon(feature.geometry);
        if (!name || !point || !piece) return [];
        return [{ key: placeKey(feature, name), name, iso: featureIso(feature), point, piece, area: geoArea(piece) }];
      }),
    [features],
  );

  const placed = useMemo(() => {
    const ranked = prepared
      .map((feature) => {
        const projected = projection(feature.point);
        if (!projected || !Number.isFinite(projected[0]) || !Number.isFinite(projected[1])) return null;
        const screenX = copyScreenX(projected[0] * k + x, k, copy, worldWidth);
        const screenY = projected[1] * k + y;
        const box = screenBox(feature.piece, projection, k, x, y, copy, worldWidth);
        const top = worldView ? 72 : 16;
        const bottom = worldView && width < 800 ? 110 : 8;
        const visible = worldView ? visibleBox(box, width, height, top, bottom) : box;
        const pointOnScreen =
          screenX >= 16 && screenY >= top && screenX <= width - 16 && screenY <= height - (worldView && width < 800 ? 110 : 16);
        if (!pointOnScreen && (!worldView || visible.width < 36 || visible.height < 10)) return null;
        const minWidth = compact ? 34 : 36;
        const minHeight = worldView ? 10 : compact ? 14 : 16;
        if (visible.width < minWidth || visible.height < minHeight) return null;
        if (!worldView && box.width >= width * 0.62 && box.height >= height * 0.5) return null;
        if (compact && k > 12) return null;
        const chosen = chosenName(feature.name, feature.iso, visible.width, visible.height, compact);
        const anchorX = pointOnScreen ? screenX : (visible.minX + visible.maxX) / 2;
        const anchorY = pointOnScreen ? screenY : (visible.minY + visible.maxY) / 2;
        if (!chosen) {
          if (compact) return null;
          return {
            key: feature.key,
            name: shortPlaceName(feature.name, feature.iso) || feature.name,
            point: feature.point,
            anchorX,
            anchorY,
            area: feature.area,
            size: 9,
            fits: false,
          };
        }
        return {
          key: feature.key,
          name: chosen.name,
          point: feature.point,
          anchorX,
          anchorY,
          area: feature.area,
          size: chosen.size,
          fits: true,
        };
      })
      .filter(
        (item): item is {
          key: string;
          name: string;
          point: [number, number];
          anchorX: number;
          anchorY: number;
          area: number;
          size: number;
          fits: boolean;
        } => item !== null,
      )
      .sort((a, b) => b.area - a.area);

    const next: PlacedName[] = [];
    const leftover: {
      item: { key: string; name: string; point: [number, number]; size: number };
      screenX: number;
      screenY: number;
      originX: number;
      originY: number;
    }[] = [];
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
      const originX = copyScreenX(projected[0] * k + x, k, copy, worldWidth);
      const originY = projected[1] * k + y;
      const screenX = item.anchorX;
      const screenY = item.anchorY;
      const top = worldView ? 72 : 16;
      const bottom = worldView && width < 800 ? 110 : 16;
      if (screenX < 16 || screenY < top || screenX > width - 16 || screenY > height - bottom) continue;
      if (!item.fits) {
        leftover.push({ item, screenX, screenY, originX, originY });
        continue;
      }
      const scale = item.size / 11;
      const spot = offsets.find(([dx, dy]) => {
        const labelX = screenX + dx * scale;
        const labelY = screenY + dy * scale;
        if (labelX < 12 || labelY < (worldView ? 72 : 12) || labelX > width - 12 || labelY > height - (worldView && width < 800 ? 110 : 12)) return false;
        return !overlaps(labelX, labelY, item.name, item.size, next);
      });
      if (!spot) {
        leftover.push({ item, screenX, screenY, originX, originY });
        continue;
      }
      next.push({
        key: item.key,
        name: item.name,
        longitude: item.point[0],
        latitude: item.point[1],
        x: screenX + spot[0] * scale,
        y: screenY + spot[1] * scale,
        dx: screenX - originX + spot[0] * scale,
        dy: screenY - originY + spot[1] * scale,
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
        if (labelX < 12 || labelY < (worldView ? 72 : 12) || labelX > width - 12 || labelY > height - (worldView && width < 800 ? 110 : 12)) return false;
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
        dx: pending.screenX - pending.originX + spot[0],
        dy: pending.screenY - pending.originY + spot[1],
        size,
      });
    }
    return next;
  }, [compact, copy, height, k, prepared, projection, width, worldView, worldWidth, x, y]);

  if (!host) return null;

  return createPortal(
    <div className="country-names" aria-hidden="true">
      {placed.map((item) => {
        const projected = projection([item.longitude, item.latitude]);
        if (!projected || !Number.isFinite(projected[0]) || !Number.isFinite(projected[1])) return null;
        const originX = copyScreenX(projected[0] * live.k + live.x, live.k, copy, worldWidth);
        const originY = projected[1] * live.k + live.y;
        return (
          <span
            key={`${copy}-${item.key}`}
            className={compact ? "country-name compact" : "country-name"}
            style={{
              left: originX + item.dx,
              top: originY + item.dy,
              fontSize: item.size,
              WebkitTextStrokeWidth: Math.max(3, item.size * 0.18),
            }}
          >
            {item.name}
          </span>
        );
      })}
    </div>,
    host,
  );
}
