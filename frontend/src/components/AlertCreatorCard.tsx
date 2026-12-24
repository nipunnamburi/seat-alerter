"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BellRing,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Film,
  Loader2,
  Mail,
  MapPin,
  PlusCircle,
  RotateCcw,
  Search,
  Sparkles,
} from "lucide-react";
import {
  ANY_THEATRE_ID,
  ANY_THEATRE_OPTION,
  DISTRICT_THEATRES,
  THEATRE_LOCALITIES,
  formatTheatreSelectionSummary,
} from "@/shared/data/district-theatres";
import { getNextSevenDays } from "@/shared/data/mock-data";
import {
  CITIES,
  haversineDistanceKm,
  type CityCode,
} from "@/shared/lib/cities";
import { formatMovieReleaseShortIST } from "@/shared/lib/movie-window";
import { PLATFORM_THEMES } from "@/shared/lib/platform-theme";
import type {
  MovieOption,
  PlatformId,
  TheatreLocality,
  TheatreOption,
  TicketAlert,
} from "@/shared/types/alert";

export interface CreateAlertPayload {
  city?: CityCode;
  movieId: string;
  movieTitle: string;
  theatreIds: string[];
  theatreNames: string[];
  targetDate: string;
  email: string;
}

type TheatreFilterKey =
  | "all"
  | "corridor"
  | "multiplex"
  | "single"
  | "premium";

function getTheatreFiltersForCity(
  city: CityCode
): { key: TheatreFilterKey; label: string }[] {
  return [
    { key: "all", label: "All Theatres" },
    {
      key: "corridor",
      label:
        city === "bengaluru"
          ? "Koramangala / Whitefield / MG Rd"
          : "Kukatpally & KPHB",
    },
    { key: "multiplex", label: "Multiplexes" },
    { key: "single", label: "70MM / Single Screens" },
    { key: "premium", label: "Dolby Atmos / PCX / 4DX" },
  ];
}

interface AlertCreatorCardProps {
  platform?: PlatformId;
  city?: CityCode;
  theatres?: TheatreOption[];
  localities?: { id: Exclude<TheatreLocality, "ALL">; label: string }[];
  anyTheatreOption?: TheatreOption;
  movies: MovieOption[];
  releasedMovies?: MovieOption[];
  upcomingMovies?: MovieOption[];
  isLoadingMovies: boolean;
  selectedMovieId: string;
  customMovie: MovieOption | null;
  onSelectMovieId: (id: string) => void;
  onSelectCustomMovie: (title: string) => void;
  selectedTheatreIds: string[];
  onChangeTheatreIds: (ids: string[]) => void;
  activeCreatedAlert: TicketAlert | null;
  isSubmitting: boolean;
  isSimulating: boolean;
  onCreateAlert: (payload: CreateAlertPayload) => Promise<void>;
  onResetCreator: () => void;
  onPreviewEmail1: (alert: TicketAlert) => void;
  onSimulateTicketsOpening: (alert: TicketAlert) => Promise<void>;
}

function formatLocalDateISO(year: number, month: number, day: number): string {
  const y = String(year);
  const m = String(month + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDisplayDateISO(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const parsed = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(parsed);
}

const WEEKDAY_HEADERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function InlineTargetCalendar({
  selectedDateISO,
  todayISO,
  tomorrowISO,
  onSelectDate,
  theme,
}: {
  selectedDateISO: string;
  todayISO: string;
  tomorrowISO: string;
  onSelectDate: (iso: string) => void;
  theme: (typeof PLATFORM_THEMES)[PlatformId];
}) {
  const [viewCursor, setViewCursor] = useState<{ year: number; month: number }>(() => {
    const [y, m] = selectedDateISO.split("-").map(Number);
    if (y && m) return { year: y, month: m - 1 };
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const [todayYear, todayMonth] = todayISO.split("-").map(Number);
  const isAtMinMonth =
    viewCursor.year < todayYear ||
    (viewCursor.year === todayYear && viewCursor.month <= todayMonth - 1);

  const monthLabel = useMemo(
    () =>
      new Intl.DateTimeFormat("en-US", {
        month: "long",
        year: "numeric",
      }).format(new Date(viewCursor.year, viewCursor.month, 1)),
    [viewCursor.month, viewCursor.year]
  );

  const cells = useMemo(() => {
    const firstDay = new Date(viewCursor.year, viewCursor.month, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(
      viewCursor.year,
      viewCursor.month + 1,
      0
    ).getDate();

    const list: ({ day: number; iso: string; isPast: boolean; isToday: boolean } | null)[] =
      [];
    for (let i = 0; i < startWeekday; i++) {
      list.push(null);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = formatLocalDateISO(viewCursor.year, viewCursor.month, day);
      list.push({
        day,
        iso,
        isPast: iso < todayISO,
        isToday: iso === todayISO,
      });
    }
    return list;
  }, [todayISO, viewCursor.month, viewCursor.year]);

  const goPrevMonth = () => {
    if (isAtMinMonth) return;
    setViewCursor((prev) =>
      prev.month === 0
        ? { year: prev.year - 1, month: 11 }
        : { year: prev.year, month: prev.month - 1 }
    );
  };

  const goNextMonth = () => {
    setViewCursor((prev) =>
      prev.month === 11
        ? { year: prev.year + 1, month: 0 }
        : { year: prev.year, month: prev.month + 1 }
    );
  };

  const jumpToISO = (iso: string) => {
    onSelectDate(iso);
    const [y, m] = iso.split("-").map(Number);
    if (y && m) {
      setViewCursor({ year: y, month: m - 1 });
    }
  };

  return (
    <div className="rounded-xl border border-[#27272a] bg-[#09090b] p-3.5">
      {/* Header: Month Navigation + Quick Shortcuts */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={goPrevMonth}
            disabled={isAtMinMonth}
            aria-label="Previous month"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#27272a] bg-[#121215] text-zinc-300 hover:border-zinc-700 hover:text-zinc-100 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[126px] text-center text-xs font-semibold tracking-tight text-zinc-100">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={goNextMonth}
            aria-label="Next month"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#27272a] bg-[#121215] text-zinc-300 hover:border-zinc-700 hover:text-zinc-100 transition-colors cursor-pointer"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => jumpToISO(todayISO)}
            className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
              selectedDateISO === todayISO
                ? theme.pillActive
                : "border-[#27272a] bg-[#121215] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
            }`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => jumpToISO(tomorrowISO)}
            className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
              selectedDateISO === tomorrowISO
                ? theme.pillActive
                : "border-[#27272a] bg-[#121215] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
            }`}
          >
            Tomorrow
          </button>
        </div>
      </div>

      {/* Weekday Headers */}
      <div className="mb-1.5 grid grid-cols-7 gap-1 text-center">
        {WEEKDAY_HEADERS.map((wd) => (
          <div
            key={wd}
            className="py-1 text-[10px] font-medium uppercase tracking-wider text-zinc-500"
          >
            {wd}
          </div>
        ))}
      </div>

      {/* Day Grid */}
      <div className="grid grid-cols-7 gap-1">
        {cells.map((cell, idx) => {
          if (!cell) {
            return <div key={`empty-${idx}`} className="h-9" />;
          }
          const isSelected = cell.iso === selectedDateISO;
          return (
            <button
              key={cell.iso}
              type="button"
              disabled={cell.isPast}
              onClick={() => onSelectDate(cell.iso)}
              className={`font-mono-num relative flex h-9 items-center justify-center rounded-lg border text-xs font-medium transition-all ${
                cell.isPast
                  ? "border-transparent text-zinc-700 cursor-not-allowed"
                  : isSelected
                    ? `${theme.primaryButtonSmall} border-transparent font-semibold cursor-pointer`
                    : cell.isToday
                      ? "border-zinc-600/80 bg-[#121215] text-zinc-100 hover:border-zinc-500 cursor-pointer"
                      : "border-transparent text-zinc-300 hover:border-[#27272a] hover:bg-[#121215] hover:text-zinc-100 cursor-pointer"
              }`}
            >
              <span>{cell.day}</span>
              {cell.isToday && !isSelected && (
                <span
                  className={`absolute bottom-1 h-1 w-1 rounded-full ${theme.accentDot}`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Selected Summary */}
      <div className="mt-3 flex items-center justify-between border-t border-[#27272a]/80 pt-2.5 text-[11px]">
        <span className="inline-flex items-center gap-1.5 text-zinc-500">
          <Calendar className={`h-3 w-3 ${theme.accentText}`} />
          <span>Selected date</span>
        </span>
        <span className="font-mono-num font-medium text-zinc-200">
          {formatDisplayDateISO(selectedDateISO)}
        </span>
      </div>
    </div>
  );
}

function MovieThumbnail({
  movie,
  small = false,
}: {
  movie?: MovieOption | null;
  small?: boolean;
}) {
  const sizeClass = small ? "h-14 w-10 rounded-md" : "h-20 w-14 rounded-lg shadow-sm";
  const iconClass = small ? "h-4 w-4" : "h-5 w-5";
  if (movie?.posterUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={movie.posterUrl}
        alt={movie.title}
        className={`${sizeClass} shrink-0 border border-white/10 object-cover bg-zinc-900`}
      />
    );
  }
  return (
    <div
      className={`flex ${sizeClass} shrink-0 items-center justify-center border border-white/10 bg-gradient-to-br ${
        movie?.posterGradient || "from-violet-900/60 via-zinc-900 to-zinc-950"
      }`}
    >
      <Film className={`${iconClass} text-zinc-200`} />
    </div>
  );
}

function matchesTheatreFilter(
  theatre: TheatreOption,
  filter: TheatreFilterKey,
  city: CityCode
): boolean {
  if (filter === "all") return true;
  if (filter === "corridor") {
    const text = `${theatre.name} ${theatre.area}`.toLowerCase();
    if (city === "bengaluru") {
      return (
        text.includes("koramangala") ||
        text.includes("whitefield") ||
        text.includes("mg road") ||
        text.includes("brigade") ||
        text.includes("indiranagar") ||
        text.includes("ashok nagar") ||
        text.includes("sg palya") ||
        text.includes("mahadevapura")
      );
    }
    return (
      text.includes("kukatpally") ||
      text.includes("kphb") ||
      text.includes("y junction") ||
      text.includes("miyapur") ||
      text.includes("madinaguda") ||
      text.includes("nizampet") ||
      text.includes("moosapet") ||
      text.includes("balanagar") ||
      text.includes("erragadda") ||
      text.includes("chandanagar") ||
      text.includes("suraram")
    );
  }
  if (filter === "multiplex") return theatre.venueType === "MULTIPLEX";
  if (filter === "single") return theatre.venueType === "SINGLE_SCREEN";
  if (filter === "premium") {
    return theatre.formatTags.some((tag) => {
      const upper = tag.toUpperCase();
      return (
        upper.includes("ATMOS") ||
        upper.includes("PCX") ||
        upper.includes("4DX") ||
        upper.includes("PXL") ||
        upper.includes("P[XL]") ||
        upper.includes("LUXE") ||
        upper.includes("IMAX") ||
        upper.includes("EPIQ") ||
        upper.includes("INSIGNIA") ||
        upper.includes("DOLBY CINEMA")
      );
    });
  }
  return true;
}

export function AlertCreatorCard({
  platform = "district",
  city = "hyderabad",
  theatres = DISTRICT_THEATRES,
  localities = THEATRE_LOCALITIES,
  anyTheatreOption = ANY_THEATRE_OPTION,
  movies,
  releasedMovies: releasedMoviesProp,
  upcomingMovies: upcomingMoviesProp,
  isLoadingMovies,
  selectedMovieId,
  customMovie,
  onSelectMovieId,
  onSelectCustomMovie,
  selectedTheatreIds,
  onChangeTheatreIds,
  activeCreatedAlert,
  isSubmitting,
  isSimulating,
  onCreateAlert,
  onResetCreator,
  onPreviewEmail1,
  onSimulateTicketsOpening,
}: AlertCreatorCardProps) {
  const theme = PLATFORM_THEMES[platform];
  const days = useMemo(() => getNextSevenDays(), []);
  const [selectedDateISO, setSelectedDateISO] = useState<string>(days[0].iso);
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [movieError, setMovieError] = useState("");

  const releasedMovies = useMemo(
    () =>
      releasedMoviesProp ??
      movies.filter((m) => m.windowBucket !== "UPCOMING"),
    [movies, releasedMoviesProp]
  );
  const upcomingMovies = useMemo(
    () =>
      upcomingMoviesProp ??
      movies.filter((m) => m.windowBucket === "UPCOMING"),
    [movies, upcomingMoviesProp]
  );

  // Two separate searchable movie dropdowns (mutually exclusive active selection)
  const [releasedOpen, setReleasedOpen] = useState(false);
  const [releasedSearch, setReleasedSearch] = useState("");
  const releasedRef = useRef<HTMLDivElement>(null);

  const [upcomingOpen, setUpcomingOpen] = useState(false);
  const [upcomingSearch, setUpcomingSearch] = useState("");
  const upcomingRef = useRef<HTMLDivElement>(null);

  const [customBucket, setCustomBucket] = useState<"released" | "upcoming">(
    "released"
  );

  // Theatre searchable multi-select dropdown
  const [theatreOpen, setTheatreOpen] = useState(false);
  const [theatreSearch, setTheatreSearch] = useState("");
  const [theatreFilter, setTheatreFilter] = useState<TheatreFilterKey>("all");
  const [sortByNearest, setSortByNearest] = useState(false);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const theatreRef = useRef<HTMLDivElement>(null);

  const theatreFilters = useMemo(() => getTheatreFiltersForCity(city), [city]);

  // Reset locality filter & search whenever active city changes
  useEffect(() => {
    setTheatreFilter("all");
    setTheatreSearch("");
  }, [city]);

  const handleToggleSortByNearest = () => {
    if (sortByNearest) {
      setSortByNearest(false);
      return;
    }
    setSortByNearest(true);
    if (!userCoords && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setUserCoords({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          });
        },
        () => {
          // Falls back to active city's defaultCenter
        },
        { timeout: 5000 }
      );
    }
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        releasedRef.current &&
        !releasedRef.current.contains(e.target as Node)
      ) {
        setReleasedOpen(false);
      }
      if (
        upcomingRef.current &&
        !upcomingRef.current.contains(e.target as Node)
      ) {
        setUpcomingOpen(false);
      }
      if (
        theatreRef.current &&
        !theatreRef.current.contains(e.target as Node)
      ) {
        setTheatreOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedMovie = useMemo(() => {
    if (customMovie && customMovie.id === selectedMovieId) {
      return customMovie;
    }
    return (
      releasedMovies.find((m) => m.id === selectedMovieId) ||
      upcomingMovies.find((m) => m.id === selectedMovieId) ||
      null
    );
  }, [releasedMovies, upcomingMovies, selectedMovieId, customMovie]);

  const selectedReleasedMovie = useMemo(() => {
    if (
      customMovie &&
      customMovie.id === selectedMovieId &&
      customBucket === "released"
    ) {
      return customMovie;
    }
    return releasedMovies.find((m) => m.id === selectedMovieId) || null;
  }, [customBucket, customMovie, releasedMovies, selectedMovieId]);

  const selectedUpcomingMovie = useMemo(() => {
    if (
      customMovie &&
      customMovie.id === selectedMovieId &&
      customBucket === "upcoming"
    ) {
      return customMovie;
    }
    return upcomingMovies.find((m) => m.id === selectedMovieId) || null;
  }, [customBucket, customMovie, upcomingMovies, selectedMovieId]);

  const isAnyTheatreSelected =
    selectedTheatreIds.length === 0 ||
    selectedTheatreIds.includes(ANY_THEATRE_ID);

  const selectedTheatresList = useMemo(() => {
    if (isAnyTheatreSelected) return [anyTheatreOption];
    return theatres.filter((t) => selectedTheatreIds.includes(t.id));
  }, [anyTheatreOption, isAnyTheatreSelected, selectedTheatreIds, theatres]);

  const filterMovieList = (list: MovieOption[], query: string) => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return list;
    return list.filter((m) => {
      const searchable = `${m.title} ${m.language}`.toLowerCase();
      return tokens.every((tok) => searchable.includes(tok));
    });
  };

  const filteredReleasedMovies = useMemo(
    () => filterMovieList(releasedMovies, releasedSearch),
    [releasedMovies, releasedSearch]
  );
  const filteredUpcomingMovies = useMemo(
    () => filterMovieList(upcomingMovies, upcomingSearch),
    [upcomingMovies, upcomingSearch]
  );

  const allMoviesForExactMatch = useMemo(
    () => [...releasedMovies, ...upcomingMovies],
    [releasedMovies, upcomingMovies]
  );

  const checkHasExactMatch = (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) return true;
    const lower = trimmed.toLowerCase();
    return allMoviesForExactMatch.some(
      (m) =>
        m.title.toLowerCase() === lower ||
        `${m.title} (${m.language})`.toLowerCase() === lower ||
        `${m.title} ${m.language}`.toLowerCase() === lower
    );
  };

  const groupedTheatres = useMemo(() => {
    const q = theatreSearch.trim().toLowerCase();
    const refCoords = userCoords ?? CITIES[city].defaultCenter;

    return localities
      .map((locality) => {
        const items = theatres.filter((t) => {
          if (t.locality !== locality.id) return false;
          if (!matchesTheatreFilter(t, theatreFilter, city)) return false;
          if (!q) return true;
          return (
            t.name.toLowerCase().includes(q) ||
            t.area.toLowerCase().includes(q) ||
            t.localityLabel.toLowerCase().includes(q) ||
            t.formatTags.some((tag) => tag.toLowerCase().includes(q))
          );
        });

        const sortedItems = sortByNearest
          ? [...items].sort((a, b) => {
              const distA =
                a.latitude != null && a.longitude != null
                  ? haversineDistanceKm(refCoords.lat, refCoords.lng, a.latitude, a.longitude)
                  : Number.MAX_SAFE_INTEGER;
              const distB =
                b.latitude != null && b.longitude != null
                  ? haversineDistanceKm(refCoords.lat, refCoords.lng, b.latitude, b.longitude)
                  : Number.MAX_SAFE_INTEGER;
              return distA - distB;
            })
          : items;

        return { locality, items: sortedItems };
      })
      .filter((group) => group.items.length > 0);
  }, [city, localities, sortByNearest, theatreFilter, theatreSearch, theatres, userCoords]);

  const toggleTheatreId = (id: string) => {
    if (id === ANY_THEATRE_ID) {
      onChangeTheatreIds([ANY_THEATRE_ID]);
      return;
    }

    const current = selectedTheatreIds.filter((tid) => tid !== ANY_THEATRE_ID);
    const next = current.includes(id)
      ? current.filter((tid) => tid !== id)
      : [...current, id];

    onChangeTheatreIds(next.length === 0 ? [ANY_THEATRE_ID] : next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!selectedMovie) {
      setMovieError("Please choose or enter a movie name.");
      return;
    }
    setMovieError("");

    const trimmed = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!trimmed || !emailRegex.test(trimmed)) {
      setEmailError("Please enter a valid email address.");
      return;
    }
    setEmailError("");

    const finalTheatreIds = isAnyTheatreSelected
      ? [ANY_THEATRE_ID]
      : selectedTheatresList.map((t) => t.id);
    const finalTheatreNames = selectedTheatresList.map((t) => t.name);

    const displayMovieTitle =
      !selectedMovie.isCustom &&
      selectedMovie.language &&
      selectedMovie.language !== "Custom" &&
      !selectedMovie.title
        .toLowerCase()
        .includes(`(${selectedMovie.language.toLowerCase()})`)
        ? `${selectedMovie.title} (${selectedMovie.language})`
        : selectedMovie.title;

    await onCreateAlert({
      city,
      movieId: selectedMovie.id,
      movieTitle: displayMovieTitle,
      theatreIds: finalTheatreIds,
      theatreNames: finalTheatreNames,
      targetDate: selectedDateISO,
      email: trimmed,
    });
  };

  // Confirmation & Demo State
  if (activeCreatedAlert) {
    const isTriggered =
      activeCreatedAlert.status === "Tickets Opened — Closed";

    return (
      <section className="mx-auto w-full max-w-3xl rounded-2xl border border-[#27272a] bg-[#121215] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#27272a] pb-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                isTriggered
                  ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-400"
                  : theme.iconBox
              }`}
            >
              {isTriggered ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : (
                <BellRing className="h-5 w-5" />
              )}
            </div>
            <div>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  isTriggered ? "text-emerald-400" : theme.accentText
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isTriggered
                      ? "bg-emerald-400"
                      : `animate-pulse ${theme.accentDot}`
                  }`}
                />
                {isTriggered ? "Triggered & Closed" : "Alert Set & Monitoring"}
              </span>
              <h2 className="mt-0.5 text-base font-semibold text-zinc-100">
                {activeCreatedAlert.movieTitle}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onResetCreator}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#27272a] bg-[#09090b] px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:text-zinc-100 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Set Another Alert</span>
          </button>
        </div>

        {/* Summary Grid */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 rounded-xl border border-[#27272a]/80 bg-[#09090b] p-4 text-xs sm:grid-cols-3">
          <div>
            <span className="text-[11px] text-zinc-500">Theatres</span>
            <p className="mt-0.5 font-medium text-zinc-200">
              {activeCreatedAlert.theatreName}
            </p>
          </div>
          <div>
            <span className="text-[11px] text-zinc-500">Target Date</span>
            <p className="font-mono-num mt-0.5 font-medium text-zinc-200">
              {activeCreatedAlert.dateLabel}
            </p>
          </div>
          <div>
            <span className="text-[11px] text-zinc-500">Email</span>
            <p className="mt-0.5 truncate font-medium text-zinc-200">
              {activeCreatedAlert.email}
            </p>
          </div>
        </div>

        {/* Two-Email Interactive Preview Controls */}
        <div className="mt-5 space-y-2.5">
          <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Interactive Email Lifecycle Preview
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onPreviewEmail1(activeCreatedAlert)}
              className="flex items-center justify-center gap-2 rounded-xl border border-[#27272a] bg-[#09090b] px-4 py-2.5 text-xs font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-900 transition-colors cursor-pointer"
            >
              <Mail className={`h-3.5 w-3.5 ${theme.accentText}`} />
              <span>View Confirmation Email (#1)</span>
            </button>

            <button
              type="button"
              disabled={isSimulating}
              onClick={() => onSimulateTicketsOpening(activeCreatedAlert)}
              className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-300 hover:border-emerald-500/60 hover:bg-emerald-500/20 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {isSimulating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              )}
              <span>
                {isSimulating
                  ? "Simulating..."
                  : "Simulate Tickets Opening (#2)"}
              </span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  const triggerSummaryTitle = formatTheatreSelectionSummary(
    selectedTheatresList.map((t) => t.name)
  );
  const triggerFormatTags = isAnyTheatreSelected
    ? anyTheatreOption.formatTags
    : Array.from(
        new Set(selectedTheatresList.flatMap((t) => t.formatTags))
      ).slice(0, 5);

  // 4-Field Alert Setup Form (2-column desktop layout: 1 & 2 left, 3 & 4 + CTA right)
  return (
    <section
      id="alert-creator"
      className="w-full rounded-2xl border border-[#27272a] bg-[#121215] p-5 shadow-2xl sm:p-6 lg:p-8"
    >
      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8"
      >
        {/* LEFT COLUMN: 1. Movie Name (2 dropdowns) + 2. Theatre */}
        <div className="space-y-5 lg:col-span-6 lg:border-r lg:border-[#27272a] lg:pr-8">
        {/* Field 1: Two Separate Searchable Movie Dropdowns */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-300">
              1. Movie Name
            </span>
            <span className="text-[10px] text-zinc-500">
              Pick from either list below
            </span>
          </div>

          {(
            [
              {
                bucket: "released" as const,
                label: "Released Movies in Theaters",
                placeholder: "Select a movie currently in theaters...",
                searchPlaceholder: "Search movies in theaters...",
                count: releasedMovies.length,
                items: filteredReleasedMovies,
                selected: selectedReleasedMovie,
                isOpen: releasedOpen,
                searchValue: releasedSearch,
                containerRef: releasedRef,
                setOpen: (next: boolean) => {
                  setReleasedOpen(next);
                  if (next) {
                    setUpcomingOpen(false);
                    setTheatreOpen(false);
                  }
                },
                setSearch: setReleasedSearch,
              },
              {
                bucket: "upcoming" as const,
                label: "To Be Released Movies",
                placeholder: "Select an upcoming movie...",
                searchPlaceholder: "Search upcoming releases...",
                count: upcomingMovies.length,
                items: filteredUpcomingMovies,
                selected: selectedUpcomingMovie,
                isOpen: upcomingOpen,
                searchValue: upcomingSearch,
                containerRef: upcomingRef,
                setOpen: (next: boolean) => {
                  setUpcomingOpen(next);
                  if (next) {
                    setReleasedOpen(false);
                    setTheatreOpen(false);
                  }
                },
                setSearch: setUpcomingSearch,
              },
            ] as const
          ).map((cfg) => {
            const trimmed = cfg.searchValue.trim();
            const hasExact = checkHasExactMatch(trimmed);
            const selectedReleaseShort = cfg.selected
              ? formatMovieReleaseShortIST(cfg.selected.releaseDate)
              : null;

            return (
              <div key={cfg.bucket} ref={cfg.containerRef} className="relative">
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-[11px] font-medium text-zinc-400">
                    {cfg.label}
                  </label>
                  <span className="font-mono-num text-[10px] text-zinc-500">
                    {cfg.count}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => cfg.setOpen(!cfg.isOpen)}
                  className={`flex w-full items-center justify-between rounded-xl border bg-[#09090b] px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                    cfg.selected
                      ? theme.softActiveBorderRow
                      : "border-[#27272a] hover:border-zinc-700"
                  }`}
                >
                  {isLoadingMovies && cfg.count === 0 && !cfg.selected ? (
                    <div className="flex items-center gap-2.5 py-1 text-xs text-zinc-400">
                      <Loader2
                        className={`h-4 w-4 animate-spin ${theme.accentText}`}
                      />
                      <span>Loading movies...</span>
                    </div>
                  ) : cfg.selected ? (
                    <div className="flex items-center gap-3 min-w-0">
                      <MovieThumbnail movie={cfg.selected} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-medium text-zinc-100">
                            {cfg.selected.title}
                          </span>
                          {cfg.selected.isCustom && (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${theme.badgePill}`}
                            >
                              Custom
                            </span>
                          )}
                          <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                            {cfg.selected.language}
                          </span>
                          {cfg.bucket === "released" ? (
                            cfg.selected.endsThisWeekend ? (
                              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                                Ends this weekend
                              </span>
                            ) : (
                              <span className="font-mono-num text-[10px] text-emerald-400">
                                {selectedReleaseShort
                                  ? `In theaters • ${selectedReleaseShort}`
                                  : "In theaters"}
                              </span>
                            )
                          ) : (
                            <span className="font-mono-num rounded border border-[#27272a] bg-[#121215] px-1.5 py-0.5 text-[10px] text-zinc-300">
                              {selectedReleaseShort || "TBA"}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2.5 py-1 text-xs text-zinc-500">
                      <Search className="h-3.5 w-3.5 text-zinc-600" />
                      <span>{cfg.placeholder}</span>
                    </div>
                  )}
                  <ChevronDown className="h-4 w-4 shrink-0 text-zinc-500" />
                </button>

                {cfg.isOpen && (
                  <div className="absolute z-30 mt-1.5 w-full rounded-xl border border-[#27272a] bg-[#09090b] p-2 shadow-2xl">
                    <div className="relative mb-2">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                      <input
                        type="text"
                        value={cfg.searchValue}
                        onChange={(e) => cfg.setSearch(e.target.value)}
                        placeholder={cfg.searchPlaceholder}
                        className={`h-8 w-full rounded-lg border border-[#27272a] bg-[#121215] pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 ${theme.inputFocus}`}
                        autoFocus
                      />
                    </div>

                    <div className="max-h-80 space-y-1.5 overflow-y-auto">
                      {cfg.items.map((movie) => {
                        const active = movie.id === selectedMovieId;
                        const shortDate = formatMovieReleaseShortIST(
                          movie.releaseDate
                        );
                        return (
                          <button
                            key={movie.id}
                            type="button"
                            onClick={() => {
                              onSelectMovieId(movie.id);
                              setCustomBucket(cfg.bucket);
                              setMovieError("");
                              cfg.setOpen(false);
                              cfg.setSearch("");
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer ${
                              active
                                ? theme.softActiveRow
                                : "hover:bg-zinc-900 text-zinc-300"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <MovieThumbnail movie={movie} small />
                              <div className="min-w-0">
                                <div className="truncate text-xs font-medium">
                                  {movie.title}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-500">
                                  <span>{movie.language}</span>
                                  {cfg.bucket === "released" ? (
                                    movie.endsThisWeekend ? (
                                      <>
                                        <span>•</span>
                                        <span className="text-amber-300">
                                          Ends this weekend
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <span>•</span>
                                        <span className="text-emerald-400">
                                          {shortDate
                                            ? `In theaters (${shortDate})`
                                            : "In theaters"}
                                        </span>
                                      </>
                                    )
                                  ) : (
                                    <>
                                      <span>•</span>
                                      <span className="font-mono-num text-zinc-400">
                                        {shortDate || "TBA"}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                            {active && (
                              <Check
                                className={`h-3.5 w-3.5 shrink-0 ${theme.accentText}`}
                              />
                            )}
                          </button>
                        );
                      })}

                      {trimmed.length >= 2 && !hasExact && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectCustomMovie(trimmed);
                            setCustomBucket(cfg.bucket);
                            setMovieError("");
                            cfg.setOpen(false);
                            cfg.setSearch("");
                          }}
                          className={`flex w-full items-center gap-2 rounded-lg border border-dashed px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer ${theme.dashedAction}`}
                        >
                          <PlusCircle
                            className={`h-3.5 w-3.5 shrink-0 ${theme.accentText}`}
                          />
                          <span className="truncate">
                            Track custom movie: &ldquo;{trimmed}&rdquo;
                          </span>
                        </button>
                      )}

                      {cfg.items.length === 0 && trimmed.length < 2 && (
                        <p className="py-3 text-center text-xs text-zinc-500">
                          {cfg.count === 0
                            ? "No movies in this list right now. Type at least 2 characters to track a custom title."
                            : "Type at least 2 characters to track any movie title."}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {movieError && (
            <p className="text-xs text-red-400">{movieError}</p>
          )}
        </div>

        {/* Field 2: Theatre Multi-Selector */}
        <div ref={theatreRef} className="relative">
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-medium text-zinc-300">
              2. Theatre
            </label>
            {!isAnyTheatreSelected && (
              <span
                className={`font-mono-num text-[10px] font-medium ${theme.accentTextSoft}`}
              >
                {selectedTheatresList.length} selected
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setTheatreOpen((o) => !o);
              setReleasedOpen(false);
              setUpcomingOpen(false);
            }}
            className="flex w-full items-center justify-between rounded-xl border border-[#27272a] bg-[#09090b] px-3.5 py-2.5 text-left hover:border-zinc-700 transition-colors cursor-pointer"
          >
            <div className="min-w-0 pr-2">
              <div className="flex items-center gap-2">
                <MapPin className={`h-3.5 w-3.5 shrink-0 ${theme.accentText}`} />
                <span className="truncate text-sm font-medium text-zinc-100">
                  {triggerSummaryTitle}
                </span>
                {!isAnyTheatreSelected &&
                  selectedTheatresList.length === 1 && (
                    <span className="shrink-0 text-[11px] text-zinc-500">
                      • {selectedTheatresList[0].area}
                    </span>
                  )}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {triggerFormatTags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded border border-[#27272a] bg-[#121215] px-1.5 py-0.5 text-[10px] font-medium text-zinc-400"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
            <ChevronDown className="h-4 w-4 shrink-0 text-zinc-500" />
          </button>

          {theatreOpen && (
            <div className="absolute z-30 mt-1.5 w-full rounded-xl border border-[#27272a] bg-[#09090b] p-2.5 shadow-2xl">
              {/* Search Box */}
              <div className="relative mb-2">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={theatreSearch}
                  onChange={(e) => setTheatreSearch(e.target.value)}
                  placeholder={theme.theatreSearchPlaceholder}
                  className={`h-8 w-full rounded-lg border border-[#27272a] bg-[#121215] pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 ${theme.inputFocus}`}
                  autoFocus
                />
              </div>

              {/* Quick Locality & Screen Filter Pills + Nearest Toggle */}
              <div className="mb-2.5 flex flex-wrap gap-1.5">
                {theatreFilters.map((pill) => {
                  const active = theatreFilter === pill.key;
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => setTheatreFilter(pill.key)}
                      className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                        active
                          ? theme.pillActive
                          : "border-[#27272a] bg-[#121215] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={handleToggleSortByNearest}
                  className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                    sortByNearest
                      ? theme.pillActive
                      : "border-[#27272a] bg-[#121215] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                  }`}
                >
                  Sort by nearest
                </button>
              </div>

              {/* Pinned Top Option: Any Theatre */}
              <button
                type="button"
                onClick={() => toggleTheatreId(ANY_THEATRE_ID)}
                className={`mb-2 flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                  isAnyTheatreSelected
                    ? theme.softActiveBorderRow
                    : "border-[#27272a] bg-[#121215]/70 text-zinc-300 hover:border-zinc-700"
                }`}
              >
                <div>
                  <div className="text-xs font-semibold">
                    {anyTheatreOption.name}
                  </div>
                  <div className="mt-0.5 text-[10px] text-zinc-400">
                    {anyTheatreOption.area}
                  </div>
                </div>
                {isAnyTheatreSelected && (
                  <Check className={`h-3.5 w-3.5 shrink-0 ${theme.accentText}`} />
                )}
              </button>

              {/* Grouped by Area / Locality */}
              <div className="max-h-64 space-y-3 overflow-y-auto pr-1">
                {groupedTheatres.map(({ locality, items }) => (
                  <div key={locality.id}>
                    <div className="sticky top-0 z-10 mb-1 bg-[#09090b]/95 px-1 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 backdrop-blur-sm">
                      {locality.label}
                    </div>
                    <div className="space-y-1">
                      {items.map((theatre) => {
                        const selected =
                          !isAnyTheatreSelected &&
                          selectedTheatreIds.includes(theatre.id);
                        return (
                          <button
                            key={theatre.id}
                            type="button"
                            onClick={() => toggleTheatreId(theatre.id)}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer ${
                              selected
                                ? theme.softActiveRow
                                : "hover:bg-zinc-900 text-zinc-300"
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <span
                                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] ${
                                  selected
                                    ? theme.checkboxActive
                                    : "border-zinc-700 bg-[#121215]"
                                }`}
                              >
                                {selected && <Check className="h-2.5 w-2.5" />}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-xs font-medium">
                                  {theatre.name}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-500">
                                  <span>{theatre.area}</span>
                                  <span>•</span>
                                  <span>{theatre.formatTags.join(" / ")}</span>
                                </div>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                {groupedTheatres.length === 0 && (
                  <p className="py-4 text-center text-xs text-zinc-500">
                    No theatres match that filter or search query.
                  </p>
                )}
              </div>

              {/* Footer Done Bar */}
              <div className="mt-2 flex items-center justify-between border-t border-[#27272a] pt-2">
                <span className="text-[11px] text-zinc-400">
                  {isAnyTheatreSelected
                    ? "Monitoring any cinema"
                    : `${selectedTheatresList.length} theatre${
                        selectedTheatresList.length > 1 ? "s" : ""
                      } selected`}
                </span>
                <button
                  type="button"
                  onClick={() => setTheatreOpen(false)}
                  className={`rounded-md px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer ${theme.primaryButtonSmall}`}
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
        </div>

        {/* RIGHT COLUMN: 3. Target Date (Inline Calendar) + 4. Email ID + Submit */}
        <div className="flex flex-col justify-between space-y-5 lg:col-span-6">
          <div className="space-y-5">
            {/* Field 3: Always-Visible Inline Calendar */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-medium text-zinc-300">
                  3. Target Date
                </label>
                <span className="font-mono-num text-[10px] text-zinc-500">
                  IST • Pick any upcoming date
                </span>
              </div>
              <InlineTargetCalendar
                selectedDateISO={selectedDateISO}
                todayISO={days[0].iso}
                tomorrowISO={days[1].iso}
                onSelectDate={setSelectedDateISO}
                theme={theme}
              />
            </div>

            {/* Field 4: Email ID */}
            <div>
              <label
                htmlFor="creator-email"
                className="mb-1.5 block text-xs font-medium text-zinc-300"
              >
                4. Email ID
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  id="creator-email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError("");
                  }}
                  placeholder="you@example.com"
                  className={`h-11 w-full rounded-xl border border-[#27272a] bg-[#09090b] pl-10 pr-4 text-sm text-zinc-100 placeholder:text-zinc-600 ${theme.inputFocusWithRing}`}
                />
              </div>
              {emailError && (
                <p className="mt-1.5 text-xs text-red-400">{emailError}</p>
              )}
            </div>
          </div>

          {/* Full-Width Submit */}
          <button
            type="submit"
            disabled={isSubmitting}
            className={`flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-medium disabled:opacity-60 active:scale-[0.995] transition-all cursor-pointer ${theme.primaryButton}`}
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <BellRing className="h-4 w-4" />
            )}
            <span>{isSubmitting ? "Setting Alert..." : "Set Ticket Alert"}</span>
          </button>
        </div>
      </form>
    </section>
  );
}
