"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import {
  AlertCreatorCard,
  type CreateAlertPayload,
} from "@/components/AlertCreatorCard";
import { EmailLookupDrawer } from "@/components/EmailLookupDrawer";
import { EmailPreviewModal } from "@/components/EmailPreviewModal";
import { HyderabadWatchlist } from "@/components/HyderabadWatchlist";
import { Navbar } from "@/components/Navbar";
import { ANY_THEATRE_ID } from "@/data/district-theatres";
import type { MovieDataSource, MovieOption, TicketAlert } from "@/types/alert";

function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export default function HomePage() {
  const [movies, setMovies] = useState<MovieOption[]>([]);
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

  const fetchLiveMovies = useCallback(async () => {
    try {
      const res = await fetch("/api/movies", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        movies?: MovieOption[];
        source?: MovieDataSource;
      };
      if (data.source) setDataSource(data.source);
      if (Array.isArray(data.movies)) {
        setMovies(data.movies);
        if (!hasUserPickedMovie && data.movies.length > 0) {
          setSelectedMovieId(data.movies[0].id);
        }
      }
    } catch {
      // Keep current state on transient network errors
    } finally {
      setIsLoadingMovies(false);
    }
  }, [hasUserPickedMovie]);

  const handleForceSyncMovies = async () => {
    setIsRefreshingMovies(true);
    try {
      const res = await fetch("/api/movies/sync", { method: "POST" });
      const data = (await res.json()) as {
        movies?: MovieOption[];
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
      if (Array.isArray(data.movies)) {
        setMovies(data.movies);
        if (!hasUserPickedMovie && data.movies.length > 0) {
          setSelectedMovieId(data.movies[0].id);
        }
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

  // Fetch on mount + automatic revalidation on window focus
  useEffect(() => {
    void fetchLiveMovies();
    const handleFocus = () => {
      void fetchLiveMovies();
    };
    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, [fetchLiveMovies]);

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
      districtUrl: "https://www.district.in/movies?city=hyderabad",
      title,
      language: "Custom",
      bookingStatus: "Not Open Yet",
      rawBookingStatus: "COMING_SOON",
      releaseLabel: "Custom Watchlist Title",
      posterGradient: "from-violet-900/80 via-zinc-900 to-zinc-950",
      firstSeenAt: nowIso,
      lastUpdatedAt: nowIso,
      isNew: true,
      relativeDiscoveredTime: "Custom entry",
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
      const res = await fetch("/api/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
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
      const res = await fetch(`/api/alerts/${targetAlert.id}/simulate`, {
        method: "POST",
      });

      const data = (await res.json()) as {
        alert?: TicketAlert;
        emailSent?: boolean;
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
          message: "Tickets Opened email (#2) dispatched via Resend!",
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
      const res = await fetch(`/api/alerts/${id}`, {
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
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <Navbar
        totalAlertsCount={sessionAlertCount}
        onOpenLookupDrawer={() => setIsLookupDrawerOpen(true)}
      />

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        {/* Centered Header */}
        <div className="mx-auto mb-7 max-w-xl text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-100 sm:text-3xl">
            Never miss a Hyderabad ticket drop.
          </h1>
          <p className="mt-2 text-xs text-zinc-400 sm:text-sm">
            Zero login required. Pick a movie, theatre, date, and email —
            we&apos;ll ping you the second bookings open.
          </p>
        </div>

        {/* Main 4-Field Alert Creator Card */}
        <AlertCreatorCard
          movies={movies}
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

        {/* Ranked Hyderabad Live Movies & Watchlist */}
        <HyderabadWatchlist
          movies={movies}
          dataSource={dataSource}
          isLoading={isLoadingMovies}
          isRefreshing={isRefreshingMovies}
          onRefresh={() => void handleForceSyncMovies()}
          onPrefillMovie={handlePrefillMovie}
        />
      </main>

      {/* Email Preview Modal (#1 and #2) */}
      <EmailPreviewModal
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
