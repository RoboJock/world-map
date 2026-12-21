"use client";

import { useEffect, useState } from "react";

export type TerrainSource = {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
};

export function useTerrainSource(enabled: boolean): TerrainSource | null {
  const [source, setSource] = useState<TerrainSource | null>(null);

  useEffect(() => {
    if (!enabled || source) return;
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return;
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, image.width, image.height).data;
      if (!cancelled) setSource({ width: image.width, height: image.height, pixels });
    };
    image.src = "/geo/elevation.jpg";
    return () => {
      cancelled = true;
    };
  }, [enabled, source]);

  return source;
}

const minLatitude = -85;
const maxLatitude = 85;

function mercatorY(latitude: number): number {
  const radians = (latitude * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + radians / 2));
}

function toneColor(amount: number): [number, number, number] {
  const stops: [number, number, number, number][] = [
    [0, 42, 104, 54],
    [0.2, 86, 132, 62],
    [0.4, 176, 156, 86],
    [0.62, 156, 112, 70],
    [0.82, 206, 198, 184],
    [1, 246, 247, 248],
  ];
  let lower = stops[0];
  let upper = stops[stops.length - 1];
  for (let index = 1; index < stops.length; index += 1) {
    if (amount <= stops[index][0]) {
      lower = stops[index - 1];
      upper = stops[index];
      break;
    }
  }
  const span = upper[0] - lower[0] || 1;
  const local = Math.min(1, Math.max(0, (amount - lower[0]) / span));
  return [
    Math.round(lower[1] + (upper[1] - lower[1]) * local),
    Math.round(lower[2] + (upper[2] - lower[2]) * local),
    Math.round(lower[3] + (upper[3] - lower[3]) * local),
  ];
}

const toneLookup = Array.from({ length: 256 }, (_, value) => toneColor(Math.pow(value / 255, 0.7)));

function sampleElevation(source: TerrainSource, longitude: number, latitude: number): number {
  const x = ((longitude + 180) / 360) * (source.width - 1);
  const y = ((90 - latitude) / 180) * (source.height - 1);
  const x0 = Math.min(source.width - 1, Math.max(0, Math.floor(x)));
  const y0 = Math.min(source.height - 1, Math.max(0, Math.floor(y)));
  const x1 = Math.min(source.width - 1, x0 + 1);
  const y1 = Math.min(source.height - 1, y0 + 1);
  const tx = x - x0;
  const ty = y - y0;
  const at = (sx: number, sy: number) => source.pixels[(sy * source.width + sx) * 4];
  const top = at(x0, y0) + (at(x1, y0) - at(x0, y0)) * tx;
  const bottom = at(x0, y1) + (at(x1, y1) - at(x0, y1)) * tx;
  return top + (bottom - top) * ty;
}

export function renderTerrainView(
  source: TerrainSource,
  projectInvert: (point: [number, number]) => [number, number] | null | undefined,
  view: { width: number; height: number; x: number; y: number; k: number },
): string | null {
  const pixelRatio = Math.min(2, window.devicePixelRatio || 1);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(view.width * pixelRatio));
  canvas.height = Math.max(1, Math.round(view.height * pixelRatio));
  const context = canvas.getContext("2d");
  if (!context) return null;
  const output = context.createImageData(canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y += 1) {
    const screenY = (y + 0.5) / pixelRatio;
    const mapY = (screenY - view.y) / view.k;
    for (let x = 0; x < canvas.width; x += 1) {
      const screenX = (x + 0.5) / pixelRatio;
      const mapX = (screenX - view.x) / view.k;
      const point = projectInvert([mapX, mapY]);
      const index = (y * canvas.width + x) * 4;
      if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1]) || point[1] < -90 || point[1] > 90) {
        output.data[index + 3] = 0;
        continue;
      }
      const longitude = ((((point[0] + 180) % 360) + 360) % 360) - 180;
      const elevation = sampleElevation(source, longitude, point[1]);
      const [red, green, blue] = toneLookup[Math.max(0, Math.min(255, Math.round(elevation)))];
      output.data[index] = red;
      output.data[index + 1] = green;
      output.data[index + 2] = blue;
      output.data[index + 3] = 255;
    }
  }
  context.putImageData(output, 0, 0);
  return canvas.toDataURL("image/jpeg", 0.92);
}

export function buildTerrainBase(source: TerrainSource): string | null {
  const width = source.width;
  const top = mercatorY(maxLatitude);
  const bottom = mercatorY(minLatitude);
  const height = Math.max(1, Math.round((width * (top - bottom)) / (2 * Math.PI)));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const output = context.createImageData(width, height);
  for (let y = 0; y < height; y += 1) {
    const mercator = top - ((top - bottom) * y) / Math.max(1, height - 1);
    const latitude = (Math.atan(Math.sinh(mercator)) * 180) / Math.PI;
    for (let x = 0; x < width; x += 1) {
      const longitude = (x / Math.max(1, width - 1)) * 360 - 180;
      const elevation = sampleElevation(source, longitude, latitude);
      const [red, green, blue] = toneLookup[Math.max(0, Math.min(255, Math.round(elevation)))];
      const index = (y * width + x) * 4;
      output.data[index] = red;
      output.data[index + 1] = green;
      output.data[index + 2] = blue;
      output.data[index + 3] = 255;
    }
  }
  context.putImageData(output, 0, 0);
  return canvas.toDataURL("image/jpeg", 0.9);
}

export const terrainBounds = { minLatitude, maxLatitude };
