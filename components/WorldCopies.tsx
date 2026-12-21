"use client";

import { useMapContext, useZoomPanContext } from "@vnedyalk0v/react19-simple-maps";
import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";

type WorldCopyValue = {
  copy: number;
  worldWidth: number;
};

const WorldCopyContext = createContext<WorldCopyValue>({ copy: 0, worldWidth: 0 });

export function useWorldCopy() {
  return useContext(WorldCopyContext);
}

export function copyScreenX(screenX: number, k: number, copy: number, worldWidth: number) {
  return screenX + copy * worldWidth * k;
}

export function worldWidthOf(projection: { (point: [number, number]): [number, number] | null | undefined }) {
  const west = projection([-180, 0]);
  const east = projection([180, 0]);
  if (!west || !east || !Number.isFinite(west[0]) || !Number.isFinite(east[0])) return 0;
  return Math.abs(east[0] - west[0]);
}

export function wrapLongitude(longitude: number) {
  return ((((longitude + 180) % 360) + 360) % 360) - 180;
}

function CopyLayer({
  copy,
  worldWidth,
  children,
}: {
  copy: number;
  worldWidth: number;
  children: ReactNode;
}) {
  const groupRef = useRef<SVGGElement>(null);
  const { x, k } = useZoomPanContext();
  const { projection, width } = useMapContext();
  const [show, setShow] = useState(copy === 0);

  useLayoutEffect(() => {
    const node = groupRef.current;
    if (!node) return;
    if (worldWidth <= 1) {
      node.style.display = "";
      setShow(true);
      return;
    }
    const west = projection([-180, 0])?.[0];
    if (west == null || !Number.isFinite(west)) {
      node.style.display = "";
      setShow(true);
      return;
    }
    const left = (west + copy * worldWidth) * k + x;
    const right = left + worldWidth * k;
    const visible = right >= -160 && left <= width + 160;
    node.style.display = visible ? "" : "none";
    setShow((current) => (current === visible ? current : visible));
  }, [copy, k, projection, width, worldWidth, x]);

  return (
    <g ref={groupRef} transform={copy === 0 ? undefined : `translate(${copy * worldWidth}, 0)`}>
      {show ? children : null}
    </g>
  );
}

export default function WorldCopies({ children }: { children: (copy: number) => ReactNode }) {
  const { projection } = useMapContext();
  const worldWidth = worldWidthOf(projection);
  const copies = worldWidth > 1 ? [-1, 0, 1] : [0];

  return (
    <>
      {copies.map((copy) => (
        <WorldCopyContext.Provider key={copy} value={{ copy, worldWidth }}>
          <CopyLayer copy={copy} worldWidth={worldWidth}>
            {children(copy)}
          </CopyLayer>
        </WorldCopyContext.Provider>
      ))}
    </>
  );
}
