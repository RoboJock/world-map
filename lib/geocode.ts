export type AddressHit = {
  id: string;
  label: string;
  country: string;
  iso2: string;
  region: string | null;
  latitude: number;
  longitude: number;
  kind?: "country" | "lake" | "mountain";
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

function reverseLabel(properties: PhotonProperties): string {
  const locality = [properties.city || properties.district, properties.state].filter(Boolean).join(", ");
  return locality || properties.country || addressLabel(properties);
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

export async function reverseAddress(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
  fullAddress = false,
): Promise<AddressHit | null> {
  const url = new URL("https://photon.komoot.io/reverse");
  url.searchParams.set("lat", latitude.toFixed(5));
  url.searchParams.set("lon", longitude.toFixed(5));
  url.searchParams.set("lang", "en");
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Location lookup failed");
  const body = (await response.json()) as { features?: PhotonFeature[] };
  const hits = (body.features ?? []).flatMap((feature, index) => {
    const coordinates = feature.geometry?.coordinates;
    const properties = feature.properties;
    if (!coordinates || !properties) return [];
    const iso2 = (properties.countrycode || "").trim().toUpperCase();
    return [
      {
        id: `${properties.osm_id ?? index}:${latitude.toFixed(5)},${longitude.toFixed(5)}`,
        label: fullAddress ? addressLabel(properties) : reverseLabel(properties),
        country: properties.country || "",
        iso2: /^[A-Z]{2}$/.test(iso2) ? iso2 : "",
        region: properties.state || null,
        latitude,
        longitude,
      } satisfies AddressHit,
    ];
  });
  return hits[0] ?? null;
}

export async function approximateAddress(signal?: AbortSignal): Promise<AddressHit | null> {
  const response = await fetch("https://ipwho.is/", { signal });
  if (!response.ok) throw new Error("Approximate location failed");
  const body = (await response.json()) as {
    success?: boolean;
    city?: string;
    region?: string;
    country?: string;
    country_code?: string;
    latitude?: number;
    longitude?: number;
  };
  if (body.success === false) return null;
  const latitude = Number(body.latitude);
  const longitude = Number(body.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const iso2 = (body.country_code || "").trim().toUpperCase();
  const label = [body.city, body.region].filter(Boolean).join(", ") || body.country || "Approximate location";
  return {
    id: `approx:${latitude.toFixed(5)},${longitude.toFixed(5)}`,
    label,
    country: body.country || "",
    iso2: /^[A-Z]{2}$/.test(iso2) ? iso2 : "",
    region: body.region || null,
    latitude,
    longitude,
  };
}
