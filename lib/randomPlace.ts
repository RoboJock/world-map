import { geoCentroid, geoContains } from "d3-geo";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { feature } from "topojson-client";
import type { Topology } from "topojson-specification";
import type { AddressHit } from "@/lib/geocode";
import { isLargeLake } from "@/lib/lakes";

type CountryMeta = {
  iso2: string;
  name: string;
};

type LakeProperties = { name?: string; min?: number };

type Mountain = {
  name: string;
  country: string;
  iso2: string;
  latitude: number;
  longitude: number;
};

export const mountains: Mountain[] = [
  { name: "Mount Everest", country: "Nepal", iso2: "NP", latitude: 27.9881, longitude: 86.925 },
  { name: "K2", country: "Pakistan", iso2: "PK", latitude: 35.8825, longitude: 76.5133 },
  { name: "Kangchenjunga", country: "Nepal", iso2: "NP", latitude: 27.7025, longitude: 88.1475 },
  { name: "Denali", country: "United States of America", iso2: "US", latitude: 63.0692, longitude: -151.007 },
  { name: "Mount Logan", country: "Canada", iso2: "CA", latitude: 60.5672, longitude: -140.4053 },
  { name: "Aconcagua", country: "Argentina", iso2: "AR", latitude: -32.6532, longitude: -70.0109 },
  { name: "Mont Blanc", country: "France", iso2: "FR", latitude: 45.8326, longitude: 6.8652 },
  { name: "Matterhorn", country: "Switzerland", iso2: "CH", latitude: 45.9763, longitude: 7.6586 },
  { name: "Mount Kilimanjaro", country: "Tanzania", iso2: "TZ", latitude: -3.0674, longitude: 37.3556 },
  { name: "Mount Kenya", country: "Kenya", iso2: "KE", latitude: -0.1521, longitude: 37.3084 },
  { name: "Mount Elbrus", country: "Russia", iso2: "RU", latitude: 43.3499, longitude: 42.4453 },
  { name: "Mount Fuji", country: "Japan", iso2: "JP", latitude: 35.3606, longitude: 138.7274 },
  { name: "Mount Cook", country: "New Zealand", iso2: "NZ", latitude: -43.595, longitude: 170.1418 },
  { name: "Mount Kosciuszko", country: "Australia", iso2: "AU", latitude: -36.4558, longitude: 148.2636 },
  { name: "Mount Rainier", country: "United States of America", iso2: "US", latitude: 46.8523, longitude: -121.7603 },
  { name: "Mount Whitney", country: "United States of America", iso2: "US", latitude: 36.5785, longitude: -118.292 },
  { name: "Vinson Massif", country: "Antarctica", iso2: "AQ", latitude: -78.5256, longitude: -85.6171 },
  { name: "Puncak Jaya", country: "Indonesia", iso2: "ID", latitude: -4.0786, longitude: 137.1583 },
  { name: "Mount Olympus", country: "Greece", iso2: "GR", latitude: 40.0856, longitude: 22.3586 },
  { name: "Table Mountain", country: "South Africa", iso2: "ZA", latitude: -33.9628, longitude: 18.4098 },
];

let poolPromise: Promise<AddressHit[]> | null = null;

function pointOf(target: Feature<Geometry>): { latitude: number; longitude: number } | null {
  const [longitude, latitude] = geoCentroid(target);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { latitude, longitude };
}

function shorePoints(target: Feature<Geometry>): [number, number][] {
  const geometry = target.geometry;
  if (!geometry) return [];
  const rings =
    geometry.type === "Polygon"
      ? geometry.coordinates
      : geometry.type === "MultiPolygon"
        ? geometry.coordinates.flat()
        : [];
  const points: [number, number][] = [];
  for (const ring of rings) {
    const step = Math.max(1, Math.ceil(ring.length / 24));
    for (let index = 0; index < ring.length; index += step) {
      const point = ring[index];
      if (point && Number.isFinite(point[0]) && Number.isFinite(point[1])) points.push([point[0], point[1]]);
    }
  }
  return points;
}

function countryForLake(
  lake: Feature<Geometry>,
  countries: Feature<Geometry>[],
  meta: Record<string, CountryMeta>,
): CountryMeta | null {
  const points = shorePoints(lake);
  if (points.length === 0) return null;
  for (const country of countries) {
    if (!points.some((point) => geoContains(country, point))) continue;
    const record = meta[String(country.id ?? "")];
    if (record?.name) return record;
  }
  return null;
}

async function readJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(url);
  return (await response.json()) as T;
}

async function loadPool(): Promise<AddressHit[]> {
  const [topology, meta, lakes] = await Promise.all([
    readJson<Topology>("/geo/countries.json"),
    readJson<Record<string, CountryMeta>>("/geo/meta.json"),
    readJson<FeatureCollection<Geometry, LakeProperties>>("/geo/lakes.json"),
  ]);

  const countries = feature(topology, topology.objects.countries);
  const countryFeatures = "features" in countries ? countries.features : [countries];
  const hits: AddressHit[] = [];

  for (const item of countryFeatures) {
    const id = String(item.id ?? "");
    const record = meta[id];
    const point = pointOf(item);
    if (!record?.name || !point) continue;
    hits.push({
      id: `random:country:${id}`,
      label: record.name,
      country: record.name,
      iso2: record.iso2 || "",
      region: null,
      latitude: point.latitude,
      longitude: point.longitude,
      kind: "country",
    });
  }

  for (const lake of lakes.features) {
    const name = lake.properties?.name?.trim() || "";
    const min = lake.properties?.min ?? 6;
    const point = pointOf(lake);
    if (!name || !point || !isLargeLake(name, min)) continue;
    const host = countryForLake(lake, countryFeatures, meta);
    hits.push({
      id: `random:lake:${name}:${point.latitude.toFixed(3)},${point.longitude.toFixed(3)}`,
      label: name,
      country: host?.name || "",
      iso2: host?.iso2 || "",
      region: null,
      latitude: point.latitude,
      longitude: point.longitude,
      kind: "lake",
    });
  }

  for (const peak of mountains) {
    hits.push({
      id: `random:mountain:${peak.name}`,
      label: peak.name,
      country: peak.country,
      iso2: peak.iso2,
      region: null,
      latitude: peak.latitude,
      longitude: peak.longitude,
      kind: "mountain",
    });
  }

  return hits;
}

function pool(): Promise<AddressHit[]> {
  if (!poolPromise) {
    poolPromise = loadPool().catch((error: unknown) => {
      poolPromise = null;
      throw error;
    });
  }
  return poolPromise;
}

function pickFrom(hits: AddressHit[], kind: AddressHit["kind"], previousId: string): AddressHit | null {
  const choices = hits.filter((hit) => hit.kind === kind && hit.id !== previousId);
  if (choices.length === 0) return null;
  return choices[Math.floor(Math.random() * choices.length)] ?? null;
}

export async function randomPlace(previousId = ""): Promise<AddressHit> {
  const hits = await pool();
  const kinds: Array<NonNullable<AddressHit["kind"]>> = ["country", "lake", "mountain"];
  const start = Math.floor(Math.random() * kinds.length);
  for (let offset = 0; offset < kinds.length; offset += 1) {
    const kind = kinds[(start + offset) % kinds.length];
    const choice = pickFrom(hits, kind, previousId);
    if (choice) return choice;
  }
  throw new Error("No random places");
}
