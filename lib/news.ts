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

export async function fetchHeadlines(countryCode: string): Promise<Headline[]> {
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
    .filter((story) => story.title && story.url.startsWith("https://"));
}
