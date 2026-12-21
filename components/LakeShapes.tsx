"use client";

import { useMapContext } from "@vnedyalk0v/react19-simple-maps";
import { useSettledZoom } from "@/components/useSettledZoom";
import { geoBounds } from "d3-geo";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { useEffect, useMemo, useState } from "react";
import { copyScreenX, useWorldCopy } from "@/components/WorldCopies";
import { isLargeLake, waterTouchesLand } from "@/lib/lakes";

type LakeProperties = { name?: string; min?: number };

type LakeShapesProps = {
  lands: Feature<Geometry>[] | null;
};

function lakeOnScreen(
  lake: Feature<Geometry>,
  projection: (point: [number, number]) => [number, number] | null,
  x: number,
  y: number,
  k: number,
  width: number,
  height: number,
  copy: number,
  worldWidth: number,
) {
  try {
    const [[west, south], [east, north]] = geoBounds(lake);
    const corners: [number, number][] = [
      [west, south],
      [west, north],
      [east, south],
      [east, north],
    ];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const corner of corners) {
      const projected = projection(corner);
      if (!projected || !Number.isFinite(projected[0]) || !Number.isFinite(projected[1])) continue;
      const screenX = copyScreenX(projected[0] * k + x, k, copy, worldWidth);
      const screenY = projected[1] * k + y;
      minX = Math.min(minX, screenX);
      minY = Math.min(minY, screenY);
      maxX = Math.max(maxX, screenX);
      maxY = Math.max(maxY, screenY);
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return false;
    return maxX > -80 && maxY > -80 && minX < width + 80 && minY < height + 80;
  } catch {
    return false;
  }
}

export default function LakeShapes({ lands }: LakeShapesProps) {
  const { path, projection, width, height } = useMapContext();
  const { x, y, k } = useSettledZoom();
  const { copy, worldWidth } = useWorldCopy();
  const [lakes, setLakes] = useState<Feature<Geometry, LakeProperties>[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/geo/lakes.json", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("lakes");
        return response.json();
      })
      .then((collection: FeatureCollection<Geometry, LakeProperties>) => setLakes(collection.features))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setLakes([]);
      });
    return () => controller.abort();
  }, []);

  const zoom = Math.log2((2 * Math.PI * projection.scale() * k) / 256);
  const shown = useMemo(() => {
    if (!lands) return lakes;
    return lakes.filter((lake) => {
      const name = lake.properties?.name || "";
      const min = lake.properties?.min ?? 6;
      return isLargeLake(name, min) && waterTouchesLand(lake, lands);
    });
  }, [lakes, lands]);
  const visible = useMemo(
    () =>
      shown.filter((lake) => {
        const min = lake.properties?.min ?? 6;
        if (!lands && zoom < min - 0.35) return false;
        return lakeOnScreen(lake, projection, x, y, k, width, height, copy, worldWidth);
      }),
    [copy, height, k, lands, projection, shown, width, worldWidth, x, y, zoom],
  );

  return (
    <g className="lakes">
      {visible.map((lake, index) => {
        const outline = path(lake);
        if (!outline) return null;
        return <path key={`${lake.properties?.name || "lake"}-${index}`} d={outline} className="lake" />;
      })}
    </g>
  );
}
