"use client";

import { useMapContext, useZoomPanContext } from "@vnedyalk0v/react19-simple-maps";
import { geoCentroid } from "d3-geo";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { useEffect, useMemo, useState } from "react";

type LakeProperties = { name?: string; min?: number };

export default function LakeShapes() {
  const { path, projection, width, height } = useMapContext();
  const { x, y, k } = useZoomPanContext();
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
  const visible = useMemo(
    () =>
      lakes.filter((lake) => {
        const min = lake.properties?.min ?? 6;
        if (zoom < min - 0.35) return false;
        const [longitude, latitude] = geoCentroid(lake);
        if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return false;
        const point: [number, number] = [longitude, latitude];
        const projected = projection(point);
        if (!projected) return false;
        const screenX = projected[0] * k + x;
        const screenY = projected[1] * k + y;
        return screenX > -80 && screenY > -80 && screenX < width + 80 && screenY < height + 80;
      }),
    [height, k, lakes, projection, width, x, y, zoom],
  );

  return (
    <g className="lakes" pointerEvents="none">
      {visible.map((lake, index) => {
        const outline = path(lake);
        if (!outline) return null;
        return <path key={`${lake.properties?.name || "lake"}-${index}`} d={outline} className="lake" />;
      })}
    </g>
  );
}
