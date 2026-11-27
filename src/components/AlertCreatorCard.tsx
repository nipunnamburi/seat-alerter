"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BellRing,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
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
  ALL_KUKATPALLY_OPTION,
  ALL_KUKATPALLY_THEATRE_ID,
  KUKATPALLY_20KM_THEATRES,
  THEATRE_ZONES,
  formatTheatreSelectionSummary,
} from "@/data/hyderabad-theatres";
import { getNextSevenDays } from "@/data/mock-data";
import type { MovieOption, TheatreOption, TicketAlert } from "@/types/alert";

export interface CreateAlertPayload {
  movieId: string;
  movieTitle: string;
  theatreIds: string[];
  theatreNames: string[];
  targetDate: string;
  email: string;
}

type TheatreFilterKey =
  | "all"
  | "kukatpally"
  | "multiplex"
  | "single"
  | "premium";

const THEATRE_FILTERS: { key: TheatreFilterKey; label: string }[] = [
  { key: "all", label: "All (<20 km)" },
  { key: "kukatpally", label: "Kukatpally Only (<3 km)" },
  { key: "multiplex", label: "Multiplexes" },
  { key: "single", label: "Single Screens (FDFS)" },
  { key: "premium", label: "Dolby Atmos / PCX / 4DX" },
];

interface AlertCreatorCardProps {
  movies: MovieOption[];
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

function MovieThumbnail({
  movie,
  small = false,
}: {
  movie?: MovieOption | null;
  small?: boolean;
}) {
  const sizeClass = small ? "h-8 w-6" : "h-10 w-8";
  if (movie?.posterUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={movie.posterUrl}
        alt={movie.title}
        className={`${sizeClass} shrink-0 rounded border border-white/10 object-cover bg-zinc-900`}
      />
    );
  }
  return (
    <div
      className={`flex ${sizeClass} shrink-0 items-center justify-center rounded-md border border-white/10 bg-gradient-to-br ${
        movie?.posterGradient || "from-violet-900/60 via-zinc-900 to-zinc-950"
      }`}
    >
      <Film className="h-3.5 w-3.5 text-zinc-200" />
    </div>
  );
}

function matchesTheatreFilter(
  theatre: TheatreOption,
  filter: TheatreFilterKey
): boolean {
  if (filter === "all") return true;
  if (filter === "kukatpally") return theatre.distanceKm <= 3.0;
  if (filter === "multiplex") return theatre.venueType === "MULTIPLEX";
  if (filter === "single") return theatre.venueType === "SINGLE_SCREEN";
  if (filter === "premium") {
    return theatre.formatTags.some((tag) => {
      const upper = tag.toUpperCase();
      return (
        upper.includes("ATMOS") ||
        upper.includes("PCX") ||
        upper.includes("4DX") ||
        upper.includes("IMAX") ||
        upper.includes("DOLBY CINEMA")
      );
    });
  }
  return true;
}

export function AlertCreatorCard({
  movies,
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
  const days = useMemo(() => getNextSevenDays(), []);
  const [selectedDateISO, setSelectedDateISO] = useState<string>(days[0].iso);
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [movieError, setMovieError] = useState("");

  // Movie searchable dropdown
  const [movieOpen, setMovieOpen] = useState(false);
  const [movieSearch, setMovieSearch] = useState("");
  const movieRef = useRef<HTMLDivElement>(null);

  // Theatre searchable multi-select dropdown
  const [theatreOpen, setTheatreOpen] = useState(false);
  const [theatreSearch, setTheatreSearch] = useState("");
  const [theatreFilter, setTheatreFilter] = useState<TheatreFilterKey>("all");
  const theatreRef = useRef<HTMLDivElement>(null);

  // Custom date popover
  const [datePopoverOpen, setDatePopoverOpen] = useState(false);
  const dateRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (movieRef.current && !movieRef.current.contains(e.target as Node)) {
        setMovieOpen(false);
      }
      if (
        theatreRef.current &&
        !theatreRef.current.contains(e.target as Node)
      ) {
        setTheatreOpen(false);
      }
      if (dateRef.current && !dateRef.current.contains(e.target as Node)) {
        setDatePopoverOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedMovie = useMemo(() => {
    if (customMovie && customMovie.id === selectedMovieId) {
      return customMovie;
    }
    return movies.find((m) => m.id === selectedMovieId) || movies[0] || null;
  }, [movies, selectedMovieId, customMovie]);

  const isAllKukatpallySelected =
    selectedTheatreIds.length === 0 ||
    selectedTheatreIds.includes(ALL_KUKATPALLY_THEATRE_ID);

  const selectedTheatresList = useMemo(() => {
    if (isAllKukatpallySelected) return [ALL_KUKATPALLY_OPTION];
    return KUKATPALLY_20KM_THEATRES.filter((t) =>
      selectedTheatreIds.includes(t.id)
    );
  }, [isAllKukatpallySelected, selectedTheatreIds]);

  const filteredMovies = useMemo(() => {
    const q = movieSearch.trim().toLowerCase();
    if (!q) return movies;
    return movies.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.language.toLowerCase().includes(q) ||
        m.bookingStatus.toLowerCase().includes(q)
    );
  }, [movies, movieSearch]);

  const trimmedSearch = movieSearch.trim();
  const hasExactMatch = useMemo(() => {
    if (!trimmedSearch) return true;
    const lower = trimmedSearch.toLowerCase();
    return movies.some((m) => m.title.toLowerCase() === lower);
  }, [movies, trimmedSearch]);

  const groupedTheatres = useMemo(() => {
    const q = theatreSearch.trim().toLowerCase();

    return THEATRE_ZONES.map((zone) => {
      const items = KUKATPALLY_20KM_THEATRES.filter((t) => {
        if (t.zone !== zone.id) return false;
        if (!matchesTheatreFilter(t, theatreFilter)) return false;
        if (!q) return true;
        return (
          t.name.toLowerCase().includes(q) ||
          t.area.toLowerCase().includes(q) ||
          `${t.distanceKm} km`.includes(q) ||
          t.formatTags.some((tag) => tag.toLowerCase().includes(q))
        );
      });
      return { zone, items };
    }).filter((group) => group.items.length > 0);
  }, [theatreFilter, theatreSearch]);

  const toggleTheatreId = (id: string) => {
    if (id === ALL_KUKATPALLY_THEATRE_ID) {
      onChangeTheatreIds([ALL_KUKATPALLY_THEATRE_ID]);
      return;
    }

    const current = selectedTheatreIds.filter(
      (tid) => tid !== ALL_KUKATPALLY_THEATRE_ID
    );
    const next = current.includes(id)
      ? current.filter((tid) => tid !== id)
      : [...current, id];

    onChangeTheatreIds(
      next.length === 0 ? [ALL_KUKATPALLY_THEATRE_ID] : next
    );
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

    const finalTheatreIds = isAllKukatpallySelected
      ? [ALL_KUKATPALLY_THEATRE_ID]
      : selectedTheatresList.map((t) => t.id);
    const finalTheatreNames = selectedTheatresList.map((t) => t.name);

    await onCreateAlert({
      movieId: selectedMovie.id,
      movieTitle: selectedMovie.title,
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
      <section className="mx-auto w-full max-w-xl rounded-2xl border border-[#27272a] bg-[#121215] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#27272a] pb-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                isTriggered
                  ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-400"
                  : "border-[#8b5cf6]/35 bg-[#8b5cf6]/15 text-[#a78bfa]"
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
                  isTriggered ? "text-emerald-400" : "text-[#a78bfa]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isTriggered
                      ? "bg-emerald-400"
                      : "animate-pulse bg-[#8b5cf6]"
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
              <Mail className="h-3.5 w-3.5 text-[#a78bfa]" />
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
  const triggerFormatTags = isAllKukatpallySelected
    ? ALL_KUKATPALLY_OPTION.formatTags
    : Array.from(
        new Set(selectedTheatresList.flatMap((t) => t.formatTags))
      ).slice(0, 5);

  // 4-Field Alert Setup Form
  return (
    <section
      id="alert-creator"
      className="mx-auto w-full max-w-xl rounded-2xl border border-[#27272a] bg-[#121215] p-6 shadow-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Field 1: Movie Name */}
        <div ref={movieRef} className="relative">
          <label className="mb-1.5 block text-xs font-medium text-zinc-300">
            1. Movie Name
          </label>
          <button
            type="button"
            onClick={() => {
              setMovieOpen((o) => !o);
              setTheatreOpen(false);
              setDatePopoverOpen(false);
            }}
            className="flex w-full items-center justify-between rounded-xl border border-[#27272a] bg-[#09090b] px-3.5 py-2.5 text-left hover:border-zinc-700 transition-colors cursor-pointer"
          >
            {isLoadingMovies && !selectedMovie ? (
              <div className="flex items-center gap-2.5 py-1 text-xs text-zinc-400">
                <Loader2 className="h-4 w-4 animate-spin text-[#a78bfa]" />
                <span>Loading live Hyderabad theatrical releases...</span>
              </div>
            ) : selectedMovie ? (
              <div className="flex items-center gap-3 min-w-0">
                <MovieThumbnail movie={selectedMovie} />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-medium text-zinc-100">
                      {selectedMovie.title}
                    </span>
                    {selectedMovie.isCustom ? (
                      <span className="rounded border border-[#8b5cf6]/40 bg-[#8b5cf6]/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-[#c4b5fd]">
                        Custom
                      </span>
                    ) : (
                      selectedMovie.isNew && (
                        <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-300 shadow-[0_0_10px_rgba(34,197,94,0.25)]">
                          NEW
                        </span>
                      )
                    )}
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                      {selectedMovie.language}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                    <span>{selectedMovie.releaseLabel}</span>
                    <span>•</span>
                    <span
                      className={
                        selectedMovie.bookingStatus === "Bookings Open" ||
                        selectedMovie.bookingStatus === "Limited Shows"
                          ? "text-emerald-400"
                          : "text-amber-400"
                      }
                    >
                      {selectedMovie.bookingStatus}
                    </span>
                    {selectedMovie.isNew && !selectedMovie.isCustom && (
                      <>
                        <span>•</span>
                        <span className="font-mono-num inline-flex items-center gap-1 text-[10px] text-zinc-400">
                          <Clock className="h-2.5 w-2.5 text-emerald-400" />
                          {selectedMovie.relativeDiscoveredTime}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 py-1 text-xs text-zinc-400">
                <Search className="h-4 w-4 text-zinc-500" />
                <span>Search or type any movie name to track...</span>
              </div>
            )}
            <ChevronDown className="h-4 w-4 shrink-0 text-zinc-500" />
          </button>

          {movieError && (
            <p className="mt-1.5 text-xs text-red-400">{movieError}</p>
          )}

          {movieOpen && (
            <div className="absolute z-30 mt-1.5 w-full rounded-xl border border-[#27272a] bg-[#09090b] p-2 shadow-2xl">
              <div className="relative mb-2">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={movieSearch}
                  onChange={(e) => setMovieSearch(e.target.value)}
                  placeholder="Search or type any upcoming movie..."
                  className="h-8 w-full rounded-lg border border-[#27272a] bg-[#121215] pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#8b5cf6] focus:outline-none"
                  autoFocus
                />
              </div>

              <div className="max-h-64 space-y-1 overflow-y-auto">
                {filteredMovies.map((movie) => {
                  const active = movie.id === selectedMovieId;
                  return (
                    <button
                      key={movie.id}
                      type="button"
                      onClick={() => {
                        onSelectMovieId(movie.id);
                        setMovieError("");
                        setMovieOpen(false);
                        setMovieSearch("");
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer ${
                        active
                          ? "bg-[#8b5cf6]/15 text-zinc-100"
                          : "hover:bg-zinc-900 text-zinc-300"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <MovieThumbnail movie={movie} small />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-medium">
                              {movie.title}
                            </span>
                            {movie.isNew && (
                              <span className="shrink-0 rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-300 shadow-[0_0_8px_rgba(34,197,94,0.2)]">
                                NEW
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-500">
                            <span>{movie.language}</span>
                            <span>•</span>
                            <span
                              className={
                                movie.bookingStatus === "Bookings Open" ||
                                movie.bookingStatus === "Limited Shows"
                                  ? "text-emerald-400"
                                  : "text-amber-400"
                              }
                            >
                              {movie.bookingStatus}
                            </span>
                            {movie.isNew && (
                              <>
                                <span>•</span>
                                <span className="font-mono-num text-zinc-400">
                                  {movie.relativeDiscoveredTime}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      {active && (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[#a78bfa]" />
                      )}
                    </button>
                  );
                })}

                {trimmedSearch.length >= 2 && !hasExactMatch && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCustomMovie(trimmedSearch);
                      setMovieError("");
                      setMovieOpen(false);
                      setMovieSearch("");
                    }}
                    className="flex w-full items-center gap-2 rounded-lg border border-dashed border-[#8b5cf6]/45 bg-[#8b5cf6]/10 px-2.5 py-2 text-left text-xs font-medium text-[#c4b5fd] hover:bg-[#8b5cf6]/20 transition-colors cursor-pointer"
                  >
                    <PlusCircle className="h-3.5 w-3.5 shrink-0 text-[#a78bfa]" />
                    <span className="truncate">
                      Track custom movie: &ldquo;{trimmedSearch}&rdquo;
                    </span>
                  </button>
                )}

                {filteredMovies.length === 0 && trimmedSearch.length < 2 && (
                  <p className="py-3 text-center text-xs text-zinc-500">
                    Type at least 2 characters to track any movie title.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Field 2: Kukatpally 20 km Multi-Theatre Selector */}
        <div ref={theatreRef} className="relative">
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-medium text-zinc-300">
              2. Hyderabad Theatres (within 20 km of Kukatpally)
            </label>
            {!isAllKukatpallySelected && (
              <span className="font-mono-num text-[10px] font-medium text-[#c4b5fd]">
                {selectedTheatresList.length} selected
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setTheatreOpen((o) => !o);
              setMovieOpen(false);
              setDatePopoverOpen(false);
            }}
            className="flex w-full items-center justify-between rounded-xl border border-[#27272a] bg-[#09090b] px-3.5 py-2.5 text-left hover:border-zinc-700 transition-colors cursor-pointer"
          >
            <div className="min-w-0 pr-2">
              <div className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#a78bfa]" />
                <span className="truncate text-sm font-medium text-zinc-100">
                  {triggerSummaryTitle}
                </span>
                {!isAllKukatpallySelected &&
                  selectedTheatresList.length === 1 && (
                    <span className="font-mono-num shrink-0 rounded border border-[#27272a] bg-[#121215] px-1.5 py-0.5 text-[10px] text-zinc-400">
                      {selectedTheatresList[0].distanceKm} km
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
                  placeholder="Search PVR Nexus, AMB, Prasads, 70MM, Atmos..."
                  className="h-8 w-full rounded-lg border border-[#27272a] bg-[#121215] pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#8b5cf6] focus:outline-none"
                  autoFocus
                />
              </div>

              {/* Quick Area & Screen Filter Pills */}
              <div className="mb-2.5 flex flex-wrap gap-1.5">
                {THEATRE_FILTERS.map((pill) => {
                  const active = theatreFilter === pill.key;
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => setTheatreFilter(pill.key)}
                      className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                        active
                          ? "border-[#8b5cf6] bg-[#8b5cf6]/20 text-[#c4b5fd]"
                          : "border-[#27272a] bg-[#121215] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>

              {/* Pinned Top Option: All within 20 km */}
              <button
                type="button"
                onClick={() => toggleTheatreId(ALL_KUKATPALLY_THEATRE_ID)}
                className={`mb-2 flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                  isAllKukatpallySelected
                    ? "border-[#8b5cf6]/60 bg-[#8b5cf6]/15 text-zinc-100"
                    : "border-[#27272a] bg-[#121215]/70 text-zinc-300 hover:border-zinc-700"
                }`}
              >
                <div>
                  <div className="text-xs font-semibold">
                    {ALL_KUKATPALLY_OPTION.name}
                  </div>
                  <div className="mt-0.5 text-[10px] text-zinc-400">
                    Covers KPHB, Moosapet, Miyapur, Gachibowli, Ameerpet,
                    Khairatabad &amp; RTC X Roads
                  </div>
                </div>
                {isAllKukatpallySelected && (
                  <Check className="h-3.5 w-3.5 shrink-0 text-[#a78bfa]" />
                )}
              </button>

              {/* Grouped Proximity Zones */}
              <div className="max-h-64 space-y-3 overflow-y-auto pr-1">
                {groupedTheatres.map(({ zone, items }) => (
                  <div key={zone.id}>
                    <div className="sticky top-0 z-10 mb-1 bg-[#09090b]/95 px-1 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 backdrop-blur-sm">
                      {zone.label}
                    </div>
                    <div className="space-y-1">
                      {items.map((theatre) => {
                        const selected =
                          !isAllKukatpallySelected &&
                          selectedTheatreIds.includes(theatre.id);
                        return (
                          <button
                            key={theatre.id}
                            type="button"
                            onClick={() => toggleTheatreId(theatre.id)}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors cursor-pointer ${
                              selected
                                ? "bg-[#8b5cf6]/15 text-zinc-100"
                                : "hover:bg-zinc-900 text-zinc-300"
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <span
                                className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] ${
                                  selected
                                    ? "border-[#8b5cf6] bg-[#8b5cf6] text-white"
                                    : "border-zinc-700 bg-[#121215]"
                                }`}
                              >
                                {selected && <Check className="h-2.5 w-2.5" />}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="truncate text-xs font-medium">
                                    {theatre.name}
                                  </span>
                                  <span className="font-mono-num shrink-0 rounded bg-zinc-800/90 px-1.5 py-0.5 text-[10px] text-zinc-300">
                                    {theatre.distanceKm.toFixed(1)} km
                                  </span>
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-zinc-500">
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
                  {isAllKukatpallySelected
                    ? "All 33 Kukatpally-zone cinemas selected"
                    : `${selectedTheatresList.length} theatre${
                        selectedTheatresList.length > 1 ? "s" : ""
                      } selected`}
                </span>
                <button
                  type="button"
                  onClick={() => setTheatreOpen(false)}
                  className="rounded-md bg-[#8b5cf6] px-3 py-1 text-[11px] font-medium text-white hover:bg-[#7c3aed] cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Field 3: Date (7-day pills + custom date picker popover) */}
        <div ref={dateRef} className="relative">
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-medium text-zinc-300">
              3. Target Date
            </label>
            <button
              type="button"
              onClick={() => {
                setDatePopoverOpen((o) => !o);
                setMovieOpen(false);
                setTheatreOpen(false);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#a78bfa] hover:text-[#c4b5fd] cursor-pointer"
            >
              <Calendar className="h-3 w-3" />
              <span>Pick custom date</span>
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
            {days.map((d) => {
              const active = selectedDateISO === d.iso;
              return (
                <button
                  key={d.iso}
                  type="button"
                  onClick={() => setSelectedDateISO(d.iso)}
                  className={`rounded-lg border px-2 py-2 text-center transition-all cursor-pointer ${
                    active
                      ? "border-[#8b5cf6] bg-[#8b5cf6]/15 text-zinc-100"
                      : "border-[#27272a] bg-[#09090b] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                  }`}
                >
                  <div className="truncate text-[11px] font-medium">
                    {d.shortLabel}
                  </div>
                  <div className="font-mono-num mt-0.5 text-[10px] text-zinc-500">
                    {d.subLabel}
                  </div>
                </button>
              );
            })}
          </div>

          {datePopoverOpen && (
            <div className="absolute right-0 z-30 mt-2 rounded-xl border border-[#27272a] bg-[#09090b] p-3 shadow-2xl">
              <label className="mb-1.5 block text-[11px] text-zinc-400">
                Choose any upcoming date
              </label>
              <input
                type="date"
                value={selectedDateISO}
                min={days[0].iso}
                onChange={(e) => {
                  if (e.target.value) {
                    setSelectedDateISO(e.target.value);
                    setDatePopoverOpen(false);
                  }
                }}
                className="font-mono-num rounded-lg border border-[#27272a] bg-[#121215] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-[#8b5cf6] focus:outline-none"
              />
            </div>
          )}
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
              className="h-11 w-full rounded-xl border border-[#27272a] bg-[#09090b] pl-10 pr-4 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[#8b5cf6] focus:outline-none focus:ring-1 focus:ring-[#8b5cf6]/40"
            />
          </div>
          {emailError && (
            <p className="mt-1.5 text-xs text-red-400">{emailError}</p>
          )}
        </div>

        {/* Full-Width Submit */}
        <button
          type="submit"
          disabled={isSubmitting}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#8b5cf6] text-sm font-medium text-white shadow-[0_0_24px_rgba(139,92,246,0.3)] hover:bg-[#7c3aed] disabled:opacity-60 active:scale-[0.995] transition-all cursor-pointer"
        >
          {isSubmitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <BellRing className="h-4 w-4" />
          )}
          <span>{isSubmitting ? "Setting Alert..." : "Set Ticket Alert"}</span>
        </button>
      </form>
    </section>
  );
}
