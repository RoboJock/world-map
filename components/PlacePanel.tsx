"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { countryFlagUrl, regionFlagUrl } from "@/lib/flags";
import type { Headline } from "@/lib/news";
import { formatClock, formatUtcOffset, formatZoneAbbreviation } from "@/lib/timeZone";
import type { Weather } from "@/lib/weather";
import { globePath } from "./globeIcon";

export type TempUnit = "C" | "F";

type Load<T> = { status: "idle" | "loading" | "empty" | "error" } | { status: "ready"; data: T };

type PlacePanelProps = {
  countryName: string | null;
  countryIso2: string | null;
  stateName: string | null;
  title?: string | null;
  flagName?: string | null;
  showWeather?: boolean;
  showWorld: boolean;
  statesStatus: "hidden" | "loading" | "ready" | "missing" | "error";
  onWorld: () => void;
  weather: Load<Weather>;
  timeZone: Load<string>;
  unit: TempUnit;
  onToggleUnit: () => void;
  headlines: Load<Headline[]>;
};

function PlaceClock({ timeZone }: { timeZone: string }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const abbreviation = formatZoneAbbreviation(now, timeZone);

  return (
    <div className="place-time">
      <p>
        <span>{abbreviation ? `Local time ${abbreviation}` : "Local time"}</span>
        <strong>{formatClock(now, timeZone)}</strong>
      </p>
      <p>
        <span>{formatUtcOffset(now, timeZone)}</span>
        <strong>{formatClock(now, "UTC")}</strong>
      </p>
    </div>
  );
}

function formatDegrees(value: number, unit: TempUnit): string {
  const shown = unit === "F" ? (value * 9) / 5 + 32 : value;
  return `${shown.toFixed(1)}°${unit}`;
}

export default function PlacePanel({
  countryName,
  countryIso2,
  stateName,
  title = null,
  flagName = null,
  showWeather = false,
  showWorld,
  statesStatus,
  onWorld,
  weather,
  timeZone,
  unit,
  onToggleUnit,
  headlines,
}: PlacePanelProps) {
  const [panelOpen, setPanelOpen] = useState(true);
  const [newsOpen, setNewsOpen] = useState(true);
  const [newsMore, setNewsMore] = useState(false);
  const [originalOpen, setOriginalOpen] = useState<Record<string, boolean>>({});
  const [failedFlag, setFailedFlag] = useState<string | null>(null);
  const nameRef = useRef<HTMLSpanElement>(null);
  const placeLabel = title || (stateName && countryName ? `${stateName}, ${countryName}` : countryName);
  const regionFlag = regionFlagUrl(countryIso2, flagName || stateName);
  const countryFlag = countryFlagUrl(countryIso2);
  const flagSrc =
    regionFlag && failedFlag !== regionFlag
      ? regionFlag
      : countryFlag && failedFlag !== countryFlag
        ? countryFlag
        : null;
  const collapsedFlag = countryFlag && failedFlag !== countryFlag ? countryFlag : null;

  useEffect(() => {
    setPanelOpen(true);
    setFailedFlag(null);
    setNewsMore(false);
    setOriginalOpen({});
  }, [countryName, stateName, title]);

  useLayoutEffect(() => {
    const name = nameRef.current;
    const heading = name?.parentElement;
    if (!name || !heading) return;
    const fit = () => {
      const styles = getComputedStyle(heading);
      const gap = parseFloat(styles.columnGap || styles.gap) || 0;
      let used = 0;
      let siblings = 0;
      for (const child of heading.children) {
        if (child === name) continue;
        used += child.getBoundingClientRect().width;
        siblings += 1;
      }
      const available = heading.clientWidth - used - gap * siblings;
      if (available <= 0) return;
      const previous = name.style.fontSize;
      name.style.fontSize = "";
      const max = parseFloat(getComputedStyle(name).fontSize);
      name.style.fontSize = previous;
      const probe = document.createElement("span");
      probe.style.font = getComputedStyle(name).font;
      probe.style.fontSize = `${max}px`;
      probe.style.fontWeight = "700";
      probe.style.whiteSpace = "nowrap";
      probe.style.position = "absolute";
      probe.style.visibility = "hidden";
      probe.textContent = name.textContent;
      document.body.appendChild(probe);
      let size = max;
      while (probe.scrollWidth > available && size > 13) {
        size -= 0.5;
        probe.style.fontSize = `${size}px`;
      }
      probe.remove();
      const next = size < max - 0.1 ? `${size}px` : "";
      if (name.style.fontSize !== next) name.style.fontSize = next;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(heading);
    observer.observe(name);
    return () => observer.disconnect();
  }, [panelOpen, placeLabel, flagSrc]);
  const visibleHeadlines = headlines.status === "ready" ? headlines.data.slice(0, 5) : [];

  return (
    <section className={panelOpen ? "panel" : "panel collapsed"} aria-live="polite">
      <button
        type="button"
        className="panel-collapse"
        aria-expanded={panelOpen}
        aria-label={panelOpen ? "Collapse panel" : "Expand panel"}
        onClick={() => setPanelOpen((open) => !open)}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d={panelOpen ? "M10 3.5 L5 8 L10 12.5" : "M6 3.5 L11 8 L6 12.5"} />
        </svg>
      </button>
      {!countryName ? (
        <p className="prompt">Click a country.</p>
      ) : panelOpen ? (
        <div className="panel-body">
          <div className="panel-heading">
            <h2 className="place-title">
              {flagSrc ? (
                <img
                  className="place-flag"
                  src={flagSrc}
                  alt=""
                  onError={() => setFailedFlag(flagSrc)}
                />
              ) : null}
              <span className="place-name" ref={nameRef}>
                {placeLabel}
              </span>
            </h2>
            <div className="panel-actions">
              {showWorld ? (
                <button type="button" className="world-button" onClick={onWorld} aria-label="Return to the world map">
                  <svg viewBox="0 0 64 64" aria-hidden="true">
                    <path className="earth-land" fillRule="evenodd" d={globePath} />
                  </svg>
                  <span className="world-tip">Return to the world map</span>
                </button>
              ) : null}
            </div>
          </div>

          {statesStatus === "loading" ? <p className="status">Loading states…</p> : null}
          {statesStatus === "missing" ? (
            <p className="note">This country has no state or province map.</p>
          ) : null}
          {statesStatus === "error" ? (
            <p className="note">State boundaries did not load. Headlines are still shown.</p>
          ) : null}
          {statesStatus === "ready" && !stateName ? (
            <p className="note">Click a state or province.</p>
          ) : null}

          <h3>Time</h3>
          {timeZone.status === "loading" || timeZone.status === "idle" ? (
            <p className="status">Loading time…</p>
          ) : null}
          {timeZone.status === "error" || timeZone.status === "empty" ? (
            <p className="status">Time is not available right now.</p>
          ) : null}
          {timeZone.status === "ready" ? <PlaceClock timeZone={timeZone.data} /> : null}

          {showWeather || stateName ? (
            <>
              <div className="weather-heading">
                <h3>Weather</h3>
                <button
                  type="button"
                  className="unit-button"
                  onClick={onToggleUnit}
                  aria-label={unit === "C" ? "Switch to Fahrenheit" : "Switch to Celsius"}
                >
                  {unit === "C" ? "°F" : "°C"}
                </button>
              </div>
              {weather.status === "loading" ? <p className="status">Loading weather…</p> : null}
              {weather.status === "error" ? <p className="status">Weather is not available right now.</p> : null}
              {weather.status === "ready" ? (
                <div className="weather">
                  <p className="temperature">{formatDegrees(weather.data.temperature, unit)}</p>
                  <p>{weather.data.conditions}</p>
                  {weather.data.high !== null && weather.data.low !== null ? (
                    <p>
                      High {formatDegrees(weather.data.high, unit)} · Low {formatDegrees(weather.data.low, unit)}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}

          <div className="news-heading">
            <h3>
              <button
                type="button"
                className="news-toggle"
                aria-expanded={newsOpen}
                onClick={() => setNewsOpen((open) => !open)}
              >
                <svg className="fold-caret" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M6 3.5 L12 8 L6 12.5 Z" />
                </svg>
                Relevant news
              </button>
            </h3>
            <button type="button" className="news-info" aria-label="Headlines can be several hours old.">
              i
              <span className="news-tip" role="tooltip">
                Headlines can be several hours old.
              </span>
            </button>
          </div>
          {newsOpen ? (
            <>
              {headlines.status === "loading" ? <p className="status">Loading headlines…</p> : null}
              {headlines.status === "empty" || headlines.status === "error" ? (
                <p className="status">No headlines right now.</p>
              ) : null}
              {headlines.status === "ready" && visibleHeadlines.length === 0 ? (
                <p className="status">No headlines right now.</p>
              ) : null}
              {visibleHeadlines.length > 0 ? (
                <>
                  <ul className="headlines">
                    {(newsMore ? visibleHeadlines : visibleHeadlines.slice(0, 2)).map((item) => {
                      const showOriginal = Boolean(item.translated && item.originalTitle && originalOpen[item.url]);
                      return (
                        <li key={item.url}>
                          <a href={item.url} target="_blank" rel="noreferrer">
                            {showOriginal ? item.originalTitle : item.title}
                          </a>
                          {item.domain ? <span className="domain">{item.domain}</span> : null}
                          {item.translated ? (
                            <p className="headline-note">
                              <span>
                                {item.originalLanguage ? `Translated from ${item.originalLanguage}` : "Translated"}
                              </span>
                              {item.originalTitle ? (
                                <button
                                  type="button"
                                  className="headline-original"
                                  onClick={() =>
                                    setOriginalOpen((current) => ({ ...current, [item.url]: !current[item.url] }))
                                  }
                                >
                                  {showOriginal ? "Show English" : "Show original"}
                                </button>
                              ) : null}
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                  {visibleHeadlines.length > 2 ? (
                    <button type="button" className="show-more" onClick={() => setNewsMore((open) => !open)}>
                      {newsMore ? "Show less" : "Show more"}
                    </button>
                  ) : null}
                </>
              ) : null}
            </>
          ) : null}
        </div>
      ) : (
        <button
          type="button"
          className="panel-flag"
          aria-label={placeLabel ? `Show ${placeLabel}` : "Expand panel"}
          onClick={() => setPanelOpen(true)}
        >
          {collapsedFlag ? (
            <img
              className="place-flag"
              src={collapsedFlag}
              alt=""
              onError={() => setFailedFlag(collapsedFlag)}
            />
          ) : null}
        </button>
      )}
    </section>
  );
}
