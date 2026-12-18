"use client";

import { useEffect, useState } from "react";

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

export function useTerrainImage(enabled: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || url) return;
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      const width = 1200;
      const top = mercatorY(maxLatitude);
      const bottom = mercatorY(minLatitude);
      const height = Math.max(1, Math.round((width * (top - bottom)) / (2 * Math.PI)));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      const source = document.createElement("canvas");
      source.width = image.width;
      source.height = image.height;
      const sourceContext = source.getContext("2d", { willReadFrequently: true });
      if (!context || !sourceContext) return;
      sourceContext.drawImage(image, 0, 0);
      const pixels = sourceContext.getImageData(0, 0, image.width, image.height).data;
      const output = context.createImageData(width, height);
      for (let y = 0; y < height; y += 1) {
        const mercator = top - ((top - bottom) * y) / Math.max(1, height - 1);
        const latitude = (Math.atan(Math.sinh(mercator)) * 180) / Math.PI;
        const sourceY = Math.min(
          image.height - 1,
          Math.max(0, Math.round(((90 - latitude) / 180) * (image.height - 1))),
        );
        for (let x = 0; x < width; x += 1) {
          const sourceX = Math.min(image.width - 1, Math.round((x / Math.max(1, width - 1)) * (image.width - 1)));
          const luma = pixels[(sourceY * image.width + sourceX) * 4];
          const [red, green, blue] = toneColor(Math.pow(luma / 255, 0.7));
          const index = (y * width + x) * 4;
          output.data[index] = red;
          output.data[index + 1] = green;
          output.data[index + 2] = blue;
          output.data[index + 3] = 255;
        }
      }
      context.putImageData(output, 0, 0);
      if (!cancelled) setUrl(canvas.toDataURL("image/jpeg", 0.8));
    };
    image.src = "/geo/elevation.png";
    return () => {
      cancelled = true;
    };
  }, [enabled, url]);

  return url;
}

export const terrainBounds = { minLatitude, maxLatitude };
