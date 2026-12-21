"use client";

import { Marker, createCoordinates, useMapContext, useZoomPanContext } from "@vnedyalk0v/react19-simple-maps";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { useEffect, useState } from "react";

export type PlaceHighlightTarget =
  | { kind: "country"; feature: Feature<Geometry> }
  | { kind: "lake"; name: string }
  | { kind: "mountain"; latitude: number; longitude: number };

type LakeProperties = { name?: string };

type PlaceHighlightProps = {
  target: PlaceHighlightTarget | null;
};

export default function PlaceHighlight({ target }: PlaceHighlightProps) {
  const { path } = useMapContext();
  const { k } = useZoomPanContext();
  const [lakes, setLakes] = useState<Feature<Geometry, LakeProperties>[]>([]);

  useEffect(() => {
    if (target?.kind !== "lake") return;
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
  }, [target]);

  if (!target) return null;

  if (target.kind === "country") {
    const outline = path(target.feature);
    if (!outline) return null;
    return (
      <g className="place-highlight" pointerEvents="none">
        <path d={outline} className="place-highlight-fill" />
        <path d={outline} className="place-highlight-line" />
      </g>
    );
  }

  if (target.kind === "lake") {
    const lake = lakes.find((item) => item.properties?.name === target.name);
    const outline = lake ? path(lake) : null;
    if (!outline) return null;
    return (
      <g className="place-highlight" pointerEvents="none">
        <path d={outline} className="place-highlight-lake" />
      </g>
    );
  }

  return (
    <g className="place-highlight" pointerEvents="none">
      <Marker coordinates={createCoordinates(target.longitude, target.latitude)}>
        <g transform={`scale(${1 / k})`}>
          <path
            className="place-highlight-marker"
            d="M0 2 C0 2 -11 -10 -11 -18 A11 11 0 0 1 11 -18 C11 -10 0 2 0 2 Z"
          />
          <circle className="place-highlight-marker-dot" cy="-18" r="3.4" />
        </g>
      </Marker>
    </g>
  );
}
