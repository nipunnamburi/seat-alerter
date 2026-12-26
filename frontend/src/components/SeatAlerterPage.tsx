"use client";

import { useSiteSettings } from "@/frontend/components/admin/SiteSettingsProvider";
import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import {
  AlertCreatorCard,
  type CreateAlertPayload,
} from "@/frontend/components/AlertCreatorCard";
import { EmailLookupDrawer } from "@/frontend/components/EmailLookupDrawer";
import { EmailPreviewModal } from "@/frontend/components/EmailPreviewModal";
import { HyderabadWatchlist } from "@/frontend/components/HyderabadWatchlist";
import { Navbar } from "@/frontend/components/Navbar";
import {
  BENGALURU_BMS_THEATRES,
  BENGALURU_DISTRICT_THEATRES,
  BLR_ANY_THEATRE_OPTION,
} from "@/shared/data/bengaluru-theatres";
import {
  BMS_ANY_THEATRE_OPTION,
  BOOKMYSHOW_LOCALITIES,
  BOOKMYSHOW_THEATRES,
} from "@/shared/data/bookmyshow-theatres";
import {
  ANY_THEATRE_ID,
  ANY_THEATRE_OPTION,
  DISTRICT_THEATRES,
  THEATRE_LOCALITIES,
} from "@/shared/data/district-theatres";
import {
  CITIES,
  CITY_STORAGE_KEY,
  DEFAULT_CITY,
  parseCityCode,
  type CityCode,
} from "@/shared/lib/cities";
import {
  classifyMovieWindow,
  splitAndSortMovieOptions,
} from "@/shared/lib/movie-window";
import { PLATFORM_THEMES } from "@/shared/lib/platform-theme";
import {
  mapBmsApiTheatresToOptions,
  type BmsApiTheatreRow,
} from "@/shared/lib/providers/bookmyshow/theatre-mapper";
import type {
  MovieDataSource,
  MovieOption,
  PlatformId,
  TheatreOption,
  TicketAlert,
} from "@/shared/types/alert";

function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/**
 * Prunes any expired or archived movie IDs from Seat Alerter localStorage caches
 * so stale selections never linger across page loads.
 */
function pruneExpiredMoviesFromLocalStorage(
  platform: PlatformId,
  activeMovieIds?: Set<string>
): void {
  if (typeof window === "undefined") return;
  try {
    const nowMs = Date.now();
    const keysToInspect = [
      `seat_alerter_movies_${platform}`,
      `seat_alerter_recent_movies_${platform}`,
      "seat_alerter_movies",
      "seat_alerter_recent_movies",
    ];

    for (const key of keysToInspect) {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) continue;

      const filtered = parsed.filter((entry) => {
        if (typeof entry === "string") {
          return activeMovieIds ? activeMovieIds.has(entry) : true;
        }
        if (entry && typeof entry === "object") {
          const obj = entry as {
            id?: string;
            releaseDate?: string | null;
            firstSeenAt?: string | null;
            createdAt?: string | null;
            archivedAt?: string | null;
            expiresAt?: string | null;
            keepActiveOverride?: boolean;
            bookingStatus?: string | null;
          };
          const window = classifyMovieWindow(obj, new Date(nowMs));
          if (window.bucket === "EXPIRED") return false;
          if (activeMovieIds && obj.id && !activeMovieIds.has(obj.id)) {
            return false;
          }
          return true;
        }
        return false;
      });

      if (filtered.length !== parsed.length) {
        if (filtered.length === 0) {
          window.localStorage.removeItem(key);
        } else {
          window.localStorage.setItem(key, JSON.stringify(filtered));
        }
      }
    }
  } catch {
    // Ignore storage access or malformed JSON errors
  }
}

interface SeatAlerterPageProps {
  platform: PlatformId;
}

export function SeatAlerterPage({ platform }: SeatAlerterPageProps) {
  const theme = PLATFORM_THEMES[platform];
  const siteSettings = useSiteSettings();
  const isBookMyShow = platform === "bookmyshow";

  const moviesEndpoint = isBookMyShow ? "/api/bms/movies" : "/api/movies";
  const moviesSyncEndpoint = isBookMyShow
    ? "/api/bms/movies/sync"
    : "/api/movies/sync";
  const alertsEndpoint = isBookMyShow ? "/api/bms/alerts" : "/api/alerts";

  const [city, setCity] = useState<CityCode>(DEFAULT_CITY);
  const [cityHydrated, setCityHydrated] = useState(false);

  const [cityTheatres, setCityTheatres] = useState<TheatreOption[]>(
    isBookMyShow ? BOOKMYSHOW_THEATRES : DISTRICT_THEATRES
  );
  const theatres = cityTheatres;
  const localities = isBookMyShow ? BOOKMYSHOW_LOCALITIES : THEATRE_LOCALITIES;
  const anyTheatreOption =
    city === "bengaluru"
      ? BLR_ANY_THEATRE_OPTION
      : isBookMyShow
        ? BMS_ANY_THEATRE_OPTION
        : ANY_THEATRE_OPTION;
  const cityLabel = CITIES[city].label;
  const heroTitle = `Your next night at the movies.`;
  const heroSubtitle = `Pick a film and a theatre in ${cityLabel}. We’ll email you when bookings open on ${theme.name}.`;

  const [movies, setMovies] = useState<MovieOption[]>([]);
  const [releasedMovies, setReleasedMovies] = useState<MovieOption[]>([]);
  const [upcomingMovies, setUpcomingMovies] = useState<MovieOption[]>([]);
  const [dataSource, setDataSource] = useState<MovieDataSource>("NONE");
  const [isLoadingMovies, setIsLoadingMovies] = useState(true);
  const [selectedMovieId, setSelectedMovieId] = useState<string>("");
  const [customMovie, setCustomMovie] = useState<MovieOption | null>(null);
  const [hasUserPickedMovie, setHasUserPickedMovie] = useState(false);

  const [selectedTheatreIds, setSelectedTheatreIds] = useState<string[]>([
    ANY_THEATRE_ID,
  ]);
  const [activeCreatedAlert, setActiveCreatedAlert] =
    useState<TicketAlert | null>(null);
  const [lastEnteredEmail, setLastEnteredEmail] = useState<string>("");
  const [manageTokenParam, setManageTokenParam] = useState<string | undefined>(
    undefined
  );
  const [sessionAlertCount, setSessionAlertCount] = useState<number>(0);

  const [isRefreshingMovies, setIsRefreshingMovies] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [isLookupDrawerOpen, setIsLookupDrawerOpen] = useState(false);
  const [drawerRefreshTrigger, setDrawerRefreshTrigger] = useState(0);

  const [emailPreviewState, setEmailPreviewState] = useState<{
    isOpen: boolean;
    type: "confirmation" | "tickets-opened";
    alert: TicketAlert | null;
  }>({
    isOpen: false,
    type: "confirmation",
    alert: null,
  });

  const [toast, setToast] = useState<{
    message: string;
    variant: "success" | "error";
  } | null>(null);

  // Hydrate city from URL ?city= param or localStorage("seat-alerter:city")
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlCity = params.get("city");
      let resolved: CityCode = DEFAULT_CITY;
      if (urlCity) {
        resolved = parseCityCode(urlCity);
      } else {
        const stored = window.localStorage.getItem(CITY_STORAGE_KEY);
        if (stored) {
          resolved = parseCityCode(stored);
        }
      }
      if (!siteSettings.cities[resolved][platform]) {
        resolved = siteSettings.cities.hyderabad[platform] ? "hyderabad" : "bengaluru";
      }
      setCity(resolved);
      if (resolved === "hyderabad") setCityTheatres(isBookMyShow ? BOOKMYSHOW_THEATRES : DISTRICT_THEATRES);
      if (resolved === "bengaluru") {
        setCityTheatres(
          isBookMyShow ? BENGALURU_BMS_THEATRES : BENGALURU_DISTRICT_THEATRES
        );
      }
    } catch {
      // Fallback to default hyderabad
    } finally {
      setCityHydrated(true);
    }
  }, [isBookMyShow, platform, siteSettings.cities]);

  const handleChangeCity = useCallback(
    (nextCity: CityCode) => {
      if (nextCity === city) return;
      setCity(nextCity);
      // Clear any selected theatres from the previous city immediately
      setSelectedTheatreIds([ANY_THEATRE_ID]);
      setActiveCreatedAlert(null);
      setCityTheatres(
        nextCity === "bengaluru"
          ? isBookMyShow
            ? BENGALURU_BMS_THEATRES
            : BENGALURU_DISTRICT_THEATRES
          : isBookMyShow
            ? BOOKMYSHOW_THEATRES
            : DISTRICT_THEATRES
      );
      try {
        window.localStorage.setItem(CITY_STORAGE_KEY, nextCity);
        const url = new URL(window.location.href);
        if (nextCity === DEFAULT_CITY) {
          url.searchParams.delete("city");
        } else {
          url.searchParams.set("city", nextCity);
        }
        window.history.replaceState({}, "", url.toString());
      } catch {
        // Ignore storage/history failures
      }
    },
    [city, isBookMyShow]
  );

  const fetchCityTheatres = useCallback(
    async (targetCity: CityCode) => {
      const fallbackTheatres =
        targetCity === "bengaluru"
          ? isBookMyShow
            ? BENGALURU_BMS_THEATRES
            : BENGALURU_DISTRICT_THEATRES
          : isBookMyShow
            ? BOOKMYSHOW_THEATRES
            : DISTRICT_THEATRES;

      try {
        if (isBookMyShow) {
          const res = await fetch(
            `/api/bms/theatres?city=${encodeURIComponent(targetCity)}&limit=200`,
            { cache: "no-store" }
          );
          if (!res.ok) {
            setCityTheatres(fallbackTheatres);
            return;
          }
          const data = (await res.json()) as { theatres?: BmsApiTheatreRow[] };
          if (Array.isArray(data.theatres) && data.theatres.length > 0) {
            setCityTheatres(mapBmsApiTheatresToOptions(data.theatres));
          } else {
            setCityTheatres(fallbackTheatres);
          }
          return;
        }

        const res = await fetch(
          `/api/theatres?city=${encodeURIComponent(targetCity)}`,
          { cache: "no-store" }
        );
        if (!res.ok) {
          setCityTheatres(fallbackTheatres);
          return;
        }
        const data = (await res.json()) as { theatres?: TheatreOption[] };
        if (Array.isArray(data.theatres) && data.theatres.length > 0) {
          setCityTheatres(data.theatres);
        } else {
          setCityTheatres(fallbackTheatres);
        }
      } catch {
        setCityTheatres(fallbackTheatres);
      }
    },
    [isBookMyShow]
  );

  const fetchLiveMovies = useCallback(async () => {
    try {
      const res = await fetch(moviesEndpoint, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        movies?: MovieOption[];
        releasedMovies?: MovieOption[];
        upcomingMovies?: MovieOption[];
        source?: MovieDataSource;
      };
      if (data.source) setDataSource(data.source);
      if (Array.isArray(data.movies) || Array.isArray(data.releasedMovies) || Array.isArray(data.upcomingMovies)) {
        const split =
          Array.isArray(data.releasedMovies) && Array.isArray(data.upcomingMovies)
            ? {
                releasedMovies: data.releasedMovies,
                upcomingMovies: data.upcomingMovies,
              }
            : splitAndSortMovieOptions(data.movies ?? [], new Date());
        const combined = [...split.releasedMovies, ...split.upcomingMovies];
        setReleasedMovies(split.releasedMovies);
        setUpcomingMovies(split.upcomingMovies);
        setMovies(combined);
        pruneExpiredMoviesFromLocalStorage(
          platform,
          new Set(combined.map((m) => m.id))
        );
        if (!hasUserPickedMovie && combined.length > 0) {
          setSelectedMovieId(combined[0].id);
        }
      }
    } catch {
      // Keep current state on transient network errors
    } finally {
      setIsLoadingMovies(false);
    }
  }, [hasUserPickedMovie, moviesEndpoint, platform]);

  const handleForceSyncMovies = async () => {
    setIsRefreshingMovies(true);
    try {
      const res = await fetch(moviesSyncEndpoint, { method: "POST" });
      const data = (await res.json()) as {
        movies?: MovieOption[];
        releasedMovies?: MovieOption[];
        upcomingMovies?: MovieOption[];
        source?: MovieDataSource;
        count?: number;
        purgedCount?: number;
        error?: string;
      };

      if (!res.ok) {
        setToast({
          message: data.error || "Failed to sync movies.",
          variant: "error",
        });
        return;
      }

      if (data.source) setDataSource(data.source);
      if (Array.isArray(data.movies) || Array.isArray(data.releasedMovies) || Array.isArray(data.upcomingMovies)) {
        const split =
          Array.isArray(data.releasedMovies) && Array.isArray(data.upcomingMovies)
            ? {
                releasedMovies: data.releasedMovies,
                upcomingMovies: data.upcomingMovies,
              }
            : splitAndSortMovieOptions(data.movies ?? [], new Date());
        const combined = [...split.releasedMovies, ...split.upcomingMovies];
        setReleasedMovies(split.releasedMovies);
        setUpcomingMovies(split.upcomingMovies);
        setMovies(combined);
        pruneExpiredMoviesFromLocalStorage(
          platform,
          new Set(combined.map((m) => m.id))
        );
        if (!hasUserPickedMovie && combined.length > 0) {
          setSelectedMovieId(combined[0].id);
        }
      }

      if (isBookMyShow) {
        void fetchCityTheatres(city);
      }

      setToast({
        message:
          data.source === "NONE"
            ? "No external movies returned. Set TMDB_API_KEY or use custom tracking."
            : `Synced ${data.count ?? 0} live releases via ${data.source}.`,
        variant: data.source === "NONE" ? "error" : "success",
      });
    } catch {
      setToast({
        message: "Network error while syncing movies.",
        variant: "error",
      });
    } finally {
      setIsRefreshingMovies(false);
    }
  };

  // Fetch theatres strictly scoped to the active city whenever city changes
  useEffect(() => {
    if (!cityHydrated) return;
    void fetchCityTheatres(city);
  }, [city, cityHydrated, fetchCityTheatres]);

  // Fetch movies on mount + prune stale localStorage caches + revalidate on window focus
  useEffect(() => {
    pruneExpiredMoviesFromLocalStorage(platform);
    void fetchLiveMovies();
    const handleFocus = () => {
      void fetchLiveMovies();
    };
    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, [fetchLiveMovies, platform]);

  // Support one-click "Manage / Close Alert" links from Email #1 (?manageEmail=...&token=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const manageEmail = params.get("manageEmail");
    const token = params.get("token");

    if (manageEmail) {
      setLastEnteredEmail(manageEmail);
      if (token) setManageTokenParam(token);
      setIsLookupDrawerOpen(true);
    }
  }, []);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const handleSelectMovie = (id: string) => {
    setHasUserPickedMovie(true);
    setCustomMovie(null);
    setSelectedMovieId(id);
  };

  const handleSelectCustomMovie = (title: string) => {
    const customId = `custom-${slugifyTitle(title) || Date.now()}`;
    const nowIso = new Date().toISOString();
    const customOption: MovieOption = {
      id: customId,
      districtSlug: customId,
      districtUrl: theme.bookingBaseUrl,
      title,
      language: "Custom",
      bookingStatus: "Upcoming",
      rawBookingStatus: "COMING_SOON",
      releaseLabel: "Custom Movie",
      posterGradient: isBookMyShow
        ? "from-rose-900/80 via-zinc-900 to-zinc-950"
        : "from-violet-900/80 via-zinc-900 to-zinc-950",
      firstSeenAt: nowIso,
      lastUpdatedAt: nowIso,
      activeAlertCount: 0,
      isCustom: true,
    };
    setHasUserPickedMovie(true);
    setCustomMovie(customOption);
    setSelectedMovieId(customId);
  };

  const handleCreateAlert = async (payload: CreateAlertPayload) => {
    setIsSubmitting(true);
    try {
      const res = await fetch(alertsEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, city }),
      });

      const data = (await res.json()) as {
        alert?: TicketAlert;
        duplicate?: boolean;
        emailSent?: boolean;
        error?: string;
      };

      if (!res.ok || !data.alert) {
        setToast({
          message: data.error || "Failed to create alert.",
          variant: "error",
        });
        return;
      }

      setActiveCreatedAlert(data.alert);
      setLastEnteredEmail(data.alert.email);
      if (!data.duplicate) {
        setSessionAlertCount((c) => c + 1);
        void fetchLiveMovies();
      }
      setDrawerRefreshTrigger((n) => n + 1);

      setToast({
        message: data.duplicate
          ? `Alert already monitoring for ${data.alert.movieTitle}.`
          : data.emailSent
            ? `Alert active for ${data.alert.movieTitle}! Confirmation email sent.`
            : `Alert saved for ${data.alert.movieTitle}!`,
        variant: "success",
      });
    } catch {
      setToast({
        message: "Network error while creating alert.",
        variant: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSimulateTicketsOpening = async (targetAlert: TicketAlert) => {
    setIsSimulating(true);
    try {
      const res = await fetch(`${alertsEndpoint}/${targetAlert.id}/simulate`, {
        method: "POST",
      });

      const data = (await res.json()) as {
        alert?: TicketAlert;
        emailSent?: boolean;
        emailProvider?: string;
        error?: string;
      };

      if (!res.ok || !data.alert) {
        setToast({
          message: data.error || "Simulation failed.",
          variant: "error",
        });
        return;
      }

      setActiveCreatedAlert(data.alert);
      setDrawerRefreshTrigger((n) => n + 1);
      setEmailPreviewState({
        isOpen: true,
        type: "tickets-opened",
        alert: data.alert,
      });

      if (data.emailSent) {
        setToast({
          message: `Tickets Opened email (#2) dispatched via ${
            data.emailProvider === "gmail_smtp" ? "Gmail SMTP" : "Resend"
          }!`,
          variant: "success",
        });
      }
    } catch {
      setToast({
        message: "Network error while simulating ticket drop.",
        variant: "error",
      });
    } finally {
      setIsSimulating(false);
    }
  };

  const handleDeleteAlert = async (
    id: string,
    auth: { email?: string; manageToken?: string }
  ): Promise<boolean> => {
    try {
      const res = await fetch(`${alertsEndpoint}/${id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(auth),
      });

      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        setToast({
          message: data.error || "Could not close alert.",
          variant: "error",
        });
        return false;
      }

      if (activeCreatedAlert?.id === id) {
        setActiveCreatedAlert(null);
      }
      setSessionAlertCount((c) => Math.max(0, c - 1));
      void fetchLiveMovies();
      setToast({
        message: "Alert closed and removed.",
        variant: "success",
      });
      return true;
    } catch {
      setToast({
        message: "Network error while closing alert.",
        variant: "error",
      });
      return false;
    }
  };

  const handlePrefillMovie = (movieId: string) => {
    setActiveCreatedAlert(null);
    setHasUserPickedMovie(true);
    setCustomMovie(null);
    setSelectedMovieId(movieId);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div
      className={`cinema-app relative min-h-screen bg-[#09090b] text-zinc-100 ${theme.selectionClass}`}
    >
      <div aria-hidden="true" className="cinema-backdrop" />

      <Navbar
        platform={platform}
        city={city}
        onChangeCity={handleChangeCity}
        totalAlertsCount={sessionAlertCount}
        onOpenLookupDrawer={() => setIsLookupDrawerOpen(true)}
      />

      <main className="page-enter relative mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        {/* Header */}
        <div className="cinema-intro mb-8 flex min-h-64 flex-col justify-end gap-6 pb-3 pt-12 sm:min-h-80 lg:flex-row lg:items-end lg:justify-between lg:pb-6">
          <div className="max-w-2xl">
            <h1 className="font-editorial max-w-xl text-5xl leading-[1.05] tracking-tight text-[#faf4e9] sm:text-6xl lg:text-7xl">
              {heroTitle}
            </h1>
            <p className="mt-5 max-w-lg text-sm leading-relaxed text-zinc-300 sm:text-base">
              {heroSubtitle}
            </p>
          </div>
          <div className="hidden lg:flex items-center gap-2 pb-0.5 text-[11px] text-zinc-500 shrink-0">
            <span className="font-mono-num rounded-lg border border-[#27272a] bg-[#121215] px-2.5 py-1.5 text-zinc-300">
              {releasedMovies.length} in theaters
            </span>
            <span className="font-mono-num rounded-lg border border-[#27272a] bg-[#121215] px-2.5 py-1.5 text-zinc-300">
              {upcomingMovies.length} upcoming
            </span>
          </div>
        </div>

        {/* Main 4-Field Alert Creator Card */}
        <AlertCreatorCard
          platform={platform}
          city={city}
          theatres={theatres}
          localities={localities}
          anyTheatreOption={anyTheatreOption}
          movies={movies}
          releasedMovies={releasedMovies}
          upcomingMovies={upcomingMovies}
          isLoadingMovies={isLoadingMovies}
          selectedMovieId={selectedMovieId}
          customMovie={customMovie}
          onSelectMovieId={handleSelectMovie}
          onSelectCustomMovie={handleSelectCustomMovie}
          selectedTheatreIds={selectedTheatreIds}
          onChangeTheatreIds={setSelectedTheatreIds}
          activeCreatedAlert={activeCreatedAlert}
          isSubmitting={isSubmitting}
          isSimulating={isSimulating}
          onCreateAlert={handleCreateAlert}
          onResetCreator={() => setActiveCreatedAlert(null)}
          onPreviewEmail1={(alert) =>
            setEmailPreviewState({
              isOpen: true,
              type: "confirmation",
              alert,
            })
          }
          onSimulateTicketsOpening={handleSimulateTicketsOpening}
        />

        {/* Ranked Hyderabad Live Movies & Watchlist (Dual Collapsible Lists) */}
        <HyderabadWatchlist
          platform={platform}
          city={city}
          movies={movies}
          releasedMovies={releasedMovies}
          upcomingMovies={upcomingMovies}
          dataSource={dataSource}
          isLoading={isLoadingMovies}
          isRefreshing={isRefreshingMovies}
          onRefresh={() => void handleForceSyncMovies()}
          onPrefillMovie={handlePrefillMovie}
        />
      </main>

      {/* Email Preview Modal (#1 and #2) */}
      <EmailPreviewModal
        platform={platform}
        isOpen={emailPreviewState.isOpen}
        emailType={emailPreviewState.type}
        alert={emailPreviewState.alert}
        onClose={() =>
          setEmailPreviewState((prev) => ({ ...prev, isOpen: false }))
        }
        onOpenLookupDrawer={() => setIsLookupDrawerOpen(true)}
      />

      {/* Email Lookup & Close Alert Drawer */}
      <EmailLookupDrawer
        platform={platform}
        city={city}
        isOpen={isLookupDrawerOpen}
        onClose={() => setIsLookupDrawerOpen(false)}
        lastEnteredEmail={lastEnteredEmail}
        initialManageToken={manageTokenParam}
        refreshTrigger={drawerRefreshTrigger}
        onDeleteAlert={handleDeleteAlert}
      />

      {/* Toast Feedback */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border bg-[#121215] px-4 py-3 text-xs font-medium text-zinc-100 shadow-2xl ${
            toast.variant === "error"
              ? "border-red-500/35"
              : "border-emerald-500/30"
          }`}
        >
          {toast.variant === "error" ? (
            <AlertCircle className="h-4 w-4 text-red-400" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
