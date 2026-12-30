# Terraview

Click a country on the map, or search an address. If that country has state or province boundaries, those load next and you can click one. Weather is shown for a state, province, or address. Headlines come from that country's press.

Headlines can be several hours old. This is not a real-time news feed.

There are no accounts and no saved places.

## Data sources

All of these are free and called from the browser. No API key is required.

- **Map:** [Natural Earth](https://www.naturalearthdata.com/) 110m country shapes, and simplified 10m state and province shapes. State files load only after you click a country. Natural Earth data is in the public domain.
- **Weather:** [Open-Meteo](https://open-meteo.com/). Temperature, conditions, and today's high and low. No key.
- **Addresses:** [Photon](https://photon.komoot.io/) and OpenStreetMap. No key. A search shows the weather at that address and headlines from its country.
- **Headlines:** [urgent.news](https://urgent.news/) country editions. No key. Headlines are shown in English. A translated headline is marked, and you can switch it back to the original language. Extra translations use [MyMemory](https://mymemory.translated.net/). Stories whose titles are clearly about another country are left out. A country with no edition shows "No headlines right now."
- **Land cover:** [ESA WorldCover](https://esa-worldcover.org/) 2021, bundled as a small map image. No key.
- **Flags:** [Flagpedia](https://flagcdn.com/) for countries and the 50 United States. The [ISO 3166 flag set](https://github.com/amckenna41/iso3166-flags) for other states, provinces, and similar areas that have a flag. A place with no flag of its own shows the country flag.

## Run locally

```bash
cf dev
```

## Deploy

```bash
cf deploy
```

This is a static Next.js export (`output: "export"`). `cf` hosts the built files as a new assets-only Cloudflare Worker named `world-map`. There is no Worker script, and the app does not use D1, KV, or R2.
