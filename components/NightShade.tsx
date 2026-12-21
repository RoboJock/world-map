"use client";

import { useMapContext } from "@vnedyalk0v/react19-simple-maps";
import { useEffect, useState } from "react";
import { nightShape } from "@/lib/dayNight";

export default function NightShade() {
  const { path } = useMapContext();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const shape = nightShape(new Date(now));
  const shade = path(shape.shade);
  const line = path(shape.line);
  if (!shade) return null;

  return (
    <g className="night-shade" pointerEvents="none">
      <path d={shade} className="night-fill" />
      {line ? <path d={line} className="night-line" /> : null}
    </g>
  );
}
