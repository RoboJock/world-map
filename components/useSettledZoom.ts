"use client";

import { useZoomPanContext } from "@vnedyalk0v/react19-simple-maps";
import { useEffect, useState } from "react";

export function useSettledZoom(delay = 80) {
  const live = useZoomPanContext();
  const [settled, setSettled] = useState(live);

  useEffect(() => {
    const timer = window.setTimeout(() => setSettled({ x: live.x, y: live.y, k: live.k }), delay);
    return () => window.clearTimeout(timer);
  }, [delay, live.k, live.x, live.y]);

  return { live, settled };
}
