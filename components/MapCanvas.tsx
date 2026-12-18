"use client";

import {
  ComposableMap,
  Geographies,
  Geography,
  Graticule,
  ZoomableGroup,
  createCoordinates,
  createGraticuleStep,
  createTranslateExtent,
  getGeographyCentroid,
  type Coordinates,
} from "@vnedyalk0v/react19-simple-maps";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { Topology } from "topojson-specification";
import { featuresForFit, fitMercator, fitWorld } from "@/lib/fitMap";

type MapCanvasProps = {
  world: Topology | null;
  states: FeatureCollection | null;
  selectedCountryId: string | null;
  selectedStateName: string | null;
  showPrompt: boolean;
  onCountry: (feature: Feature<Geometry>, point: Coordinates | null) => void;
  onState: (feature: Feature<Geometry>, point: Coordinates | null) => void;
};

type HoverLabel = {
  name: string;
  x: number;
  y: number;
};

type MapSize = {
  width: number;
  height: number;
};

function featureName(feature: Feature<Geometry>): string {
  const name = feature.properties && "name" in feature.properties ? feature.properties.name : "";
  return typeof name === "string" && name ? name : "Place";
}

export default function MapCanvas({
  world,
  states,
  selectedCountryId,
  selectedStateName,
  showPrompt,
  onCountry,
  onState,
}: MapCanvasProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const [hover, setHover] = useState<HoverLabel | null>(null);
  const [opened, setOpened] = useState(false);
  const [size, setSize] = useState<MapSize>({ width: 0, height: 0 });
  const blocked = showPrompt && !opened;

  useEffect(() => {
    if (!showPrompt) {
      setOpened(false);
      return;
    }
    setHover(null);
  }, [showPrompt]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const update = () => {
      const bounds = frame.getBoundingClientRect();
      const width = Math.max(1, Math.round(bounds.width));
      const height = Math.max(1, Math.round(bounds.height));
      setSize((current) => (current.width === width && current.height === height ? current : { width, height }));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const fitted = useMemo(() => {
    if (size.width < 2 || size.height < 2) return null;
    if (states) {
      return fitMercator(
        { type: "FeatureCollection", features: featuresForFit(states) },
        size.width,
        size.height,
      );
    }
    return fitWorld(size.width, size.height);
  }, [states, size]);
  const showingStates = Boolean(states && fitted);
  const geography = showingStates ? states : world;
  const viewKey = showingStates ? `states-${selectedCountryId ?? "country"}` : "world";

  function trackHover(name: string, event: MouseEvent) {
    const bounds = frameRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const x = Math.min(Math.max(event.clientX - bounds.left + 14, 12), bounds.width - 16);
    const y = Math.min(Math.max(event.clientY - bounds.top - 36, 8), bounds.height - 36);
    setHover({ name, x, y });
  }

  function rememberPointer(event: ReactPointerEvent<HTMLDivElement>) {
    pointerRef.current = { x: event.clientX, y: event.clientY, moved: false };
  }

  function trackPointer(event: ReactPointerEvent<HTMLDivElement>) {
    const start = pointerRef.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (dx * dx + dy * dy > 16) start.moved = true;
  }

  return (
    <div
      className="map-frame"
      ref={frameRef}
      onPointerDown={rememberPointer}
      onPointerMove={trackPointer}
    >
      {geography && fitted ? (
        <ComposableMap
          width={size.width}
          height={size.height}
          projection="geoMercator"
          projectionConfig={{ scale: fitted.scale, center: fitted.center }}
          aria-label={showingStates ? "State and province map" : "World map"}
        >
          <ZoomableGroup
            key={viewKey}
            center={fitted.center}
            zoom={1}
            minZoom={1}
            maxZoom={8}
            translateExtent={createTranslateExtent(
              createCoordinates(0, 0),
              createCoordinates(size.width, size.height),
            )}
          >
            <Graticule className="graticule" step={createGraticuleStep(20, 20)} />
            <Geographies geography={geography}>
              {({ geographies }) =>
                geographies.map((geo) => {
                  const name = featureName(geo);
                  const selected = showingStates
                    ? name === selectedStateName
                    : String(geo.id ?? "") === selectedCountryId;
                  const choose = (point: Coordinates | null | undefined, fromPointer = true) => {
                    if (fromPointer && pointerRef.current?.moved) return;
                    const next = point ?? getGeographyCentroid(geo);
                    if (showingStates) onState(geo, next);
                    else onCountry(geo, next);
                  };
                  return (
                    <Geography
                      key={geo.rsmKey}
                      geography={geo}
                      tabIndex={blocked ? -1 : 0}
                      role="button"
                      aria-label={name}
                      aria-pressed={selected}
                      className={selected ? "land selected" : "land"}
                      onClick={(_event, data) => choose(data?.centroid)}
                      onMouseEnter={(event) => trackHover(name, event)}
                      onMouseMove={(event) => trackHover(name, event)}
                      onMouseLeave={() => setHover(null)}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter" && event.key !== " ") return;
                        event.preventDefault();
                        choose(getGeographyCentroid(geo), false);
                      }}
                      style={{
                        default: { fill: selected ? "var(--selected)" : "var(--land)" },
                        hover: { fill: "var(--hover)" },
                        pressed: { fill: "var(--selected)" },
                      }}
                    />
                  );
                })
              }
            </Geographies>
          </ZoomableGroup>
        </ComposableMap>
      ) : (
        <p className="status map-status">Loading map…</p>
      )}
      {hover ? (
        <p className="hover-label" style={{ left: hover.x, top: hover.y }}>
          {hover.name}
        </p>
      ) : null}
      {blocked && geography ? (
        <div className="map-veil">
          <section className="map-intro" aria-labelledby="map-intro-title">
            <h1 id="map-intro-title">World map</h1>
            <p>
              Pick a country to see today&apos;s weather and a short list of news from that country.
            </p>
            <h2>How to use it</h2>
            <ul>
              <li>Drag the map to move it. Scroll, or pinch, to zoom.</li>
              <li>Point at a country to see its name, then click it.</li>
              <li>If states or provinces appear, click one to see its weather.</li>
              <li>The card shows the temperature, conditions, and today&apos;s high and low. The button beside Weather switches Celsius and Fahrenheit.</li>
              <li>Relevant news lists recent headlines. The i beside that heading says they can be several hours old.</li>
              <li>The X hides the card so you can click the map. The place name brings the card back.</li>
              <li>The globe returns to the world map. The i at the bottom says where the information comes from.</li>
            </ul>
            <button type="button" className="map-intro-button" onClick={() => setOpened(true)}>
              Explore the map
            </button>
          </section>
        </div>
      ) : null}
    </div>
  );
}
