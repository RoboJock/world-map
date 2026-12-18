import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { geoArea, geoCentroid } from "d3-geo";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cache = join(root, "scripts", "cache");
const smallWords = new Set(["of", "and", "the", "de", "del", "da", "do", "di", "la", "le", "el", "y", "du", "des"]);

function prettyName(name) {
  const trimmed = name.replace(/\s+/g, " ").trim();
  if (trimmed !== trimmed.toUpperCase()) return trimmed;
  return trimmed
    .toLowerCase()
    .split(" ")
    .map((word, index) => {
      if (index > 0 && smallWords.has(word)) return word;
      return word.replace(/(^|[-'])(\p{L})/gu, (match, separator, letter) => separator + letter.toUpperCase());
    })
    .join(" ");
}

function labelsFrom(collection) {
  const labels = [];
  for (const feature of collection.features) {
    const raw = feature.properties?.name;
    if (!raw || !feature.geometry) continue;
    const area = geoArea(feature);
    if (!Number.isFinite(area) || area <= 0 || area > 6) continue;
    const [longitude, latitude] = geoCentroid(feature);
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) continue;
    if (latitude < -85 || latitude > 85) continue;
    const min = Number(feature.properties.min_label);
    const max = Number(feature.properties.max_label);
    labels.push({
      name: prettyName(String(raw)),
      longitude: Math.round(longitude * 100) / 100,
      latitude: Math.round(latitude * 100) / 100,
      min: Number.isFinite(min) ? min : 4,
      max: Number.isFinite(max) ? max : 12,
      area,
    });
  }
  return labels;
}

const [marine, lakes] = await Promise.all([
  readFile(join(cache, "marine-10m.json"), "utf8").then(JSON.parse),
  readFile(join(cache, "lakes-10m.json"), "utf8").then(JSON.parse),
]);

const combined = [...labelsFrom(marine), ...labelsFrom(lakes)];
combined.sort((a, b) => b.area - a.area);
const kept = [];
for (const label of combined) {
  const duplicate = kept.some((other) => {
    if (other.name !== label.name) return false;
    const longitudeGap = Math.abs(other.longitude - label.longitude);
    const gap = Math.min(longitudeGap, 360 - longitudeGap);
    return gap < 8 && Math.abs(other.latitude - label.latitude) < 8;
  });
  if (!duplicate) kept.push(label);
}
kept.sort((a, b) => a.min - b.min || a.name.localeCompare(b.name));

const labelPoint = {
  "Arctic Ocean": { longitude: -8, latitude: 66 },
  "Southern Ocean": { longitude: -40, latitude: -62 },
};
const output = kept.map(({ name, longitude, latitude, min, max }) => ({
  name,
  longitude: labelPoint[name]?.longitude ?? longitude,
  latitude: labelPoint[name]?.latitude ?? latitude,
  min,
  max,
}));
await writeFile(join(root, "public", "geo", "water-labels.json"), JSON.stringify(output));
console.log(`water labels ${output.length}`);
