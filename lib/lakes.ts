import { geoBounds, geoCentroid, geoContains } from "d3-geo";
import type { Feature, Geometry, Position } from "geojson";

export function isLargeLake(name: string, min: number): boolean {
  if (name === "Caspian Sea" || name === "Aral Sea" || name === "Great Salt Lake" || name === "Lago Titicaca") return true;
  if (min > 3 || name === "Lake St. Clair" || name === "McLeod Bay") return false;
  return !/\b(sea|gulf|bay|strait|channel|ocean|sound|passage|bight)\b/i.test(name);
}

function positions(geometry: Geometry | null | undefined, out: Position[] = []): Position[] {
  if (!geometry) return out;
  if (geometry.type === "Polygon") {
    for (const ring of geometry.coordinates) out.push(...ring);
  } else if (geometry.type === "MultiPolygon") {
    for (const polygon of geometry.coordinates) {
      for (const ring of polygon) out.push(...ring);
    }
  }
  return out;
}

type Bounds = [[number, number], [number, number]];

const boundsCache = new WeakMap<Feature<Geometry>, Bounds>();

function boundsOf(feature: Feature<Geometry>): Bounds {
  const cached = boundsCache.get(feature);
  if (cached) return cached;
  const next = geoBounds(feature);
  boundsCache.set(feature, next);
  return next;
}

function boxesOverlap(waterBox: Bounds, landBox: Bounds): boolean {
  return waterBox[0][0] <= landBox[1][0] && waterBox[1][0] >= landBox[0][0] && waterBox[0][1] <= landBox[1][1] && waterBox[1][1] >= landBox[0][1];
}

function sample(points: Position[], limit: number): Position[] {
  if (points.length <= limit) return points;
  const step = Math.ceil(points.length / limit);
  const picked: Position[] = [];
  for (let index = 0; index < points.length; index += step) picked.push(points[index]);
  return picked;
}

function asLngLat(point: Position): [number, number] | null {
  if (point.length < 2 || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) return null;
  return [point[0], point[1]];
}

function containsPoint(feature: Feature<Geometry>, point: Position): boolean {
  const lngLat = asLngLat(point);
  return lngLat ? geoContains(feature, lngLat) : false;
}

export function waterTouchesLand(water: Feature<Geometry>, lands: Feature<Geometry>[]): boolean {
  if (lands.length === 0) return false;
  const waterBox = boundsOf(water);
  const waterPoints = sample(positions(water.geometry), 80);
  const centroid = geoCentroid(water);
  for (const land of lands) {
    if (!land.geometry || !boxesOverlap(waterBox, boundsOf(land))) continue;
    if (Number.isFinite(centroid[0]) && Number.isFinite(centroid[1]) && geoContains(land, centroid)) return true;
    if (waterPoints.some((point) => containsPoint(land, point))) return true;
    const landPoints = sample(positions(land.geometry), 120);
    if (landPoints.some((point) => containsPoint(water, point))) return true;
  }
  return false;
}
