"use client";

import React from "react";
import { Bell, Clock, Film, Loader2, RefreshCw } from "lucide-react";
import type { MovieDataSource, MovieOption } from "@/types/alert";

interface HyderabadWatchlistProps {
  movies: MovieOption[];
  dataSource: MovieDataSource;
  isLoading: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
  onPrefillMovie: (movieId: string) => void;
}

const SOURCE_LABELS: Record<MovieDataSource, string> = {
  DISTRICT_LIVE: "District Live",
  APIFY_DISTRICT: "District (Apify)",
  TMDB_INDIA_FALLBACK: "TMDB India Backup",
  REDIS_CACHE: "Cached Feed",
  POSTGRES_CACHE: "Database Cache",
  NONE: "Offline / Unconfigured",
};

export function HyderabadWatchlist({
  movies,
  dataSource,
  isLoading,
  isRefreshing,
  onRefresh,
  onPrefillMovie,
}: HyderabadWatchlistProps) {
  return (
    <section className="mx-auto mt-10 w-full max-w-xl">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold tracking-tight text-zinc-100">
              Hyderabad Live Movies &amp; Watchlist
            </h2>
            <span className="font-mono-num rounded border border-[#27272a] bg-[#121215] px-1.5 py-0.5 text-[10px] text-zinc-400">
              {SOURCE_LABELS[dataSource]}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-zinc-500">
            Current &amp; upcoming Hyderabad theatrical releases ranked by
            freshness.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#27272a] bg-[#121215] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 hover:border-zinc-700 hover:text-zinc-100 disabled:opacity-60 transition-colors cursor-pointer"
        >
          <RefreshCw
            className={`h-3 w-3 text-[#a78bfa] ${
              isRefreshing ? "animate-spin" : ""
            }`}
          />
          <span>{isRefreshing ? "Syncing..." : "Refresh Movies"}</span>
        </button>
      </div>

      {isLoading && movies.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#27272a] bg-[#121215] py-12 text-zinc-400">
          <Loader2 className="mb-2 h-5 w-5 animate-spin text-[#a78bfa]" />
          <p className="text-xs">Syncing live Hyderabad theatrical movies...</p>
        </div>
      ) : movies.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#27272a] bg-[#121215]/50 px-5 py-10 text-center">
          <p className="text-xs font-medium text-zinc-200">
            No live movies fetched yet
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">
            Add <code className="text-zinc-300">TMDB_API_KEY</code> in{" "}
            <code className="text-zinc-300">.env</code> for automatic India
            theatrical fallback, or type any movie name above using{" "}
            <strong className="text-zinc-300">Track custom movie</strong>.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#27272a] overflow-hidden rounded-2xl border border-[#27272a] bg-[#121215]">
          {movies.map((movie) => {
            const isOpen =
              movie.bookingStatus === "Bookings Open" ||
              movie.bookingStatus === "Limited Shows";

            return (
              <div
                key={movie.id}
                className="flex flex-col justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-zinc-900/50 sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  {movie.posterUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={movie.posterUrl}
                      alt={movie.title}
                      className="h-11 w-8 shrink-0 rounded-md border border-white/10 object-cover bg-zinc-900"
                    />
                  ) : (
                    <div
                      className={`flex h-11 w-8 shrink-0 items-center justify-center rounded-md border border-white/10 bg-gradient-to-br ${movie.posterGradient}`}
                    >
                      <Film className="h-3.5 w-3.5 text-zinc-200" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-zinc-100">
                        {movie.title}
                      </span>
                      {movie.isNew && (
                        <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-300 shadow-[0_0_10px_rgba(34,197,94,0.2)]">
                          NEW
                        </span>
                      )}
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                        {movie.language}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          isOpen
                            ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                            : "border border-amber-500/30 bg-amber-500/10 text-amber-400"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isOpen ? "bg-emerald-400" : "bg-amber-400"
                          }`}
                        />
                        {movie.bookingStatus}
                      </span>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                      <span>{movie.releaseLabel}</span>
                      {movie.isNew && (
                        <>
                          <span>•</span>
                          <span className="font-mono-num inline-flex items-center gap-1 text-zinc-400">
                            <Clock className="h-3 w-3 text-emerald-400" />
                            {movie.relativeDiscoveredTime}
                          </span>
                        </>
                      )}
                      {movie.activeAlertCount > 0 && (
                        <>
                          <span>•</span>
                          <span className="font-mono-num text-[#c4b5fd]">
                            {movie.activeAlertCount} tracking
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onPrefillMovie(movie.id)}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#8b5cf6]/35 bg-[#8b5cf6]/10 px-3 py-1.5 text-xs font-medium text-[#c4b5fd] hover:border-[#8b5cf6]/60 hover:bg-[#8b5cf6]/20 transition-colors cursor-pointer"
                >
                  <Bell className="h-3 w-3" />
                  <span>Set Alert</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
