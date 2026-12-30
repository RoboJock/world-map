"use client";

import { useState } from "react";

type GuideCardProps = {
  actionLabel: string;
  onAction: () => void;
  skip: boolean;
  onSkipChange: (skip: boolean) => void;
  showSources: boolean;
};

export default function GuideCard({ actionLabel, onAction, skip, onSkipChange, showSources }: GuideCardProps) {
  const [sourcesOpen, setSourcesOpen] = useState(false);

  return (
    <div className="map-veil guide-veil">
      <section className="map-intro" role="dialog" aria-modal="true" aria-labelledby="map-intro-title">
        <h1 id="map-intro-title">Terraview</h1>
        <p>Click a place to see weather and news. Zoom in to see more of the map.</p>
        <h2>How it works</h2>
        <ul>
          <li>Drag to move. Scroll or pinch to zoom.</li>
          <li>Click a continent, country, or smaller part to zoom in and view its information.</li>
          <li>Keep zooming to see capitals, water, cities, and streets.</li>
          <li>Use the search bar to find a location more quickly.</li>
          <li>Terrain view lets you see mountainous areas. The globe button on the top left returns to the world view.</li>
        </ul>
        {showSources ? (
          <>
            <h2>
              <button
                type="button"
                className="source-toggle"
                aria-expanded={sourcesOpen}
                onClick={() => setSourcesOpen((open) => !open)}
              >
                <svg className="fold-caret" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M6 3.5 L12 8 L6 12.5 Z" />
                </svg>
                How we populate our information
              </button>
            </h2>
            {sourcesOpen ? (
              <div className="source-copy">
                <p>
                  Continent, country, and state shapes, lake outlines, and capital cities are from{" "}
                  <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">
                    Natural Earth
                  </a>
                  , simplified for the web.
                </p>
                <p>
                  Terrain shading uses elevation data from{" "}
                  <a href="https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/topography-bathymetry-maps/" target="_blank" rel="noreferrer">
                    NASA Earth Observatory
                  </a>
                  .
                </p>
                <p>
                  Land cover colors come from{" "}
                  <a href="https://esa-worldcover.org/" target="_blank" rel="noreferrer">
                    ESA WorldCover
                  </a>
                  , 2021.
                </p>
                <p>
                  Weather data from{" "}
                  <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
                    Open-Meteo
                  </a>{" "}
                  includes temperature, conditions, today&apos;s high and low, and the local time zone.
                </p>
                <p>
                  Headlines come from{" "}
                  <a href="https://urgent.news/" target="_blank" rel="noreferrer">
                    urgent.news
                  </a>
                  . Some headlines are translated into English, including some from{" "}
                  <a href="https://mymemory.translated.net/" target="_blank" rel="noreferrer">
                    MyMemory
                  </a>
                  . They can be several hours old.
                </p>
                <p>
                  Address search uses{" "}
                  <a href="https://photon.komoot.io/" target="_blank" rel="noreferrer">
                    Photon
                  </a>{" "}
                  and OpenStreetMap.
                </p>
                <p>
                  The street map comes from{" "}
                  <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">
                    OpenFreeMap
                  </a>
                  , built on map data from{" "}
                  <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                    OpenStreetMap
                  </a>{" "}
                  contributors.
                </p>
                <p>
                  Country flags and flags of the 50 United States come from{" "}
                  <a href="https://flagcdn.com/" target="_blank" rel="noreferrer">
                    Flagpedia
                  </a>
                  . Flags for other states, provinces, and similar areas come from the{" "}
                  <a href="https://github.com/amckenna41/iso3166-flags" target="_blank" rel="noreferrer">
                    ISO 3166 flag set
                  </a>
                  . If a place has no flag of its own, the country flag is shown.
                </p>
              </div>
            ) : null}
          </>
        ) : null}
        <div className="map-intro-actions">
          <button type="button" className="map-intro-button" onClick={onAction}>
            {actionLabel}
          </button>
          <label className="map-intro-skip">
            <input type="checkbox" checked={skip} onChange={(event) => onSkipChange(event.target.checked)} />
            Don&apos;t show this again.
          </label>
        </div>
      </section>
    </div>
  );
}
