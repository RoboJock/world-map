"use client";

import type { Coordinates } from "@vnedyalk0v/react19-simple-maps";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { feature } from "topojson-client";
import type { Topology } from "topojson-specification";
import AddressSearch from "@/components/AddressSearch";
import GuessPanel from "@/components/GuessPanel";
import GuideCard from "@/components/GuideCard";
import InfoButton from "@/components/InfoButton";
import MapCanvas, { type MapCamera, type MapFocus } from "@/components/MapCanvas";
import type { PlaceHighlightTarget } from "@/components/PlaceHighlight";
import PlacePanel from "@/components/PlacePanel";
import { globePath } from "@/components/globeIcon";
import { reverseAddress, type AddressHit } from "@/lib/geocode";
import {
  continentChoices,
  countryChoices,
  guessMatches,
  kindLabel,
  loadGuessData,
  namedStates,
  pickItem,
  placeTargets,
  stateCountries,
  stateTarget,
  type GuessChoice,
  type GuessData,
  type GuessFilters,
  type GuessTarget,
} from "@/lib/guessPlace";
import { fetchHeadlines, type Headline } from "@/lib/news";
import { fetchTimeZone } from "@/lib/timeZone";
import { fetchWeather, type Weather } from "@/lib/weather";

const welcomeKey = "world-map-hide-welcome";

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="4" fill="currentColor" />
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.1 5.1l1.6 1.6M17.3 17.3l1.6 1.6M18.9 5.1l-1.6 1.6M6.7 17.3l-1.6 1.6" />
      </g>
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M14.5 3.2a8.2 8.2 0 1 0 6.3 13.2A7.2 7.2 0 0 1 14.5 3.2z" />
    </svg>
  );
}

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

type ViewSnapshot = {
  country: CountrySelection | null;
  address: AddressHit | null;
  stateName: string | null;
  states: FeatureCollection | null;
  statesStatus: "hidden" | "loading" | "ready" | "missing" | "error";
  weather: Load<Weather>;
  timeZone: Load<string>;
  headlines: Load<Headline[]>;
  language: string;
  camera: MapCamera | null;
};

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
  const [terrain, setTerrain] = useState(false);
  const [dayNight, setDayNight] = useState(false);
  const [camera, setCamera] = useState<MapCamera | null>(null);
  const [mapZoomed, setMapZoomed] = useState(false);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const focusToken = useRef(0);
  const streetPickAbort = useRef<AbortController | null>(null);
  const [stateIndex, setStateIndex] = useState<Set<string>>(new Set());
  const [mapReady, setMapReady] = useState<"loading" | "ready" | "error">("loading");
  const [country, setCountry] = useState<CountrySelection | null>(null);
  const [address, setAddress] = useState<AddressHit | null>(null);
  const [stateName, setStateName] = useState<string | null>(null);
  const [states, setStates] = useState<FeatureCollection | null>(null);
  const [stateCache, setStateCache] = useState<Record<string, FeatureCollection>>({});
  const stateCacheFlush = useRef(0);
  const [visibleIsos, setVisibleIsos] = useState<string[]>([]);
  const [statesStatus, setStatesStatus] = useState<"hidden" | "loading" | "ready" | "missing" | "error">("hidden");
  const [stateWeather, setStateWeather] = useState<Load<Weather>>({ status: "idle" });
  const [placeTime, setPlaceTime] = useState<Load<string>>({ status: "idle" });
  const [headlines, setHeadlines] = useState<Load<Headline[]>>({ status: "idle" });
  const [language, setLanguage] = useState("English");
  const [unit, setUnit] = useState<"C" | "F">("F");
  const [darkMode, setDarkMode] = useState(true);
  const [savedSkip, setSavedSkip] = useState(false);
  const [skipChecked, setSkipChecked] = useState(false);
  const [welcomeKnown, setWelcomeKnown] = useState(false);
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guessing, setGuessing] = useState(false);
  const [guessSetup, setGuessSetup] = useState(false);
  const [guessKind, setGuessKind] = useState<GuessChoice>("any");
  const [guessContinent, setGuessContinent] = useState("");
  const [guessIso, setGuessIso] = useState("");
  const [guessData, setGuessData] = useState<GuessData | null>(null);
  const [guessTarget, setGuessTarget] = useState<GuessTarget | null>(null);
  const [guessText, setGuessText] = useState("");
  const [guessesLeft, setGuessesLeft] = useState(3);
  const [guessMessage, setGuessMessage] = useState("");
  const [guessOver, setGuessOver] = useState(false);
  const guessToken = useRef(0);
  const [history, setHistory] = useState<ViewSnapshot[]>([]);
  const stateWeatherToken = useRef(0);
  const timeToken = useRef(0);
  const newsToken = useRef(0);
  const boundaryToken = useRef(0);
  const stateCacheRef = useRef<Record<string, FeatureCollection>>({});
  const stateLoads = useRef(new Map<string, Promise<FeatureCollection | null>>());
  const stateIndexRef = useRef(stateIndex);
  stateIndexRef.current = stateIndex;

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
    document.documentElement.dataset.theme = darkMode ? "dark" : "light";
  }, [darkMode]);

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
        setContinents(continentMap as Record<string, string>);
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

  function requestTimeZone(point: Point | null) {
    const token = timeToken.current + 1;
    timeToken.current = token;
    if (!point) {
      setPlaceTime({ status: "error" });
      return;
    }
    setPlaceTime({ status: "loading" });
    fetchTimeZone(point.latitude, point.longitude)
      .then((data) => {
        if (timeToken.current === token) setPlaceTime({ status: "ready", data });
      })
      .catch(() => {
        if (timeToken.current === token) setPlaceTime({ status: "error" });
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

  const countryIsos = useMemo(() => {
    const next: Record<string, string> = {};
    for (const [id, record] of Object.entries(meta)) {
      if (record.iso2) next[id] = record.iso2;
    }
    return next;
  }, [meta]);

  const countryIdByIso = useMemo(() => {
    const next: Record<string, string> = {};
    for (const [id, record] of Object.entries(meta)) {
      if (record.iso2) next[record.iso2] = id;
    }
    return next;
  }, [meta]);

  function tagStates(iso2: string, collection: FeatureCollection): FeatureCollection {
    const countryId = countryIdByIso[iso2] ?? "";
    return {
      type: "FeatureCollection",
      features: collection.features.map((feature) => ({
        ...feature,
        properties: { ...feature.properties, iso2, countryId },
      })),
    };
  }

  function rememberStates(iso2: string, collection: FeatureCollection) {
    stateCacheRef.current = { ...stateCacheRef.current, [iso2]: collection };
    if (stateCacheFlush.current) return;
    stateCacheFlush.current = window.setTimeout(() => {
      stateCacheFlush.current = 0;
      setStateCache(stateCacheRef.current);
    }, 40);
  }

  function fetchStates(iso2: string): Promise<FeatureCollection | null> {
    const cached = stateCacheRef.current[iso2];
    if (cached) return Promise.resolve(cached);
    const pending = stateLoads.current.get(iso2);
    if (pending) return pending;
    if (!iso2 || !stateIndexRef.current.has(iso2)) return Promise.resolve(null);
    const request = fetch(`/geo/admin1/${iso2}.json`)
      .then((response) => {
        if (!response.ok) throw new Error("Missing state file");
        return response.json();
      })
      .then((collection: FeatureCollection) => {
        if (!collection.features || collection.features.length < 2) return null;
        const tagged = tagStates(iso2, collection);
        rememberStates(iso2, tagged);
        return tagged;
      })
      .finally(() => {
        stateLoads.current.delete(iso2);
      });
    stateLoads.current.set(iso2, request);
    return request;
  }

  function loadStates(iso2: string) {
    const token = boundaryToken.current + 1;
    boundaryToken.current = token;
    if (!iso2 || !stateIndex.has(iso2)) {
      setStates(null);
      setStatesStatus("missing");
      return;
    }
    const cached = stateCacheRef.current[iso2];
    if (cached) {
      setStates(cached);
      setStatesStatus("ready");
      return;
    }
    setStates(null);
    setStatesStatus("loading");
    fetchStates(iso2)
      .then((collection) => {
        if (boundaryToken.current !== token) return;
        if (!collection) {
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

  const ensureVisibleStates = useCallback((isos: string[]) => {
    setVisibleIsos((current) => (current.join(",") === isos.join(",") ? current : isos));
  }, []);

  useEffect(() => {
    if (visibleIsos.length === 0) return;
    for (const iso of visibleIsos) void fetchStates(iso).catch(() => null);
  }, [stateIndex, visibleIsos]);

  const mapStates = useMemo(() => {
    const selectedIso = guessing ? (guessTarget?.iso2 ?? "") : (country?.iso2 ?? "");
    const features = [
      ...(states?.features ?? []),
      ...visibleIsos.flatMap((iso) => (iso === selectedIso ? [] : (stateCache[iso]?.features ?? []))),
    ];
    if (features.length === 0) return null;
    return { type: "FeatureCollection" as const, features };
  }, [country?.iso2, guessTarget?.iso2, guessing, stateCache, states, visibleIsos]);

  const rememberCamera = useCallback((next: MapCamera) => {
    setCamera(next);
    setMapZoomed(next.zoom > 1.05);
  }, []);

  const rememberZoom = useCallback((zoom: number) => {
    const zoomed = zoom > 1.05;
    setMapZoomed((current) => (current === zoomed ? current : zoomed));
  }, []);

  function requestFocus(next: MapFocus) {
    setFocus(next);
  }

  function focusTokenNext() {
    focusToken.current += 1;
    return focusToken.current;
  }

  function rememberView() {
    setHistory((current) => [
      ...current,
      {
        country,
        address,
        stateName,
        states,
        statesStatus,
        weather: stateWeather,
        timeZone: placeTime,
        headlines,
        language,
        camera,
      },
    ]);
  }

  function restoreView(view: ViewSnapshot) {
    boundaryToken.current += 1;
    stateWeatherToken.current += 1;
    timeToken.current += 1;
    newsToken.current += 1;
    setCountry(view.country);
    setAddress(view.address);
    setStateName(view.stateName);
    setStates(view.states);
    setStatesStatus(view.statesStatus);
    setStateWeather(view.weather);
    setPlaceTime(view.timeZone);
    setHeadlines(view.headlines);
    setLanguage(view.language);
    if (view.camera) requestFocus({ kind: "restore", camera: view.camera, token: focusTokenNext() });
    else requestFocus({ kind: "world", token: focusTokenNext() });
  }

  function onBack() {
    const previous = history[history.length - 1];
    if (!previous) return;
    setHistory((current) => current.slice(0, -1));
    restoreView(previous);
  }

  function onContinent(name: string) {
    rememberView();
    boundaryToken.current += 1;
    stateWeatherToken.current += 1;
    timeToken.current += 1;
    newsToken.current += 1;
    setAddress(null);
    setCountry(null);
    setStates(null);
    setStateName(null);
    setStateWeather({ status: "idle" });
    setPlaceTime({ status: "idle" });
    setHeadlines({ status: "idle" });
    setStatesStatus("hidden");
    requestFocus({ kind: "continent", name, token: focusTokenNext() });
  }

  function onCountry(feature: Feature<Geometry>, centroid: Coordinates | null) {
    rememberView();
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
    requestTimeZone(pointFrom(centroid));
    loadHeadlines(nextCountry.iso2);
    loadStates(nextCountry.iso2);
    requestFocus({ kind: "country", feature, token: focusTokenNext() });
  }

  function onState(feature: Feature<Geometry>, centroid: Coordinates | null) {
    rememberView();
    const iso2 = typeof feature.properties?.iso2 === "string" ? feature.properties.iso2 : country?.iso2 ?? "";
    const id = typeof feature.properties?.countryId === "string" ? feature.properties.countryId : country?.id ?? "";
    const record = meta[id];
    if (iso2 && (!country || country.iso2 !== iso2)) {
      stateWeatherToken.current += 1;
      setCountry({
        id,
        name: record?.name || country?.name || "Country",
        iso2,
      });
      setLanguage("English");
      loadHeadlines(iso2);
      loadStates(iso2);
    }
    setAddress(null);
    setStateName(featureName(feature, "State"));
    requestWeather(pointFrom(centroid));
    requestTimeZone(pointFrom(centroid));
    requestFocus({ kind: "state", feature, token: focusTokenNext() });
  }

  function countryFeature(id: string): Feature<Geometry> | null {
    if (!world || !id) return null;
    const object = world.objects.countries;
    if (!object) return null;
    const collection = feature(world, object) as FeatureCollection;
    return collection.features.find((item) => String(item.id ?? "") === id) ?? null;
  }

  function countryFeatures(): Feature<Geometry>[] {
    if (!world) return [];
    const object = world.objects.countries;
    if (!object) return [];
    return (feature(world, object) as FeatureCollection).features;
  }

  function guessFilters(): GuessFilters {
    return {
      kind: guessKind,
      continent: guessContinent,
      iso2: guessKind === "country" ? "" : guessIso,
    };
  }

  async function startGuessRound() {
    const token = guessToken.current + 1;
    guessToken.current = token;
    setGuessSetup(false);
    setGuessText("");
    setGuessesLeft(3);
    setGuessMessage("");
    setGuessOver(false);
    setGuessTarget(null);
    setAddress(null);
    setCountry(null);
    setStateName(null);
    setStateWeather({ status: "idle" });
    setPlaceTime({ status: "idle" });
    setHeadlines({ status: "idle" });

    const filters = guessFilters();
    let data = guessData;
    try {
      data = data ?? (await loadGuessData());
      if (guessToken.current !== token) return;
      setGuessData(data);
    } catch {
      if (guessToken.current !== token) return;
      setGuessSetup(true);
      setGuessMessage("Guessing is not available right now.");
      return;
    }

    const wantState = filters.kind === "state" || (filters.kind === "any" && Math.random() < 0.35);
    if (wantState) {
      const isos = stateCountries(data, filters, stateIndexRef.current);
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const iso2 = pickItem(isos);
        if (!iso2) break;
        try {
          const collection = await fetchStates(iso2);
          if (guessToken.current !== token || !collection) continue;
          const choice = pickItem(namedStates(collection));
          const continent =
            data.continents[Object.entries(data.meta).find(([, record]) => record.iso2 === iso2)?.[0] ?? ""] || "";
          const target = choice ? stateTarget(choice, iso2, continent) : null;
          if (!target) continue;
          setStates(collection);
          setStatesStatus("ready");
          setGuessTarget(target);
          if (target.feature) requestFocus({ kind: "state", feature: target.feature, token: focusTokenNext() });
          return;
        } catch {
          // Try another country if this state map does not load.
        }
      }
      if (filters.kind === "state") {
        setGuessSetup(true);
        setGuessMessage("No places match those choices.");
        return;
      }
    }

    const target = pickItem(placeTargets(data, filters));
    if (guessToken.current !== token) return;
    if (!target) {
      setGuessSetup(true);
      setGuessMessage("No places match those choices.");
      return;
    }
    setStates(null);
    setStatesStatus("hidden");
    setGuessTarget(target);
    if (target.kind === "country" && target.feature) {
      requestFocus({ kind: "country", feature: target.feature, token: focusTokenNext() });
      return;
    }
    requestFocus({ kind: "point", longitude: target.longitude, latitude: target.latitude, token: focusTokenNext() });
  }

  function startGuess() {
    setGuessing(true);
    setGuessSetup(true);
    setGuessTarget(null);
    setGuessMessage("");
    setGuessOver(false);
    setHistory([]);
    setAddress(null);
    setCountry(null);
    setStateName(null);
    setStates(null);
    setPlaceTime({ status: "idle" });
    requestFocus({ kind: "world", token: focusTokenNext() });
    void loadGuessData()
      .then((data) => setGuessData(data))
      .catch(() => setGuessMessage("Guessing is not available right now."));
  }

  function changeGuessFilters() {
    guessToken.current += 1;
    setGuessSetup(true);
    setGuessTarget(null);
    setGuessText("");
    setGuessMessage("");
    setGuessOver(false);
    setStates(null);
    requestFocus({ kind: "world", token: focusTokenNext() });
  }

  function submitGuess() {
    if (!guessTarget || guessOver) return;
    const text = guessText.trim();
    if (!text) return;
    if (guessMatches(text, guessTarget)) {
      setGuessOver(true);
      setGuessMessage(`Yes, that's ${guessTarget.name}.`);
      return;
    }
    const left = guessesLeft - 1;
    setGuessesLeft(left);
    setGuessText("");
    if (left <= 0) {
      setGuessOver(true);
      setGuessMessage(`It was ${guessTarget.name}.`);
      return;
    }
    setGuessMessage(`Not quite. ${left} ${left === 1 ? "guess" : "guesses"} left.`);
  }

  function exitGuess() {
    guessToken.current += 1;
    setGuessing(false);
    setGuessSetup(false);
    setGuessTarget(null);
    setGuessText("");
    setGuessMessage("");
    setGuessOver(false);
    setGuessesLeft(3);
    setCountry(null);
    setAddress(null);
    setStateName(null);
    setStates(null);
    setStatesStatus("hidden");
    setStateWeather({ status: "idle" });
    setPlaceTime({ status: "idle" });
    setHeadlines({ status: "idle" });
    requestFocus({ kind: "world", token: focusTokenNext() });
  }

  function showAddress(hit: AddressHit) {
    rememberView();
    stateWeatherToken.current += 1;
    const countryId = hit.kind === "country" ? hit.id.replace("random:country:", "") : "";
    const match = countryId
      ? ([countryId, meta[countryId]] as const)
      : Object.entries(meta).find(([, record]) => record.iso2 === hit.iso2);
    setAddress(hit);
    setCountry({ id: match?.[0] ?? "", name: hit.country || hit.label, iso2: hit.iso2 });
    setStateName(null);
    setLanguage("English");
    requestWeather({ latitude: hit.latitude, longitude: hit.longitude });
    requestTimeZone({ latitude: hit.latitude, longitude: hit.longitude });
    loadHeadlines(hit.iso2);
    loadStates(hit.iso2);
    return countryId;
  }

  function onAddress(hit: AddressHit) {
    const countryId = showAddress(hit);
    const shape = hit.kind === "country" ? countryFeature(countryId) : null;
    if (shape) requestFocus({ kind: "country", feature: shape, token: focusTokenNext() });
    else requestFocus({ kind: "point", longitude: hit.longitude, latitude: hit.latitude, token: focusTokenNext() });
  }

  async function onStreetPick(longitude: number, latitude: number) {
    streetPickAbort.current?.abort();
    const controller = new AbortController();
    streetPickAbort.current = controller;
    try {
      const hit = await reverseAddress(latitude, longitude, controller.signal, true);
      if (controller.signal.aborted || !hit) return;
      showAddress(hit);
    } catch {
      // A failed lookup leaves the panel as it was.
    }
  }

  function onWorld() {
    rememberView();
    boundaryToken.current += 1;
    stateWeatherToken.current += 1;
    timeToken.current += 1;
    newsToken.current += 1;
    setAddress(null);
    setCountry(null);
    setStates(null);
    setStateName(null);
    setStateWeather({ status: "idle" });
    setPlaceTime({ status: "idle" });
    setHeadlines({ status: "idle" });
    setStatesStatus("hidden");
    requestFocus({ kind: "world", token: focusTokenNext() });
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
  const welcomeOpen = welcomeKnown && !country && !savedSkip && !welcomeDismissed;
  const showGuide = welcomeOpen || guideOpen;
  const awayFromWorld = Boolean(country || mapZoomed);
  const highlight: PlaceHighlightTarget | null = useMemo(() => {
    if (guessing && guessTarget?.kind === "lake") return { kind: "lake", name: guessTarget.name };
    if (guessing && guessTarget) {
      return { kind: "mountain", latitude: guessTarget.latitude, longitude: guessTarget.longitude };
    }
    if (!address?.kind) return null;
    if (address.kind === "country") {
      const shape = countryFeature(address.id.replace("random:country:", ""));
      return shape ? { kind: "country", feature: shape } : null;
    }
    if (address.kind === "lake") return { kind: "lake", name: address.label };
    return { kind: "mountain", latitude: address.latitude, longitude: address.longitude };
  }, [address, guessTarget, guessing, world]);
  const streetMarker = useMemo(
    () =>
      address && address.kind !== "country"
        ? { longitude: address.longitude, latitude: address.latitude }
        : null,
    [address],
  );

  return (
    <div className="app">
      {mapReady === "error" ? (
        <p className="status">The map did not load.</p>
      ) : (
        <MapCanvas
          world={world}
          states={guessing ? states : mapStates}
          countryStates={states}
          countryIsos={countryIsos}
          continents={continents}
          selectedCountryId={guessing ? null : (country?.id ?? null)}
          selectedCountryIso={guessing ? (guessTarget?.iso2 ?? null) : (country?.iso2 ?? null)}
          selectedStateName={guessing ? null : stateName}
          highlight={highlight}
          hideNames={guessing}
          terrain={terrain}
          dayNight={dayNight}
          blocked={showGuide || guessing}
          camera={camera}
          focus={focus}
          onCamera={rememberCamera}
          onZoom={rememberZoom}
          onContinent={onContinent}
          onVisibleCountries={ensureVisibleStates}
          onCountry={onCountry}
          onState={onState}
          streetMarker={streetMarker}
          onStreetPick={onStreetPick}
          darkMode={darkMode}
        />
      )}
      {showGuide || guessing ? null : <AddressSearch shifted={Boolean(country)} onSelect={onAddress} />}
      {showGuide || !guessing ? null : (
        <GuessPanel
          setup={guessSetup}
          kind={guessKind}
          continent={guessContinent}
          iso2={guessKind === "country" ? "" : guessIso}
          continents={guessData ? continentChoices(guessData) : []}
          countries={guessData ? countryChoices(guessData, guessContinent) : []}
          value={guessText}
          guessesLeft={guessesLeft}
          message={guessMessage}
          over={guessOver}
          prompt={guessTarget ? `Type the ${kindLabel(guessTarget.kind)} name` : "Type the place name"}
          onKind={(kind) => {
            setGuessKind(kind);
            if (kind === "country") setGuessIso("");
          }}
          onContinent={(continent) => {
            setGuessContinent(continent);
            setGuessIso("");
          }}
          onCountry={setGuessIso}
          onStart={() => void startGuessRound()}
          onChangeFilters={changeGuessFilters}
          onChange={setGuessText}
          onGuess={submitGuess}
          onAgain={() => void startGuessRound()}
          onExit={exitGuess}
        />
      )}
      {showGuide ? null : (
        <div className="map-toggles">
          {guessing ? null : (
            <button type="button" className="terrain-toggle" onClick={startGuess}>
              Guess the place
            </button>
          )}
          <button
            type="button"
            className={dayNight ? "terrain-toggle on" : "terrain-toggle"}
            aria-pressed={dayNight}
            onClick={() => setDayNight((current) => !current)}
          >
            Day / night
          </button>
          <button
            type="button"
            className={terrain ? "terrain-toggle on" : "terrain-toggle"}
            aria-pressed={terrain}
            onClick={() => setTerrain((current) => !current)}
          >
            Terrain
          </button>
          <button
            type="button"
            className="theme-toggle"
            aria-pressed={darkMode}
            aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            onClick={() => setDarkMode((current) => !current)}
          >
            {darkMode ? <MoonIcon /> : <SunIcon />}
          </button>
        </div>
      )}
      {!showGuide && !guessing && (history.length > 0 || awayFromWorld) ? (
        <div className="map-nav">
          {history.length > 0 ? (
            <button type="button" className="world-button back-button" onClick={onBack} aria-label="Go back">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M14.5 5.5 L8 12 L14.5 18.5" />
              </svg>
              <span className="world-tip">Go back</span>
            </button>
          ) : null}
          {awayFromWorld ? (
            <button type="button" className="world-button" onClick={onWorld} aria-label="Return to the world map">
              <svg viewBox="0 0 64 64" aria-hidden="true">
                <path className="earth-land" fillRule="evenodd" d={globePath} />
              </svg>
              <span className="world-tip">Return to the world map</span>
            </button>
          ) : null}
        </div>
      ) : null}
      {country && !guessing ? (
        <PlacePanel
          countryName={address ? address.country || address.label : country.name}
          countryIso2={country.iso2}
          stateName={address ? null : stateName}
          title={address?.label ?? null}
          flagName={address?.region ?? null}
          showWeather={Boolean(address)}
          showWorld={false}
          statesStatus={statesStatus}
          onWorld={onWorld}
          weather={shownWeather}
          timeZone={placeTime}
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
