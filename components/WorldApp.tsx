"use client";

import type { Coordinates } from "@vnedyalk0v/react19-simple-maps";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Topology } from "topojson-specification";
import AddressSearch from "@/components/AddressSearch";
import GuideCard from "@/components/GuideCard";
import InfoButton from "@/components/InfoButton";
import MapCanvas from "@/components/MapCanvas";
import PlacePanel from "@/components/PlacePanel";
import { globePath } from "@/components/globeIcon";
import type { AddressHit } from "@/lib/geocode";
import { fetchHeadlines, type Headline } from "@/lib/news";
import { fetchWeather, type Weather } from "@/lib/weather";

const welcomeKey = "world-map-hide-welcome";

type CountryMeta = {
  iso2: string;
  name: string;
};

type Load<T> = { status: "idle" | "loading" | "empty" | "error" } | { status: "ready"; data: T };

type CountrySelection = {
  id: string;
  name: string;
  iso2: string;
};

type Point = { latitude: number; longitude: number };

function featureName(feature: Feature<Geometry>, fallback: string): string {
  const properties = feature.properties;
  if (properties && typeof properties.name === "string" && properties.name) return properties.name;
  return fallback;
}

function pointFrom(centroid: Coordinates | null): Point | null {
  if (!centroid) return null;
  const [longitude, latitude] = centroid;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90) return null;
  const wrapped = ((((longitude + 180) % 360) + 360) % 360) - 180;
  return { latitude, longitude: wrapped };
}

function languagesIn(headlines: Headline[]): string[] {
  const found = new Set(headlines.map((item) => item.language).filter(Boolean));
  return [...found].sort((a, b) => {
    if (a.toLowerCase() === "english") return -1;
    if (b.toLowerCase() === "english") return 1;
    return a.localeCompare(b);
  });
}

export default function WorldApp() {
  const [world, setWorld] = useState<Topology | null>(null);
  const [meta, setMeta] = useState<Record<string, CountryMeta>>({});
  const [continents, setContinents] = useState<Record<string, string>>({});
  const [continent, setContinent] = useState<string | null>(null);
  const [terrain, setTerrain] = useState(false);
  const [stateIndex, setStateIndex] = useState<Set<string>>(new Set());
  const [mapReady, setMapReady] = useState<"loading" | "ready" | "error">("loading");
  const [country, setCountry] = useState<CountrySelection | null>(null);
  const [address, setAddress] = useState<AddressHit | null>(null);
  const [stateName, setStateName] = useState<string | null>(null);
  const [states, setStates] = useState<FeatureCollection | null>(null);
  const [statesStatus, setStatesStatus] = useState<"hidden" | "loading" | "ready" | "missing" | "error">("hidden");
  const [stateWeather, setStateWeather] = useState<Load<Weather>>({ status: "idle" });
  const [headlines, setHeadlines] = useState<Load<Headline[]>>({ status: "idle" });
  const [language, setLanguage] = useState("English");
  const [unit, setUnit] = useState<"C" | "F">("C");
  const [savedSkip, setSavedSkip] = useState(false);
  const [skipChecked, setSkipChecked] = useState(false);
  const [welcomeKnown, setWelcomeKnown] = useState(false);
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const stateWeatherToken = useRef(0);
  const newsToken = useRef(0);
  const boundaryToken = useRef(0);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(welcomeKey) === "1";
      setSavedSkip(saved);
      setSkipChecked(saved);
    } catch {
      setSavedSkip(false);
      setSkipChecked(false);
    }
    setWelcomeKnown(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/geo/countries.json").then((response) => {
        if (!response.ok) throw new Error("countries");
        return response.json();
      }),
      fetch("/geo/meta.json").then((response) => {
        if (!response.ok) throw new Error("meta");
        return response.json();
      }),
      fetch("/geo/admin1/index.json").then((response) => {
        if (!response.ok) throw new Error("index");
        return response.json();
      }),
      fetch("/geo/country-continents.json").then((response) => {
        if (!response.ok) throw new Error("continents");
        return response.json();
      }),
    ])
      .then(([countries, countryMeta, index, continentMap]) => {
        if (cancelled) return;
        setWorld(countries as Topology);
        setMeta(countryMeta as Record<string, CountryMeta>);
        setStateIndex(new Set(index as string[]));
        setContinents(continentMap as Record<string, string>);
        setMapReady("ready");
      })
      .catch(() => {
        if (!cancelled) setMapReady("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const languages = useMemo(
    () => (headlines.status === "ready" ? languagesIn(headlines.data) : []),
    [headlines],
  );
  const activeLanguage = languages.includes(language)
    ? language
    : languages.find((item) => item.toLowerCase() === "english") || languages[0] || "English";

  function requestWeather(point: Point | null) {
    const token = stateWeatherToken.current + 1;
    stateWeatherToken.current = token;
    if (!point) {
      setStateWeather({ status: "error" });
      return;
    }
    setStateWeather({ status: "loading" });
    fetchWeather(point.latitude, point.longitude)
      .then((data) => {
        if (stateWeatherToken.current === token) setStateWeather({ status: "ready", data });
      })
      .catch(() => {
        if (stateWeatherToken.current === token) setStateWeather({ status: "error" });
      });
  }

  function loadHeadlines(code: string) {
    const token = newsToken.current + 1;
    newsToken.current = token;
    if (!code) {
      setHeadlines({ status: "empty" });
      return;
    }
    setHeadlines({ status: "loading" });
    fetchHeadlines(code)
      .then((data) => {
        if (newsToken.current !== token) return;
        setHeadlines(data.length ? { status: "ready", data } : { status: "empty" });
      })
      .catch(() => {
        if (newsToken.current === token) setHeadlines({ status: "error" });
      });
  }

  function loadStates(iso2: string) {
    const token = boundaryToken.current + 1;
    boundaryToken.current = token;
    if (!iso2 || !stateIndex.has(iso2)) {
      setStates(null);
      setStatesStatus("missing");
      return;
    }
    setStates(null);
    setStatesStatus("loading");
    fetch(`/geo/admin1/${iso2}.json`)
      .then((response) => {
        if (!response.ok) throw new Error("Missing state file");
        return response.json();
      })
      .then((collection: FeatureCollection) => {
        if (boundaryToken.current !== token) return;
        if (!collection.features || collection.features.length < 2) {
          setStates(null);
          setStatesStatus("missing");
          return;
        }
        setStates(collection);
        setStatesStatus("ready");
      })
      .catch(() => {
        if (boundaryToken.current !== token) return;
        setStates(null);
        setStatesStatus("error");
      });
  }

  function onCountry(feature: Feature<Geometry>, centroid: Coordinates | null) {
    const id = String(feature.id ?? "");
    const record = meta[id];
    const nextCountry = {
      id,
      name: record?.name || featureName(feature, "Country"),
      iso2: record?.iso2 ?? "",
    };
    stateWeatherToken.current += 1;
    setAddress(null);
    setCountry(nextCountry);
    setStateName(null);
    setStateWeather({ status: "idle" });
    setLanguage("English");
    if (continents[id]) setContinent(continents[id]);
    loadHeadlines(nextCountry.iso2);
    loadStates(nextCountry.iso2);
  }

  function onState(feature: Feature<Geometry>, centroid: Coordinates | null) {
    setAddress(null);
    setStateName(featureName(feature, "State"));
    requestWeather(pointFrom(centroid));
  }

  function onAddress(hit: AddressHit) {
    boundaryToken.current += 1;
    stateWeatherToken.current += 1;
    setAddress(hit);
    setCountry({ id: "", name: hit.country || hit.label, iso2: hit.iso2 });
    setStateName(null);
    setStates(null);
    setStateWeather({ status: "idle" });
    setStatesStatus("hidden");
    setLanguage("English");
    const match = Object.entries(meta).find(([, record]) => record.iso2 === hit.iso2);
    if (match && continents[match[0]]) setContinent(continents[match[0]]);
    requestWeather({ latitude: hit.latitude, longitude: hit.longitude });
    loadHeadlines(hit.iso2);
  }

  function onContinent(name: string) {
    boundaryToken.current += 1;
    stateWeatherToken.current += 1;
    newsToken.current += 1;
    setContinent(name);
    setAddress(null);
    setCountry(null);
    setStates(null);
    setStateName(null);
    setStateWeather({ status: "idle" });
    setHeadlines({ status: "idle" });
    setStatesStatus("hidden");
  }

  function onWorld() {
    boundaryToken.current += 1;
    stateWeatherToken.current += 1;
    newsToken.current += 1;
    setAddress(null);
    setCountry(null);
    setContinent(null);
    setStates(null);
    setStateName(null);
    setStateWeather({ status: "idle" });
    setHeadlines({ status: "idle" });
    setStatesStatus("hidden");
  }

  function rememberWelcome() {
    try {
      if (skipChecked) window.localStorage.setItem(welcomeKey, "1");
      else window.localStorage.removeItem(welcomeKey);
    } catch {
      // The guide still closes if the browser will not store the choice.
    }
    setSavedSkip(skipChecked);
    setWelcomeDismissed(true);
    setGuideOpen(false);
  }

  const shownWeather = stateWeather;
  const isoById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const [id, record] of Object.entries(meta)) map[id] = record.iso2;
    return map;
  }, [meta]);
  const welcomeOpen = welcomeKnown && !country && !continent && !savedSkip && !welcomeDismissed;
  const showGuide = welcomeOpen || guideOpen;

  return (
    <div className="app">
      {mapReady === "error" ? (
        <p className="status">The map did not load.</p>
      ) : (
        <MapCanvas
          world={world}
          continents={continents}
          continent={continent}
          states={states}
          selectedCountryId={country?.id ?? null}
          selectedCountryIso={country?.iso2 ?? null}
          isoById={isoById}
          selectedStateName={stateName}
          terrain={terrain}
          blocked={showGuide}
          onContinent={onContinent}
          onCountry={onCountry}
          onState={onState}
        />
      )}
      {showGuide ? null : <AddressSearch shifted={Boolean(country)} onSelect={onAddress} />}
      {showGuide ? null : (
        <button
          type="button"
          className={terrain ? "terrain-toggle on" : "terrain-toggle"}
          aria-pressed={terrain}
          onClick={() => setTerrain((current) => !current)}
        >
          Terrain
        </button>
      )}
      {continent && !country && !showGuide ? (
        <button type="button" className="world-button continent-globe" onClick={onWorld} aria-label="Return to the world map">
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <path className="earth-land" fillRule="evenodd" d={globePath} />
          </svg>
          <span className="world-tip">Return to the world map</span>
        </button>
      ) : null}
      {country ? (
        <PlacePanel
          countryName={address ? address.country || address.label : country.name}
          countryIso2={country.iso2}
          stateName={address ? null : stateName}
          title={address?.label ?? null}
          flagName={address?.region ?? null}
          showWeather={Boolean(address)}
          showWorld={!address && (statesStatus === "ready" || statesStatus === "loading")}
          statesStatus={statesStatus}
          onWorld={onWorld}
          weather={shownWeather}
          unit={unit}
          onToggleUnit={() => setUnit((current) => (current === "C" ? "F" : "C"))}
          headlines={headlines}
          language={activeLanguage}
          languages={languages}
          onLanguage={setLanguage}
        />
      ) : null}
      {showGuide ? null : <InfoButton onClick={() => setGuideOpen(true)} />}
      {showGuide ? (
        <GuideCard
          actionLabel={welcomeOpen && !guideOpen ? "Choose a location" : "Close"}
          onAction={rememberWelcome}
          skip={skipChecked}
          onSkipChange={setSkipChecked}
          showSources={guideOpen}
        />
      ) : null}
    </div>
  );
}
