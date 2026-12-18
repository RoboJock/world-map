import regionFlags from "./regionFlags.json";

const regions = regionFlags as Record<string, Record<string, string>>;

export function countryFlagUrl(iso2: string | null | undefined): string | null {
  const code = (iso2 || "").trim().toLowerCase();
  if (!/^[a-z]{2}$/.test(code)) return null;
  return `https://flagcdn.com/w80/${code}.png`;
}

export function regionFlagUrl(iso2: string | null | undefined, name: string | null | undefined): string | null {
  const country = (iso2 || "").trim().toUpperCase();
  const place = (name || "").trim();
  if (!country || !place) return null;
  const code = regions[country]?.[place];
  if (!code) return null;
  const match = code.match(/^([A-Z]{2})-([A-Z0-9]{1,3})$/);
  if (!match) return null;
  // Flagpedia has small pictures of the 50 states. Washington, D.C. is not in that set.
  if (match[1] === "US" && match[2] !== "DC") {
    return `https://flagcdn.com/w80/us-${match[2].toLowerCase()}.png`;
  }
  return `https://cdn.jsdelivr.net/gh/amckenna41/iso3166-flags@main/iso3166-2-flags/${match[1]}/${code}.svg`;
}
