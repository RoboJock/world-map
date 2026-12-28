import { createCoordinates, type Coordinates } from "@vnedyalk0v/react19-simple-maps";
import { geoArea, geoBounds, geoCentroid, geoMercator, type GeoPermissibleObjects } from "d3-geo";
import type { Polygon } from "geojson";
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

function longitudeSpan(feature: Feature<Geometry>): number {
  try {
    const [[west], [east]] = geoBounds(feature);
    if (![west, east].every(Number.isFinite)) return 0;
    return east < west ? east + 360 - west : east - west;
  } catch {
    return 0;
  }
}

function polygonsOf(feature: Feature<Geometry>): Feature<Polygon>[] {
  const geometry = feature.geometry;
  if (!geometry) return [];
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
  return polygons.map((coordinates) => ({
    type: "Feature",
    id: feature.id,
    properties: feature.properties,
    geometry: { type: "Polygon", coordinates },
  }));
}

// Keep the continent frame on the main land. Far pieces, such as French Guiana,
// stay out of that frame so the countries are large enough to name.
export function splitNearby(features: Feature<Geometry>[]): {
  main: Feature<Geometry>[];
  distant: Feature<Geometry>[];
} {
  const pieces = features.flatMap(polygonsOf);
  if (pieces.length === 0) return { main: features, distant: [] };
  const ranked = pieces
    .map((piece) => ({ piece, area: geoArea(piece), center: geoCentroid(piece) }))
    .filter((item) => Number.isFinite(item.center[0]) && Number.isFinite(item.center[1]))
    .sort((a, b) => b.area - a.area);
  if (ranked.length === 0) return { main: features, distant: [] };
  const mainItems = [ranked[0]];
  const pending = ranked.slice(1);
  let grew = true;
  while (grew) {
    grew = false;
    for (let index = pending.length - 1; index >= 0; index -= 1) {
      const item = pending[index];
      const near = mainItems.some((host) => {
        const latitudeGap = Math.abs(item.center[1] - host.center[1]);
        if (latitudeGap > 28) return false;
        // A landmass that already spans half the globe, such as Antarctica,
        // has a centroid far from its own shores. Longitude is not a useful gap.
        if (longitudeSpan(host.piece) >= 180) return true;
        const longitudeGap = Math.abs(item.center[0] - host.center[0]);
        const wrapped = Math.min(longitudeGap, 360 - longitudeGap);
        return wrapped <= 28;
      });
      if (!near) continue;
      mainItems.push(item);
      pending.splice(index, 1);
      grew = true;
    }
  }
  return {
    main: mainItems.map((item) => item.piece),
    distant: groupNearby(pending.map((item) => item.piece)),
  };
}

function groupNearby(pieces: Feature<Polygon>[]): Feature<Geometry>[] {
  const groups: Feature<Polygon>[][] = [];
  for (const piece of pieces) {
    const center = geoCentroid(piece);
    const host = groups.find((group) => {
      if (String(group[0].id ?? "") !== String(piece.id ?? "")) return false;
      const other = geoCentroid(group[0]);
      return Math.abs(other[0] - center[0]) <= 8 && Math.abs(other[1] - center[1]) <= 8;
    });
    if (host) host.push(piece);
    else groups.push([piece]);
  }
  return groups.map((group) =>
    group.length === 1
      ? group[0]
      : {
          type: "Feature",
          id: group[0].id,
          properties: group[0].properties,
          geometry: { type: "MultiPolygon", coordinates: group.map((piece) => piece.geometry.coordinates) },
        },
  );
}

function mercatorY(latitude: number): number {
  const radians = (latitude * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + radians / 2));
}

export function fitWorld(width: number, height: number): { scale: number; center: Coordinates } | null {
  const padX = 28;
  const padTop = 72;
  const padBottom = 28;
  const north = 84;
  const south = -80;
  const spanY = mercatorY(north) - mercatorY(south);
  const scaleX = (width - padX * 2) / (2 * Math.PI);
  const scaleY = (height - padTop - padBottom) / spanY;
  const scale = Math.min(scaleX, scaleY);
  if (!(scale > 0) || height < padTop + padBottom) return null;
  const projection = geoMercator().scale(scale).translate([width / 2, height / 2]).center([0, 0]);
  const northPoint = projection([0, north]);
  const southPoint = projection([0, south]);
  if (!northPoint || !southPoint || !Number.isFinite(northPoint[1]) || !Number.isFinite(southPoint[1])) return null;
  const midY = (northPoint[1] + southPoint[1]) / 2;
  const targetMid = padTop + (height - padTop - padBottom) / 2;
  projection.translate([width / 2, height / 2 + (targetMid - midY)]);
  const center = projection.invert?.([width / 2, height / 2]);
  if (!center || !Number.isFinite(center[0]) || !Number.isFinite(center[1])) return null;
  return { scale, center: createCoordinates(center[0], center[1]) };
}

export function mercatorPanBounds(
  fitted: { scale: number; center: Coordinates },
  width: number,
  height: number,
  maxLatitude = 85,
): { north: number; south: number } {
  const projection = geoMercator().scale(fitted.scale).translate([width / 2, height / 2]).center(fitted.center);
  const north = projection([0, maxLatitude]);
  const south = projection([0, -maxLatitude]);
  if (!north || !south || !Number.isFinite(north[1]) || !Number.isFinite(south[1])) {
    return { north: 0, south: height };
  }
  return { north: Math.min(north[1], south[1]), south: Math.max(north[1], south[1]) };
}

function wrapLongitude(longitude: number): number {
  return ((((longitude + 180) % 360) + 360) % 360) - 180;
}

function unwrapLongitude(longitude: number, center: number): number {
  let delta = longitude - center;
  while (delta > 180) delta -= 360;
  while (delta < -180) delta += 360;
  return center + delta;
}

function crossesAntimeridian(feature: Feature<Geometry>): boolean {
  try {
    const [[west], [east]] = geoBounds(feature);
    return east < west;
  } catch {
    return false;
  }
}

function mapCoordinates(coordinates: unknown, center: number, shift: number): unknown {
  if (!Array.isArray(coordinates)) return coordinates;
  if (typeof coordinates[0] === "number" && typeof coordinates[1] === "number") {
    return [unwrapLongitude(coordinates[0], center) + shift, coordinates[1], ...coordinates.slice(2)];
  }
  return coordinates.map((part) => mapCoordinates(part, center, shift));
}

function unwrapFeature(feature: Feature<Geometry>, center: number, shift: number): Feature<Geometry> {
  if (!feature.geometry || feature.geometry.type === "GeometryCollection") return feature;
  return {
    ...feature,
    geometry: {
      ...feature.geometry,
      coordinates: mapCoordinates(feature.geometry.coordinates, center, shift),
    } as Geometry,
  };
}

function needsUnwrap(features: Feature<Geometry>[]): boolean {
  if (features.some(crossesAntimeridian)) return true;
  try {
    const [[west], [east]] = geoBounds({ type: "FeatureCollection", features });
    return east < west || east - west > 180;
  } catch {
    return false;
  }
}

function unwrapCenter(features: Feature<Geometry>[]): number {
  let best: Feature<Geometry> | null = null;
  let bestArea = -1;
  for (const feature of features) {
    for (const piece of polygonsOf(feature)) {
      const area = geoArea(piece);
      if (area > bestArea) {
        best = piece;
        bestArea = area;
      }
    }
  }
  const fromPiece = best ? geoCentroid(best)[0] : Number.NaN;
  if (Number.isFinite(fromPiece)) return fromPiece;
  const fromCollection = geoCentroid({ type: "FeatureCollection", features })[0];
  return Number.isFinite(fromCollection) ? fromCollection : 0;
}

export function fitFeatures(
  features: Feature<Geometry>[],
  width: number,
  height: number,
): { scale: number; center: Coordinates } | null {
  if (features.length === 0) return null;
  if (!needsUnwrap(features)) return fitMercator({ type: "FeatureCollection", features }, width, height);
  // Mercator fitting treats longitudes past 180 as a trip around the world.
  // Shift the unwrapped land so it sits near the middle, fit that, then move the center back.
  const centerGuess = unwrapCenter(features);
  const framed = features.map((feature) => unwrapFeature(feature, centerGuess, -centerGuess));
  const fit = fitMercator({ type: "FeatureCollection", features: framed }, width, height);
  if (!fit) return null;
  return { scale: fit.scale, center: createCoordinates(wrapLongitude(fit.center[0] + centerGuess), fit.center[1]) };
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
    if (latitude < -90 || latitude > 90) return null;
    return { scale, center: createCoordinates(wrapLongitude(longitude), latitude) };
  } catch {
    return null;
  }
}
