import { countryNewsNames } from "./countryNewsNames";

export type Headline = {
  title: string;
  url: string;
  domain: string;
  language: string;
};

type UrgentStory = {
  title?: string;
  source?: { name?: string; url?: string };
};

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function mentionsName(title: string, name: string): boolean {
  const needle = normalize(name).trim();
  if (needle.length < 2) return false;
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(needle)}([^\\p{L}\\p{N}]|$)`, "u");
  return pattern.test(normalize(title));
}

function namesFor(code: string, countryName: string): string[] {
  const names = new Set(countryNewsNames[code] ?? []);
  if (countryName.trim()) names.add(countryName.trim());
  return [...names];
}

function mentionsAny(title: string, names: string[]): boolean {
  return names.some((name) => mentionsName(title, name));
}

export function headlineFitsCountry(title: string, countryCode: string, countryName = ""): boolean {
  const code = countryCode.trim().toUpperCase();
  const selected = namesFor(code, countryName);
  if (mentionsAny(title, selected)) return true;
  for (const [iso2, names] of Object.entries(countryNewsNames)) {
    if (iso2 === code) continue;
    if (mentionsAny(title, names)) return false;
  }
  return true;
}

export async function fetchHeadlines(countryCode: string, countryName = ""): Promise<Headline[]> {
  const code = countryCode.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return [];

  const url = new URL(`https://urgent.news/api/geo/${code}.json`);
  url.searchParams.set("limit", "15");

  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (response.status === 404) return [];
  if (!response.ok) {
    throw new Error("Headline request failed");
  }

  const body = (await response.json()) as { stories?: UrgentStory[] | null };
  if (!Array.isArray(body.stories)) return [];

  return body.stories
    .map((story) => ({
      title: story.title?.trim() ?? "",
      url: story.source?.url?.trim() ?? "",
      domain: story.source?.name?.trim() ?? "",
      // urgent.news returns the headline in English, including translated titles.
      language: "English",
    }))
    .filter((story) => story.title && story.url.startsWith("https://") && headlineFitsCountry(story.title, code, countryName));
}
