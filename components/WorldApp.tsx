"use client";

import type { Coordinates } from "@vnedyalk0v/react19-simple-maps";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Topology } from "topojson-specification";
import MapCanvas from "@/components/MapCanvas";
import PlacePanel from "@/components/PlacePanel";
import { fetchHeadlines, type Headline } from "@/lib/news";
import { fetchWeather, type Weather } from "@/lib/weather";

type CountryMeta = {
  iso2: string;
  name: string;
  gdelt: string;
};

type Load<T> = { status: "idle" | "loading" | "empty" | "error" } | { status: "ready"; data: T };

type CountrySelection = {
  id: string;
  name: string;
  iso2: string;
  gdelt: string;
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
  const [stateIndex, setStateIndex] = useState<Set<string>>(new Set());
  const [mapReady, setMapReady] = useState<"loading" | "ready" | "error">("loading");
  const [country, setCountry] = useState<CountrySelection | null>(null);
  const [stateName, setStateName] = useState<string | null>(null);
  const [states, setStates] = useState<FeatureCollection | null>(null);
  const [statesStatus, setStatesStatus] = useState<"hidden" | "loading" | "ready" | "missing" | "error">("hidden");
  const [countryWeather, setCountryWeather] = useState<Load<Weather>>({ status: "idle" });
  const [stateWeather, setStateWeather] = useState<Load<Weather>>({ status: "idle" });
  const [headlines, setHeadlines] = useState<Load<Headline[]>>({ status: "idle" });
  const [language, setLanguage] = useState("English");
  const countryWeatherToken = useRef(0);
  const stateWeatherToken = useRef(0);
  const newsToken = useRef(0);
  const boundaryToken = useRef(0);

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
    ])
      .then(([countries, countryMeta, index]) => {
        if (cancelled) return;
        setWorld(countries as Topology);
        setMeta(countryMeta as Record<string, CountryMeta>);
        setStateIndex(new Set(index as string[]));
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

  function requestWeather(point: Point | null, target: "country" | "state") {
    const tokenRef = target === "country" ? countryWeatherToken : stateWeatherToken;
    const setTarget = target === "country" ? setCountryWeather : setStateWeather;
    const token = tokenRef.current + 1;
    tokenRef.current = token;
    if (!point) {
      setTarget({ status: "error" });
      return;
    }
    setTarget({ status: "loading" });
    fetchWeather(point.latitude, point.longitude)
      .then((data) => {
        if (tokenRef.current === token) setTarget({ status: "ready", data });
      })
      .catch(() => {
        if (tokenRef.current === token) setTarget({ status: "error" });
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
      gdelt: record?.gdelt || record?.iso2 || "",
    };
    stateWeatherToken.current += 1;
    setCountry(nextCountry);
    setStateName(null);
    setStateWeather({ status: "idle" });
    setLanguage("English");
    requestWeather(pointFrom(centroid), "country");
    loadHeadlines(nextCountry.gdelt);
    loadStates(nextCountry.iso2);
  }

  function onState(feature: Feature<Geometry>, centroid: Coordinates | null) {
    setStateName(featureName(feature, "State"));
    requestWeather(pointFrom(centroid), "state");
  }

  function onWorld() {
    boundaryToken.current += 1;
    stateWeatherToken.current += 1;
    setStates(null);
    setStateName(null);
    setStateWeather({ status: "idle" });
    setStatesStatus("hidden");
  }

  function onClose() {
    boundaryToken.current += 1;
    stateWeatherToken.current += 1;
    countryWeatherToken.current += 1;
    newsToken.current += 1;
    setCountry(null);
    setStateName(null);
    setStates(null);
    setStateWeather({ status: "idle" });
    setCountryWeather({ status: "idle" });
    setHeadlines({ status: "idle" });
    setStatesStatus("hidden");
    setLanguage("English");
  }

  const shownWeather = stateName ? stateWeather : countryWeather;

  return (
    <div className="app">
      {mapReady === "error" ? (
        <p className="status">The map did not load.</p>
      ) : (
        <MapCanvas
          world={world}
          states={states}
          selectedCountryId={country?.id ?? null}
          selectedStateName={stateName}
          showPrompt={!country}
          onCountry={onCountry}
          onState={onState}
        />
      )}
      {country ? (
        <PlacePanel
          countryName={country.name}
          stateName={stateName}
          showWorld={statesStatus === "ready" || statesStatus === "loading"}
          statesStatus={statesStatus}
          onWorld={onWorld}
          onClose={onClose}
          weather={shownWeather}
          headlines={headlines}
          language={activeLanguage}
          languages={languages}
          onLanguage={setLanguage}
        />
      ) : null}
      <footer className="site-footer">
        <p>Headlines can be several hours old. Country and state shapes are from Natural Earth, simplified for the web.</p>
      </footer>
    </div>
  );
}
