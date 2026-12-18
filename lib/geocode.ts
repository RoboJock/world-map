export type AddressHit = {
  id: string;
  label: string;
  country: string;
  iso2: string;
  region: string | null;
  latitude: number;
  longitude: number;
};

type PhotonProperties = {
  osm_id?: number;
  name?: string;
  housenumber?: string;
  street?: string;
  city?: string;
  district?: string;
  state?: string;
  country?: string;
  countrycode?: string;
};

type PhotonFeature = {
  properties?: PhotonProperties;
  geometry?: { coordinates?: [number, number] };
};

function addressLabel(properties: PhotonProperties): string {
  const street = [properties.housenumber, properties.street].filter(Boolean).join(" ");
  const named = properties.name && properties.name !== street ? properties.name : "";
  const locality = [properties.city || properties.district, properties.state].filter(Boolean).join(", ");
  return [named, street, locality].filter(Boolean).join(", ") || properties.country || "Place";
}

export async function searchAddresses(query: string, signal?: AbortSignal): Promise<AddressHit[]> {
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "6");
  url.searchParams.set("lang", "en");
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Address search failed");
  const body = (await response.json()) as { features?: PhotonFeature[] };
  const hits: AddressHit[] = [];
  for (const feature of body.features ?? []) {
    const coordinates = feature.geometry?.coordinates;
    const properties = feature.properties;
    if (!coordinates || !properties) continue;
    const [longitude, latitude] = coordinates;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    const iso2 = (properties.countrycode || "").trim().toUpperCase();
    hits.push({
      id: `${properties.osm_id ?? hits.length}:${latitude.toFixed(5)},${longitude.toFixed(5)}`,
      label: addressLabel(properties),
      country: properties.country || "",
      iso2: /^[A-Z]{2}$/.test(iso2) ? iso2 : "",
      region: properties.state || null,
      latitude,
      longitude,
    });
  }
  return hits;
}
