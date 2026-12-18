"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { searchAddresses, type AddressHit } from "@/lib/geocode";

type AddressSearchProps = {
  shifted: boolean;
  onSelect: (hit: AddressHit) => void;
};

type SearchStatus = "idle" | "loading" | "empty" | "error" | "ready";

function hitText(hit: AddressHit): string {
  return hit.country && !hit.label.includes(hit.country) ? `${hit.label}, ${hit.country}` : hit.label;
}

function uniqueHits(hits: AddressHit[]): AddressHit[] {
  const seen = new Set<string>();
  return hits.filter((hit) => {
    const text = hitText(hit);
    if (seen.has(text)) return false;
    seen.add(text);
    return true;
  });
}

function highlight(label: string, query: string): ReactNode {
  const needle = query.trim();
  const index = needle ? label.toLowerCase().indexOf(needle.toLowerCase()) : -1;
  if (index < 0) return label;
  return (
    <>
      {label.slice(0, index)}
      <mark>{label.slice(index, index + needle.length)}</mark>
      {label.slice(index + needle.length)}
    </>
  );
}

export default function AddressSearch({ shifted, onSelect }: AddressSearchProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  const chosen = useRef("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AddressHit[]>([]);
  const [status, setStatus] = useState<SearchStatus>("idle");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  function choose(hit: AddressHit) {
    const text = hitText(hit);
    chosen.current = text;
    setQuery(text);
    setResults([]);
    setStatus("idle");
    setOpen(false);
    setActiveIndex(-1);
    onSelect(hit);
  }

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2 || text === chosen.current) {
      setResults([]);
      setStatus("idle");
      setActiveIndex(-1);
      if (text.length < 2) setOpen(false);
      return;
    }

    setResults([]);
    setStatus("loading");
    setActiveIndex(-1);
    if (focused.current) setOpen(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      if (focused.current) setOpen(true);
      searchAddresses(text, controller.signal)
        .then((hits) => {
          const next = uniqueHits(hits);
          setResults(next);
          setStatus(next.length ? "ready" : "empty");
          setActiveIndex(-1);
          if (focused.current) setOpen(true);
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") return;
          setResults([]);
          setStatus("error");
          if (focused.current) setOpen(true);
        });
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && results.length > 0) {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => (index + 1) % results.length);
      return;
    }
    if (event.key === "ArrowUp" && results.length > 0) {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => (index <= 0 ? results.length - 1 : index - 1));
      return;
    }
    if (event.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (event.key === "Enter" && open && activeIndex >= 0 && results[activeIndex]) {
      event.preventDefault();
      choose(results[activeIndex]);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (activeIndex >= 0 && results[activeIndex]) {
      choose(results[activeIndex]);
      return;
    }
    const text = query.trim();
    if (text.length < 2) return;
    if (results.length === 1 && status === "ready") {
      choose(results[0]);
      return;
    }
    setOpen(true);
    if (status === "ready" || status === "empty" || status === "error") return;
    try {
      const hits = uniqueHits(await searchAddresses(text));
      setResults(hits);
      setStatus(hits.length ? "ready" : "empty");
      if (hits.length === 1) choose(hits[0]);
    } catch {
      setResults([]);
      setStatus("error");
    }
  }

  const showList = open && query.trim().length >= 2 && query.trim() !== chosen.current;
  const listId = "address-suggestions";

  return (
    <div className={shifted ? "address-search shifted" : "address-search"} ref={rootRef}>
      <form onSubmit={onSubmit}>
        <input
          type="search"
          role="combobox"
          value={query}
          placeholder="Search an address"
          aria-label="Search an address"
          aria-autocomplete="list"
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={activeIndex >= 0 ? `address-option-${activeIndex}` : undefined}
          onChange={(event) => {
            chosen.current = "";
            setQuery(event.target.value);
            setActiveIndex(-1);
          }}
          onFocus={() => {
            focused.current = true;
            if (query.trim().length >= 2 && query.trim() !== chosen.current) setOpen(true);
          }}
          onBlur={() => {
            focused.current = false;
          }}
          onKeyDown={onKeyDown}
        />
        <button type="submit" aria-label="Search">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 8 H12 M8.5 4.5 L12 8 L8.5 11.5" />
          </svg>
        </button>
      </form>
      {showList ? (
        <ul className="address-results" id={listId} role="listbox" aria-label="Address suggestions">
          {status === "loading" && results.length === 0 ? <li className="address-note">Searching…</li> : null}
          {status === "empty" ? <li className="address-note">No places found</li> : null}
          {status === "error" ? <li className="address-note">Search is not available right now.</li> : null}
          {results.map((hit, index) => {
            const text = hitText(hit);
            return (
              <li key={hit.id}>
                <button
                  id={`address-option-${index}`}
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(hit)}
                >
                  {highlight(text, query)}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
