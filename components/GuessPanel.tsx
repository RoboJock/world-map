"use client";

import { type FormEvent } from "react";
import { guessKinds, type GuessChoice } from "@/lib/guessPlace";

type CountryChoice = {
  iso2: string;
  name: string;
};

type GuessPanelProps = {
  setup: boolean;
  kind: GuessChoice;
  continent: string;
  iso2: string;
  continents: string[];
  countries: CountryChoice[];
  value: string;
  guessesLeft: number;
  message: string;
  over: boolean;
  prompt: string;
  onKind: (kind: GuessChoice) => void;
  onContinent: (continent: string) => void;
  onCountry: (iso2: string) => void;
  onStart: () => void;
  onChangeFilters: () => void;
  onChange: (value: string) => void;
  onGuess: () => void;
  onAgain: () => void;
  onExit: () => void;
};

export default function GuessPanel({
  setup,
  kind,
  continent,
  iso2,
  continents,
  countries,
  value,
  guessesLeft,
  message,
  over,
  prompt,
  onKind,
  onContinent,
  onCountry,
  onStart,
  onChangeFilters,
  onChange,
  onGuess,
  onAgain,
  onExit,
}: GuessPanelProps) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (setup) onStart();
    else if (!over) onGuess();
  }

  return (
    <div className="guess-panel">
      <p className="guess-title">Guess the place</p>
      {setup ? (
        <form className="guess-filters" onSubmit={submit}>
          <label>
            Place
            <select value={kind} onChange={(event) => onKind(event.target.value as GuessChoice)}>
              {guessKinds.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Continent
            <select value={continent} onChange={(event) => onContinent(event.target.value)}>
              <option value="">Any continent</option>
              {continents.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Country
            <select
              value={iso2}
              disabled={kind === "country"}
              onChange={(event) => onCountry(event.target.value)}
            >
              <option value="">Any country</option>
              {countries.map((item) => (
                <option key={item.iso2} value={item.iso2}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit">Start</button>
        </form>
      ) : over ? null : (
        <form onSubmit={submit}>
          <input
            type="text"
            value={value}
            placeholder={prompt}
            aria-label={prompt}
            autoComplete="off"
            onChange={(event) => onChange(event.target.value)}
          />
          <button type="submit">Guess</button>
        </form>
      )}
      <p className="guess-status">
        {setup
          ? message || "Choose what to guess, then start."
          : over
            ? message
            : message || `${guessesLeft} ${guessesLeft === 1 ? "guess" : "guesses"} left`}
      </p>
      <div className="guess-actions">
        {over ? (
          <button type="button" onClick={onAgain}>
            Another round
          </button>
        ) : null}
        {setup ? null : (
          <button type="button" onClick={onChangeFilters}>
            Change choices
          </button>
        )}
        <button type="button" onClick={onExit}>
          Exit
        </button>
      </div>
    </div>
  );
}
