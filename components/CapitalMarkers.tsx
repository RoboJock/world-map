"use client";

import { Marker, createCoordinates, useMapContext } from "@vnedyalk0v/react19-simple-maps";
import { geoContains } from "d3-geo";
import type { Feature, Geometry } from "geojson";
import { useEffect, useMemo, useState } from "react";
import { useSettledZoom } from "@/components/useSettledZoom";
import { copyScreenX, useWorldCopy } from "@/components/WorldCopies";

type Capital = {
  name: string;
  longitude: number;
  latitude: number;
  kind: "country" | "region";
  iso2: string;
};

type CapitalMarkersProps = {
  countryIso: string | null;
  continentIsos: Set<string> | null;
  selectedState: Feature<Geometry> | null;
  showRegionCapitals?: boolean;
};

export default function CapitalMarkers({
  countryIso,
  continentIsos,
  selectedState,
  showRegionCapitals = false,
}: CapitalMarkersProps) {
  const { projection, width, height } = useMapContext();
  const { x, y, k } = useSettledZoom();
  const { copy, worldWidth } = useWorldCopy();
  const [capitals, setCapitals] = useState<Capital[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/geo/capitals.json", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("capitals");
        return response.json();
      })
      .then((data: Capital[]) => setCapitals(data))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setCapitals([]);
      });
    return () => controller.abort();
  }, []);

  const visible = useMemo(() => {
    const chosen = capitals.filter((capital) => {
      if (countryIso) {
        if (capital.iso2 !== countryIso) return false;
        if (capital.kind === "country") return true;
        if (selectedState) return geoContains(selectedState, [capital.longitude, capital.latitude]);
        return showRegionCapitals;
      }
      if (continentIsos) return capital.kind === "country" && continentIsos.has(capital.iso2);
      return false;
    });
    const placed: { capital: Capital; x: number; y: number }[] = [];
    for (const capital of chosen) {
      const point = projection([capital.longitude, capital.latitude]);
      if (!point) continue;
      const screenX = copyScreenX(point[0] * k + x, k, copy, worldWidth);
      const screenY = point[1] * k + y;
      if (screenX < -20 || screenY < -20 || screenX > width + 20 || screenY > height + 20) continue;
      const textX = screenX + 8;
      const half = capital.name.length * 3.2;
      const crowded = placed.some((other) => {
        const dx = other.x - textX;
        const dy = other.y - screenY;
        const otherHalf = other.capital.name.length * 3.2;
        return Math.abs(dx) < half + otherHalf + 10 && Math.abs(dy) < 16;
      });
      if (!crowded) placed.push({ capital, x: textX, y: screenY });
    }
    return placed.map((item) => item.capital);
  }, [capitals, continentIsos, copy, countryIso, height, k, projection, selectedState, showRegionCapitals, width, worldWidth, x, y]);

  return (
    <g className="capitals" pointerEvents="none">
      {visible.map((capital) => (
        <Marker key={`${capital.kind}:${capital.iso2}:${capital.name}`} coordinates={createCoordinates(capital.longitude, capital.latitude)}>
          <circle
            className={capital.kind === "country" ? "capital-dot country" : "capital-dot"}
            r={(capital.kind === "country" ? 3.4 : 2.6) / k}
            style={{ strokeWidth: 1.15 / k }}
          />
          <text className="capital-name" dx={6 / k} dy="0.32em" style={{ fontSize: 11 / k, strokeWidth: 3 / k }}>
            {capital.name}
          </text>
        </Marker>
      ))}
    </g>
  );
}
