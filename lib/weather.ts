export type Weather = {
  temperature: number;
  high: number | null;
  low: number | null;
  conditions: string;
};

const conditionsByCode: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Rime fog",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Dense drizzle",
  56: "Light freezing drizzle",
  57: "Freezing drizzle",
  61: "Light rain",
  63: "Rain",
  65: "Heavy rain",
  66: "Light freezing rain",
  67: "Freezing rain",
  71: "Light snow",
  73: "Snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Light rain showers",
  81: "Rain showers",
  82: "Heavy rain showers",
  85: "Light snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with hail",
  99: "Thunderstorm with heavy hail",
};

export function weatherConditions(code: number): string {
  return conditionsByCode[code] ?? "Unknown conditions";
}

export async function fetchWeather(latitude: number, longitude: number): Promise<Weather> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", latitude.toFixed(4));
  url.searchParams.set("longitude", longitude.toFixed(4));
  url.searchParams.set("current", "temperature_2m,weather_code");
  url.searchParams.set("daily", "temperature_2m_max,temperature_2m_min");
  url.searchParams.set("forecast_days", "1");
  url.searchParams.set("timezone", "auto");

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Weather request failed");
  }
  const body = (await response.json()) as {
    current?: { temperature_2m?: number; weather_code?: number };
    daily?: { temperature_2m_max?: number[]; temperature_2m_min?: number[] };
  };
  const temperature = body.current?.temperature_2m;
  const code = body.current?.weather_code;
  if (typeof temperature !== "number" || typeof code !== "number") {
    throw new Error("Weather response was incomplete");
  }
  const high = body.daily?.temperature_2m_max?.[0];
  const low = body.daily?.temperature_2m_min?.[0];
  return {
    temperature,
    high: typeof high === "number" ? high : null,
    low: typeof low === "number" ? low : null,
    conditions: weatherConditions(code),
  };
}
