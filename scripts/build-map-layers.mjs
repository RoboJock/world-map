import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { geoArea, geoBounds, geoCentroid, geoContains } from "d3-geo";
import { feature } from "topojson-client";
import { topology } from "topojson-server";
import { presimplify, simplify } from "topojson-simplify";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cache = join(root, "scripts", "cache");

const continentOverride = {
  RU: "Asia",
};

function round(value) {
  return Math.round(value * 100) / 100;
}

function largestPolygon(geometry) {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
  let best = null;
  let bestArea = -1;
  for (const coordinates of polygons) {
    const piece = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates } };
    const area = geoArea(piece);
    if (area > bestArea) {
      best = piece;
      bestArea = area;
    }
  }
  return best;
}

const [meta, world, natural, places, lakes] = await Promise.all([
  readFile(join(root, "public", "geo", "meta.json"), "utf8").then(JSON.parse),
  readFile(join(root, "public", "geo", "countries.json"), "utf8").then(JSON.parse),
  readFile(join(cache, "ne-countries-110m.json"), "utf8").then(JSON.parse),
  readFile(join(cache, "places-10m.json"), "utf8").then(JSON.parse),
  readFile(join(cache, "lakes-10m.json"), "utf8").then(JSON.parse),
]);

const continentByIso = new Map();
const continentByName = new Map();
for (const item of natural.features) {
  const continent = item.properties.CONTINENT;
  if (!continent || continent === "Seven seas (open ocean)") continue;
  const iso = String(item.properties.ISO_A2 || "").toUpperCase();
  if (iso.length === 2 && iso !== "-99") continentByIso.set(iso, continent);
  const name = String(item.properties.NAME || item.properties.ADMIN || "").toLowerCase();
  if (name) continentByName.set(name, continent);
}

const countryContinents = {};
const missing = [];
for (const [id, record] of Object.entries(meta)) {
  const iso = record.iso2;
  let continent = continentOverride[iso] || continentByIso.get(iso) || continentByName.get(String(record.name).toLowerCase()) || "";
  if (!continent) missing.push(`${record.name} ${iso}`);
  else countryContinents[id] = continent;
}

const countries = feature(world, world.objects.countries);
const byContinent = new Map();
for (const item of countries.features) {
  const continent = countryContinents[String(item.id ?? "")];
  if (!continent) continue;
  if (!byContinent.has(continent)) byContinent.set(continent, []);
  byContinent.get(continent).push(item);
}

const continentLabels = [];
for (const [name, group] of byContinent) {
  const ranked = group
    .map((item) => ({ item, piece: largestPolygon(item.geometry) }))
    .filter((entry) => entry.piece)
    .sort((a, b) => geoArea(b.piece) - geoArea(a.piece));
  const host = ranked[0];
  if (!host) continue;
  let [longitude, latitude] = geoCentroid(host.piece);
  if (!geoContains(host.piece, [longitude, latitude])) {
    const [[west, south], [east, north]] = geoBounds(host.piece);
    longitude = (west + east) / 2;
    latitude = (south + north) / 2;
  }
  if (name === "Antarctica") {
    longitude = 78;
    latitude = -73.5;
  }
  continentLabels.push({ name, longitude: round(longitude), latitude: round(latitude) });
}

const capitals = [];
const seenCountry = new Set();
for (const item of places.features) {
  const kindName = item.properties.FEATURECLA;
  const kind = kindName === "Admin-0 capital" ? "country" : kindName === "Admin-1 capital" ? "region" : "";
  if (!kind) continue;
  const iso2 = String(item.properties.ISO_A2 || "").toUpperCase();
  if (kind === "country") {
    if (seenCountry.has(iso2)) continue;
    seenCountry.add(iso2);
  }
  const [longitude, latitude] = item.geometry.coordinates;
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) continue;
  capitals.push({
    name: item.properties.NAME,
    longitude: round(longitude),
    latitude: round(latitude),
    kind,
    iso2: /^[A-Z]{2}$/.test(iso2) ? iso2 : "",
  });
}

const lakeFeatures = [];
for (const item of lakes.features) {
  if (!item.geometry) continue;
  const area = geoArea(item);
  const named = Boolean(item.properties.name);
  if (!named && area < 0.00008) continue;
  if (area > 6) continue;
  const min = Number(item.properties.min_label);
  lakeFeatures.push({
    type: "Feature",
    properties: {
      name: item.properties.name || "",
      min: Number.isFinite(min) ? min : named ? 6 : 3,
    },
    geometry: item.geometry,
  });
}

let simplified = lakeFeatures;
try {
  let topo = topology({ collection: { type: "FeatureCollection", features: lakeFeatures } });
  topo = presimplify(topo);
  topo = simplify(topo, 0.0004);
  simplified = feature(topo, topo.objects.collection).features.filter((item) => item && item.geometry);
} catch {
  simplified = lakeFeatures;
}

const lakeCollection = {
  type: "FeatureCollection",
  features: simplified.map((item) => ({
    type: "Feature",
    properties: { name: item.properties?.name || "", min: item.properties?.min ?? 6 },
    geometry: item.geometry,
  })),
};

await writeFile(join(root, "public", "geo", "country-continents.json"), JSON.stringify(countryContinents));
await writeFile(join(root, "public", "geo", "continent-labels.json"), JSON.stringify(continentLabels));
await writeFile(join(root, "public", "geo", "capitals.json"), JSON.stringify(capitals));
await writeFile(join(root, "public", "geo", "lakes.json"), JSON.stringify(lakeCollection));

console.log(
  `continents ${Object.keys(countryContinents).length}, missing ${missing.length} ${missing.slice(0, 12).join("; ")}`,
);
console.log(`labels ${continentLabels.map((item) => item.name).join(", ")}`);
console.log(`capitals ${capitals.length}, lakes ${lakeCollection.features.length}, lake bytes ${JSON.stringify(lakeCollection).length}`);
