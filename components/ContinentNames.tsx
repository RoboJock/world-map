"use client";

import { Marker, createCoordinates, useMapContext } from "@vnedyalk0v/react19-simple-maps";
import { useSettledZoom } from "@/components/useSettledZoom";
import { copyScreenX, useWorldCopy } from "@/components/WorldCopies";
import { useEffect, useMemo, useState } from "react";

type ContinentLabel = {
  name: string;
  longitude: number;
  latitude: number;
};

export default function ContinentNames() {
  const { projection, width, height } = useMapContext();
  const { x, y, k } = useSettledZoom();
  const { copy, worldWidth } = useWorldCopy();
  const [labels, setLabels] = useState<ContinentLabel[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/geo/continent-labels.json", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("continents");
        return response.json();
      })
      .then((data: ContinentLabel[]) => setLabels(data))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setLabels([]);
      });
    return () => controller.abort();
  }, []);

  const placed = useMemo(() => {
    const margin = 28;
    const next: { label: ContinentLabel; dy: number; x: number; y: number }[] = [];
    for (const label of labels) {
      const point = projection([label.longitude, label.latitude]);
      if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) continue;
      let screenX = copyScreenX(point[0] * k + x, k, copy, worldWidth);
      let screenY = point[1] * k + y;
      let dy = 0;
      if (screenY > height - margin) {
        dy = (height - margin - screenY) / k;
        screenY = height - margin;
      } else if (screenY < margin) {
        dy = (margin - screenY) / k;
        screenY = margin;
      }
      const half = label.name.length * 6;
      if (screenX - half < 8) screenX = 8 + half;
      if (screenX + half > width - 8) screenX = width - 8 - half;
      const crowded = next.some((other) => {
        const dx = other.x - screenX;
        const dyScreen = other.y - screenY;
        const gap = Math.max(70, (other.label.name.length + label.name.length) * 4.2);
        return dx * dx + dyScreen * dyScreen < gap * gap;
      });
      if (!crowded) next.push({ label, dy, x: screenX, y: screenY });
    }
    return next;
  }, [copy, height, k, labels, projection, width, worldWidth, x, y]);

  return (
    <g className="continent-names" pointerEvents="none">
      {placed.map((item) => (
        <Marker key={item.label.name} coordinates={createCoordinates(item.label.longitude, item.label.latitude)}>
          <text className="continent-name" dy={item.dy} style={{ fontSize: 22 / k, strokeWidth: 4 / k }}>
            {item.label.name}
          </text>
        </Marker>
      ))}
    </g>
  );
}
