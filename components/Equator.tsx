"use client";

import { useMapContext, useZoomPanContext } from "@vnedyalk0v/react19-simple-maps";

const EQUATOR = {
  type: "LineString" as const,
  coordinates: Array.from({ length: 361 }, (_, index) => [-180 + index, 0]),
};

const HIDE_ZOOM = 4.6;

export default function Equator() {
  const { path } = useMapContext();
  const { k } = useZoomPanContext();
  const line = path(EQUATOR);
  if (!line || k >= HIDE_ZOOM) return null;

  return (
    <g className="equator" pointerEvents="none">
      <path d={line} className="equator-line-halo" />
      <path d={line} className="equator-line" />
    </g>
  );
}
