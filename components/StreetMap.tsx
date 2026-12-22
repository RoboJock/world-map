"use client";

import { Map as MapLibreMap, Marker, setWorkerUrl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { streetStyle } from "@/lib/streetStyle";

// Bundling hides MapLibre's own file location, so it can't find its worker.
setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);

type StreetMapProps = {
  longitude: number;
  latitude: number;
  zoom: number;
  exitZoom: number;
  marker: { longitude: number; latitude: number } | null;
  visible: boolean;
  dark: boolean;
  onMove: (longitude: number, latitude: number, zoom: number) => void;
  onExit: (longitude: number, latitude: number, zoom: number) => void;
  onPick: (longitude: number, latitude: number) => void;
};

type StreetCamera = { longitude: number; latitude: number; zoom: number };

function sameCamera(camera: StreetCamera, longitude: number, latitude: number, zoom: number) {
  return (
    Math.abs(camera.longitude - longitude) < 1e-7 &&
    Math.abs(camera.latitude - latitude) < 1e-7 &&
    Math.abs(camera.zoom - zoom) < 1e-4
  );
}

export default function StreetMap({
  longitude,
  latitude,
  zoom,
  exitZoom,
  marker,
  visible,
  dark,
  onMove,
  onExit,
  onPick,
}: StreetMapProps) {
  const holderRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const exitedRef = useRef(false);
  const readyRef = useRef(false);
  const styleAppliedRef = useRef(false);
  const shownRef = useRef<StreetCamera>({ longitude, latitude, zoom });
  const handlers = useRef({ onMove, onExit, onPick, exitZoom, visible });
  handlers.current = { onMove, onExit, onPick, exitZoom, visible };
  const [failed, setFailed] = useState(false);
  const [painted, setPainted] = useState(false);

  useEffect(() => {
    const holder = holderRef.current;
    if (!holder) return;
    const map = new MapLibreMap({
      container: holder,
      style: { version: 8, sources: {}, layers: [] },
      center: [longitude, latitude],
      zoom,
      minZoom: Math.max(0, exitZoom - 1),
      maxZoom: 19,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    });
    map.touchZoomRotate.disableRotation();
    mapRef.current = map;
    const report = () => {
      if (!handlers.current.visible || exitedRef.current) return;
      const center = map.getCenter().wrap();
      const zoomNow = map.getZoom();
      if (sameCamera(shownRef.current, center.lng, center.lat, zoomNow)) return;
      shownRef.current = { longitude: center.lng, latitude: center.lat, zoom: zoomNow };
      handlers.current.onMove(center.lng, center.lat, zoomNow);
    };
    map.on("zoom", () => {
      if (!handlers.current.visible || exitedRef.current || map.getZoom() >= handlers.current.exitZoom) return;
      exitedRef.current = true;
      const center = map.getCenter().wrap();
      handlers.current.onExit(center.lng, center.lat, map.getZoom());
    });
    map.on("moveend", report);
    map.on("click", (event) => {
      if (!handlers.current.visible) return;
      const point = event.lngLat.wrap();
      handlers.current.onPick(point.lng, point.lat);
    });
    map.on("idle", () => {
      if (readyRef.current || !styleAppliedRef.current || !map.isStyleLoaded()) return;
      readyRef.current = true;
      setPainted(true);
    });
    const collapseCredits = () => {
      const credits = holder.querySelector(".maplibregl-ctrl-attrib.maplibregl-compact-show");
      if (!credits) return;
      credits.classList.remove("maplibregl-compact-show");
      map.off("styledata", collapseCredits);
    };
    map.on("load", collapseCredits);
    map.on("styledata", collapseCredits);

    return () => {
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // The map is created once; later camera changes are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    streetStyle(dark)
      .then((style) => {
        if (cancelled) return;
        setFailed(false);
        styleAppliedRef.current = true;
        mapRef.current?.setStyle(style);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [dark]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    shownRef.current = { longitude, latitude, zoom };
    const center = map.getCenter().wrap();
    if (sameCamera(shownRef.current, center.lng, center.lat, map.getZoom())) return;
    exitedRef.current = false;
    map.jumpTo({ center: [longitude, latitude], zoom });
  }, [latitude, longitude, zoom]);

  useEffect(() => {
    mapRef.current?.setMinZoom(Math.max(0, exitZoom - 1));
  }, [exitZoom]);

  useEffect(() => {
    if (visible) exitedRef.current = false;
    if (!visible) return;
    const credits = holderRef.current?.querySelector(".maplibregl-ctrl-attrib.maplibregl-compact-show");
    credits?.classList.remove("maplibregl-compact-show");
  }, [visible]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markerRef.current?.remove();
    markerRef.current = null;
    if (!marker) return;
    const dot = document.createElement("div");
    dot.className = "street-marker";
    markerRef.current = new Marker({ element: dot }).setLngLat([marker.longitude, marker.latitude]).addTo(map);
  }, [marker]);

  return (
    <div className={visible && painted ? "street-map ready" : "street-map"}>
      <div ref={holderRef} className="street-map-canvas" />
      {failed ? <p className="street-map-note">Street map did not load.</p> : null}
    </div>
  );
}
