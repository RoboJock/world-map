import { readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const geo = JSON.parse(await readFile(join(root, "scripts", "cache", "admin1.json"), "utf8"));
const csv = await readFile(join(root, "scripts", "cache", "flag-codes.csv"), "utf8");
const flags = new Set(
  csv
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split(",")[0].trim())
    .filter(Boolean),
);

const iso3Fallback = {
  FRA: "FR",
  NOR: "NO",
  XKX: "XK",
  KOS: "XK",
  SOL: "SO",
  CYN: "CY",
  SDS: "SS",
};

function iso2Of(properties) {
  const iso2 = String(properties.iso_a2 || "").trim().toUpperCase();
  if (iso2.length === 2 && iso2 !== "-99") return iso2;
  const iso3 = String(properties.adm0_a3 || "").trim().toUpperCase();
  return iso3Fallback[iso3] || "";
}

function cleanCode(raw) {
  const code = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/~.*$/, "");
  return /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(code) ? code : "";
}

const byCountry = {};
const conflicts = new Set();
for (const feature of geo.features) {
  const properties = feature.properties || {};
  const iso2 = iso2Of(properties);
  const name = String(properties.name || properties.name_en || "").trim();
  const code = cleanCode(properties.iso_3166_2);
  if (!iso2 || !name || !code || !flags.has(code)) continue;
  byCountry[iso2] ||= {};
  if (byCountry[iso2][name] && byCountry[iso2][name] !== code) {
    conflicts.add(`${iso2}\0${name}`);
  } else {
    byCountry[iso2][name] = code;
  }
}
for (const key of conflicts) {
  const [iso2, name] = key.split("\0");
  delete byCountry[iso2][name];
}

const adminDir = join(root, "public", "geo", "admin1");
const files = (await readdir(adminDir)).filter((file) => file.endsWith(".json") && file !== "index.json");
const shipped = {};
let kept = 0;
for (const file of files) {
  const iso2 = file.replace(/\.json$/, "");
  if (!byCountry[iso2]) continue;
  const data = JSON.parse(await readFile(join(adminDir, file), "utf8"));
  const names = new Set(data.features.map((feature) => feature.properties?.name).filter(Boolean));
  const row = {};
  for (const [name, code] of Object.entries(byCountry[iso2])) {
    if (!names.has(name)) continue;
    row[name] = code;
    kept += 1;
  }
  if (Object.keys(row).length) shipped[iso2] = row;
}

const ordered = {};
for (const iso2 of Object.keys(shipped).sort()) {
  ordered[iso2] = Object.fromEntries(Object.entries(shipped[iso2]).sort((a, b) => a[0].localeCompare(b[0])));
}

await writeFile(join(root, "lib", "regionFlags.json"), `${JSON.stringify(ordered)}\n`);
console.log(`countries ${Object.keys(ordered).length}, regions ${kept}, conflicts dropped ${conflicts.size}`);
