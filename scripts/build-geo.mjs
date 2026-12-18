import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { geoArea } from "d3-geo";
import { feature } from "topojson-client";
import { topology } from "topojson-server";
import { presimplify, simplify } from "topojson-simplify";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const geoDir = join(root, "public", "geo");
const adminDir = join(geoDir, "admin1");

const admin0Url =
  "https://raw.githubusercontent.com/martynafford/natural-earth-geojson/master/110m/cultural/ne_110m_admin_0_countries.json";
const admin1Url =
  "https://raw.githubusercontent.com/martynafford/natural-earth-geojson/master/10m/cultural/ne_10m_admin_1_states_provinces_lakes.json";
const codesUrl =
  "https://raw.githubusercontent.com/datasets/country-codes/master/data/country-codes.csv";

// Natural Earth marks some countries as -99 because of disputed or overseas areas.
const iso3Fallback = {
  FRA: "FR",
  NOR: "NO",
  XKX: "XK",
  KOS: "XK",
  SOL: "SO",
  CYN: "CY",
  SDS: "SS",
};

async function download(url, asJson) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${response.status} ${url}`);
  }
  return asJson ? response.json() : response.text();
}

async function cachedJson(url, file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    const body = await download(url, true);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(body));
    return body;
  }
}

function roundCoordinate(value) {
  return Math.round(value * 100) / 100;
}

function roundGeometry(geometry) {
  const walk = (coordinates) => {
    if (typeof coordinates[0] === "number") {
      return [roundCoordinate(coordinates[0]), roundCoordinate(coordinates[1])];
    }
    return coordinates.map(walk);
  };
  return { type: geometry.type, coordinates: walk(geometry.coordinates) };
}

function rewindGeometry(geometry) {
  const reverseRing = (ring) => [...ring].reverse();
  if (geometry.type === "Polygon") {
    return { type: "Polygon", coordinates: geometry.coordinates.map(reverseRing) };
  }
  if (geometry.type === "MultiPolygon") {
    return {
      type: "MultiPolygon",
      coordinates: geometry.coordinates.map((polygon) => polygon.map(reverseRing)),
    };
  }
  return geometry;
}

function cleanGeometry(geometry) {
  const rounded = roundGeometry(geometry);
  if (rounded.type === "Polygon") {
    const polygon = { type: "Feature", properties: {}, geometry: rounded };
    return geoArea(polygon) > 2 ? rewindGeometry(rounded) : rounded;
  }
  if (rounded.type !== "MultiPolygon") return rounded;
  const coordinates = rounded.coordinates.map((polygon) => {
    const piece = {
      type: "Feature",
      properties: {},
      geometry: { type: "Polygon", coordinates: polygon },
    };
    if (geoArea(piece) <= 2) return polygon;
    return polygon.map((ring) => [...ring].reverse());
  });
  return { type: "MultiPolygon", coordinates };
}

function cleanFeature(name, geometry) {
  return { type: "Feature", properties: { name }, geometry: cleanGeometry(geometry) };
}

function simplifyFeatures(features) {
  const collection = { type: "FeatureCollection", features };
  let topo = topology({ collection });
  topo = presimplify(topo);
  topo = simplify(topo, 0.008);
  const geo = feature(topo, topo.objects.collection);
  return geo.features
    .filter((item) => item && item.geometry)
    .map((item) => cleanFeature(item.properties.name, item.geometry));
}

function field(properties, ...names) {
  if (!properties) return "";
  const lowered = {};
  for (const [key, value] of Object.entries(properties)) {
    lowered[key.toLowerCase()] = value;
  }
  for (const name of names) {
    const value = lowered[name.toLowerCase()];
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      return String(value).trim();
    }
  }
  return "";
}

function numericId(value) {
  if (String(value).trim() === "-99") return "";
  const digits = String(value).replace(/\D/g, "");
  return digits ? digits.padStart(3, "0") : "";
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") {
      cell += char;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((entry) => entry.some((value) => value.length > 0));
}

function fipsByIso2(csvText) {
  const rows = parseCsv(csvText);
  const header = rows[0].map((value) => value.trim());
  const isoIndex = header.findIndex((value) => value === "ISO3166-1-Alpha-2");
  const fipsIndex = header.findIndex((value) => value === "FIPS");
  if (isoIndex < 0 || fipsIndex < 0) {
    throw new Error(`Country code columns not found: ${header.join(", ")}`);
  }
  const map = new Map();
  for (const row of rows.slice(1)) {
    const iso2 = (row[isoIndex] || "").trim().toUpperCase();
    const fips = (row[fipsIndex] || "").trim().toUpperCase();
    if (iso2.length === 2 && fips.length === 2 && !map.has(iso2)) {
      map.set(iso2, fips);
    }
  }
  return map;
}

function countryIso2(properties) {
  const iso2 = field(properties, "ISO_A2", "iso_a2").toUpperCase();
  if (iso2.length === 2 && iso2 !== "-99") return iso2;
  const iso3 = field(properties, "ISO_A3", "ADM0_A3", "adm0_a3").toUpperCase();
  return iso3Fallback[iso3] || "";
}

const [atlasText, admin0, admin1, codesCsv] = await Promise.all([
  readFile(join(root, "node_modules", "world-atlas", "countries-110m.json"), "utf8"),
  download(admin0Url, true),
  cachedJson(admin1Url, join(root, "scripts", "cache", "admin1-10m-lakes.json")),
  download(codesUrl, false),
]);

const fips = fipsByIso2(codesCsv);
const atlas = JSON.parse(atlasText);
const byNumeric = new Map();

for (const country of admin0.features) {
  const iso2 = countryIso2(country.properties);
  const numeric = numericId(field(country.properties, "ISO_N3", "iso_n3"));
  if (!iso2 || !numeric || byNumeric.has(numeric)) continue;
  const name = field(country.properties, "NAME", "ADMIN", "name") || iso2;
  byNumeric.set(numeric, {
    iso2,
    name,
    gdelt: fips.get(iso2) || iso2,
  });
}

const atlasFallback = {
  "250": { iso2: "FR", name: "France", gdelt: fips.get("FR") || "FR" },
  "578": { iso2: "NO", name: "Norway", gdelt: fips.get("NO") || "NO" },
};

const meta = {};
for (const geometry of atlas.objects.countries.geometries) {
  const id = String(geometry.id ?? "");
  if (!id || id === "undefined") continue;
  const record = byNumeric.get(numericId(id)) || atlasFallback[id];
  if (!record) continue;
  meta[id] = {
    iso2: record.iso2,
    name: record.name || geometry.properties?.name || record.iso2,
    gdelt: record.gdelt,
  };
}

const groups = new Map();
for (const region of admin1.features) {
  const iso2 = countryIso2(region.properties);
  if (!iso2) continue;
  const name = field(region.properties, "name", "name_en");
  if (!name || !region.geometry) continue;
  if (!groups.has(iso2)) groups.set(iso2, []);
  groups.get(iso2).push({
    type: "Feature",
    properties: { name },
    geometry: region.geometry,
  });
}

await rm(adminDir, { recursive: true, force: true });
await mkdir(adminDir, { recursive: true });
await copyFile(
  join(root, "node_modules", "world-atlas", "countries-110m.json"),
  join(geoDir, "countries.json"),
);

const index = [];
let largest = { iso2: "", bytes: 0 };
for (const [iso2, features] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  if (features.length < 2) continue;
  let simplified = features;
  try {
    simplified = simplifyFeatures(features);
  } catch {
    simplified = features.map((item) => cleanFeature(item.properties.name, item.geometry));
  }
  if (simplified.length < 2) continue;
  const json = JSON.stringify({ type: "FeatureCollection", features: simplified });
  index.push(iso2);
  await writeFile(join(adminDir, `${iso2}.json`), json);
  if (json.length > largest.bytes) largest = { iso2, bytes: json.length };
}

await writeFile(join(geoDir, "meta.json"), JSON.stringify(meta));
await writeFile(join(adminDir, "index.json"), JSON.stringify(index));

console.log(
  `countries ${Object.keys(meta).length}, state files ${index.length}, US ${groups.get("US")?.length ?? 0}, FR ${groups.get("FR")?.length ?? 0}, largest ${largest.iso2} ${largest.bytes}`,
);
