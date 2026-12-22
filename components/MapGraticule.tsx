"use client";

import { useMapContext } from "@vnedyalk0v/react19-simple-maps";
import { geoGraticule } from "d3-geo";

const graticule = geoGraticule()
  .step([20, 20])
  .lines()
  .filter((line) => !line.coordinates.every((point) => Math.abs(point[1]) < 1e-6));

const grid = {
  type: "MultiLineString" as const,
  coordinates: graticule.map((line) => line.coordinates),
};

export default function MapGraticule() {
  const { path } = useMapContext();
  const d = path(grid);
  if (!d) return null;
  return <path d={d} className="graticule" />;
}
