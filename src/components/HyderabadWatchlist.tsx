"use client";

import React from "react";
import { Bell, Film, Loader2, RefreshCw } from "lucide-react";
import { PLATFORM_THEMES } from "@/lib/platform-theme";
import type { MovieDataSource, MovieOption, PlatformId } from "@/types/alert";

interface HyderabadWatchlistProps {
  platform?: PlatformId;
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
  platform = "district",
  movies,
  dataSource,
  isLoading,
  isRefreshing,
  onRefresh,
  onPrefillMovie,
}: HyderabadWatchlistProps) {
  const theme = PLATFORM_THEMES[platform];
  const groupedMovies = React.useMemo(() => {
    const groups: {
      key: string;
      primary: MovieOption;
      variants: MovieOption[];
    }[] = [];
    const byBase = new Map<string, (typeof groups)[number]>();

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
  }, [movies]);

  return (
    <section className="mx-auto mt-10 w-full max-w-xl">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold tracking-tight text-zinc-100">
              Hyderabad Movies &amp; Watchlist
            </h2>
            <span className="font-mono-num rounded border border-[#27272a] bg-[#121215] px-1.5 py-0.5 text-[10px] text-zinc-400">
              {platform === "bookmyshow"
                ? "BookMyShow UI Preview"
                : SOURCE_LABELS[dataSource]}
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

      {isLoading && movies.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#27272a] bg-[#121215] py-12 text-zinc-400">
          <Loader2 className={`mb-2 h-5 w-5 animate-spin ${theme.accentText}`} />
          <p className="text-xs">Loading Hyderabad movie catalog...</p>
        </div>
      ) : movies.length === 0 ? (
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
        <div className="divide-y divide-[#27272a] overflow-hidden rounded-2xl border border-[#27272a] bg-[#121215]">
          {groupedMovies.map(({ key, primary, variants }) => {
            if (variants.length === 1) {
              const movie = primary;
              const isOpen =
                movie.bookingStatus === "Bookings Open" ||
                movie.bookingStatus === "Limited Shows";

              return (
                <div
                  key={key}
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
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                          {movie.language}
                        </span>
                        {isOpen && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                            {movie.bookingStatus}
                          </span>
                        )}
                      </div>

                      {movie.activeAlertCount > 0 && (
                        <div className={`mt-1 text-[11px] font-mono-num ${theme.accentTextSoft}`}>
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
                <div className="flex items-start gap-3">
                  {primary.posterUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={primary.posterUrl}
                      alt={primary.title}
                      className="h-11 w-8 shrink-0 rounded-md border border-white/10 object-cover bg-zinc-900"
                    />
                  ) : (
                    <div
                      className={`flex h-11 w-8 shrink-0 items-center justify-center rounded-md border border-white/10 bg-gradient-to-br ${primary.posterGradient}`}
                    >
                      <Film className="h-3.5 w-3.5 text-zinc-200" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-zinc-100">
                        {primary.title}
                      </span>
                      <span className="text-[10px] font-medium text-zinc-500">
                        {variants.length} languages
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {variants.map((variant) => {
                        const isOpen =
                          variant.bookingStatus === "Bookings Open" ||
                          variant.bookingStatus === "Limited Shows";

                        return (
                          <button
                            key={variant.id}
                            type="button"
                            onClick={() => onPrefillMovie(variant.id)}
                            className={`inline-flex items-center gap-1.5 rounded-lg border border-[#27272a] bg-[#09090b] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition-colors cursor-pointer ${theme.watchlistVariantHover}`}
                          >
                            <Bell className={`h-3 w-3 ${theme.accentText}`} />
                            <span>{variant.language}</span>
                            {isOpen && (
                              <span
                                title={variant.bookingStatus}
                                className="h-1.5 w-1.5 rounded-full bg-emerald-400"
                              />
                            )}
                            {variant.activeAlertCount > 0 && (
                              <span className={`font-mono-num text-[10px] ${theme.accentTextSoft}`}>
                                ({variant.activeAlertCount})
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
