"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, MapPin, Navigation, Search, Check, Plus } from "lucide-react";
import {
  THEATRE_DIRECTORY,
  getLocalitiesForCity,
  haversineKm,
  type TheatreEntry,
} from "@/shared/seat-watch/theatres";
import type { City, PlatformTheme } from "@/shared/seat-watch/types";

interface TheatrePickerProps {
  city: City;
  value: string;
  onChange: (venueName: string) => void;
  theme: PlatformTheme;
}

export function TheatrePicker({ city, value, onChange, theme }: TheatrePickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedLocality, setSelectedLocality] = useState<string>("ALL");
  const [sortByNearest, setSortByNearest] = useState(false);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const localities = useMemo(() => getLocalitiesForCity(city), [city]);

  useEffect(() => {
    setSelectedLocality("ALL");
  }, [city]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const handleToggleNearest = () => {
    if (sortByNearest) {
      setSortByNearest(false);
      setGeoMessage(null);
      return;
    }

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoMessage("Geolocation unavailable in this browser.");
      return;
    }

    setGeoMessage("Locating...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setSortByNearest(true);
        setGeoMessage(null);
      },
      () => {
        setGeoMessage("Location denied — showing locality order.");
        setSortByNearest(false);
      },
      { timeout: 6000 }
    );
  };

  const filteredWithDistance = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = THEATRE_DIRECTORY.filter((t) => {
      if (t.city !== city) return false;
      if (selectedLocality !== "ALL" && t.locality !== selectedLocality) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.locality.toLowerCase().includes(q) ||
        t.formatTags.some((tag) => tag.toLowerCase().includes(q))
      );
    }).map((t) => ({
      ...t,
      distanceKm: userCoords
        ? haversineKm(userCoords.lat, userCoords.lng, t.lat, t.lng)
        : null,
    }));

    if (sortByNearest && userCoords) {
      list.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
    } else {
      list.sort((a, b) =>
        a.locality === b.locality
          ? a.name.localeCompare(b.name)
          : a.locality.localeCompare(b.locality)
      );
    }
    return list;
  }, [city, query, selectedLocality, sortByNearest, userCoords]);

  const groupedByLocality = useMemo(() => {
    if (sortByNearest && userCoords) {
      return [{ locality: "Nearest to You", items: filteredWithDistance }];
    }
    const map = new Map<string, Array<TheatreEntry & { distanceKm: number | null }>>();
    for (const item of filteredWithDistance) {
      const arr = map.get(item.locality) ?? [];
      arr.push(item);
      map.set(item.locality, arr);
    }
    return Array.from(map.entries()).map(([locality, items]) => ({
      locality,
      items,
    }));
  }, [filteredWithDistance, sortByNearest, userCoords]);

  const exactMatchExists = filteredWithDistance.some(
    (t) => t.name.toLowerCase() === query.trim().toLowerCase()
  );

  return (
    <div ref={containerRef} className="relative">
      <label className="mb-1.5 block font-mono text-[11px] font-medium uppercase tracking-wider text-zinc-400">
        Theatre / Venue
      </label>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2.5 text-left text-sm transition-colors hover:border-zinc-600 focus:outline-none"
        style={open ? { borderColor: theme.accent } : undefined}
      >
        <div className="flex min-w-0 items-center gap-2">
          <MapPin className="h-4 w-4 shrink-0" style={{ color: theme.accent }} />
          <span className={value ? "truncate text-zinc-100" : "truncate text-zinc-500"}>
            {value || `Search ${city === "hyderabad" ? "Hyderabad" : "Bengaluru"} theatres...`}
          </span>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-40 mt-1.5 overflow-hidden rounded-xl border border-[#27272A] bg-[#111114] shadow-2xl shadow-black/70">
          {/* Search + Nearest Toggle */}
          <div className="border-b border-[#27272A] p-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search venue, area, or IMAX/PCX/4DX..."
                  className="w-full rounded-lg border border-[#27272A] bg-[#09090B] py-1.5 pl-8 pr-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={handleToggleNearest}
                className="flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-medium transition-colors"
                style={
                  sortByNearest
                    ? {
                        backgroundColor: theme.soft,
                        borderColor: theme.border,
                        color: theme.accent,
                      }
                    : {
                        backgroundColor: "#18181B",
                        borderColor: "#27272A",
                        color: "#A1A1AA",
                      }
                }
              >
                <Navigation className="h-3 w-3" />
                Nearest
              </button>
            </div>
            {geoMessage && (
              <p className="mt-1.5 font-mono text-[10px] text-amber-400">{geoMessage}</p>
            )}

            {/* Locality filter pills */}
            <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedLocality("ALL")}
                className="shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium transition-colors"
                style={
                  selectedLocality === "ALL"
                    ? {
                        backgroundColor: theme.soft,
                        borderColor: theme.border,
                        color: theme.accent,
                      }
                    : {
                        backgroundColor: "#09090B",
                        borderColor: "#27272A",
                        color: "#A1A1AA",
                      }
                }
              >
                All Areas
              </button>
              {localities.map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => setSelectedLocality(loc)}
                  className="shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium transition-colors"
                  style={
                    selectedLocality === loc
                      ? {
                          backgroundColor: theme.soft,
                          borderColor: theme.border,
                          color: theme.accent,
                        }
                      : {
                          backgroundColor: "#09090B",
                          borderColor: "#27272A",
                          color: "#A1A1AA",
                        }
                  }
                >
                  {loc}
                </button>
              ))}
            </div>
          </div>

          {/* Results grouped by locality */}
          <div className="max-h-60 overflow-y-auto p-1.5">
            {query.trim().length > 0 && !exactMatchExists && (
              <button
                type="button"
                onClick={() => {
                  onChange(query.trim());
                  setOpen(false);
                }}
                className="mb-1 flex w-full items-center gap-2 rounded-lg border border-dashed px-2.5 py-2 text-left text-xs transition-colors hover:bg-zinc-900"
                style={{ borderColor: theme.border, color: theme.accent }}
              >
                <Plus className="h-3.5 w-3.5" />
                Use custom venue: <strong className="text-zinc-100">{query.trim()}</strong>
              </button>
            )}

            {groupedByLocality.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-zinc-500">
                No matching theatres in directory. Type a custom theatre name above to use it.
              </div>
            ) : (
              groupedByLocality.map((group) => (
                <div key={group.locality} className="mb-2 last:mb-0">
                  <div className="px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    {group.locality}
                  </div>
                  {group.items.map((item) => {
                    const selected = value === item.name;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onChange(item.name);
                          setOpen(false);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-zinc-800/80"
                        style={
                          selected ? { backgroundColor: theme.soft } : undefined
                        }
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-medium text-zinc-100">
                              {item.name}
                            </span>
                            {selected && (
                              <Check className="h-3 w-3 shrink-0" style={{ color: theme.accent }} />
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1">
                            {item.formatTags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[9px] text-zinc-400"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        </div>
                        <div className="shrink-0 text-right font-mono text-[10px] text-zinc-500">
                          {item.distanceKm !== null
                            ? `${item.distanceKm.toFixed(1)} km`
                            : item.locality}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
