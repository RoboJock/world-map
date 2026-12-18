import type { Metadata } from "next";
import Link from "next/link";
import InfoButton from "@/components/InfoButton";

export const metadata: Metadata = {
  title: "Sources",
  description: "Where the map, weather, and headlines come from.",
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
      <InfoButton />
    </main>
  );
}
