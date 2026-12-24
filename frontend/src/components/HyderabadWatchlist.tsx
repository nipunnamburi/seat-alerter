"use client";

import React, { useMemo, useState } from "react";
import { Bell, ChevronDown, Film, Loader2, RefreshCw } from "lucide-react";
import { CITIES, type CityCode } from "@/shared/lib/cities";
import { formatMovieReleaseShortIST } from "@/shared/lib/movie-window";
import { PLATFORM_THEMES } from "@/shared/lib/platform-theme";
import type { MovieDataSource, MovieOption, PlatformId } from "@/shared/types/alert";

interface HyderabadWatchlistProps {
  platform?: PlatformId;
  city?: CityCode;
  movies: MovieOption[];
  releasedMovies?: MovieOption[];
  upcomingMovies?: MovieOption[];
  dataSource: MovieDataSource;
  isLoading: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
  onPrefillMovie: (movieId: string) => void;
}

const SOURCE_LABELS: Record<MovieDataSource, string> = {
  DISTRICT_LIVE: "Live Feed",
  BMS_LIVE: "Live Feed",
  APIFY_DISTRICT: "District (Apify)",
  TMDB_INDIA_FALLBACK: "TMDB India Backup",
  REDIS_CACHE: "Cached Feed",
  POSTGRES_CACHE: "Database Cache",
  NONE: "Offline / Unconfigured",
};

interface GroupedMovie {
  key: string;
  primary: MovieOption;
  variants: MovieOption[];
}

function groupMoviesByBase(movies: MovieOption[]): GroupedMovie[] {
  const groups: GroupedMovie[] = [];
  const byBase = new Map<string, GroupedMovie>();

  for (const movie of movies) {
    const sepIdx = movie.districtSlug.indexOf("::");
    const baseKey =
      sepIdx === -1 ? movie.districtSlug : movie.districtSlug.slice(0, sepIdx);
    let group = byBase.get(baseKey);
    if (!group) {
      group = { key: baseKey, primary: movie, variants: [movie] };
      byBase.set(baseKey, group);
      groups.push(group);
    } else {
      group.variants.push(movie);
    }
  }

  return groups;
}

function WatchlistAccordion({
  title,
  subtitle,
  movies,
  bucket,
  isOpen,
  onToggle,
  theme,
  onPrefillMovie,
}: {
  title: string;
  subtitle: string;
  movies: MovieOption[];
  bucket: "released" | "upcoming";
  isOpen: boolean;
  onToggle: () => void;
  theme: (typeof PLATFORM_THEMES)[PlatformId];
  onPrefillMovie: (movieId: string) => void;
}) {
  const groups = useMemo(() => groupMoviesByBase(movies), [movies]);

  return (
    <div className="overflow-hidden rounded-2xl border border-[#27272a] bg-[#121215]">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-zinc-900/50 cursor-pointer"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold tracking-tight text-zinc-100">
              {title}
            </h3>
            <span
              className={`font-mono-num inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-semibold ${theme.countBadge}`}
            >
              {groups.length}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-zinc-500">{subtitle}</p>
        </div>

        <ChevronDown
          className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {isOpen && (
        <div className="border-t border-[#27272a]">
          {groups.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-zinc-500">
              No movies in this category right now.
            </div>
          ) : (
            <div className="max-h-[640px] divide-y divide-[#27272a] overflow-y-auto">
              {groups.map(({ key, primary, variants }) => {
                const shortDate = formatMovieReleaseShortIST(primary.releaseDate);

                if (variants.length === 1) {
                  const movie = primary;
                  return (
                    <div
                      key={key}
                      className="flex flex-col justify-between gap-3.5 px-4 py-3.5 transition-colors hover:bg-zinc-900/50 sm:flex-row sm:items-center"
                    >
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        {movie.posterUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={movie.posterUrl}
                            alt={movie.title}
                            className="h-24 w-16 shrink-0 rounded-lg border border-white/10 object-cover bg-zinc-900 shadow-sm"
                          />
                        ) : (
                          <div
                            className={`flex h-24 w-16 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-gradient-to-br ${movie.posterGradient}`}
                          >
                            <Film className="h-6 w-6 text-zinc-200" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-[15px] font-semibold text-zinc-100">
                              {movie.title}
                            </span>
                            <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                              {movie.language}
                            </span>
                            {bucket === "released" ? (
                              movie.endsThisWeekend ? (
                                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                                  Ends this weekend
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                                  {shortDate ? `In theaters • ${shortDate}` : "In theaters"}
                                </span>
                              )
                            ) : (
                              <span className="font-mono-num rounded-full border border-[#27272a] bg-[#09090b] px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                                {shortDate || "TBA"}
                              </span>
                            )}
                          </div>

                          {movie.activeAlertCount > 0 && (
                            <div
                              className={`mt-1 text-[11px] font-mono-num ${theme.accentTextSoft}`}
                            >
                              {movie.activeAlertCount} tracking
                            </div>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onPrefillMovie(movie.id)}
                        className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${theme.outlineButton}`}
                      >
                        <Bell className="h-3 w-3" />
                        <span>Set Alert</span>
                      </button>
                    </div>
                  );
                }

                return (
                  <div
                    key={key}
                    className="px-4 py-3.5 transition-colors hover:bg-zinc-900/30"
                  >
                    <div className="flex items-start gap-3.5">
                      {primary.posterUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={primary.posterUrl}
                          alt={primary.title}
                          className="h-24 w-16 shrink-0 rounded-lg border border-white/10 object-cover bg-zinc-900 shadow-sm"
                        />
                      ) : (
                        <div
                          className={`flex h-24 w-16 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-gradient-to-br ${primary.posterGradient}`}
                        >
                          <Film className="h-6 w-6 text-zinc-200" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="truncate text-[15px] font-semibold text-zinc-100">
                              {primary.title}
                            </span>
                            {bucket === "released" && primary.endsThisWeekend ? (
                              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                                Ends this weekend
                              </span>
                            ) : shortDate ? (
                              <span className="font-mono-num rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                                {shortDate}
                              </span>
                            ) : null}
                          </div>
                          <span className="text-[10px] font-medium text-zinc-500">
                            {variants.length} languages
                          </span>
                        </div>

                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {variants.map((variant) => (
                            <button
                              key={variant.id}
                              type="button"
                              onClick={() => onPrefillMovie(variant.id)}
                              className={`inline-flex items-center gap-1.5 rounded-lg border border-[#27272a] bg-[#09090b] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition-colors cursor-pointer ${theme.watchlistVariantHover}`}
                            >
                              <Bell className={`h-3 w-3 ${theme.accentText}`} />
                              <span>{variant.language}</span>
                              {variant.activeAlertCount > 0 && (
                                <span
                                  className={`font-mono-num text-[10px] ${theme.accentTextSoft}`}
                                >
                                  ({variant.activeAlertCount})
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function HyderabadWatchlist({
  platform = "district",
  city = "hyderabad",
  movies,
  releasedMovies: releasedMoviesProp,
  upcomingMovies: upcomingMoviesProp,
  dataSource,
  isLoading,
  isRefreshing,
  onRefresh,
  onPrefillMovie,
}: HyderabadWatchlistProps) {
  const theme = PLATFORM_THEMES[platform];
  const cityLabel = CITIES[city].label;
  const [releasedOpen, setReleasedOpen] = useState(true);
  const [upcomingOpen, setUpcomingOpen] = useState(true);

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

  const totalCount = releasedMovies.length + upcomingMovies.length;

  return (
    <section className="mt-8 w-full lg:mt-10">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold tracking-tight text-zinc-100">
              {cityLabel} Movies &amp; Watchlist
            </h2>
            <span className="font-mono-num rounded border border-[#27272a] bg-[#121215] px-1.5 py-0.5 text-[10px] text-zinc-400">
              {SOURCE_LABELS[dataSource]}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-zinc-500">
            {theme.watchlistSubtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#27272a] bg-[#121215] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 hover:border-zinc-700 hover:text-zinc-100 disabled:opacity-60 transition-colors cursor-pointer"
        >
          <RefreshCw
            className={`h-3 w-3 ${theme.accentText} ${
              isRefreshing ? "animate-spin" : ""
            }`}
          />
          <span>{isRefreshing ? "Syncing..." : "Refresh Movies"}</span>
        </button>
      </div>

      {isLoading && totalCount === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#27272a] bg-[#121215] py-12 text-zinc-400">
          <Loader2 className={`mb-2 h-5 w-5 animate-spin ${theme.accentText}`} />
          <p className="text-xs">Loading Hyderabad movie catalog...</p>
        </div>
      ) : totalCount === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#27272a] bg-[#121215]/50 px-5 py-10 text-center">
          <p className="text-xs font-medium text-zinc-200">
            No live movies fetched yet
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">
            Click <strong className="text-zinc-300">Refresh Movies</strong> or
            type any movie name above using{" "}
            <strong className="text-zinc-300">Track custom movie</strong>.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
          <WatchlistAccordion
            title="Released Movies in Theaters"
            subtitle="Active through their 3rd weekend from release date"
            movies={releasedMovies}
            bucket="released"
            isOpen={releasedOpen}
            onToggle={() => setReleasedOpen((o) => !o)}
            theme={theme}
            onPrefillMovie={onPrefillMovie}
          />
          <WatchlistAccordion
            title="To Be Released Movies"
            subtitle="Upcoming releases — set alerts before advance bookings open"
            movies={upcomingMovies}
            bucket="upcoming"
            isOpen={upcomingOpen}
            onToggle={() => setUpcomingOpen((o) => !o)}
            theme={theme}
            onPrefillMovie={onPrefillMovie}
          />
        </div>
      )}
    </section>
  );
}
