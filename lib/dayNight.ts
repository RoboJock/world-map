import type { MultiLineString, Polygon } from "geojson";

const DEG = Math.PI / 180;

export type NightShape = {
  shade: Polygon;
  line: MultiLineString;
};

function wrapLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

function sunPosition(date: Date): { lat: number; lon: number } {
  const julian = date.getTime() / 86400000 + 2440587.5;
  const days = julian - 2451545;
  const meanLon = (280.46 + 0.9856474 * days) % 360;
  const meanAnomaly = ((357.528 + 0.9856003 * days) % 360) * DEG;
  const ecliptic = (meanLon + 1.915 * Math.sin(meanAnomaly) + 0.02 * Math.sin(2 * meanAnomaly)) * DEG;
  const tilt = (23.439 - 0.0000004 * days) * DEG;
  const lat = Math.asin(Math.sin(tilt) * Math.sin(ecliptic)) / DEG;
  const rightAscension = Math.atan2(Math.cos(tilt) * Math.sin(ecliptic), Math.cos(ecliptic)) / DEG;
  const sidereal = (280.46061837 + 360.98564736629 * days) % 360;
  return { lat, lon: wrapLon(rightAscension - sidereal) };
}

function terminatorLat(lon: number, sun: { lat: number; lon: number }): number {
  const hour = (lon - sun.lon) * DEG;
  const dec = sun.lat * DEG;
  const lat = Math.atan(-Math.cos(hour) / Math.tan(dec)) / DEG;
  return Math.max(-85, Math.min(85, lat));
}

function terminatorLine(sun: { lat: number; lon: number }): [number, number][] {
  const points: [number, number][] = [];
  for (let lon = -180; lon <= 180; lon += 2) {
    points.push([lon, terminatorLat(lon, sun)]);
  }
  return points;
}

function equinoxNight(sunLon: number): [number, number][] {
  const west = sunLon + 90;
  const east = sunLon + 270;
  return [
    [west, 85],
    [west, -85],
    [east, -85],
    [east, 85],
    [west, 85],
  ];
}

export function nightShape(date = new Date()): NightShape {
  const sun = sunPosition(date);
  if (Math.abs(sun.lat) < 0.35) {
    const ring = equinoxNight(sun.lon).reverse();
    return {
      shade: { type: "Polygon", coordinates: [ring] },
      line: {
        type: "MultiLineString",
        coordinates: [
          [
            [sun.lon + 90, 85],
            [sun.lon + 90, -85],
          ],
          [
            [sun.lon + 270, 85],
            [sun.lon + 270, -85],
          ],
        ],
      },
    };
  }

  const line = terminatorLine(sun);
  const pole = sun.lat > 0 ? -85 : 85;
  const ring: [number, number][] = [...line, [180, pole], [-180, pole], line[0]];
  if (pole > 0) ring.reverse();
  return {
    shade: { type: "Polygon", coordinates: [ring] },
    line: { type: "MultiLineString", coordinates: [line] },
  };
}
