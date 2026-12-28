"use client";

import {
  ComposableMap,
  Geographies,
  Geography,
  ZoomableGroup,
  createCoordinates,
  createTranslateExtent,
  getGeographyCentroid,
  useMapContext,
  useZoomPanContext,
  type Coordinates,
} from "@vnedyalk0v/react19-simple-maps";
import { geoArea, geoBounds, geoCentroid } from "d3-geo";
import type { Polygon } from "geojson";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { memo, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { feature } from "topojson-client";
import type { Topology } from "topojson-specification";
import CapitalMarkers from "@/components/CapitalMarkers";
import CountryNames from "@/components/CountryNames";
import LakeShapes from "@/components/LakeShapes";
import NightShade from "@/components/NightShade";
import Equator from "@/components/Equator";
import MapGraticule from "@/components/MapGraticule";
import PlaceHighlight, { type PlaceHighlightTarget } from "@/components/PlaceHighlight";
import WaterLabels from "@/components/WaterLabels";
import { SettledZoom, useSettledZoom } from "@/components/useSettledZoom";
import WorldCopies, { useWorldCopy, wrapLongitude } from "@/components/WorldCopies";
import { terrainBounds, useTerrainSource, type TerrainSource } from "@/components/useTerrain";
import { fitFeatures, fitWorld, mercatorPanBounds, splitFeatures, splitNearby } from "@/lib/fitMap";

const loadStreetMap = () => import("@/components/StreetMap");
const StreetMap = dynamic(loadStreetMap, { ssr: false });

const svgMaxZoom = 24;

// Zoom above svgMaxZoom belongs to the street map. MapLibre counts zoom in
// 512-pixel tiles, so the two scales meet where the projected worlds match.
function streetBaseZoom(worldScale: number): number {
  return Math.log2((2 * Math.PI * worldScale * svgMaxZoom) / 512);
}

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
  landCover: boolean;
  dayNight: boolean;
  blocked: boolean;
  camera: MapCamera | null;
  focus: MapFocus | null;
  onCamera: (camera: MapCamera) => void;
  onZoom: (zoom: number) => void;
  onContinent: (name: string) => void;
  onVisibleCountries: (isos: string[]) => void;
  onCountry: (feature: Feature<Geometry>, point: Coordinates | null) => void;
  onState: (feature: Feature<Geometry>, point: Coordinates | null) => void;
  streetMarker: { longitude: number; latitude: number } | null;
  onStreetPick: (longitude: number, latitude: number) => void;
  darkMode: boolean;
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

function currentMapScale(): number {
  const transform = document.querySelector(".rsm-zoomable-group")?.getAttribute("transform") ?? "";
  const match = transform.match(/scale\(\s*([-\d.]+)\s*\)/);
  const scale = match ? Number(match[1]) : 1;
  return Number.isFinite(scale) && scale > 0 ? scale : 1;
}

function VisibleCountries({
  enabled,
  paused,
  onVisibleCountries,
}: {
  enabled: boolean;
  paused: boolean;
  onVisibleCountries: (isos: string[]) => void;
}) {
  const lastKey = useRef("");

  useEffect(() => {
    if (!enabled) {
      if (lastKey.current !== "") {
        lastKey.current = "";
        onVisibleCountries([]);
      }
      return;
    }
    if (paused) return;

    const measure = () => {
      if (currentMapScale() < 4.6) {
        if (lastKey.current !== "") {
          lastKey.current = "";
          onVisibleCountries([]);
        }
        return;
      }
      const frame = document.querySelector(".map-frame")?.getBoundingClientRect();
      if (!frame || frame.width < 2 || frame.height < 2) return;
      const padX = frame.width * 0.08;
      const padY = frame.height * 0.08;
      const isos = [
        ...new Set(
          [...document.querySelectorAll("path[data-country]")].flatMap((path) => {
            const iso = path.getAttribute("data-country");
            if (!iso) return [];
            const box = path.getBoundingClientRect();
            if (box.width < 1 && box.height < 1) return [];
            const visible =
              box.right >= frame.left - padX &&
              box.left <= frame.right + padX &&
              box.bottom >= frame.top - padY &&
              box.top <= frame.bottom + padY;
            return visible ? [iso] : [];
          }),
        ),
      ].sort();
      const key = isos.join(",");
      if (key === lastKey.current) return;
      lastKey.current = key;
      onVisibleCountries(isos);
    };

    measure();
    const id = window.setInterval(measure, 400);
    return () => window.clearInterval(id);
  }, [enabled, onVisibleCountries, paused]);

  return null;
}

function detailLevel(zoom: number): number {
  if (zoom >= 6) return 4;
  if (zoom >= 4.6) return 3;
  if (zoom >= 1.65) return 1;
  return 0;
}

function landCoverFrame(projection: (point: [number, number]) => [number, number] | null | undefined) {
  const northwest = projection([-180, terrainBounds.maxLatitude]);
  const southeast = projection([180, terrainBounds.minLatitude]);
  if (!northwest || !southeast) return null;
  return {
    x: Math.min(northwest[0], southeast[0]),
    y: Math.min(northwest[1], southeast[1]),
    width: Math.abs(southeast[0] - northwest[0]),
    height: Math.abs(southeast[1] - northwest[1]),
  };
}

function useLandCoverImage(enabled: boolean): HTMLImageElement | null {
  const [image, setImage] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!enabled) {
      setImage(null);
      return;
    }
    let cancelled = false;
    const next = new Image();
    next.onload = () => {
      if (!cancelled) setImage(next);
    };
    next.src = "/geo/landcover.png";
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return enabled ? image : null;
}

function LandCoverCanvas({ image, paths }: { image: HTMLImageElement; paths: { key: string; d: string }[] }) {
  const { projection, width, height } = useMapContext();
  const live = useZoomPanContext();
  const settled = useSettledZoom();
  const { copy, worldWidth } = useWorldCopy();
  const frame = landCoverFrame(projection);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [host, setHost] = useState<Element | null>(null);

  useEffect(() => {
    setHost(document.querySelector(".map-frame"));
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !frame || width < 2 || height < 2 || paths.length === 0) return;
    const pixelRatio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(width * pixelRatio));
    canvas.height = Math.max(1, Math.round(height * pixelRatio));
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.save();
    context.translate(settled.x + copy * worldWidth * settled.k, settled.y);
    context.scale(settled.k, settled.k);
    context.fillStyle = "#fff";
    for (const path of paths) context.fill(new Path2D(path.d));
    context.restore();
    context.globalCompositeOperation = "source-in";
    context.imageSmoothingEnabled = false;
    context.drawImage(
      image,
      (frame.x + copy * worldWidth) * settled.k + settled.x,
      frame.y * settled.k + settled.y,
      frame.width * settled.k,
      frame.height * settled.k,
    );
    context.globalCompositeOperation = "source-over";
  }, [copy, frame, height, host, image, paths, settled.k, settled.x, settled.y, width, worldWidth]);

  if (!frame || !host) return null;
  const scale = settled.k > 0 ? live.k / settled.k : 1;
  return createPortal(
    <canvas
      ref={canvasRef}
      className="land-cover-image"
      style={{
        transform: `translate(${live.x - settled.x * scale}px, ${live.y - settled.y * scale}px) scale(${scale})`,
        transformOrigin: "0 0",
      }}
    />,
    host,
  );
}

function TerrainImage({ source, clipId, sharp: showSharp = true }: { source: TerrainSource; clipId: string; sharp?: boolean }) {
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
    if (!showSharp || width < 2 || height < 2 || k <= 0) return;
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
  }, [height, k, projection, showSharp, width, x, y]);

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
          clipPath={`url(#${clipId})`}
        />
      ) : null}
      {showSharp && sharp ? (
        <image
          href={sharp.href}
          x={(0 - sharp.x) / sharp.k}
          y={(0 - sharp.y) / sharp.k}
          width={width / sharp.k}
          height={height / sharp.k}
          preserveAspectRatio="none"
          clipPath={`url(#${clipId})`}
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
  const fit = fitFeatures(features, width, height);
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
  const fit = fitFeatures(main, width, height);
  if (fit && worldScale > 0) {
    const zoom = Math.min(12, Math.max(1.8, fit.scale / worldScale));
    return { center: fit.center, zoom };
  }
  const fallback = main.filter((feature) => !crossesAntimeridian(feature));
  const [longitude, latitude] = geoCentroid({ type: "FeatureCollection", features: fallback.length > 0 ? fallback : main });
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null;
  return { center: createCoordinates(longitude, latitude), zoom: 1.8 };
}

type MapSceneProps = {
  copyWorld: Topology;
  states: FeatureCollection | null;
  countries: Feature<Geometry>[];
  countryIsos: Record<string, string>;
  continents: Record<string, string>;
  selectedCountryId: string | null;
  selectedCountryIso: string | null;
  selectedStateName: string | null;
  selectedState: Feature<Geometry> | null;
  highlight: PlaceHighlightTarget | null;
  hideNames: boolean;
  hidePlaceNames: boolean;
  hideStateNames: boolean;
  terrain: boolean;
  terrainSource: TerrainSource | null;
  landCover: boolean;
  dayNight: boolean;
  blocked: boolean;
  level: number;
  litContinent: string | null;
  waterLands: Feature<Geometry>[] | null;
  frameRef: RefObject<HTMLDivElement | null>;
  hoverRef: RefObject<HTMLParagraphElement | null>;
  pointerRef: RefObject<{ x: number; y: number; moved: boolean } | null>;
  onLitContinent: (name: string | null) => void;
  onCountry: (feature: Feature<Geometry>, centroid: Coordinates | null) => void;
  onState: (feature: Feature<Geometry>, centroid: Coordinates | null) => void;
  onContinent: (name: string) => void;
};

const MapScene = memo(function MapScene({
  copyWorld,
  states,
  countries,
  countryIsos,
  continents,
  selectedCountryId,
  selectedCountryIso,
  selectedStateName,
  selectedState,
  highlight,
  hideNames,
  hidePlaceNames,
  hideStateNames,
  terrain,
  terrainSource,
  landCover,
  dayNight,
  blocked,
  level,
  litContinent,
  waterLands,
  frameRef,
  hoverRef,
  pointerRef,
  onLitContinent,
  onCountry,
  onState,
  onContinent,
}: MapSceneProps) {
  const { path } = useMapContext();
  const showCountryBorders = hideNames || level >= 1;
  const pickContinent = !hideNames && level < 1;
  const showStates = Boolean(states && level >= 3);
  const showCapitals = Boolean(selectedCountryIso);
  const showRegionCapitals = Boolean(selectedCountryIso && (level >= 4 || selectedStateName));
  const countryPaths = useMemo(
    () =>
      countries.flatMap((geo, index) => {
        const d = path(geo);
        return d ? [{ key: String(geo.id ?? index), d }] : [];
      }),
    [countries, path],
  );
  const landCoverImage = useLandCoverImage(landCover);
  const landCoverReady = Boolean(landCover && landCoverImage);
  const stateCoveredIsos = useMemo(() => {
    const covered = new Set<string>();
    for (const feature of states?.features ?? []) {
      const iso = featureIso(feature);
      if (iso) covered.add(iso);
    }
    return covered;
  }, [states]);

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
  }

  return (
    <WorldCopies>
      {(copy) => (
        <SettledZoom>
          <>
            <MapGraticule />
            <Geographies geography={copyWorld}>
              {({ geographies }) => (
                <>
                  <defs>
                    <clipPath id={`land-shape-${copy}`}>
                      {countryPaths.map((item) => (
                        <path key={item.key} d={item.d} />
                      ))}
                    </clipPath>
                  </defs>
                  {terrain && terrainSource ? (
                    <TerrainImage source={terrainSource} clipId={`land-shape-${copy}`} sharp={copy === 0} />
                  ) : null}
                  {landCoverImage ? <LandCoverCanvas image={landCoverImage} paths={countryPaths} /> : null}
                  {geographies.map((geo) => {
                    const name = featureName(geo);
                    const continentName = continentOf(continents, String(geo.id ?? ""));
                    const selected = String(geo.id ?? "") === selectedCountryId && !selectedStateName;
                    const lit = pickContinent && Boolean(continentName) && litContinent === continentName;
                    const label = pickContinent ? continentName || name : name;
                    const iso = countryIsos[String(geo.id ?? "")] ?? "";
                    const underStates = showStates && Boolean(iso) && stateCoveredIsos.has(iso);
                    const fill = underStates
                      ? "transparent"
                      : terrain || landCoverReady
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
                        tabIndex={blocked || hideNames || copy !== 0 ? -1 : 0}
                        role="button"
                        aria-label={hideNames ? "Map area" : label}
                        aria-pressed={selected}
                        className={[
                          "land",
                          selected ? "selected" : showCountryBorders ? "" : "continent",
                          underStates ? "under-states" : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        data-country={countryIsos[String(geo.id ?? "")] ?? ""}
                        onClick={(_event, data) => choose(data?.centroid)}
                        onMouseEnter={(event) => {
                          if (pickContinent) onLitContinent(continentName || null);
                          trackHover(label, event);
                        }}
                        onMouseMove={(event) => trackHover(label, event)}
                        onMouseLeave={() => {
                          if (pickContinent) onLitContinent(null);
                          if (hoverRef.current) hoverRef.current.hidden = true;
                        }}
                        onKeyDown={(event) => {
                          if (event.key !== "Enter" && event.key !== " ") return;
                          event.preventDefault();
                          choose(getGeographyCentroid(geo), false);
                        }}
                        style={{
                          default: {
                            fill,
                            stroke,
                            strokeWidth: showCountryBorders || selected ? 1.05 : 0.4,
                            outline: "none",
                          },
                          hover: {
                            fill: underStates ? "transparent" : terrain || landCoverReady ? "color-mix(in srgb, var(--hover) 55%, transparent)" : "var(--hover)",
                            stroke: pickContinent ? fill : "var(--border)",
                            strokeWidth: pickContinent ? 0.4 : 1.05,
                            outline: "none",
                          },
                          pressed: {
                            fill: underStates
                              ? "transparent"
                              : pickContinent
                                ? terrain || landCoverReady
                                  ? "color-mix(in srgb, var(--hover) 55%, transparent)"
                                  : "var(--hover)"
                                : "var(--selected)",
                            stroke: pickContinent ? fill : "var(--border)",
                            strokeWidth: pickContinent ? 0.4 : 1.05,
                            outline: "none",
                          },
                          focused: {
                            fill,
                            stroke,
                            strokeWidth: showCountryBorders || selected ? 1.05 : 0.4,
                            outline: "none",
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
                {({ geographies, path }) =>
                  geographies.map((geo) => {
                    const name = featureName(geo);
                    const selected = name === selectedStateName && featureIso(geo) === selectedCountryIso;
                    const fill = terrain || landCoverReady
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
                    if (!geo.svgPath) return null;
                    return (
                      <path
                        key={geo.rsmKey}
                        d={geo.svgPath}
                        tabIndex={blocked || hideNames || copy !== 0 ? -1 : 0}
                        role="button"
                        aria-label={hideNames ? "Map area" : name}
                        aria-pressed={selected}
                        className={selected ? "land selected state" : "land state"}
                        fill={fill}
                        onClick={() => choose(getGeographyCentroid(geo))}
                        onMouseEnter={(event) => trackHover(name, event)}
                        onMouseMove={(event) => trackHover(name, event)}
                        onMouseLeave={clearHover}
                        onKeyDown={(event) => {
                          if (event.key !== "Enter" && event.key !== " ") return;
                          event.preventDefault();
                          choose(getGeographyCentroid(geo), false);
                        }}
                      />
                    );
                  })
                }
              </Geographies>
            ) : null}
            {showStates
              ? countryPaths.map((item) => (
                  <path key={`outline-${item.key}`} d={item.d} aria-hidden="true" className="land country-outline" />
                ))
              : null}
            <LakeShapes lands={waterLands} />
            {dayNight ? <NightShade /> : null}
            <PlaceHighlight target={highlight} />
            <Equator />
            {hideNames ? null : (
              <WaterLabels scope="zoom" countryIso={selectedCountryIso} lands={waterLands} countries={countries} />
            )}
            {showCapitals && !hideNames ? (
              <CapitalMarkers
                countryIso={selectedCountryIso}
                continentIsos={null}
                selectedState={selectedState}
                showRegionCapitals={showRegionCapitals}
              />
            ) : null}
            {hideNames || hidePlaceNames ? null : <CountryNames features={countries} worldView={level < 1} />}
            {showStates && states && !hideNames && !hidePlaceNames && !hideStateNames ? <CountryNames features={states.features} compact /> : null}
          </>
        </SettledZoom>
      )}
    </WorldCopies>
  );
});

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
  landCover,
  dayNight,
  blocked,
  camera,
  focus,
  onCamera,
  onZoom,
  onContinent,
  onVisibleCountries,
  onCountry,
  onState,
  streetMarker,
  onStreetPick,
  darkMode,
}: MapCanvasProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const hoverRef = useRef<HTMLParagraphElement>(null);
  const pointerRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const zoomRef = useRef(1);
  const [size, setSize] = useState<MapSize>({ width: 0, height: 0 });
  const [level, setLevel] = useState(0);
  const [litContinent, setLitContinent] = useState<string | null>(null);
  const settleTimer = useRef(0);
  const [moving, setMoving] = useState(false);
  const terrainSource = useTerrainSource(terrain);
  const flownToken = useRef(0);
  const onCountryRef = useRef(onCountry);
  const onStateRef = useRef(onState);
  const onContinentRef = useRef(onContinent);
  onCountryRef.current = onCountry;
  onStateRef.current = onState;
  onContinentRef.current = onContinent;
  const stableOnCountry = useMemo(
    () => (feature: Feature<Geometry>, centroid: Coordinates | null) => onCountryRef.current(feature, centroid),
    [],
  );
  const stableOnState = useMemo(
    () => (feature: Feature<Geometry>, centroid: Coordinates | null) => onStateRef.current(feature, centroid),
    [],
  );
  const stableOnContinent = useMemo(() => (name: string) => onContinentRef.current(name), []);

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
  const panBounds = useMemo(() => {
    if (!fitted || size.width < 2 || size.height < 2) return null;
    return mercatorPanBounds(fitted, size.width, size.height);
  }, [fitted, size.height, size.width]);

  const countryFeature = countries.find((item) => String(item.id ?? "") === selectedCountryId) ?? null;
  const selectedState =
    countryStates?.features.find(
      (item) => featureName(item) === selectedStateName && (!featureIso(item) || featureIso(item) === selectedCountryIso),
    ) ?? null;
  const showCountryBorders = hideNames || level >= 1;
  const pickContinent = !hideNames && level < 1;
  const showStates = Boolean(states && level >= 3);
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
        zoom: zoomRef.current > svgMaxZoom ? zoomRef.current : Math.min(12, Math.max(6, zoomRef.current)),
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
  const streetsAllowed = !hideNames;
  const streetMode = streetsAllowed && viewZoom > svgMaxZoom && Boolean(fitted);
  const [streetMounted, setStreetMounted] = useState(false);
  const svgZoom = Math.min(viewZoom, svgMaxZoom);
  const baseZoom = fitted ? streetBaseZoom(fitted.scale) : 0;
  const liveCenterRef = useRef<Coordinates | undefined>(viewCenter);
  liveCenterRef.current = viewCenter;
  const streetRef = useRef({ allowed: streetsAllowed, on: streetMode, onCamera });
  streetRef.current = { allowed: streetsAllowed, on: streetMode, onCamera };

  useEffect(() => {
    rememberZoom(viewZoom, true);
  }, [camera, focus?.token, viewZoom]);

  useEffect(() => {
    if (viewZoom > 16) void loadStreetMap();
  }, [viewZoom]);

  useEffect(() => {
    if (!streetsAllowed) {
      setStreetMounted(false);
      return;
    }
    if (streetMode || viewZoom > 18) setStreetMounted(true);
    else if (viewZoom < 14) setStreetMounted(false);
  }, [streetMode, streetsAllowed, viewZoom]);

  useEffect(() => {
    if (streetMode && hoverRef.current) hoverRef.current.hidden = true;
  }, [streetMode]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const enterStreets = (event: WheelEvent) => {
      const street = streetRef.current;
      const center = liveCenterRef.current;
      if (street.on || !street.allowed || !center || event.deltaY >= 0) return;
      if (zoomRef.current < svgMaxZoom - 0.1) return;
      event.preventDefault();
      event.stopPropagation();
      street.on = true;
      street.onCamera({ center, zoom: svgMaxZoom + 0.02 });
    };
    frame.addEventListener("wheel", enterStreets, { capture: true, passive: false });
    return () => frame.removeEventListener("wheel", enterStreets, { capture: true });
  }, []);

  return (
    <div
      className="map-frame"
      ref={frameRef}
      onPointerDown={rememberPointer}
      onPointerMove={trackPointer}
      onMouseLeave={clearHover}
    >
      {world && fitted && panBounds && viewCenter ? (
        <ComposableMap
          width={size.width}
          height={size.height}
          projection="geoMercator"
          projectionConfig={{ scale: fitted.scale, center: fitted.center }}
          aria-label="Terraview"
        >
          <ZoomableGroup
            center={viewCenter}
            zoom={svgZoom}
            minZoom={1}
            maxZoom={svgMaxZoom}
            translateExtent={createTranslateExtent(
              createCoordinates(-size.width * 40, panBounds.north),
              createCoordinates(size.width * 41, panBounds.south),
            )}
            onMoveStart={() => setMoving(true)}
            onMove={(position) => {
              if (streetRef.current.on) return;
              liveCenterRef.current = position.coordinates;
              if (Number.isFinite(position.zoom) && position.zoom !== zoomRef.current) rememberZoom(position.zoom);
            }}
            onMoveEnd={(position) => {
              setMoving(false);
              if (streetRef.current.on) return;
              rememberZoom(position.zoom, true);
              const longitude = wrapLongitude(position.coordinates[0]);
              const latitude = Math.max(-85, Math.min(85, position.coordinates[1]));
              if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return;
              onCamera({ center: createCoordinates(longitude, latitude), zoom: position.zoom });
            }}
          >
            <MapScene
              copyWorld={world}
              states={states}
              countries={countries}
              countryIsos={countryIsos}
              continents={continents}
              selectedCountryId={selectedCountryId}
              selectedCountryIso={selectedCountryIso}
              selectedStateName={selectedStateName}
              selectedState={selectedState}
              highlight={highlight}
              hideNames={hideNames}
              hidePlaceNames={streetMode}
              hideStateNames={viewZoom > 12}
              terrain={terrain}
              terrainSource={terrainSource}
              landCover={landCover}
              dayNight={dayNight}
              blocked={blocked}
              level={level}
              litContinent={litContinent}
              waterLands={waterLands}
              frameRef={frameRef}
              hoverRef={hoverRef}
              pointerRef={pointerRef}
              onLitContinent={setLitContinent}
              onCountry={stableOnCountry}
              onState={stableOnState}
              onContinent={stableOnContinent}
            />
            <VisibleCountries enabled={level >= 3 && !hideNames} paused={moving} onVisibleCountries={onVisibleCountries} />
          </ZoomableGroup>
        </ComposableMap>
      ) : (
        <p className="status map-status">Loading map…</p>
      )}
      {streetMounted && viewCenter && fitted ? (
        <StreetMap
          longitude={viewCenter[0]}
          latitude={viewCenter[1]}
          zoom={streetMode ? baseZoom + Math.log2(viewZoom / svgMaxZoom) : baseZoom}
          exitZoom={baseZoom}
          marker={streetMode ? streetMarker : null}
          visible={streetMode}
          dark={darkMode}
          onMove={(longitude, latitude, zoom) =>
            onCamera({
              center: createCoordinates(longitude, latitude),
              zoom: svgMaxZoom * 2 ** (zoom - baseZoom),
            })
          }
          onExit={(longitude, latitude, zoom) =>
            onCamera({
              center: createCoordinates(longitude, latitude),
              zoom: Math.min(svgMaxZoom, svgMaxZoom * 2 ** (zoom - baseZoom)),
            })
          }
          onPick={onStreetPick}
        />
      ) : null}
      <p className="hover-label" ref={hoverRef} hidden />
    </div>
  );
}
