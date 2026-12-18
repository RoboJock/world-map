"use client";

import {
  Marker,
  createCoordinates,
  useMapContext,
  useZoomPanContext,
} from "@vnedyalk0v/react19-simple-maps";
import { useEffect, useMemo, useState } from "react";

export type WaterLabel = {
  name: string;
  longitude: number;
  latitude: number;
  min: number;
  max: number;
};

type ContinentLabel = {
  name: string;
  longitude: number;
  latitude: number;
};

type Capital = {
  name: string;
  longitude: number;
  latitude: number;
  kind: "country" | "region";
  iso2: string;
};

type WaterLabelsProps = {
  scope: "oceans" | "lakes";
  countryIso: string | null;
  continentIsos: Set<string> | null;
};

function isOcean(label: WaterLabel) {
  return label.min <= 1.5;
}

function isLargeLake(label: WaterLabel) {
  if (label.name === "Caspian Sea" || label.name === "Aral Sea" || label.name === "Great Salt Lake" || label.name === "Lago Titicaca") return true;
  if (label.min > 3 || label.name === "Lake St. Clair" || label.name === "McLeod Bay") return false;
  return !/\b(sea|gulf|bay|strait|channel|ocean|sound|passage|bight)\b/i.test(label.name);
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

export default function WaterLabels({ scope, countryIso, continentIsos }: WaterLabelsProps) {
  const { projection, width, height } = useMapContext();
  const { x, y, k } = useZoomPanContext();
  const [labels, setLabels] = useState<WaterLabel[]>([]);
  const [continents, setContinents] = useState<ContinentLabel[]>([]);
  const [capitals, setCapitals] = useState<Capital[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/geo/water-labels.json", { signal: controller.signal }).then((response) => {
        if (!response.ok) throw new Error("Water labels did not load");
        return response.json();
      }),
      fetch("/geo/continent-labels.json", { signal: controller.signal }).then((response) => {
        if (!response.ok) throw new Error("continents");
        return response.json();
      }),
      fetch("/geo/capitals.json", { signal: controller.signal }).then((response) => {
        if (!response.ok) throw new Error("capitals");
        return response.json();
      }),
    ])
      .then(([water, continentLabels, capitalLabels]: [WaterLabel[], ContinentLabel[], Capital[]]) => {
        setLabels(water);
        setContinents(continentLabels);
        setCapitals(capitalLabels);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setLabels([]);
        setContinents([]);
        setCapitals([]);
      });
    return () => controller.abort();
  }, []);

  const visible = useMemo(() => {
    const zoom = Math.log2((2 * Math.PI * projection.scale() * k) / 256);
    const project = (longitude: number, latitude: number) => {
      const point = projection([longitude, latitude]);
      if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) return null;
      const screenX = point[0] * k + x;
      const screenY = point[1] * k + y;
      const marginX = scope === "lakes" ? Math.max(64, width * 0.1) : -30;
      const marginY = scope === "lakes" ? Math.max(48, height * 0.06) : -20;
      if (screenX < marginX || screenY < marginY || screenX > width - marginX || screenY > height - marginY) return null;
      return [screenX, screenY] as [number, number];
    };
    const chosen = labels.filter((label) => (scope === "oceans" ? isOcean(label) : isLargeLake(label)));
    const anchors =
      scope === "oceans"
        ? continents
        : capitals.filter((capital) => {
            if (countryIso) return capital.iso2 === countryIso;
            if (continentIsos) return capital.kind === "country" && continentIsos.has(capital.iso2);
            return false;
          });
    const reserved = anchors
      .map((item) => {
        const point = project(item.longitude, item.latitude);
        const shift = scope === "lakes" ? item.name.length * 3 : 0;
        return point ? { x: point[0] + shift, y: point[1], name: item.name } : null;
      })
      .filter((item): item is { x: number; y: number; name: string } => item !== null);
    return placedLabels(chosen, project, zoom, reserved);
  }, [capitals, continentIsos, continents, countryIso, height, k, labels, projection, scope, width, x, y]);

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
