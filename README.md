# World map

Click a country on the map. If that country has state or province boundaries, those load next and you can click one. The page shows today's weather for the middle of the place you clicked, and a short list of headlines from that country's press.

Headlines can be several hours old. This is not a real-time news feed.

There are no accounts and no saved places.

## Data sources

All of these are free and called from the browser. No API key is required.

- **Map:** [Natural Earth](https://www.naturalearthdata.com/) 110m country shapes, and simplified 10m state and province shapes. State files load only after you click a country. Natural Earth data is in the public domain.
- **Weather:** [Open-Meteo](https://open-meteo.com/). Temperature, conditions, and today's high and low. No key.
- **Headlines:** [GDELT Project](https://www.gdeltproject.org/) DOC 2.0 API. No key. The default list is English. A language choice appears only when that response includes another language. GDELT asks callers to wait several seconds between requests, so a busy moment shows "No headlines right now."

## Run locally

```bash
cf dev
```

## Deploy

```bash
cf deploy
```

This is a static Next.js export (`output: "export"`). `cf` hosts the built files as a new assets-only Cloudflare Worker named `world-map`. There is no Worker script, and the app does not use D1, KV, or R2.
