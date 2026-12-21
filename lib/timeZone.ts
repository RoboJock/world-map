export async function fetchTimeZone(latitude: number, longitude: number): Promise<string> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", latitude.toFixed(4));
  url.searchParams.set("longitude", longitude.toFixed(4));
  url.searchParams.set("current", "temperature_2m");
  url.searchParams.set("timezone", "auto");

  const response = await fetch(url);
  if (!response.ok) throw new Error("Time zone request failed");
  const body = (await response.json()) as { timezone?: string };
  const timeZone = body.timezone?.trim() || "";
  if (!timeZone) throw new Error("Time zone response was incomplete");
  return timeZone;
}

export function formatClock(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  }).format(now);
}

export function formatUtcOffset(now: Date, timeZone: string): string {
  const label =
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "longOffset",
    })
      .formatToParts(now)
      .find((part) => part.type === "timeZoneName")?.value || "";
  const match = label.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  if (!match) return "UTC +0:00";
  const hours = String(Number(match[2]));
  const minutes = match[3] || "00";
  return `UTC ${match[1]}${hours}:${minutes}`;
}

const zoneAbbreviations: Record<string, string> = {
  "Alaska Daylight Time": "AKDT",
  "Alaska Standard Time": "AKST",
  "Arabian Standard Time": "AST",
  "Argentina Standard Time": "ART",
  "Atlantic Daylight Time": "ADT",
  "Atlantic Standard Time": "AST",
  "Australian Central Daylight Time": "ACDT",
  "Australian Central Standard Time": "ACST",
  "Australian Eastern Daylight Time": "AEDT",
  "Australian Eastern Standard Time": "AEST",
  "Australian Western Standard Time": "AWST",
  "Bangladesh Standard Time": "BDT",
  "Brasilia Standard Time": "BRT",
  "British Summer Time": "BST",
  "Central Africa Time": "CAT",
  "Central Daylight Time": "CDT",
  "Central European Standard Time": "CET",
  "Central European Summer Time": "CEST",
  "Central Standard Time": "CST",
  "Chatham Daylight Time": "CHADT",
  "Chatham Standard Time": "CHAST",
  "Chile Standard Time": "CLT",
  "Chile Summer Time": "CLST",
  "China Standard Time": "CST",
  "Colombia Standard Time": "COT",
  "East Africa Time": "EAT",
  "Eastern Daylight Time": "EDT",
  "Eastern European Standard Time": "EET",
  "Eastern European Summer Time": "EEST",
  "Eastern Standard Time": "EST",
  "Fernando de Noronha Standard Time": "FNT",
  "Fiji Standard Time": "FJT",
  "Greenwich Mean Time": "GMT",
  "Gulf Standard Time": "GST",
  "Hawaii-Aleutian Daylight Time": "HDT",
  "Hawaii-Aleutian Standard Time": "HST",
  "Hong Kong Standard Time": "HKT",
  "India Standard Time": "IST",
  "Indochina Time": "ICT",
  "Iran Standard Time": "IRST",
  "Irish Standard Time": "IST",
  "Israel Daylight Time": "IDT",
  "Israel Standard Time": "IST",
  "Japan Standard Time": "JST",
  "Korean Standard Time": "KST",
  "Moscow Standard Time": "MSK",
  "Mountain Daylight Time": "MDT",
  "Mountain Standard Time": "MST",
  "Myanmar Time": "MMT",
  "Nepal Time": "NPT",
  "New Zealand Daylight Time": "NZDT",
  "New Zealand Standard Time": "NZST",
  "Newfoundland Daylight Time": "NDT",
  "Newfoundland Standard Time": "NST",
  "Pacific Daylight Time": "PDT",
  "Pacific Standard Time": "PST",
  "Pakistan Standard Time": "PKT",
  "Peru Standard Time": "PET",
  "Philippine Standard Time": "PHT",
  "Singapore Standard Time": "SGT",
  "South Africa Standard Time": "SAST",
  "Türkiye Standard Time": "TRT",
  "West Africa Time": "WAT",
  "Western European Standard Time": "WET",
  "Western European Summer Time": "WEST",
  "Western Indonesia Time": "WIB",
};

function zoneName(now: Date, timeZone: string, style: "short" | "long"): string {
  return (
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: style,
    })
      .formatToParts(now)
      .find((part) => part.type === "timeZoneName")?.value || ""
  );
}

export function formatZoneAbbreviation(now: Date, timeZone: string): string {
  const short = zoneName(now, timeZone, "short");
  if (/^[A-Z]{2,5}$/.test(short)) return short;
  const long = zoneName(now, timeZone, "long");
  if (zoneAbbreviations[long]) return zoneAbbreviations[long];
  const initials = long
    .split(/[\s-]+/)
    .map((word) => word[0] || "")
    .join("")
    .toUpperCase();
  return /^[A-Z]{2,5}$/.test(initials) ? initials : "";
}
