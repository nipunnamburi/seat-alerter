"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  Loader2,
  Mail,
  MapPin,
  Search,
  Ticket,
  X,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";

interface BmsTheatreItem {
  id: string;
  bmsVenueCode: string;
  name: string;
  normalizedName: string;
  areaOrLocality: string | null;
  latitude: number | null;
  longitude: number | null;
  sourceUrl: string | null;
  isActive: boolean;
  lastSyncedAt: string | null;
}

interface TheatresResponse {
  theatres: BmsTheatreItem[];
  total: number;
  page: number;
  totalPages: number;
  areas: string[];
  error?: string;
}

const PAGE_LIMIT = 30;

export default function BookMyShowTheatresPage() {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedArea, setSelectedArea] = useState<string>("all");
  const [page, setPage] = useState(1);

  const [theatres, setTheatres] = useState<BmsTheatreItem[]>([]);
  const [areas, setAreas] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Alert subscription modal state
  const [activeTheatre, setActiveTheatre] = useState<BmsTheatreItem | null>(
    null
  );
  const [email, setEmail] = useState("");
  const [movieQuery, setMovieQuery] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalFeedback, setModalFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Debounce search input by 250ms
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadTheatres = useCallback(async () => {
    setIsLoading(true);
    setFetchError(null);
    try {
      const params = new URLSearchParams();
      if (debouncedQuery) params.set("q", debouncedQuery);
      if (selectedArea && selectedArea !== "all") {
        params.set("area", selectedArea);
      }
      params.set("page", String(page));
      params.set("limit", String(PAGE_LIMIT));

      const res = await fetch(`/api/bms/theatres?${params.toString()}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as TheatresResponse;

      if (!res.ok) {
        setFetchError(data.error || "Unable to load BookMyShow theatres.");
        setTheatres([]);
        return;
      }

      setTheatres(data.theatres ?? []);
      setTotal(data.total ?? 0);
      setTotalPages(data.totalPages ?? 1);
      if (Array.isArray(data.areas)) {
        setAreas(data.areas);
      }
    } catch {
      setFetchError("Network error while loading BookMyShow theatres.");
      setTheatres([]);
    } finally {
      setIsLoading(false);
    }
  }, [debouncedQuery, page, selectedArea]);

  useEffect(() => {
    void loadTheatres();
  }, [loadTheatres]);

  const openAlertModal = (theatre: BmsTheatreItem) => {
    setActiveTheatre(theatre);
    setModalFeedback(null);
  };

  const closeAlertModal = () => {
    setActiveTheatre(null);
    setModalFeedback(null);
  };

  const handleAlertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTheatre || isSubmitting) return;

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setModalFeedback({
        type: "error",
        message: "Please enter a valid email address.",
      });
      return;
    }

    setIsSubmitting(true);
    setModalFeedback(null);

    try {
      const res = await fetch("/api/bms/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: trimmedEmail,
          bmsTheatreId: activeTheatre.id,
          movieQuery: movieQuery.trim() || null,
        }),
      });

      const data = (await res.json()) as {
        created?: boolean;
        error?: string;
        theatre?: { name: string };
      };

      if (!res.ok) {
        setModalFeedback({
          type: "error",
          message: data.error || "Could not create BookMyShow alert.",
        });
        return;
      }

      setModalFeedback({
        type: "success",
        message: data.created
          ? `Alert active! We'll email ${trimmedEmail} when ${activeTheatre.name} lists matching shows.`
          : `Your alert for ${activeTheatre.name} (${trimmedEmail}) is already active and updated.`,
      });
    } catch {
      setModalFeedback({
        type: "error",
        message: "Network error while saving alert subscription.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const rangeStart = total === 0 ? 0 : (page - 1) * PAGE_LIMIT + 1;
  const rangeEnd = Math.min(total, page * PAGE_LIMIT);

  return (
    <div className="relative min-h-screen bg-[#09090b] text-zinc-100 selection:bg-[#f84464]/30 selection:text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_60%_35%_at_50%_0%,rgba(248,68,100,0.14),transparent)]"
      />

      <Navbar
        platform="bookmyshow"
        rightSlot={
          <span className="font-mono-num inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#27272a] bg-[#121215] px-3 text-[11px] font-medium text-zinc-200">
            <Ticket className="h-3.5 w-3.5 text-[#f84464]" />
            <span>{total} theatres</span>
          </span>
        }
      />

      <main className="relative mx-auto max-w-5xl px-4 py-10 sm:px-6">
        {/* Header */}
        <div className="mx-auto mb-8 max-w-2xl text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#f84464]/35 bg-[#f84464]/15 px-3 py-1 text-[11px] font-semibold tracking-tight text-[#fda4af]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#f84464]" />
            <span>BookMyShow • Hyderabad</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-100 sm:text-3xl">
            BookMyShow Hyderabad Theatres Directory
          </h1>
          <p className="mt-2 text-xs text-zinc-400 sm:text-sm">
            Zero-login email alerts for{" "}
            <span className="font-mono-num font-medium text-zinc-200">
              {total}
            </span>{" "}
            BookMyShow cinemas across Hyderabad. Pick any theatre to watch for
            new releases or specific movies.
          </p>
        </div>

        {/* Search & Locality Filter Card */}
        <section className="rounded-2xl border border-[#27272a] bg-[#121215] p-4 shadow-2xl sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search AMB, Prasads, Kukatpally, RTC X Roads, venue code..."
                className="h-10 w-full rounded-xl border border-[#27272a] bg-[#09090b] pl-10 pr-9 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[#f84464] focus:outline-none focus:ring-1 focus:ring-[#f84464]/40"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="font-mono-num shrink-0 text-xs text-zinc-400">
              Showing {rangeStart}–{rangeEnd} of {total}
            </div>
          </div>

          {/* Locality Filter Chips */}
          {areas.length > 0 && (
            <div className="mt-3.5 flex flex-wrap gap-1.5 border-t border-[#27272a]/80 pt-3.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedArea("all");
                  setPage(1);
                }}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  selectedArea === "all"
                    ? "border-[#f84464] bg-[#f84464]/20 text-[#fda4af]"
                    : "border-[#27272a] bg-[#09090b] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                }`}
              >
                All Localities
              </button>
              {areas.map((area) => {
                const active =
                  selectedArea.toLowerCase() === area.toLowerCase();
                return (
                  <button
                    key={area}
                    type="button"
                    onClick={() => {
                      setSelectedArea(area);
                      setPage(1);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? "border-[#f84464] bg-[#f84464]/20 text-[#fda4af]"
                        : "border-[#27272a] bg-[#09090b] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                    }`}
                  >
                    {area}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Directory List */}
        <section className="mt-6">
          {isLoading ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-[#27272a] bg-[#121215] py-16 text-zinc-400">
              <Loader2 className="mb-2.5 h-5 w-5 animate-spin text-[#f84464]" />
              <p className="text-xs">Loading BookMyShow Hyderabad theatres...</p>
            </div>
          ) : fetchError ? (
            <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-5 py-10 text-center">
              <AlertCircle className="mx-auto mb-2 h-6 w-6 text-red-400" />
              <p className="text-xs font-medium text-red-200">{fetchError}</p>
              <button
                type="button"
                onClick={() => void loadTheatres()}
                className="mt-3 rounded-lg border border-red-500/35 bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/25 cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : theatres.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#27272a] bg-[#121215]/50 px-5 py-14 text-center">
              <p className="text-sm font-medium text-zinc-200">
                No theatres matched your filters
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Try clearing the search query or selecting &ldquo;All
                Localities&rdquo;.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {theatres.map((theatre) => (
                <article
                  key={theatre.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-[#27272a] bg-[#121215] p-4 transition-colors hover:border-zinc-700"
                >
                  <div className="min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-sm font-semibold leading-snug text-zinc-100">
                        {theatre.name}
                      </h2>
                      {theatre.sourceUrl && (
                        <a
                          href={theatre.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${theatre.name} on BookMyShow`}
                          className="shrink-0 rounded-lg border border-[#27272a] bg-[#09090b] p-1.5 text-zinc-400 hover:border-zinc-700 hover:text-zinc-100 transition-colors"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                      {theatre.areaOrLocality && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#27272a] bg-[#09090b] px-2 py-0.5 text-zinc-300">
                          <MapPin className="h-3 w-3 text-[#f84464]" />
                          {theatre.areaOrLocality}
                        </span>
                      )}
                      <span className="font-mono-num rounded-md border border-[#27272a] bg-[#09090b] px-2 py-0.5 text-[10px] text-zinc-400">
                        {theatre.bmsVenueCode}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-[#27272a]/80 pt-3">
                    <span className="text-[11px] text-zinc-500">
                      Instant showtime email alerts
                    </span>
                    <button
                      type="button"
                      onClick={() => openAlertModal(theatre)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#f84464] px-3 py-1.5 text-xs font-medium text-white shadow-[0_0_18px_rgba(248,68,100,0.25)] hover:bg-[#e02e4f] transition-colors cursor-pointer"
                    >
                      <BellRing className="h-3.5 w-3.5" />
                      <span>Alert Me</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="mt-6 flex items-center justify-between rounded-xl border border-[#27272a] bg-[#121215] px-4 py-3 text-xs">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-[#27272a] bg-[#09090b] px-3 py-1.5 font-medium text-zinc-200 hover:border-zinc-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Previous</span>
              </button>

              <span className="font-mono-num text-zinc-400">
                Page {page} of {totalPages}
              </span>

              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-[#27272a] bg-[#09090b] px-3 py-1.5 font-medium text-zinc-200 hover:border-zinc-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </section>
      </main>

      {/* Alert Me Modal */}
      {activeTheatre && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bms-alert-modal-title"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#27272a] bg-[#121215] shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#27272a] bg-[#09090b] px-5 py-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#f84464]/35 bg-[#f84464]/15 text-[#f84464]">
                  <BellRing className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="bms-alert-modal-title"
                    className="truncate text-sm font-semibold text-zinc-100"
                  >
                    Watch BookMyShow Theatre
                  </h2>
                  <p className="truncate text-[11px] text-zinc-400">
                    {activeTheatre.name}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={closeAlertModal}
                aria-label="Close modal"
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAlertSubmit} className="space-y-4 p-5">
              <div className="rounded-xl border border-[#27272a] bg-[#09090b] p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-500">Locality</span>
                  <span className="font-medium text-zinc-200">
                    {activeTheatre.areaOrLocality || "Hyderabad"}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="text-zinc-500">Venue Code</span>
                  <span className="font-mono-num text-[11px] text-[#fda4af]">
                    {activeTheatre.bmsVenueCode}
                  </span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="bms-alert-email"
                  className="mb-1.5 block text-xs font-medium text-zinc-300"
                >
                  Email ID (Zero Login)
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="bms-alert-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="h-10 w-full rounded-xl border border-[#27272a] bg-[#09090b] pl-10 pr-4 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[#f84464] focus:outline-none focus:ring-1 focus:ring-[#f84464]/40"
                    autoFocus
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="bms-alert-movie"
                  className="mb-1.5 block text-xs font-medium text-zinc-300"
                >
                  Movie Filter{" "}
                  <span className="font-normal text-zinc-500">(optional)</span>
                </label>
                <div className="relative">
                  <Film className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="bms-alert-movie"
                    type="text"
                    value={movieQuery}
                    onChange={(e) => setMovieQuery(e.target.value)}
                    placeholder="Leave blank for any new release at this theatre"
                    className="h-10 w-full rounded-xl border border-[#27272a] bg-[#09090b] pl-10 pr-4 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[#f84464] focus:outline-none focus:ring-1 focus:ring-[#f84464]/40"
                  />
                </div>
              </div>

              {modalFeedback && (
                <div
                  className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                    modalFeedback.type === "error"
                      ? "border-red-500/35 bg-red-500/10 text-red-200"
                      : "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
                  }`}
                >
                  {modalFeedback.type === "error" ? (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  )}
                  <span>{modalFeedback.message}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeAlertModal}
                  className="h-10 rounded-xl border border-[#27272a] bg-[#09090b] px-4 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:text-zinc-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#f84464] px-4 text-xs font-medium text-white shadow-[0_0_20px_rgba(248,68,100,0.35)] hover:bg-[#e02e4f] disabled:opacity-60 cursor-pointer"
                >
                  {isSubmitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <BellRing className="h-3.5 w-3.5" />
                  )}
                  <span>{isSubmitting ? "Saving..." : "Set Alert"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
