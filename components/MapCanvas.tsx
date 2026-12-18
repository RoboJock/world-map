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
  useMapContext,
  type Coordinates,
} from "@vnedyalk0v/react19-simple-maps";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { feature } from "topojson-client";
import type { Topology } from "topojson-specification";
import CapitalMarkers from "@/components/CapitalMarkers";
import ContinentNames from "@/components/ContinentNames";
import DistantAreas from "@/components/DistantAreas";
import LakeShapes from "@/components/LakeShapes";
import WaterLabels from "@/components/WaterLabels";
import { terrainBounds, useTerrainImage } from "@/components/useTerrain";
import { fitMercator, fitWorld, splitFeatures } from "@/lib/fitMap";

type MapCanvasProps = {
  world: Topology | null;
  continents: Record<string, string>;
  continent: string | null;
  states: FeatureCollection | null;
  selectedCountryId: string | null;
  selectedCountryIso: string | null;
  isoById: Record<string, string>;
  selectedStateName: string | null;
  terrain: boolean;
  blocked: boolean;
  onContinent: (name: string) => void;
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

function TerrainImage({ href }: { href: string }) {
  const { projection } = useMapContext();
  const terrain = href;
  if (!terrain) return null;
  const northwest = projection([-180, terrainBounds.maxLatitude]);
  const southeast = projection([180, terrainBounds.minLatitude]);
  if (!northwest || !southeast) return null;
  const x = Math.min(northwest[0], southeast[0]);
  const y = Math.min(northwest[1], southeast[1]);
  return (
    <image
      href={terrain}
      x={x}
      y={y}
      width={Math.abs(southeast[0] - northwest[0])}
      height={Math.abs(southeast[1] - northwest[1])}
      preserveAspectRatio="none"
      clipPath="url(#land-shape)"
      pointerEvents="none"
    />
  );
}

export default function MapCanvas({
  world,
  continents,
  continent,
  states,
  selectedCountryId,
  selectedCountryIso,
  isoById,
  selectedStateName,
  terrain,
  blocked,
  onContinent,
  onCountry,
  onState,
}: MapCanvasProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const [hover, setHover] = useState<HoverLabel | null>(null);
  const [litContinent, setLitContinent] = useState<string | null>(null);
  const [size, setSize] = useState<MapSize>({ width: 0, height: 0 });
  const terrainImage = useTerrainImage(terrain);

  useEffect(() => {
    if (blocked) setHover(null);
  }, [blocked]);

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

  const countries = useMemo(() => {
    const object = world?.objects.countries;
    if (!world || !object) return [];
    return (feature(world, object) as FeatureCollection).features;
  }, [world]);

  const continentFeatures = useMemo(() => {
    if (!continent) return null;
    return countries.filter((item) => continents[String(item.id ?? "")] === continent);
  }, [continent, continents, countries]);

  const continentIsos = useMemo(() => {
    if (!continent) return null;
    const isos = new Set<string>();
    for (const [id, name] of Object.entries(continents)) {
      if (name === continent && isoById[id]) isos.add(isoById[id]);
    }
    return isos;
  }, [continent, continents, isoById]);

  const stateParts = useMemo(() => (states ? splitFeatures(states.features) : null), [states]);
  const fitted = useMemo(() => {
    if (size.width < 2 || size.height < 2) return null;
    if (stateParts) {
      return fitMercator({ type: "FeatureCollection", features: stateParts.main }, size.width, size.height);
    }
    if (continentFeatures && continentFeatures.length > 0) {
      return fitMercator({ type: "FeatureCollection", features: continentFeatures }, size.width, size.height);
    }
    return fitWorld(size.width, size.height);
  }, [continentFeatures, size, stateParts]);

  const showingStates = Boolean(states && fitted);
  const showingCountries = Boolean(continent && !showingStates);
  const geography = showingStates ? states : showingCountries ? { type: "FeatureCollection" as const, features: continentFeatures ?? [] } : world;
  const viewKey = showingStates ? `states-${selectedCountryId ?? "country"}` : showingCountries ? `continent-${continent}` : "world";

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
    <div className="map-frame" ref={frameRef} onPointerDown={rememberPointer} onPointerMove={trackPointer}>
      {geography && fitted ? (
        <ComposableMap
          width={size.width}
          height={size.height}
          projection="geoMercator"
          projectionConfig={{ scale: fitted.scale, center: fitted.center }}
          aria-label={showingStates ? "State and province map" : showingCountries ? "Country map" : "Continent map"}
        >
          <ZoomableGroup
            key={viewKey}
            center={fitted.center}
            zoom={1}
            minZoom={1}
            maxZoom={8}
            translateExtent={createTranslateExtent(createCoordinates(0, 0), createCoordinates(size.width, size.height))}
          >
            <Graticule className="graticule" step={createGraticuleStep(20, 20)} />
            <Geographies geography={geography}>
              {({ geographies, path }) => (
                <>
                  <defs>
                    <clipPath id="land-shape">
                      {geographies.map((geo) => (
                        <path key={geo.rsmKey} d={path(geo) ?? ""} />
                      ))}
                    </clipPath>
                  </defs>
                  {terrain && terrainImage ? <TerrainImage href={terrainImage} /> : null}
                  {geographies.map((geo) => {
                    const name = featureName(geo);
                    const continentName = continents[String(geo.id ?? "")] || "";
                    const merged = !showingStates && !showingCountries;
                    const selected = showingStates ? name === selectedStateName : String(geo.id ?? "") === selectedCountryId;
                    const lit = merged && litContinent === continentName;
                    const label = merged ? continentName || name : name;
                    const fill = terrain
                      ? selected || lit
                        ? "color-mix(in srgb, var(--selected) 42%, transparent)"
                        : "transparent"
                      : selected
                        ? "var(--selected)"
                        : lit
                          ? "var(--hover)"
                          : "var(--land)";
                    const choose = (point: Coordinates | null | undefined, fromPointer = true) => {
                      if (fromPointer && pointerRef.current?.moved) return;
                      const next = point ?? getGeographyCentroid(geo);
                      if (showingStates) onState(geo, next);
                      else if (showingCountries) onCountry(geo, next);
                      else if (continentName) onContinent(continentName);
                    };
                    return (
                      <Geography
                        key={geo.rsmKey}
                        geography={geo}
                        tabIndex={blocked ? -1 : 0}
                        role="button"
                        aria-label={label}
                        aria-pressed={selected}
                        className={selected ? "land selected" : merged ? "land merged" : "land"}
                        onClick={(_event, data) => choose(data?.centroid)}
                        onMouseEnter={(event) => {
                          if (merged) setLitContinent(continentName || null);
                          trackHover(label, event);
                        }}
                        onMouseMove={(event) => trackHover(label, event)}
                        onMouseLeave={() => {
                          setLitContinent(null);
                          setHover(null);
                        }}
                        onKeyDown={(event) => {
                          if (event.key !== "Enter" && event.key !== " ") return;
                          event.preventDefault();
                          choose(getGeographyCentroid(geo), false);
                        }}
                        style={{
                          default: {
                            fill,
                            stroke: "var(--border)",
                            strokeWidth: merged ? 0.9 : 1.15,
                          },
                          hover: {
                            fill: terrain ? "color-mix(in srgb, var(--hover) 55%, transparent)" : "var(--hover)",
                            stroke: "var(--border)",
                            strokeWidth: merged ? 0.9 : 1.15,
                          },
                          pressed: {
                            fill: "var(--selected)",
                            stroke: "var(--border)",
                            strokeWidth: merged ? 0.9 : 1.15,
                          },
                        }}
                      />
                    );
                  })}
                </>
              )}
            </Geographies>
            <LakeShapes />
            <WaterLabels
              scope={!showingStates && !showingCountries ? "oceans" : "lakes"}
              countryIso={showingStates ? selectedCountryIso : null}
              continentIsos={showingCountries ? continentIsos : null}
            />
            {showingCountries ? <CapitalMarkers countryIso={null} continentIsos={continentIsos} /> : null}
            {showingStates ? <CapitalMarkers countryIso={selectedCountryIso} continentIsos={null} /> : null}
            {mergedView(showingStates, showingCountries) ? <ContinentNames /> : null}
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
      {showingStates && stateParts && stateParts.distant.length > 0 ? (
        <DistantAreas features={stateParts.distant} selectedName={selectedStateName} onSelect={onState} />
      ) : null}
    </div>
  );
}

function mergedView(showingStates: boolean, showingCountries: boolean): boolean {
  return !showingStates && !showingCountries;
}
