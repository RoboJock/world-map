"use client";

import {
  Marker,
  createCoordinates,
  useMapContext,
} from "@vnedyalk0v/react19-simple-maps";
import { geoCentroid } from "d3-geo";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { useEffect, useMemo, useState } from "react";
import { useSettledZoom } from "@/components/useSettledZoom";
import { copyScreenX, useWorldCopy } from "@/components/WorldCopies";
import { isLargeLake, waterTouchesLand } from "@/lib/lakes";

export type WaterLabel = {
  name: string;
  longitude: number;
  latitude: number;
  min: number;
  max: number;
};

type Capital = {
  name: string;
  longitude: number;
  latitude: number;
  kind: "country" | "region";
  iso2: string;
};

type LakeProperties = { name?: string; min?: number };

type WaterLabelsProps = {
  scope: "oceans" | "lakes" | "zoom";
  countryIso: string | null;
  lands: Feature<Geometry>[] | null;
  countries?: Feature<Geometry>[];
};

function isOcean(label: WaterLabel) {
  return label.min <= 1.5;
}

function lakeForLabel(label: WaterLabel, lakes: Feature<Geometry, LakeProperties>[]) {
  const matches = lakes.filter((lake) => lake.properties?.name === label.name);
  if (matches.length <= 1) return matches[0] ?? null;
  let best: Feature<Geometry, LakeProperties> | null = null;
  let bestGap = Infinity;
  for (const lake of matches) {
    const [longitude, latitude] = geoCentroid(lake);
    const gap = Math.hypot(longitude - label.longitude, latitude - label.latitude);
    if (gap < bestGap) {
      best = lake;
      bestGap = gap;
    }
  }
  return best;
}

function oceanShift(
  label: WaterLabel,
  projection: (point: [number, number]) => [number, number] | null,
  x: number,
  y: number,
  k: number,
  width: number,
) {
  if (label.min > 1.5) return 0;
  const point = projection([label.longitude, label.latitude]);
  if (!point) return 0;
  const screenX = point[0] * k + x;
  const screenY = point[1] * k + y;
  const underSearch = screenY < 78 && screenX > width / 2 - 230 && screenX < width / 2 + 230;
  return underSearch ? (86 - screenY) / k : 0;
}

function placedLabels(
  labels: WaterLabel[],
  project: (longitude: number, latitude: number) => [number, number] | null,
  zoom: number,
  reserved: { x: number; y: number; name: string }[],
) {
  const ranked = labels
    .filter((label) => zoom >= label.min - 0.15 && zoom <= label.max + 0.25)
    .sort((a, b) => a.min - b.min || a.name.localeCompare(b.name));
  const placed: { label: WaterLabel; x: number; y: number; shift: number }[] = [];
  for (const label of ranked) {
    const point = project(label.longitude, label.latitude);
    if (!point) continue;
    const [x, y] = point;
    const obstacles = [...placed.map((item) => ({ x: item.x, y: item.y, name: item.label.name })), ...reserved];
    const shift = [0, -20, 20, -36, 36].find((dy) => !hitsLabel(x, y + dy, label.name, obstacles));
    if (shift === undefined) continue;
    placed.push({ label, x, y: y + shift, shift });
  }
  return placed;
}

function hitsLabel(x: number, y: number, name: string, others: { x: number; y: number; name: string }[]) {
  const halfWidth = name.length * 3.3 + 8;
  return others.some((other) => {
    const otherHalf = other.name.length * 3.3 + 8;
    return Math.abs(other.x - x) < halfWidth + otherHalf && Math.abs(other.y - y) < 16;
  });
}

export default function WaterLabels({ scope, countryIso, lands, countries = [] }: WaterLabelsProps) {
  const { projection, width, height } = useMapContext();
  const settled = useSettledZoom();
  const { copy, worldWidth } = useWorldCopy();
  const { x, y, k } = settled;
  const [labels, setLabels] = useState<WaterLabel[]>([]);
  const [capitals, setCapitals] = useState<Capital[]>([]);
  const [lakes, setLakes] = useState<Feature<Geometry, LakeProperties>[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/geo/water-labels.json", { signal: controller.signal }).then((response) => {
        if (!response.ok) throw new Error("Water labels did not load");
        return response.json();
      }),
      fetch("/geo/capitals.json", { signal: controller.signal }).then((response) => {
        if (!response.ok) throw new Error("capitals");
        return response.json();
      }),
      fetch("/geo/lakes.json", { signal: controller.signal }).then((response) => {
        if (!response.ok) throw new Error("lakes");
        return response.json();
      }),
    ])
      .then(([water, capitalLabels, lakeCollection]: [WaterLabel[], Capital[], FeatureCollection<Geometry, LakeProperties>]) => {
        setLabels(water);
        setCapitals(capitalLabels);
        setLakes(lakeCollection.features);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setLabels([]);
        setCapitals([]);
        setLakes([]);
      });
    return () => controller.abort();
  }, []);

  const chosen = useMemo(
    () =>
      labels.filter((label) => {
        if (scope === "oceans") return isOcean(label);
        if (scope === "zoom") {
          const lake = lakeForLabel(label, lakes);
          if (!lake) return true;
          if (!isLargeLake(label.name, label.min)) return false;
          if (!lands) return true;
          return waterTouchesLand(lake, lands);
        }
        if (!lands || !isLargeLake(label.name, label.min)) return false;
        const lake = lakeForLabel(label, lakes);
        return lake ? waterTouchesLand(lake, lands) : false;
      }),
    [labels, lakes, lands, scope],
  );

  const visible = useMemo(() => {
    const zoom = scope === "zoom" ? k : Math.log2((2 * Math.PI * projection.scale() * k) / 256);
    const project = (longitude: number, latitude: number) => {
      const point = projection([longitude, latitude]);
      if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) return null;
      const screenX = copyScreenX(point[0] * k + x, k, copy, worldWidth);
      const screenY = point[1] * k + y;
      const marginX = scope === "lakes" ? Math.max(64, width * 0.1) : -30;
      const marginY = scope === "lakes" ? Math.max(48, height * 0.06) : -20;
      if (screenX < marginX || screenY < marginY || screenX > width - marginX || screenY > height - marginY) return null;
      return [screenX, screenY] as [number, number];
    };
    const anchors =
      scope === "lakes"
        ? capitals.filter((capital) => countryIso !== null && capital.iso2 === countryIso && capital.kind === "country")
        : countries.flatMap((country) => {
            const name = country.properties && "name" in country.properties ? country.properties.name : "";
            if (typeof name !== "string" || !name) return [];
            const [longitude, latitude] = geoCentroid(country);
            if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return [];
            return [{ name, longitude, latitude }];
          });
    const reserved = anchors
      .map((item) => {
        const point = project(item.longitude, item.latitude);
        const shift = scope === "lakes" ? item.name.length * 3 : 0;
        return point ? { x: point[0] + shift, y: point[1], name: item.name } : null;
      })
      .filter((item): item is { x: number; y: number; name: string } => item !== null);
    return placedLabels(chosen, project, zoom, reserved);
  }, [capitals, chosen, copy, countries, countryIso, height, k, projection, scope, width, worldWidth, x, y]);

  return (
    <g className="water-labels" aria-hidden="true">
      {visible.map((item) => (
        <Marker
          key={`${item.label.name}:${item.label.longitude}:${item.label.latitude}`}
          coordinates={createCoordinates(item.label.longitude, item.label.latitude)}
          pointerEvents="none"
        >
          <text
            className={item.label.min <= 1.5 ? "water-label ocean" : "water-label"}
            dy={item.shift / k + oceanShift(item.label, projection, x, y, k, width)}
            style={{ fontSize: (item.label.min <= 1.5 ? 15 : 12) / k, strokeWidth: 3 / k }}
          >
            {item.label.name}
          </text>
        </Marker>
      ))}
    </g>
  );
}
