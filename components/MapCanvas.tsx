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
  useZoomPanContext,
  type Coordinates,
} from "@vnedyalk0v/react19-simple-maps";
import { geoArea, geoBounds, geoCentroid } from "d3-geo";
import type { Polygon } from "geojson";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { feature } from "topojson-client";
import type { Topology } from "topojson-specification";
import CapitalMarkers from "@/components/CapitalMarkers";
import ContinentNames from "@/components/ContinentNames";
import CountryNames from "@/components/CountryNames";
import LakeShapes from "@/components/LakeShapes";
import NightShade from "@/components/NightShade";
import PlaceHighlight, { type PlaceHighlightTarget } from "@/components/PlaceHighlight";
import WaterLabels from "@/components/WaterLabels";
import { terrainBounds, useTerrainSource, type TerrainSource } from "@/components/useTerrain";
import { fitMercator, fitWorld, splitFeatures, splitNearby } from "@/lib/fitMap";

export type MapCamera = {
  center: Coordinates;
  zoom: number;
};

export type MapFocus =
  | { kind: "world"; token: number }
  | { kind: "continent"; name: string; token: number }
  | { kind: "country"; feature: Feature<Geometry>; token: number }
  | { kind: "state"; feature: Feature<Geometry>; token: number }
  | { kind: "point"; longitude: number; latitude: number; token: number }
  | { kind: "restore"; camera: MapCamera; token: number };

type MapCanvasProps = {
  world: Topology | null;
  states: FeatureCollection | null;
  countryStates: FeatureCollection | null;
  countryIsos: Record<string, string>;
  continents: Record<string, string>;
  selectedCountryId: string | null;
  selectedCountryIso: string | null;
  selectedStateName: string | null;
  highlight: PlaceHighlightTarget | null;
  hideNames: boolean;
  terrain: boolean;
  dayNight: boolean;
  blocked: boolean;
  camera: MapCamera | null;
  focus: MapFocus | null;
  onCamera: (camera: MapCamera) => void;
  onZoom: (zoom: number) => void;
  onContinent: (name: string) => void;
  onCountry: (feature: Feature<Geometry>, point: Coordinates | null) => void;
  onState: (feature: Feature<Geometry>, point: Coordinates | null) => void;
};

type MapSize = {
  width: number;
  height: number;
};

function featureName(feature: Feature<Geometry>): string {
  const name = feature.properties && "name" in feature.properties ? feature.properties.name : "";
  return typeof name === "string" && name ? name : "Place";
}

function featureIso(feature: Feature<Geometry>): string {
  const iso = feature.properties && "iso2" in feature.properties ? feature.properties.iso2 : "";
  return typeof iso === "string" ? iso : "";
}

function countryKey(id: string): string {
  return /^\d+$/.test(id) ? id.padStart(3, "0") : id;
}

function continentOf(continents: Record<string, string>, id: string): string {
  return continents[id] || continents[countryKey(id)] || "";
}

function detailLevel(zoom: number): number {
  if (zoom >= 6) return 4;
  if (zoom >= 4.6) return 3;
  if (zoom >= 1.65) return 1;
  return 0;
}

function TerrainImage({ source }: { source: TerrainSource }) {
  const { projection, width, height } = useMapContext();
  const { x, y, k } = useZoomPanContext();
  const [base, setBase] = useState<string | null>(null);
  const [sharp, setSharp] = useState<{ href: string; x: number; y: number; k: number } | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const urlsRef = useRef<string[]>([]);
  const sharpUrlRef = useRef<string | null>(null);
  const renderId = useRef(0);

  useEffect(() => {
    const worker = new Worker("/geo/terrain-worker.js");
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<{ type: string; blob: Blob; id?: number; x?: number; y?: number; k?: number }>) => {
      const href = URL.createObjectURL(event.data.blob);
      urlsRef.current.push(href);
      if (event.data.type === "base") {
        setBase(href);
        return;
      }
      if (event.data.type !== "sharp" || event.data.id !== renderId.current) {
        URL.revokeObjectURL(href);
        return;
      }
      if (sharpUrlRef.current) URL.revokeObjectURL(sharpUrlRef.current);
      sharpUrlRef.current = href;
      setSharp({ href, x: event.data.x ?? 0, y: event.data.y ?? 0, k: event.data.k ?? 1 });
    };
    worker.postMessage({ type: "init", width: source.width, height: source.height, pixels: source.pixels });
    return () => {
      worker.terminate();
      workerRef.current = null;
      urlsRef.current.forEach((href) => URL.revokeObjectURL(href));
      urlsRef.current = [];
      sharpUrlRef.current = null;
    };
  }, [source]);

  useEffect(() => {
    if (width < 2 || height < 2 || k <= 0) return;
    if (k < 2.4) {
      renderId.current += 1;
      setSharp((current) => (current ? null : current));
      return;
    }
    const timer = window.setTimeout(() => {
      const id = renderId.current + 1;
      renderId.current = id;
      workerRef.current?.postMessage({
        type: "render",
        id,
        width,
        height,
        x,
        y,
        k,
        pixelRatio: Math.min(2, window.devicePixelRatio || 1),
        scale: projection.scale(),
        translate: projection.translate(),
      });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [height, k, projection, width, x, y]);

  const northwest = projection([-180, terrainBounds.maxLatitude]);
  const southeast = projection([180, terrainBounds.minLatitude]);
  if (!northwest || !southeast) return null;
  const baseX = Math.min(northwest[0], southeast[0]);
  const baseY = Math.min(northwest[1], southeast[1]);

  return (
    <g pointerEvents="none">
      {base ? (
        <image
          href={base}
          x={baseX}
          y={baseY}
          width={Math.abs(southeast[0] - northwest[0])}
          height={Math.abs(southeast[1] - northwest[1])}
          preserveAspectRatio="none"
          clipPath="url(#land-shape)"
        />
      ) : null}
      {sharp ? (
        <image
          href={sharp.href}
          x={(0 - sharp.x) / sharp.k}
          y={(0 - sharp.y) / sharp.k}
          width={width / sharp.k}
          height={height / sharp.k}
          preserveAspectRatio="none"
          clipPath="url(#land-shape)"
        />
      ) : null}
    </g>
  );
}

function largestPolygon(target: Feature<Geometry>): Feature<Polygon> | null {
  const geometry = target.geometry;
  if (!geometry) return null;
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
  let best: Feature<Polygon> | null = null;
  let bestArea = -1;
  for (const coordinates of polygons) {
    const piece: Feature<Polygon> = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates } };
    const area = geoArea(piece);
    if (area > bestArea) {
      best = piece;
      bestArea = area;
    }
  }
  return best;
}

function crossesAntimeridian(target: Feature<Geometry>): boolean {
  try {
    const [[west], [east]] = geoBounds(target);
    return east < west;
  } catch {
    return false;
  }
}

function cameraForFeature(
  target: Feature<Geometry>,
  minZoom: number,
  worldScale: number,
  width: number,
  height: number,
  mode: "country" | "state",
): MapCamera | null {
  const focusFeature = mode === "country" ? largestPolygon(target) ?? target : target;
  const parts = mode === "state" ? splitFeatures([focusFeature]).main : [focusFeature];
  const features = parts.length > 0 ? parts : [focusFeature];
  const fit = crossesAntimeridian(focusFeature) ? null : fitMercator({ type: "FeatureCollection", features }, width, height);
  if (fit && worldScale > 0) {
    const fittedZoom = fit.scale / worldScale;
    const zoom = Math.min(12, Math.max(minZoom, fittedZoom));
    return { center: fit.center, zoom: mode === "country" ? Math.min(zoom, 4.4) : zoom };
  }
  const [longitude, latitude] = geoCentroid(focusFeature);
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null;
  return { center: createCoordinates(longitude, latitude), zoom: Math.min(12, minZoom) };
}

function cameraForContinent(
  features: Feature<Geometry>[],
  worldScale: number,
  width: number,
  height: number,
): MapCamera | null {
  if (features.length === 0) return null;
  const nearby = splitNearby(features);
  const main = nearby.main.length > 0 ? nearby.main : features;
  const fit = fitMercator({ type: "FeatureCollection", features: main }, width, height);
  if (fit && worldScale > 0) {
    const zoom = Math.min(12, Math.max(1.8, fit.scale / worldScale));
    return { center: fit.center, zoom };
  }
  const [longitude, latitude] = geoCentroid({ type: "FeatureCollection", features: main });
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null;
  return { center: createCoordinates(longitude, latitude), zoom: 1.8 };
}

export default function MapCanvas({
  world,
  states,
  countryStates,
  countryIsos,
  continents,
  selectedCountryId,
  selectedCountryIso,
  selectedStateName,
  highlight,
  hideNames,
  terrain,
  dayNight,
  blocked,
  camera,
  focus,
  onCamera,
  onZoom,
  onContinent,
  onCountry,
  onState,
}: MapCanvasProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const hoverRef = useRef<HTMLParagraphElement>(null);
  const pointerRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const zoomRef = useRef(1);
  const [size, setSize] = useState<MapSize>({ width: 0, height: 0 });
  const [level, setLevel] = useState(0);
  const [litContinent, setLitContinent] = useState<string | null>(null);
  const settleTimer = useRef(0);
  const terrainSource = useTerrainSource(terrain);
  const flownToken = useRef(0);

  useEffect(() => {
    if (blocked && hoverRef.current) hoverRef.current.hidden = true;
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
    return () => {
      observer.disconnect();
      window.clearTimeout(settleTimer.current);
    };
  }, []);

  const countries = useMemo(() => {
    const object = world?.objects.countries;
    if (!world || !object) return [];
    return (feature(world, object) as FeatureCollection).features;
  }, [world]);

  const fitted = useMemo(() => {
    if (size.width < 2 || size.height < 2) return null;
    return fitWorld(size.width, size.height);
  }, [size]);

  const countryFeature = countries.find((item) => String(item.id ?? "") === selectedCountryId) ?? null;
  const selectedState =
    countryStates?.features.find(
      (item) => featureName(item) === selectedStateName && (!featureIso(item) || featureIso(item) === selectedCountryIso),
    ) ?? null;
  const showCountryBorders = hideNames || level >= 1;
  const pickContinent = !hideNames && level < 1;
  const showStates = Boolean(states && level >= 3);
  const showCountryNames = level >= 1;
  const showContinentNames = level < 1;
  const showCapitals = Boolean(selectedCountryIso);
  const showRegionCapitals = Boolean(selectedCountryIso && (level >= 4 || selectedStateName));
  const waterLands = useMemo(() => {
    if (!selectedCountryIso && !hideNames) return null;
    if (level < 3 && !selectedStateName && !hideNames) return null;
    if (countryStates?.features?.length) return countryStates.features;
    if (selectedCountryIso && countryFeature) return [countryFeature];
    if (states?.features?.length) return states.features;
    return null;
  }, [countryFeature, countryStates, hideNames, level, selectedCountryIso, selectedStateName, states]);
  const labeledCountries = useMemo(() => {
    if (!showStates || !states) return countries;
    const withStates = new Set(
      states.features.flatMap((item) => {
        const iso = featureIso(item);
        return iso ? [iso] : [];
      }),
    );
    return countries.filter((item) => !withStates.has(countryIsos[String(item.id ?? "")] ?? ""));
  }, [countries, countryIsos, showStates, states]);

  useEffect(() => {
    if (!focus || !fitted || size.width < 2 || flownToken.current === focus.token) return;
    flownToken.current = focus.token;
    if (focus.kind === "world") {
      onCamera({ center: fitted.center, zoom: 1 });
      return;
    }
    if (focus.kind === "restore") {
      onCamera(focus.camera);
      return;
    }
    if (focus.kind === "point") {
      onCamera({
        center: createCoordinates(focus.longitude, focus.latitude),
        zoom: Math.min(12, Math.max(6, zoomRef.current)),
      });
      return;
    }
    if (focus.kind === "continent") {
      const features = countries.filter((item) => continentOf(continents, String(item.id ?? "")) === focus.name);
      const next = cameraForContinent(features, fitted.scale, size.width, size.height);
      if (next) onCamera(next);
      return;
    }
    const next = cameraForFeature(
      focus.feature,
      focus.kind === "state" ? 4.6 : 3.2,
      fitted.scale,
      size.width,
      size.height,
      focus.kind,
    );
    if (next) onCamera(next);
  }, [continents, countries, fitted, focus, onCamera, size.height, size.width]);

  function rememberZoom(zoom: number, settle = false) {
    zoomRef.current = zoom;
    onZoom(zoom);
    const next = detailLevel(zoom);
    setLevel((current) => {
      if (next < current || settle) return current === next ? current : next;
      return current;
    });
    window.clearTimeout(settleTimer.current);
    if (!settle) {
      settleTimer.current = window.setTimeout(() => {
        setLevel((current) => (current === next ? current : next));
      }, 140);
    }
  }

  function trackHover(name: string, event: MouseEvent) {
    const bounds = frameRef.current?.getBoundingClientRect();
    const label = hoverRef.current;
    if (!bounds || !label || blocked || hideNames) return;
    const x = Math.min(Math.max(event.clientX - bounds.left + 14, 12), bounds.width - 16);
    const y = Math.min(Math.max(event.clientY - bounds.top - 36, 8), bounds.height - 36);
    label.hidden = false;
    label.textContent = name;
    label.style.left = `${x}px`;
    label.style.top = `${y}px`;
  }

  function clearHover() {
    if (hoverRef.current) hoverRef.current.hidden = true;
    setLitContinent(null);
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

  const viewCenter = camera?.center ?? fitted?.center;
  const viewZoom = camera?.zoom ?? 1;

  useEffect(() => {
    rememberZoom(viewZoom, true);
  }, [camera, focus?.token, viewZoom]);

  return (
    <div
      className="map-frame"
      ref={frameRef}
      onPointerDown={rememberPointer}
      onPointerMove={trackPointer}
      onMouseLeave={clearHover}
    >
      {world && fitted && viewCenter ? (
        <ComposableMap
          width={size.width}
          height={size.height}
          projection="geoMercator"
          projectionConfig={{ scale: fitted.scale, center: fitted.center }}
          aria-label="World map"
        >
          <ZoomableGroup
            key={focus?.token ?? 0}
            center={viewCenter}
            zoom={viewZoom}
            minZoom={1}
            maxZoom={12}
            translateExtent={createTranslateExtent(createCoordinates(0, 0), createCoordinates(size.width, size.height))}
            onMove={(position) => {
              if (Number.isFinite(position.zoom)) rememberZoom(position.zoom);
            }}
            onMoveEnd={(position) => {
              rememberZoom(position.zoom, true);
            }}
          >
            <Graticule className="graticule" step={createGraticuleStep(20, 20)} />
            <Geographies geography={world}>
              {({ geographies, path }) => (
                <>
                  <defs>
                    <clipPath id="land-shape">
                      {geographies.map((geo) => (
                        <path key={geo.rsmKey} d={path(geo) ?? ""} />
                      ))}
                    </clipPath>
                  </defs>
                  {terrain && terrainSource ? <TerrainImage source={terrainSource} /> : null}
                  {geographies.map((geo) => {
                    const name = featureName(geo);
                    const continentName = continentOf(continents, String(geo.id ?? ""));
                    const selected = String(geo.id ?? "") === selectedCountryId && !selectedStateName;
                    const lit = pickContinent && Boolean(continentName) && litContinent === continentName;
                    const label = pickContinent ? continentName || name : name;
                    const fill = terrain
                      ? selected
                        ? "color-mix(in srgb, var(--selected) 42%, transparent)"
                        : lit
                          ? "color-mix(in srgb, var(--hover) 55%, transparent)"
                          : "transparent"
                      : selected
                        ? "var(--selected)"
                        : lit
                          ? "var(--hover)"
                          : "var(--land)";
                    const stroke = showCountryBorders || selected ? "var(--border)" : fill;
                    const choose = (point: Coordinates | null | undefined, fromPointer = true) => {
                      if (hideNames || (fromPointer && pointerRef.current?.moved)) return;
                      if (pickContinent) {
                        if (continentName) onContinent(continentName);
                        return;
                      }
                      onCountry(geo, point ?? getGeographyCentroid(geo));
                    };
                    return (
                      <Geography
                        key={geo.rsmKey}
                        geography={geo}
                        tabIndex={blocked || hideNames ? -1 : 0}
                        role="button"
                        aria-label={hideNames ? "Map area" : label}
                        aria-pressed={selected}
                        className={
                          selected ? "land selected" : showCountryBorders ? "land" : "land continent"
                        }
                        data-country={countryIsos[String(geo.id ?? "")] ?? ""}
                        onClick={(_event, data) => choose(data?.centroid)}
                        onMouseEnter={(event) => {
                          if (pickContinent) setLitContinent(continentName || null);
                          trackHover(label, event);
                        }}
                        onMouseMove={(event) => trackHover(label, event)}
                        onMouseLeave={() => {
                          if (hoverRef.current) hoverRef.current.hidden = true;
                        }}
                        onKeyDown={(event) => {
                          if (event.key !== "Enter" && event.key !== " ") return;
                          event.preventDefault();
                          choose(getGeographyCentroid(geo), false);
                        }}
                        style={{
                          default: { fill, stroke, strokeWidth: showCountryBorders || selected ? 1.05 : 0.4 },
                          hover: {
                            fill: terrain ? "color-mix(in srgb, var(--hover) 55%, transparent)" : "var(--hover)",
                            stroke: pickContinent ? fill : "var(--border)",
                            strokeWidth: pickContinent ? 0.4 : 1.05,
                          },
                          pressed: {
                            fill: pickContinent ? (terrain ? "color-mix(in srgb, var(--hover) 55%, transparent)" : "var(--hover)") : "var(--selected)",
                            stroke: pickContinent ? fill : "var(--border)",
                            strokeWidth: pickContinent ? 0.4 : 1.05,
                          },
                        }}
                      />
                    );
                  })}
                </>
              )}
            </Geographies>
            {showStates && states ? (
              <Geographies geography={states}>
                {({ geographies }) =>
                  geographies.map((geo) => {
                    const name = featureName(geo);
                    const selected = name === selectedStateName && featureIso(geo) === selectedCountryIso;
                    const fill = terrain
                      ? selected
                        ? "color-mix(in srgb, var(--selected) 42%, transparent)"
                        : "transparent"
                      : selected
                        ? "var(--selected)"
                        : "var(--land)";
                    const choose = (point: Coordinates | null | undefined, fromPointer = true) => {
                      if (hideNames || (fromPointer && pointerRef.current?.moved)) return;
                      onState(geo, point ?? getGeographyCentroid(geo));
                    };
                    return (
                      <Geography
                        key={geo.rsmKey}
                        geography={geo}
                        tabIndex={blocked || hideNames ? -1 : 0}
                        role="button"
                        aria-label={hideNames ? "Map area" : name}
                        aria-pressed={selected}
                        className={selected ? "land selected" : "land"}
                        onClick={(_event, data) => choose(data?.centroid)}
                        onMouseEnter={(event) => trackHover(name, event)}
                        onMouseMove={(event) => trackHover(name, event)}
                        onMouseLeave={clearHover}
                        onKeyDown={(event) => {
                          if (event.key !== "Enter" && event.key !== " ") return;
                          event.preventDefault();
                          choose(getGeographyCentroid(geo), false);
                        }}
                        style={{
                          default: { fill, stroke: "var(--border)", strokeWidth: 0.8 },
                          hover: {
                            fill: terrain ? "color-mix(in srgb, var(--hover) 55%, transparent)" : "var(--hover)",
                            stroke: "var(--border)",
                            strokeWidth: 0.8,
                          },
                          pressed: { fill: "var(--selected)", stroke: "var(--border)", strokeWidth: 0.8 },
                        }}
                      />
                    );
                  })
                }
              </Geographies>
            ) : null}
            <LakeShapes lands={waterLands} />
            {dayNight ? <NightShade /> : null}
            <PlaceHighlight target={highlight} />
            {hideNames ? null : <WaterLabels scope="zoom" countryIso={selectedCountryIso} lands={waterLands} />}
            {showCapitals && !hideNames ? (
              <CapitalMarkers
                countryIso={selectedCountryIso}
                continentIsos={null}
                selectedState={selectedState}
                showRegionCapitals={showRegionCapitals}
              />
            ) : null}
            {showCountryNames && !hideNames ? <CountryNames features={labeledCountries} /> : null}
            {showStates && states && !hideNames ? <CountryNames features={states.features} compact /> : null}
            {showContinentNames && !hideNames ? <ContinentNames /> : null}
          </ZoomableGroup>
        </ComposableMap>
      ) : (
        <p className="status map-status">Loading map…</p>
      )}
      <p className="hover-label" ref={hoverRef} hidden />
    </div>
  );
}
