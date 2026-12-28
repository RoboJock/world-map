import { readFileSync, writeFileSync } from "node:fs";

const meta = JSON.parse(readFileSync("public/geo/meta.json", "utf8"));
const aliases = {
  US: ["United States", "United States of America", "USA", "U.S.", "U.S.A.", "America"],
  GB: ["United Kingdom", "UK", "U.K.", "Britain", "England", "Scotland", "Wales"],
  AE: ["United Arab Emirates", "UAE", "U.A.E."],
  KR: ["South Korea", "Korea"],
  KP: ["North Korea"],
  RU: ["Russia", "Russian", "Россия"],
  CN: ["China", "Chinese", "Китай"],
  BR: ["Brazil", "Brasil", "Brasileiro", "Brasileira"],
  CU: ["Cuba", "Cuban", "Havana", "Куба", "Кубе", "Кубу"],
  CZ: ["Czechia", "Czech Republic"],
  CD: ["Dem. Rep. Congo", "Democratic Republic of the Congo", "DR Congo"],
  CG: ["Congo"],
  CI: ["Côte d'Ivoire", "Ivory Coast"],
  SZ: ["Swaziland", "Eswatini"],
  MK: ["Macedonia", "North Macedonia"],
  BA: ["Bosnia and Herz.", "Bosnia"],
  CF: ["Central African Rep.", "Central African Republic"],
  DO: ["Dominican Rep.", "Dominican Republic"],
  SS: ["S. Sudan", "South Sudan"],
  EH: ["W. Sahara", "Western Sahara"],
  TL: ["Timor-Leste", "East Timor"],
  MM: ["Myanmar", "Burma"],
  NL: ["Netherlands", "Holland"],
  ZA: ["South Africa"],
  SA: ["Saudi Arabia"],
  TW: ["Taiwan"],
  NZ: ["New Zealand"],
};

const rows = Object.values(meta)
  .map((record) => {
    const names = new Set([record.name, ...(aliases[record.iso2] || [])]);
    return [record.iso2, [...names]];
  })
  .sort((a, b) => a[0].localeCompare(b[0]));

const body = rows.map(([iso, names]) => `  ${iso}: ${JSON.stringify(names)},`).join("\n");
writeFileSync("lib/countryNewsNames.ts", `export const countryNewsNames: Record<string, string[]> = {\n${body}\n};\n`);
console.log("wrote", rows.length);
