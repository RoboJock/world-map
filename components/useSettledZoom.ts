"use client";

import { useZoomPanContext } from "@vnedyalk0v/react19-simple-maps";
import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from "react";

type ZoomPan = {
  x: number;
  y: number;
  k: number;
};

const SettledZoomContext = createContext<ZoomPan>({ x: 0, y: 0, k: 1 });

export function SettledZoom({ children, delay = 80 }: { children: ReactNode; delay?: number }) {
  const live = useZoomPanContext();
  const [settled, setSettled] = useState<ZoomPan>({ x: live.x, y: live.y, k: live.k });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSettled((current) =>
        current.x === live.x && current.y === live.y && current.k === live.k
          ? current
          : { x: live.x, y: live.y, k: live.k },
      );
    }, delay);
    return () => window.clearTimeout(timer);
  }, [delay, live.k, live.x, live.y]);

  return createElement(SettledZoomContext.Provider, { value: settled }, children);
}

export function useSettledZoom() {
  return useContext(SettledZoomContext);
}
