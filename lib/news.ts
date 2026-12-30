import { countryNewsNames } from "./countryNewsNames";

export type Headline = {
  title: string;
  url: string;
  domain: string;
  translated: boolean;
  originalTitle: string | null;
  originalLanguage: string | null;
};

type UrgentStory = {
  title?: string;
  source?: { name?: string; url?: string };
  original_language?: string | null;
  machine_translated?: boolean;
};

type MemoryResponse = {
  responseStatus?: number | string;
  quotaFinished?: boolean;
  responseData?: {
    translatedText?: string;
    detectedLanguage?: string;
  };
};

const translationCache = new Map<string, string>();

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

function languageName(code: string | null | undefined): string | null {
  const base = code?.trim().toLowerCase().split("-")[0] ?? "";
  if (!base) return null;
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(base) ?? base;
  } catch {
    return base;
  }
}

function hasNonLatin(text: string): boolean {
  return /[^\p{Script=Latin}\p{M}\p{N}\p{P}\p{Z}\p{S}]/u.test(text);
}

function englishWordCount(text: string): number {
  return text.match(/\b(the|and|of|to|in|for|on|with|from|that|this|is|are|was|were|has|have|will|after|over|into|about)\b/gi)?.length ?? 0;
}

function looksEnglish(text: string): boolean {
  if (hasNonLatin(text) || /[¿¡]/.test(text)) return false;
  return englishWordCount(text) >= 2;
}

async function askMemory(text: string, pair: string): Promise<MemoryResponse | null> {
  const cached = translationCache.get(`${pair}\n${text}`);
  if (cached) {
    return { responseStatus: 200, responseData: { translatedText: cached } };
  }
  const url = new URL("https://api.mymemory.translated.net/get");
  url.searchParams.set("q", text);
  url.searchParams.set("langpair", pair);
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const body = (await response.json()) as MemoryResponse;
    const translated = body.responseData?.translatedText?.trim();
    if (translated) translationCache.set(`${pair}\n${text}`, translated);
    return body;
  } catch {
    return null;
  }
}

async function englishHeadline(story: UrgentStory): Promise<Headline | null> {
  const title = story.title?.trim() ?? "";
  const url = story.source?.url?.trim() ?? "";
  const domain = story.source?.name?.trim() ?? "";
  if (!title || !url.startsWith("https://")) return null;

  if (story.machine_translated) {
    const originalLanguage = languageName(story.original_language);
    let originalTitle: string | null = null;
    if (story.original_language) {
      const body = await askMemory(title, `en|${story.original_language}`);
      const back = body?.responseData?.translatedText?.trim() ?? "";
      if (back && normalize(back) !== normalize(title)) originalTitle = back;
    }
    return { title, url, domain, translated: true, originalTitle, originalLanguage };
  }

  if (looksEnglish(title)) {
    return { title, url, domain, translated: false, originalTitle: null, originalLanguage: null };
  }

  const body = await askMemory(title, "autodetect|en");
  if (!body || body.quotaFinished) return null;
  const status = Number(body.responseStatus);
  if (status === 403) {
    return { title, url, domain, translated: false, originalTitle: null, originalLanguage: null };
  }
  if (status !== 200) return null;

  const translated = body.responseData?.translatedText?.trim() ?? "";
  const detected = body.responseData?.detectedLanguage ?? "";
  if (!translated) return null;
  if (detected.toLowerCase().startsWith("en") || normalize(translated) === normalize(title)) {
    return { title, url, domain, translated: false, originalTitle: null, originalLanguage: null };
  }
  return {
    title: translated,
    url,
    domain,
    translated: true,
    originalTitle: title,
    originalLanguage: languageName(detected),
  };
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

  const prepared = await Promise.all(body.stories.map((story) => englishHeadline(story)));
  return prepared.filter((story): story is Headline => {
    if (!story) return false;
    if (headlineFitsCountry(story.title, code, countryName)) return true;
    return Boolean(story.originalTitle && headlineFitsCountry(story.originalTitle, code, countryName));
  });
}
