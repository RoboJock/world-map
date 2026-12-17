export type Headline = {
  title: string;
  url: string;
  domain: string;
  language: string;
};

type GdeltArticle = {
  title?: string;
  url?: string;
  domain?: string;
  language?: string;
};

export async function fetchHeadlines(countryCode: string): Promise<Headline[]> {
  const url = new URL("https://api.gdeltproject.org/api/v2/doc/doc");
  url.searchParams.set("query", `sourcecountry:${countryCode}`);
  url.searchParams.set("mode", "artlist");
  url.searchParams.set("maxrecords", "15");
  url.searchParams.set("format", "json");
  url.searchParams.set("timespan", "7d");

  const response = await fetch(url, { signal: AbortSignal.timeout(25000) });
  if (!response.ok) {
    throw new Error("Headline request failed");
  }
  const text = await response.text();
  if (!text.trim().startsWith("{")) {
    throw new Error("Headline request was refused");
  }
  const body = JSON.parse(text) as { articles?: GdeltArticle[] | null };
  if (!Array.isArray(body.articles)) return [];

  return body.articles
    .map((article) => ({
      title: article.title?.trim() ?? "",
      url: article.url?.trim() ?? "",
      domain: article.domain?.trim() ?? "",
      language: article.language?.trim() || "English",
    }))
    .filter((article) => article.title && article.url.startsWith("https://"));
}
