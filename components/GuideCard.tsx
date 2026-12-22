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
        <h1 id="map-intro-title">World map</h1>
        <p>Click a place to see a short list of news from that country. Zoom in to see more of the map.</p>
        <h2>How to use it</h2>
        <ul>
          <li>Drag the map to move it. Scroll, or pinch, to zoom.</li>
          <li>The whole world stays on one map. Zoomed out, you see the continents. Zoom in to see country borders and names.</li>
          <li>When the continents are showing, hover over a continent to see its name, then click it to zoom in.</li>
          <li>Hover over a country to see its name, then click on it to view it&apos;s information.</li>
          <li>Zoom in further to see countries&apos; smaller parts. After a country is selected, that closer zoom also shows capital cities and large bodies of water.</li>
          <li>Keep zooming past the closest map view to see cities and streets. Click a street to see that place in the side panel.</li>
          <li>The side panel shows only the last place you clicked.</li>
          <li>Turn on Terrain to see the land&apos;s highs and lows.</li>
          <li>Search an address to see the weather there and news from that country.</li>
          <li>The current temperature and weather are shown when you select a smaller part.</li>
          <li>Recent news is shown for the selected region.</li>
          <li>Click on the globe icon at any time to return to the main map screen.</li>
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
                  Weather data by{" "}
                  <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
                    Open-Meteo
                  </a>
                  . Temperature, conditions, today&apos;s high and low, and the local time zone.
                </p>
                <p>
                  Headlines from{" "}
                  <a href="https://urgent.news/" target="_blank" rel="noreferrer">
                    urgent.news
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
                  Country flags, and flags of the 50 United States, come from{" "}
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
