import { geoCentroid, geoContains } from "d3-geo";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { feature } from "topojson-client";
import type { Topology } from "topojson-specification";
import { isLargeLake } from "@/lib/lakes";
import { mountains } from "@/lib/randomPlace";

export type GuessKind = "country" | "state" | "lake" | "capital" | "mountain" | "sea";
export type GuessChoice = GuessKind | "any";

export type GuessFilters = {
  kind: GuessChoice;
  continent: string;
  iso2: string;
};

export type GuessTarget = {
  kind: GuessKind;
  name: string;
  aliases: string[];
  latitude: number;
  longitude: number;
  feature: Feature<Geometry> | null;
  iso2: string;
  continent: string;
  hosts: string[];
  continents: string[];
};

type CountryMeta = {
  iso2: string;
  name: string;
};

type LakeProperties = { name?: string; min?: number };

type Capital = {
  name: string;
  longitude: number;
  latitude: number;
  kind: "country" | "region";
  iso2: string;
};

type WaterLabel = {
  name: string;
  longitude: number;
  latitude: number;
};

export type GuessData = {
  countries: Feature<Geometry>[];
  meta: Record<string, CountryMeta>;
  continents: Record<string, string>;
  lakes: Feature<Geometry, LakeProperties>[];
  capitals: Capital[];
  waters: WaterLabel[];
};

const countryAliases: Record<string, string[]> = {
  US: ["United States", "USA", "US", "America"],
  GB: ["United Kingdom", "UK", "Britain", "Great Britain"],
  RU: ["Russia"],
  KR: ["South Korea", "Korea"],
  KP: ["North Korea"],
  CZ: ["Czech Republic", "Czechia"],
  CD: ["Democratic Republic of the Congo", "DR Congo", "Congo Kinshasa"],
  CG: ["Republic of the Congo", "Congo Brazzaville"],
  CI: ["Ivory Coast", "Cote dIvoire", "Cote d Ivoire"],
  TZ: ["Tanzania"],
  BO: ["Bolivia"],
  VE: ["Venezuela"],
  IR: ["Iran"],
  SY: ["Syria"],
  LA: ["Laos"],
  VN: ["Vietnam"],
  MD: ["Moldova"],
  MK: ["North Macedonia", "Macedonia"],
  SZ: ["Eswatini", "Swaziland"],
  MM: ["Myanmar", "Burma"],
  TL: ["East Timor", "Timor Leste"],
  BA: ["Bosnia", "Bosnia and Herzegovina"],
  CF: ["Central African Republic"],
  DO: ["Dominican Republic"],
  GQ: ["Equatorial Guinea"],
  SS: ["South Sudan"],
  EH: ["Western Sahara"],
  SB: ["Solomon Islands"],
  FK: ["Falkland Islands", "Falklands"],
  AE: ["UAE", "United Arab Emirates"],
  NL: ["Holland", "Netherlands"],
};

export const guessKinds: { id: GuessChoice; label: string }[] = [
  { id: "any", label: "Any place" },
  { id: "country", label: "Country" },
  { id: "state", label: "State" },
  { id: "lake", label: "Lake" },
  { id: "capital", label: "Capital" },
  { id: "mountain", label: "Mountain" },
  { id: "sea", label: "Sea" },
];

let dataPromise: Promise<GuessData> | null = null;

export function foldName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function guessMatches(guess: string, target: GuessTarget): boolean {
  const folded = foldName(guess);
  if (!folded) return false;
  const names = [target.name, target.kind === "country" ? target.iso2 : "", ...target.aliases].map(foldName).filter(Boolean);
  return names.includes(folded);
}

export function pinPoint(feature: Feature<Geometry>): { latitude: number; longitude: number } | null {
  const [longitude, latitude] = geoCentroid(feature);
  if (Number.isFinite(latitude) && Number.isFinite(longitude) && geoContains(feature, [longitude, latitude])) {
    return { latitude, longitude };
  }
  const geometry = feature.geometry;
  const rings =
    geometry?.type === "Polygon"
      ? geometry.coordinates
      : geometry?.type === "MultiPolygon"
        ? geometry.coordinates.flat()
        : [];
  for (const ring of rings) {
    for (const point of ring) {
      if (point && Number.isFinite(point[0]) && Number.isFinite(point[1]) && geoContains(feature, [point[0], point[1]])) {
        return { latitude: point[1], longitude: point[0] };
      }
    }
  }
  if (Number.isFinite(latitude) && Number.isFinite(longitude)) return { latitude, longitude };
  return null;
}

function featureLabel(feature: Feature<Geometry>): string {
  const name = feature.properties && "name" in feature.properties ? feature.properties.name : "";
  return typeof name === "string" ? name.trim() : "";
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

function countryPlace(country: Feature<Geometry>, data: GuessData): { iso2: string; continent: string } | null {
  const id = String(country.id ?? "");
  const record = data.meta[id];
  if (!record?.iso2) return null;
  return { iso2: record.iso2, continent: data.continents[id] || "" };
}

function hostCountries(
  point: [number, number] | null,
  shores: [number, number][],
  data: GuessData,
): { iso2: string; continent: string; hosts: string[]; continents: string[] } {
  const hosts: string[] = [];
  const continents: string[] = [];
  const seen = new Set<string>();
  for (const country of data.countries) {
    const hit = (point && geoContains(country, point)) || shores.some((shore) => geoContains(country, shore));
    if (!hit) continue;
    const place = countryPlace(country, data);
    if (!place || seen.has(place.iso2)) continue;
    seen.add(place.iso2);
    hosts.push(place.iso2);
    if (place.continent && !continents.includes(place.continent)) continents.push(place.continent);
  }
  if (hosts.length > 0) {
    return { iso2: hosts[0] ?? "", continent: continents[0] ?? "", hosts, continents };
  }
  if (!point) return { iso2: "", continent: "", hosts: [], continents: [] };
  let best: { iso2: string; continent: string; gap: number } | null = null;
  for (const country of data.countries) {
    const [longitude, latitude] = geoCentroid(country);
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) continue;
    const gap = (longitude - point[0]) ** 2 + (latitude - point[1]) ** 2;
    const place = countryPlace(country, data);
    if (!place) continue;
    if (!best || gap < best.gap) best = { ...place, gap };
  }
  if (!best) return { iso2: "", continent: "", hosts: [], continents: [] };
  return {
    iso2: best.iso2,
    continent: best.continent,
    hosts: [best.iso2],
    continents: best.continent ? [best.continent] : [],
  };
}

function nearbyPoints(longitude: number, latitude: number): [number, number][] {
  const points: [number, number][] = [[longitude, latitude]];
  const stretch = Math.max(0.2, Math.cos((latitude * Math.PI) / 180));
  for (const radius of [1.5, 3, 5]) {
    for (let step = 0; step < 8; step += 1) {
      const angle = (step * Math.PI) / 4;
      points.push([longitude + (radius * Math.cos(angle)) / stretch, latitude + radius * Math.sin(angle)]);
    }
  }
  return points;
}

const inlandWaters = new Set(["Caspian Sea", "Aral Sea", "Dead Sea", "Sea of Galilee", "Salton Sea"]);
const namedSeas = new Set(["Kattegat", "Skagerrak", "Bosporus", "Dardanelles", "Øresund"]);

function isGuessSea(name: string): boolean {
  if (inlandWaters.has(name) || /\bocean\b/i.test(name)) return false;
  if (/\b(river|lake|lakes|reservoir|dam|reef)\b/i.test(name)) return false;
  if (/^(lake|lakes|lago|laguna|lagoon|loch|lough|ozero|danau|lac)\b/i.test(name)) return false;
  if (namedSeas.has(name)) return true;
  return /\b(sea|seas|gulf|bay|strait|straits|channel|sound|passage|passages|bight|golfo|golfe|bahía|bahia|fjord|fjorden|sund|inlet|entrance)\b/i.test(
    name,
  );
}

function matchesFilters(target: GuessTarget, filters: GuessFilters): boolean {
  if (filters.kind !== "any" && target.kind !== filters.kind) return false;
  if (filters.continent && !target.continents.includes(filters.continent) && target.continent !== filters.continent) {
    return false;
  }
  if (filters.iso2 && target.kind === "country") return false;
  if (filters.iso2 && !target.hosts.includes(filters.iso2) && target.iso2 !== filters.iso2) return false;
  return true;
}

async function readJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(url);
  return (await response.json()) as T;
}

export function loadGuessData(): Promise<GuessData> {
  if (!dataPromise) {
    dataPromise = Promise.all([
      readJson<Topology>("/geo/countries.json"),
      readJson<Record<string, CountryMeta>>("/geo/meta.json"),
      readJson<Record<string, string>>("/geo/country-continents.json"),
      readJson<FeatureCollection<Geometry, LakeProperties>>("/geo/lakes.json"),
      readJson<Capital[]>("/geo/capitals.json"),
      readJson<WaterLabel[]>("/geo/water-labels.json"),
    ])
      .then(([topology, meta, continents, lakes, capitals, waters]) => {
        const collection = feature(topology, topology.objects.countries);
        return {
          countries: "features" in collection ? collection.features : [collection],
          meta,
          continents,
          lakes: lakes.features,
          capitals,
          waters,
        };
      })
      .catch((error: unknown) => {
        dataPromise = null;
        throw error;
      });
  }
  return dataPromise;
}

export function countryChoices(data: GuessData, continent: string): { iso2: string; name: string }[] {
  const seen = new Set<string>();
  const choices: { iso2: string; name: string }[] = [];
  for (const [id, record] of Object.entries(data.meta)) {
    if (!record.iso2 || !record.name || seen.has(record.iso2)) continue;
    if (continent && data.continents[id] !== continent) continue;
    seen.add(record.iso2);
    choices.push({ iso2: record.iso2, name: record.name });
  }
  return choices.sort((a, b) => a.name.localeCompare(b.name));
}

export function continentChoices(data: GuessData): string[] {
  return [...new Set(Object.values(data.continents).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function countryTargets(data: GuessData): GuessTarget[] {
  return data.countries.flatMap((item) => {
    const id = String(item.id ?? "");
    const record = data.meta[id];
    const point = pinPoint(item);
    if (!record?.name || !point) return [];
    return [
      {
        kind: "country" as const,
        name: record.name,
        aliases: countryAliases[record.iso2] ?? [],
        latitude: point.latitude,
        longitude: point.longitude,
        feature: item,
        iso2: record.iso2 || "",
        continent: data.continents[id] || "",
        hosts: record.iso2 ? [record.iso2] : [],
        continents: data.continents[id] ? [data.continents[id]] : [],
      },
    ];
  });
}

function lakeTargets(data: GuessData): GuessTarget[] {
  return data.lakes.flatMap((lake) => {
    const name = lake.properties?.name?.trim() || "";
    const min = lake.properties?.min ?? 6;
    const point = pinPoint(lake);
    if (!name || !point || !isLargeLake(name, min)) return [];
    const host = hostCountries(null, shorePoints(lake), data);
    return [
      {
        kind: "lake" as const,
        name,
        aliases: [],
        latitude: point.latitude,
        longitude: point.longitude,
        feature: lake,
        iso2: host.iso2,
        continent: host.continent,
        hosts: host.hosts,
        continents: host.continents,
      },
    ];
  });
}

function capitalTargets(data: GuessData): GuessTarget[] {
  const continentByIso = new Map<string, string>();
  for (const [id, record] of Object.entries(data.meta)) {
    if (record.iso2) continentByIso.set(record.iso2, data.continents[id] || "");
  }
  return data.capitals.flatMap((capital) => {
    if (capital.kind !== "country" || !capital.name) return [];
    const continent = continentByIso.get(capital.iso2) || "";
    return [
      {
        kind: "capital" as const,
        name: capital.name,
        aliases: [],
        latitude: capital.latitude,
        longitude: capital.longitude,
        feature: null,
        iso2: capital.iso2,
        continent,
        hosts: capital.iso2 ? [capital.iso2] : [],
        continents: continent ? [continent] : [],
      },
    ];
  });
}

function mountainTargets(data: GuessData): GuessTarget[] {
  const continentByIso = new Map<string, string>();
  for (const [id, record] of Object.entries(data.meta)) {
    if (record.iso2) continentByIso.set(record.iso2, data.continents[id] || "");
  }
  return mountains.map((peak) => {
    const continent = continentByIso.get(peak.iso2) || "";
    return {
      kind: "mountain" as const,
      name: peak.name,
      aliases: [],
      latitude: peak.latitude,
      longitude: peak.longitude,
      feature: null,
      iso2: peak.iso2,
      continent,
      hosts: peak.iso2 ? [peak.iso2] : [],
      continents: continent ? [continent] : [],
    };
  });
}

function seaTargets(data: GuessData): GuessTarget[] {
  const lakeNames = new Set(data.lakes.map((lake) => lake.properties?.name || "").filter(Boolean));
  const seen = new Set<string>();
  return data.waters.flatMap((water) => {
    const name = water.name.trim();
    if (!name || seen.has(name) || lakeNames.has(name) || !isGuessSea(name)) return [];
    seen.add(name);
    const host = hostCountries([water.longitude, water.latitude], nearbyPoints(water.longitude, water.latitude), data);
    return [
      {
        kind: "sea" as const,
        name,
        aliases: [],
        latitude: water.latitude,
        longitude: water.longitude,
        feature: null,
        iso2: host.iso2,
        continent: host.continent,
        hosts: host.hosts,
        continents: host.continents,
      },
    ];
  });
}

export function stateTarget(
  feature: Feature<Geometry>,
  iso2: string,
  continent: string,
): GuessTarget | null {
  const name = featureLabel(feature);
  const point = pinPoint(feature);
  if (!name || !point) return null;
  return {
    kind: "state",
    name,
    aliases: [],
    latitude: point.latitude,
    longitude: point.longitude,
    feature,
    iso2,
    continent,
    hosts: iso2 ? [iso2] : [],
    continents: continent ? [continent] : [],
  };
}

export function namedStates(collection: FeatureCollection): Feature<Geometry>[] {
  return collection.features.filter((feature) => featureLabel(feature));
}

export function pickItem<T>(items: T[]): T | null {
  if (items.length === 0) return null;
  return items[Math.floor(Math.random() * items.length)] ?? null;
}

export function placeTargets(data: GuessData, filters: GuessFilters): GuessTarget[] {
  const pool = [
    ...countryTargets(data),
    ...lakeTargets(data),
    ...capitalTargets(data),
    ...mountainTargets(data),
    ...seaTargets(data),
  ];
  return pool.filter((target) => matchesFilters(target, filters));
}

export function stateCountries(data: GuessData, filters: GuessFilters, stateIsos: Set<string>): string[] {
  return countryChoices(data, filters.continent)
    .map((item) => item.iso2)
    .filter((iso2) => stateIsos.has(iso2) && (!filters.iso2 || iso2 === filters.iso2));
}

export function kindLabel(kind: GuessKind): string {
  return guessKinds.find((item) => item.id === kind)?.label.toLowerCase() || "place";
}
