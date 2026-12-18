import type { Metadata } from "next";
import Link from "next/link";
import InfoButton from "@/components/InfoButton";

export const metadata: Metadata = {
  title: "Sources",
  description: "Where the map, weather, headlines, and flags come from.",
};

export default function InfoPage() {
  return (
    <main className="info-page">
      <p>
        <Link href="/">World map</Link>
      </p>
      <h1>Where this comes from</h1>
      <h2>Map</h2>
      <p>
        Country and state shapes are from{" "}
        <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">
          Natural Earth
        </a>
        , simplified for the web.
      </p>
      <h2>Weather</h2>
      <p>
        Weather data by{" "}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Open-Meteo
        </a>
        . Temperature, conditions, and today&apos;s high and low.
      </p>
      <h2>Headlines</h2>
      <p>
        Headlines from{" "}
        <a href="https://urgent.news/" target="_blank" rel="noreferrer">
          urgent.news
        </a>
        . They can be several hours old.
      </p>
      <h2>Flags</h2>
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
      <InfoButton />
    </main>
  );
}
