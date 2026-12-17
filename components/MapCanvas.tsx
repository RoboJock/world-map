"use client";

import {
  ComposableMap,
  Geographies,
  Geography,
  createCoordinates,
  getGeographyCentroid,
  type Coordinates,
} from "@vnedyalk0v/react19-simple-maps";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { useMemo } from "react";
import type { Topology } from "topojson-specification";
import { featuresForFit, fitMercator } from "@/lib/fitMap";

export const MAP_WIDTH = 800;
export const MAP_HEIGHT = 420;

type MapCanvasProps = {
  world: Topology | null;
  states: FeatureCollection | null;
  selectedCountryId: string | null;
  selectedStateName: string | null;
  onCountry: (feature: Feature<Geometry>, point: Coordinates | null) => void;
  onState: (feature: Feature<Geometry>, point: Coordinates | null) => void;
};

function featureName(feature: Feature<Geometry>): string {
  const name = feature.properties && "name" in feature.properties ? feature.properties.name : "";
  return typeof name === "string" && name ? name : "Place";
}

export default function MapCanvas({
  world,
  states,
  selectedCountryId,
  selectedStateName,
  onCountry,
  onState,
}: MapCanvasProps) {
  const fitted = useMemo(() => {
    if (!states) return null;
    return fitMercator(
      { type: "FeatureCollection", features: featuresForFit(states) },
      MAP_WIDTH,
      MAP_HEIGHT,
    );
  }, [states]);
  const showingStates = Boolean(states && fitted);
  const geography = showingStates ? states : world;
  const projection = showingStates ? "geoMercator" : "geoEqualEarth";
  const projectionConfig = fitted
    ? { scale: fitted.scale, center: fitted.center }
    : { scale: 155, center: createCoordinates(10, 0) };

  return (
    <div className="map-frame">
      {geography ? (
        <ComposableMap
          width={MAP_WIDTH}
          height={MAP_HEIGHT}
          projection={projection}
          projectionConfig={projectionConfig}
          aria-label={showingStates ? "State and province map" : "World map"}
        >
          <Geographies geography={geography}>
            {({ geographies }) =>
              geographies.map((geo) => {
                const name = featureName(geo);
                const selected = showingStates
                  ? name === selectedStateName
                  : String(geo.id ?? "") === selectedCountryId;
                const choose = (point: Coordinates | null | undefined) => {
                  const next = point ?? getGeographyCentroid(geo);
                  if (showingStates) onState(geo, next);
                  else onCountry(geo, next);
                };
                return (
                  <Geography
                    key={geo.rsmKey}
                    geography={geo}
                    tabIndex={0}
                    role="button"
                    aria-label={name}
                    aria-pressed={selected}
                    className={selected ? "land selected" : "land"}
                    onClick={(_event, data) => choose(data?.centroid)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter" && event.key !== " ") return;
                      event.preventDefault();
                      choose(getGeographyCentroid(geo));
                    }}
                    style={{
                      default: { fill: selected ? "var(--selected)" : "var(--land)" },
                      hover: { fill: "var(--hover)" },
                      pressed: { fill: "var(--selected)" },
                    }}
                  />
                );
              })
            }
          </Geographies>
        </ComposableMap>
      ) : (
        <p className="status">Loading map…</p>
      )}
    </div>
  );
}
