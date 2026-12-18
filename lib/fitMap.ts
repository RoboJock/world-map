import { createCoordinates, type Coordinates } from "@vnedyalk0v/react19-simple-maps";
import { geoCentroid, geoMercator, type GeoPermissibleObjects } from "d3-geo";
import type { Feature, FeatureCollection, Geometry } from "geojson";

function densestFeatures(features: Feature<Geometry>[]): Feature<Geometry>[] {
  const placed = features.flatMap((feature) => {
    const [longitude, latitude] = geoCentroid(feature);
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return [];
    return [{ feature, longitude, latitude }];
  });
  if (placed.length < 4) return features;

  let best: typeof placed = [];
  for (const start of placed) {
    const group = placed.filter((item) => {
      let longitudeGap = item.longitude - start.longitude;
      if (longitudeGap < 0) longitudeGap += 360;
      const latitudeGap = Math.abs(item.latitude - start.latitude);
      return longitudeGap <= 60 && latitudeGap <= 35;
    });
    if (group.length > best.length) best = group;
  }
  return best.map((item) => item.feature);
}

export function featuresForFit(collection: FeatureCollection): Feature<Geometry>[] {
  const clustered = densestFeatures(collection.features);
  return clustered.length >= 2 ? clustered : collection.features;
}

export function fitWorld(width: number, height: number): { scale: number; center: Coordinates } | null {
  return fitMercator(
    {
      type: "Polygon",
      coordinates: [
        [
          [-180, -56],
          [180, -56],
          [180, 72],
          [-180, 72],
          [-180, -56],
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
