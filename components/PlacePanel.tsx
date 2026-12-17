"use client";

import type { Headline } from "@/lib/news";
import type { Weather } from "@/lib/weather";

type Load<T> = { status: "idle" | "loading" | "empty" | "error" } | { status: "ready"; data: T };

type PlacePanelProps = {
  countryName: string | null;
  stateName: string | null;
  showWorld: boolean;
  statesStatus: "hidden" | "loading" | "ready" | "missing" | "error";
  onWorld: () => void;
  weather: Load<Weather>;
  headlines: Load<Headline[]>;
  language: string;
  languages: string[];
  onLanguage: (language: string) => void;
};

function formatDegrees(value: number): string {
  return `${value.toFixed(1)}°C`;
}

export default function PlacePanel({
  countryName,
  stateName,
  showWorld,
  statesStatus,
  onWorld,
  weather,
  headlines,
  language,
  languages,
  onLanguage,
}: PlacePanelProps) {
  const placeLabel = stateName && countryName ? `${stateName}, ${countryName}` : countryName;
  const visibleHeadlines =
    headlines.status === "ready"
      ? headlines.data.filter((item) => item.language === language).slice(0, 5)
      : [];

  return (
    <section className="panel" aria-live="polite">
      {!countryName ? (
        <p className="prompt">Click a country.</p>
      ) : (
        <>
          <div className="panel-heading">
            <h2>{placeLabel}</h2>
            {showWorld ? (
              <button type="button" className="world-button" onClick={onWorld}>
                World
              </button>
            ) : null}
          </div>

          {statesStatus === "loading" ? <p className="status">Loading states…</p> : null}
          {statesStatus === "missing" ? (
            <p className="note">This country has no state or province map.</p>
          ) : null}
          {statesStatus === "error" ? (
            <p className="note">State boundaries did not load. Country weather and headlines are still shown.</p>
          ) : null}
          {statesStatus === "ready" && !stateName ? (
            <p className="note">Click a state or province.</p>
          ) : null}

          <h3>Weather</h3>
          {weather.status === "loading" ? <p className="status">Loading weather…</p> : null}
          {weather.status === "error" ? <p className="status">Weather is not available right now.</p> : null}
          {weather.status === "ready" ? (
            <div className="weather">
              <p className="temperature">{formatDegrees(weather.data.temperature)}</p>
              <p>{weather.data.conditions}</p>
              {weather.data.high !== null && weather.data.low !== null ? (
                <p>
                  High {formatDegrees(weather.data.high)} · Low {formatDegrees(weather.data.low)}
                </p>
              ) : null}
            </div>
          ) : null}
          <p className="credit">
            Weather data by{" "}
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              Open-Meteo
            </a>
            .
          </p>

          <h3>Headlines</h3>
          <p className="delay">Headlines can be several hours old.</p>
          {languages.length > 1 ? (
            <label className="language">
              Language
              <select value={language} onChange={(event) => onLanguage(event.target.value)}>
                {languages.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {headlines.status === "loading" ? <p className="status">Loading headlines…</p> : null}
          {headlines.status === "empty" || headlines.status === "error" ? (
            <p className="status">No headlines right now.</p>
          ) : null}
          {headlines.status === "ready" && visibleHeadlines.length === 0 ? (
            <p className="status">No headlines right now.</p>
          ) : null}
          {visibleHeadlines.length > 0 ? (
            <ul className="headlines">
              {visibleHeadlines.map((item) => (
                <li key={item.url}>
                  <a href={item.url} target="_blank" rel="noreferrer">
                    {item.title}
                  </a>
                  {item.domain ? <span className="domain">{item.domain}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="credit">
            Headlines from{" "}
            <a href="https://www.gdeltproject.org/" target="_blank" rel="noreferrer">
              the GDELT Project
            </a>
            .
          </p>
        </>
      )}
    </section>
  );
}
