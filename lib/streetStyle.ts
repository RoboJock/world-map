import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";

const styleUrl = "https://tiles.openfreemap.org/styles/liberty";

// City and regional street-map zooms keep the earlier palette.
// The lighter city / greener woods look starts once streets are readable.
const streetStart = 13.8;
const streetEnd = 15.2;

type Palette = {
  land: string;
  sea: string;
  park: string;
  wood: string;
  farmland: string;
  urban: string;
  ice: string;
  sand: string;
  building: string;
  buildingEdge: string;
  minorRoad: string;
  majorRoad: string;
  motorway: string;
  casing: string;
  rail: string;
  countryBorder: string;
  stateBorder: string;
  label: string;
  labelHalo: string;
  minorLabel: string;
  waterLabel: string;
};

const classicLight: Palette = {
  land: "#d5e3b4",
  sea: "#8ec8e6",
  park: "#c3dba0",
  wood: "#c3dba0",
  farmland: "#d5e3b4",
  urban: "#c6d3a8",
  ice: "#eef4f2",
  sand: "#e9e3b8",
  building: "#c6d3a8",
  buildingEdge: "#b3c293",
  minorRoad: "#fbfaf3",
  majorRoad: "#f6efcf",
  motorway: "#f0d9a2",
  casing: "rgba(110, 128, 90, 0.55)",
  rail: "rgba(90, 100, 80, 0.55)",
  countryBorder: "#f7f4ea",
  stateBorder: "rgba(110, 120, 100, 0.6)",
  label: "#14384f",
  labelHalo: "rgba(255, 255, 255, 0.9)",
  minorLabel: "#3c4d58",
  waterLabel: "#1d4f6e",
};

const streetLight: Palette = {
  land: "#d5e3b4",
  sea: "#8ec8e6",
  park: "#c5ddb0",
  wood: "#b7d48a",
  farmland: "#dce8b4",
  urban: "#f4f3ef",
  ice: "#eef4f2",
  sand: "#e9e3b8",
  building: "#e4e1da",
  buildingEdge: "#d0ccc4",
  minorRoad: "#ffffff",
  majorRoad: "#f3e3b0",
  motorway: "#f6d48a",
  casing: "rgba(130, 132, 126, 0.72)",
  rail: "rgba(120, 122, 116, 0.55)",
  countryBorder: "#f7f4ea",
  stateBorder: "rgba(110, 120, 100, 0.6)",
  label: "#14384f",
  labelHalo: "rgba(255, 255, 255, 0.9)",
  minorLabel: "#3c4d58",
  waterLabel: "#1d4f6e",
};

const classicDark: Palette = {
  land: "#3f6b45",
  sea: "#1b567c",
  park: "#3a6a40",
  wood: "#3a6a40",
  farmland: "#3f6b45",
  urban: "#365c3c",
  ice: "rgba(220, 235, 240, 0.28)",
  sand: "#566640",
  building: "#365c3c",
  buildingEdge: "#2d4f33",
  minorRoad: "rgba(225, 232, 215, 0.5)",
  majorRoad: "#b8b07a",
  motorway: "#d1b56c",
  casing: "rgba(10, 25, 15, 0.55)",
  rail: "rgba(200, 210, 195, 0.4)",
  countryBorder: "rgba(244, 248, 236, 0.95)",
  stateBorder: "rgba(214, 226, 206, 0.45)",
  label: "#e7f4fc",
  labelHalo: "rgba(6, 22, 38, 0.78)",
  minorLabel: "#cfdde4",
  waterLabel: "#cfe8f7",
};

const streetDark: Palette = {
  land: "#3f6b45",
  sea: "#1b567c",
  park: "#3a6a40",
  wood: "#2f5c38",
  farmland: "#456e42",
  urban: "#5c6764",
  ice: "rgba(220, 235, 240, 0.28)",
  sand: "#566640",
  building: "#6d7874",
  buildingEdge: "#4e5854",
  minorRoad: "rgba(232, 234, 230, 0.72)",
  majorRoad: "#c4b57a",
  motorway: "#d4b56a",
  casing: "rgba(12, 16, 14, 0.7)",
  rail: "rgba(200, 210, 195, 0.4)",
  countryBorder: "rgba(244, 248, 236, 0.95)",
  stateBorder: "rgba(214, 226, 206, 0.45)",
  label: "#e7f4fc",
  labelHalo: "rgba(6, 22, 38, 0.78)",
  minorLabel: "#e4eef3",
  waterLabel: "#cfe8f7",
};

const urbanClasses = [
  "residential",
  "commercial",
  "industrial",
  "retail",
  "garages",
  "railway",
  "suburb",
  "quarter",
  "neighbourhood",
  "military",
  "bus_station",
  "parking",
  "school",
  "university",
  "kindergarten",
  "college",
  "hospital",
  "library",
];

const dropped = new Set([
  "natural_earth",
  "building-3d",
  "landcover_wetland",
  "road_area_pattern",
  "poi_r20",
  "poi_r7",
  "poi_r1",
  "park_outline",
]);

let baseStyle: Promise<StyleSpecification> | null = null;

function loadBase(): Promise<StyleSpecification> {
  baseStyle ??= fetch(styleUrl).then((response) => {
    if (!response.ok) throw new Error("Street style did not load");
    return response.json() as Promise<StyleSpecification>;
  });
  baseStyle.catch(() => {
    baseStyle = null;
  });
  return baseStyle;
}

type Paint = Record<string, unknown>;
type Blend = string | ExpressionSpecification;

function fadeColor(from: string, to: string): Blend {
  if (from === to) return from;
  return ["interpolate", ["linear"], ["zoom"], streetStart, from, streetEnd, to];
}

function fadeNumber(from: number, to: number): number | ExpressionSpecification {
  if (from === to) return from;
  return ["interpolate", ["linear"], ["zoom"], streetStart, from, streetEnd, to];
}

function landFill(id: string, classic: Palette, street: Palette): Paint {
  if (id.includes("ice")) {
    return { "fill-color": fadeColor(classic.ice, street.ice), "fill-opacity": 0.7 };
  }
  if (id.includes("sand")) {
    return { "fill-color": fadeColor(classic.sand, street.sand), "fill-opacity": 0.6 };
  }
  if (id.includes("wood")) {
    return {
      "fill-color": fadeColor(classic.park, street.wood),
      "fill-opacity": fadeNumber(0.55, 0.85),
    };
  }
  if (id.includes("farmland")) {
    return { "fill-color": street.farmland, "fill-opacity": fadeNumber(0, 0.8) };
  }
  if (id === "urban_area" || id === "landuse_urban") {
    return { "fill-color": street.urban, "fill-opacity": fadeNumber(0, 1) };
  }
  if (id.includes("residential")) {
    return { "fill-color": classic.building, "fill-opacity": 0.25 };
  }
  if (id === "landcover_grass") {
    return {
      "fill-color": fadeColor(classic.park, street.park),
      "fill-opacity": fadeNumber(0.55, 0),
    };
  }
  if (id === "landcover_parks") {
    return { "fill-color": street.park, "fill-opacity": fadeNumber(0, 0.9) };
  }
  if (id.includes("school") || id.includes("hospital")) {
    return {
      "fill-color": fadeColor(classic.park, street.urban),
      "fill-opacity": fadeNumber(0.55, 1),
    };
  }
  return {
    "fill-color": fadeColor(classic.park, street.park),
    "fill-opacity": fadeNumber(0.55, 0.9),
  };
}

function fillLayer(
  template: LayerSpecification,
  id: string,
  sourceLayer: string,
  filter: unknown,
): LayerSpecification {
  return {
    ...template,
    id,
    "source-layer": sourceLayer,
    filter,
  } as LayerSpecification;
}

function withLandLayers(layers: LayerSpecification[]): LayerSpecification[] {
  const grass = layers.find((layer) => layer.id === "landcover_grass");
  const residential = layers.find((layer) => layer.id === "landuse_residential");
  if (!grass || grass.type !== "fill" || !residential || residential.type !== "fill") return layers;

  const next = [...layers];
  const residentialAt = next.findIndex((layer) => layer.id === "landuse_residential");
  if (residentialAt >= 0 && !next.some((layer) => layer.id === "landuse_urban")) {
    const urban = {
      ...residential,
      id: "landuse_urban",
      filter: ["match", ["get", "class"], urbanClasses, true, false],
    } as LayerSpecification;
    delete urban.maxzoom;
    next.splice(residentialAt + 1, 0, urban);
  }

  const woodAt = next.findIndex((layer) => layer.id === "landcover_wood");
  if (woodAt >= 0 && !next.some((layer) => layer.id === "landcover_farmland")) {
    next.splice(
      woodAt,
      0,
      fillLayer(grass, "landcover_farmland", "landcover", ["==", ["get", "class"], "farmland"]),
    );
  }

  const grassAt = next.findIndex((layer) => layer.id === "landcover_grass");
  if (grassAt >= 0 && !next.some((layer) => layer.id === "landcover_parks")) {
    next.splice(
      grassAt + 1,
      0,
      fillLayer(grass, "landcover_parks", "landcover", [
        "all",
        ["==", ["get", "class"], "grass"],
        ["match", ["get", "subclass"], ["park", "recreation_ground", "golf_course", "village_green", "garden"], true, false],
      ]),
    );
  }

  const park = next.find((layer) => layer.id === "park");
  const waterAt = next.findIndex((layer) => layer.id === "water");
  if (park && waterAt >= 0) {
    const withoutPark = next.filter((layer) => layer.id !== "park");
    const insertAt = withoutPark.findIndex((layer) => layer.id === "water");
    withoutPark.splice(insertAt, 0, park);
    return withoutPark;
  }
  return next;
}

function withUrbanSource(style: StyleSpecification, layers: LayerSpecification[]): StyleSpecification {
  const urbanLayer = {
    id: "urban_area",
    type: "fill",
    source: "urban_areas",
    "source-layer": "landuse",
    filter: ["==", ["get", "class"], "residential"],
  } as LayerSpecification;
  const woodAt = layers.findIndex((layer) => layer.id === "landcover_wood");
  const next = [...layers];
  next.splice(woodAt >= 0 ? woodAt : 1, 0, urbanLayer);
  return {
    ...style,
    sources: {
      ...style.sources,
      urban_areas: { type: "vector", url: "https://tiles.openfreemap.org/planet", maxzoom: 10 },
    },
    layers: next,
  };
}

function roadColor(id: string, colors: Palette): string {
  if (id.includes("casing")) return colors.casing;
  if (id.includes("rail")) return colors.rail;
  if (id.includes("motorway")) return colors.motorway;
  if (id.includes("trunk") || id.includes("primary") || id.includes("secondary") || id.includes("link")) {
    return colors.majorRoad;
  }
  return colors.minorRoad;
}

function recolor(layer: LayerSpecification, classic: Palette, street: Palette): LayerSpecification {
  const id = layer.id;
  const sourceLayer = "source-layer" in layer ? layer["source-layer"] : undefined;
  const paint: Paint = { ...((layer as { paint?: Paint }).paint ?? {}) };

  if (layer.type === "background") {
    return { ...layer, paint: { "background-color": fadeColor(classic.land, street.land) } };
  }
  if (layer.type === "fill") {
    delete paint["fill-pattern"];
    delete paint["fill-outline-color"];
    if (sourceLayer === "water") {
      return { ...layer, paint: { ...paint, "fill-color": fadeColor(classic.sea, street.sea), "fill-opacity": 1 } };
    }
    if (sourceLayer === "building") {
      const flat = { ...layer };
      delete flat.maxzoom;
      return {
        ...flat,
        paint: {
          ...paint,
          "fill-color": fadeColor(classic.building, street.building),
          "fill-outline-color": fadeColor(classic.buildingEdge, street.buildingEdge),
          "fill-opacity": 0.8,
        },
      };
    }
    if (sourceLayer === "aeroway") {
      return {
        ...layer,
        paint: {
          ...paint,
          "fill-color": fadeColor(classic.building, street.building),
          "fill-opacity": 0.6,
        },
      };
    }
    return { ...layer, paint: { ...paint, ...landFill(id, classic, street) } };
  }
  if (layer.type === "line") {
    if (sourceLayer === "waterway") {
      return { ...layer, paint: { ...paint, "line-color": fadeColor(classic.sea, street.sea) } };
    }
    if (sourceLayer === "boundary") {
      const country = id === "boundary_2" || id === "boundary_disputed";
      return {
        ...layer,
        paint: {
          ...paint,
          "line-color": country
            ? fadeColor(classic.countryBorder, street.countryBorder)
            : fadeColor(classic.stateBorder, street.stateBorder),
        },
      };
    }
    if (sourceLayer === "aeroway") {
      return { ...layer, paint: { ...paint, "line-color": fadeColor(classic.minorRoad, street.minorRoad) } };
    }
    if (sourceLayer === "transportation") {
      return {
        ...layer,
        paint: { ...paint, "line-color": fadeColor(roadColor(id, classic), roadColor(id, street)) },
      };
    }
    return layer;
  }
  if (layer.type === "symbol") {
    if (id.includes("shield")) return layer;
    const water = sourceLayer === "water_name" || sourceLayer === "waterway";
    const place = sourceLayer === "place";
    const classicText = water ? classic.waterLabel : place ? classic.label : classic.minorLabel;
    const streetText = water ? street.waterLabel : place ? street.label : street.minorLabel;
    return {
      ...layer,
      paint: {
        ...paint,
        "text-color": fadeColor(classicText, streetText),
        "text-halo-color": fadeColor(classic.labelHalo, street.labelHalo),
        "text-halo-width": place ? 1.6 : 1.2,
        "text-halo-blur": 0,
      },
    };
  }
  return layer;
}

export async function streetStyle(darkMode: boolean): Promise<StyleSpecification> {
  const base = await loadBase();
  const classic = darkMode ? classicDark : classicLight;
  const street = darkMode ? streetDark : streetLight;
  const layers = withLandLayers(base.layers.filter((layer) => !dropped.has(layer.id)));
  const withUrban = withUrbanSource(base, layers);
  return {
    ...withUrban,
    layers: withUrban.layers.map((layer) => recolor(layer, classic, street)),
  };
}
