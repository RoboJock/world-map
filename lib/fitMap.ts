import { createCoordinates, type Coordinates } from "@vnedyalk0v/react19-simple-maps";
import { geoBounds, geoMercator, type GeoPermissibleObjects } from "d3-geo";
import type { Feature, Geometry } from "geojson";

const joinGap = 1.5;

type Placed = {
  feature: Feature<Geometry>;
  west: number;
  south: number;
  east: number;
  north: number;
  crosses: boolean;
};

function placedFeatures(features: Feature<Geometry>[]): Placed[] {
  return features.flatMap((feature) => {
    try {
      const [[west, south], [east, north]] = geoBounds(feature);
      if (![west, south, east, north].every(Number.isFinite)) return [];
      return [{ feature, west, south, east, north, crosses: east < west }];
    } catch {
      return [];
    }
  });
}

function longitudeGap(a: Placed, b: Placed): number {
  if (a.crosses || b.crosses) return Number.POSITIVE_INFINITY;
  if (a.east >= b.west && b.east >= a.west) return 0;
  const direct = a.east < b.west ? b.west - a.east : a.west - b.east;
  const wrapped = Math.min(b.west + 360 - a.east, a.west + 360 - b.east);
  return Math.min(direct, wrapped);
}

function latitudeGap(a: Placed, b: Placed): number {
  if (a.north >= b.south && b.north >= a.south) return 0;
  return a.north < b.south ? b.south - a.north : a.south - b.north;
}

// The main view keeps areas that sit together. Far-off areas, such as Hawaii,
// stay out of that frame so the mainland is not shrunk to a speck.
export function splitFeatures(features: Feature<Geometry>[]): {
  main: Feature<Geometry>[];
  distant: Feature<Geometry>[];
} {
  if (features.length < 4) return { main: features, distant: [] };
  const placed = placedFeatures(features);
  if (placed.length < 4) return { main: features, distant: [] };

  const parent = placed.map((_, index) => index);
  const find = (index: number): number => (parent[index] === index ? index : (parent[index] = find(parent[index])));
  for (let i = 0; i < placed.length; i += 1) {
    if (placed[i].crosses) continue;
    for (let j = i + 1; j < placed.length; j += 1) {
      if (placed[j].crosses) continue;
      if (longitudeGap(placed[i], placed[j]) <= joinGap && latitudeGap(placed[i], placed[j]) <= joinGap) {
        parent[find(j)] = find(i);
      }
    }
  }

  const groups = new Map<number, Feature<Geometry>[]>();
  placed.forEach((item, index) => {
    const id = item.crosses ? -(index + 1) : find(index);
    const group = groups.get(id);
    if (group) group.push(item.feature);
    else groups.set(id, [item.feature]);
  });
  const ordered = [...groups.values()].sort((a, b) => b.length - a.length);
  const main = ordered[0] ?? [];
  if (main.length < 2) return { main: features, distant: [] };
  return { main, distant: ordered.slice(1).flat() };
}

export function fitWorld(width: number, height: number): { scale: number; center: Coordinates } | null {
  return fitMercator(
    {
      type: "Polygon",
      coordinates: [
        [
          [-180, -72],
          [180, -72],
          [180, 72],
          [-180, 72],
          [-180, -72],
        ],
      ],
    },
    width,
    height,
  );
}

export function fitMercator(
  geography: GeoPermissibleObjects,
  width: number,
  height: number,
): { scale: number; center: Coordinates } | null {
  try {
    const projection = geoMercator();
    projection.fitExtent(
      [
        [28, 28],
        [width - 28, height - 28],
      ],
      geography,
    );
    const scale = projection.scale();
    const center = projection.invert?.([width / 2, height / 2]);
    if (!center || !Number.isFinite(scale) || scale <= 0) return null;
    const [longitude, latitude] = center;
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null;
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
    return { scale, center: createCoordinates(longitude, latitude) };
  } catch {
    return null;
  }
}
