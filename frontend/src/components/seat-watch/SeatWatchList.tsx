"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowUpRight, CheckCircle2, Clock, ExternalLink, Loader2, Pause, Play, RefreshCw, Search, Sparkles, Trash2 } from "lucide-react";
import { IngestHelperModal } from "./IngestHelperModal";
import { formatShowDateLabel, formatTimestampIst } from "@/shared/seat-watch/date";
import { CITY_META, PLATFORM_THEMES, type SeatCluster, type SeatWatchDTO, type WatchStatus } from "@/shared/seat-watch/types";

const EMAIL_STORAGE_KEY = "seat-watch:last-email";

interface SimulationBannerState {
  watchId: string;
  movieTitle: string;
  venueName: string;
  showTimeIst: string;
  clusters: SeatCluster[];
  seatLayoutUrl: string;
  emailNote: string;
  emailSent: boolean;
  emailProvider: string;
}

const STATUS_BADGE_STYLES: Record<
  WatchStatus,
  { label: string; bg: string; border: string; text: string }
> = {
  WATCHING: {
    label: "WATCHING",
    bg: "rgba(59, 130, 246, 0.14)",
    border: "rgba(59, 130, 246, 0.35)",
    text: "#60A5FA",
  },
  SEAT_MATCHED: {
    label: "SEAT_MATCHED",
    bg: "rgba(16, 185, 129, 0.14)",
    border: "rgba(16, 185, 129, 0.35)",
    text: "#34D399",
  },
  ERROR_BLOCKED: {
    label: "ERROR_BLOCKED",
    bg: "rgba(245, 158, 11, 0.14)",
    border: "rgba(245, 158, 11, 0.35)",
    text: "#FBBF24",
  },
  EXPIRED: {
    label: "EXPIRED",
    bg: "rgba(113, 113, 122, 0.16)",
    border: "rgba(113, 113, 122, 0.35)",
    text: "#A1A1AA",
  },
  PAUSED: {
    label: "PAUSED",
    bg: "rgba(161, 161, 170, 0.12)",
    border: "rgba(161, 161, 170, 0.28)",
    text: "#A1A1AA",
  },
};


export function SeatWatchList() {
  const searchParams = useSearchParams();
  const [lookupEmail, setLookupEmail] = useState("");
  const [watches, setWatches] = useState<SeatWatchDTO[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [busyWatchId, setBusyWatchId] = useState<string | null>(null);
  const [simBanner, setSimBanner] = useState<SimulationBannerState | null>(null);
  const [helperOpen, setHelperOpen] = useState(false);
  const [workerTarget, setWorkerTarget] = useState<{id:string;url:string} | null>(null);
  const loadWatches = useCallback(async (targetEmail: string) => {
    const cleaned = targetEmail.trim().toLowerCase();
    if (!cleaned || !cleaned.includes("@")) return;
    setLoadingList(true);
    setListError(null);
    try {
      const res = await fetch(
        `/api/seat-watch?email=${encodeURIComponent(cleaned)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) {
        setListError(data.error || "Failed to load watchlist.");
        setWatches([]);
        return;
      }
      setWatches(data.watches || []);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(EMAIL_STORAGE_KEY, cleaned);
      }
    } catch {
      setListError("Network error loading watchlist.");
    } finally {
      setLoadingList(false);
    }
  }, []);

  // Remember last email from URL param or localStorage
  useEffect(() => {
    const qpEmail = searchParams.get("email")?.trim().toLowerCase();
    const stored =
      typeof window !== "undefined"
        ? window.localStorage.getItem(EMAIL_STORAGE_KEY)
        : null;
    const initialEmail = qpEmail || stored || "";
    if (initialEmail) {
      setLookupEmail(initialEmail);
      void loadWatches(initialEmail);
    }
  }, [searchParams, loadWatches]);

  const handleSimulate = async (watch: SeatWatchDTO) => {
    setBusyWatchId(watch.id);
    setListError(null);
    try {
      const res = await fetch(`/api/seat-watch/${watch.id}/simulate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: watch.email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setListError(data.error || "Simulation failed.");
        return;
      }

      if (data.watch) {
        setWatches((prev) =>
          prev.map((w) => (w.id === watch.id ? data.watch : w))
        );
      }

      setSimBanner({
        watchId: watch.id,
        movieTitle: watch.movieTitle,
        venueName: watch.venueName,
        showTimeIst: watch.showTimeIst,
        clusters: data.clusters || [],
        seatLayoutUrl: data.seatLayoutUrl || watch.sourceUrl,
        emailSent: Boolean(data.emailResult?.sent),
        emailProvider: data.emailResult?.provider || "preview_only",
        emailNote: data.emailResult?.note || "Alert logged.",
      });
    } catch {
      setListError("Failed to run simulation.");
    } finally {
      setBusyWatchId(null);
    }
  };

  const handleCheckLive = async (watch: SeatWatchDTO) => {
    setBusyWatchId(watch.id);
    setListError(null);
    try {
      const res = await fetch(`/api/seat-watch/${watch.id}/check`, {
        method: "POST",
      });
      const data = await res.json();
      if (data.watch) {
        setWatches((prev) =>
          prev.map((w) => (w.id === watch.id ? data.watch : w))
        );
      } else if (!res.ok) {
        setListError(data.error || "Live check failed.");
      }
    } catch {
      setListError("Failed to run live check.");
    } finally {
      setBusyWatchId(null);
    }
  };

  const handleTogglePause = async (watch: SeatWatchDTO) => {
    setBusyWatchId(watch.id);
    setListError(null);
    try {
      const res = await fetch(`/api/seat-watch/${watch.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: watch.email,
          isActive: !watch.isActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setListError(data.error || "Could not update watch.");
        return;
      }
      setWatches((prev) =>
        prev.map((w) => (w.id === watch.id ? data.watch : w))
      );
    } catch {
      setListError("Failed to toggle watch status.");
    } finally {
      setBusyWatchId(null);
    }
  };

  const handleDelete = async (watch: SeatWatchDTO) => {
    setBusyWatchId(watch.id);
    setListError(null);
    try {
      const res = await fetch(
        `/api/seat-watch/${watch.id}?email=${encodeURIComponent(watch.email)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        setListError(data.error || "Could not delete watch.");
        return;
      }
      setWatches((prev) => prev.filter((w) => w.id !== watch.id));
      if (simBanner?.watchId === watch.id) setSimBanner(null);
    } catch {
      setListError("Failed to delete watch.");
    } finally {
      setBusyWatchId(null);
    }
  };


  return <>
        <section id="watchlist" className="scroll-mt-6 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-zinc-50">
                Saved seat alerts
              </h2>
              <p className="text-xs text-zinc-400">
                {watches.length} active or saved watch{watches.length === 1 ? "" : "es"}
              </p>
            </div>

            {/* Email Lookup Bar */}
            <form
              aria-label="Find saved seat alerts"
              onSubmit={(e) => {
                e.preventDefault();
                void loadWatches(lookupEmail);
              }}
              className="flex w-full max-w-md items-center gap-2"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  type="email"
                  required
                  aria-label="Seat alert email"
                  value={lookupEmail}
                  onChange={(e) => setLookupEmail(e.target.value)}
                  placeholder="Load watchlist by email..."
                  className="w-full rounded-lg border border-[#27272A] bg-[#111114] py-2 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loadingList}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#18181B] px-3.5 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:border-zinc-600"
              >
                {loadingList ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Load
              </button>
            </form>
          </div>

          {listError && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
              {listError}
            </div>
          )}

          {/* Simulation Diff Result Banner */}
          {simBanner && (
            <div className="rounded-2xl border border-emerald-500/35 bg-[#111114] p-4 shadow-lg sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" />
                      Simulation Diff Matched
                    </span>
                    <span className="font-mono text-xs text-zinc-400">
                      {simBanner.movieTitle} · {simBanner.venueName} · {simBanner.showTimeIst}
                    </span>
                  </div>

                  {/* Matched Clusters */}
                  <div className="flex flex-wrap gap-2">
                    {simBanner.clusters.map((cluster, idx) => {
                      const isHold = cluster.reason === "HOLD_RELEASED";
                      return (
                        <div
                          key={`${cluster.label}-${idx}`}
                          className={`rounded-xl border px-3 py-2 ${
                            isHold
                              ? "border-amber-500/35 bg-amber-500/10"
                              : "border-emerald-500/35 bg-emerald-500/10"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-bold text-zinc-50">
                              {cluster.label}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                isHold
                                  ? "bg-amber-500/20 text-amber-300"
                                  : "bg-emerald-500/20 text-emerald-300"
                              }`}
                            >
                              {cluster.count} {cluster.count === 1 ? "seat" : "seats"}
                            </span>
                          </div>
                          <div
                            className={`mt-0.5 text-[11px] font-medium ${
                              isHold ? "text-amber-300/90" : "text-emerald-300/90"
                            }`}
                          >
                            {isHold
                              ? "Hold Released (~10m Drop)"
                              : "Newly Opened Row"}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <p className="font-mono text-[11px] text-zinc-400">
                    Email:{" "}
                    <span
                      className={
                        simBanner.emailSent ? "text-emerald-400" : "text-amber-400"
                      }
                    >
                      {simBanner.emailSent
                        ? `Sent via ${simBanner.emailProvider}`
                        : `Preview only (${simBanner.emailProvider})`}
                    </span>{" "}
                    — {simBanner.emailNote}
                  </p>
                </div>

                <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
                  <a
                    href={simBanner.seatLayoutUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500"
                  >
                    Open Seat Layout
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setSimBanner(null)}
                    className="font-mono text-[10px] text-zinc-500 hover:text-zinc-300"
                  >
                    Dismiss banner
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Watch Cards */}
          {watches.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#27272A] bg-[#111114]/60 px-6 py-12 text-center">
              <p className="text-sm font-medium text-zinc-300">
                No seat watches loaded yet
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Enter the email used for your seat alerts, or create a new watch from Seat Watch.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {watches.map((watch) => {
                const pt = PLATFORM_THEMES[watch.platform];
                const cityMeta = CITY_META[watch.city];
                const badge = STATUS_BADGE_STYLES[watch.lastStatus] ?? STATUS_BADGE_STYLES.WATCHING;
                const isBusy = busyWatchId === watch.id;

                return (
                  <article
                    key={watch.id}
                    className="rounded-2xl border bg-[#111114] p-4 transition-colors sm:p-5"
                    style={{ borderColor: watch.isActive ? pt.border : "#27272A" }}
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      {/* Left: Show & Filter Info */}
                      <div className="min-w-0 flex-1 space-y-2.5">
                        {/* Badges */}
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider"
                            style={{
                              backgroundColor: pt.soft,
                              borderColor: pt.border,
                              color: pt.accent,
                            }}
                          >
                            {pt.label}
                          </span>
                          <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-[10px] font-bold text-zinc-200">
                            {cityMeta.short}
                          </span>
                          <span
                            className="rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold"
                            style={{
                              backgroundColor: badge.bg,
                              borderColor: badge.border,
                              color: badge.text,
                            }}
                          >
                            {badge.label}
                          </span>
                          {watch.latestSnapshot && (
                            <span className="rounded-full border border-[#27272A] bg-[#09090B] px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                              {watch.latestSnapshot.availableCount}/
                              {watch.latestSnapshot.totalSeats} avail
                            </span>
                          )}
                        </div>

                        <p className="select-all font-mono text-[10px] text-zinc-500">Worker watch ID: {watch.id}</p>
                        {/* Title + Venue */}
                        <div>
                          <div className="flex flex-wrap items-baseline gap-2">
                            <h3 className="text-base font-bold text-zinc-50">
                              {watch.movieTitle}
                            </h3>
                            {watch.language && (
                              <span className="text-xs text-zinc-400">
                                {watch.language}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-300">
                            <span className="font-medium">{watch.venueName}</span>
                            {watch.screen && (
                              <span className="text-zinc-400">· {watch.screen}</span>
                            )}
                            <span className="font-mono text-zinc-300">
                              · {formatShowDateLabel(watch.showDate)}
                            </span>
                            <span
                              className="font-mono font-semibold"
                              style={{ color: pt.accent }}
                            >
                              {watch.showTimeIst}
                            </span>
                            <a
                              href={watch.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-0.5 font-mono text-[11px] text-zinc-400 hover:text-zinc-200"
                            >
                              Link <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        </div>

                        {watch.targetSeats?.length > 0 && <p className="text-xs text-violet-300">Watching {watch.targetSeats.length} exact seat positions</p>}
                        {/* Active Filters + Last Check */}
                        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-zinc-400">
                          <span className="rounded border border-[#27272A] bg-[#09090B] px-2 py-0.5">
                            Rows:{" "}
                            <strong className="text-zinc-200">
                              {watch.targetRows.length > 0
                                ? watch.targetRows.join(", ")
                                : "Any"}
                            </strong>
                          </span>
                          <span className="rounded border border-[#27272A] bg-[#09090B] px-2 py-0.5">
                            Range:{" "}
                            <strong className="text-zinc-200">
                              {watch.seatRange || "Any"}
                            </strong>
                          </span>
                          <span className="rounded border border-[#27272A] bg-[#09090B] px-2 py-0.5">
                            Min:{" "}
                            <strong className="text-zinc-200">
                              {watch.minConsecutive} consec
                            </strong>
                          </span>
                          <span className="rounded border border-[#27272A] bg-[#09090B] px-2 py-0.5">
                            Holds:{" "}
                            <strong
                              className={
                                watch.watchHolds ? "text-emerald-400" : "text-zinc-500"
                              }
                            >
                              {watch.watchHolds ? "ON" : "OFF"}
                            </strong>
                          </span>
                          <span className="inline-flex items-center gap-1 text-zinc-500">
                            <Clock className="h-3 w-3" />
                            Last check: {formatTimestampIst(watch.lastCheckedAt)}
                          </span>
                        </div>

                        {/* Inline lastError Box */}
                        {watch.lastError && (
                          <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                            <span className="leading-snug">{watch.lastError}</span>
                          </div>
                        )}
                      </div>

                      {/* Right: Actions */}
                      <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:flex-col lg:items-stretch">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSimulate(watch)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white transition-all hover:brightness-110 disabled:opacity-60"
                          style={{ backgroundColor: pt.button }}
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )}
                          Simulate Seat Opening
                        </button>

                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => { setWorkerTarget({id:watch.id,url:watch.sourceUrl}); setHelperOpen(true); }} className="inline-flex items-center justify-center rounded-lg border border-violet-500/40 bg-violet-500/10 px-2.5 py-1.5 font-mono text-[11px] font-medium text-violet-200 hover:bg-violet-500/20">Worker setup</button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleCheckLive(watch)}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[#27272A] bg-[#18181B] px-2.5 py-1.5 font-mono text-[11px] font-medium text-zinc-200 hover:border-zinc-600 disabled:opacity-60"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Check Live
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleTogglePause(watch)}
                            className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#27272A] bg-[#18181B] px-2.5 py-1.5 font-mono text-[11px] font-medium text-zinc-200 hover:border-zinc-600 disabled:opacity-60"
                            title={watch.isActive ? "Pause watch" : "Resume watch"}
                          >
                            {watch.isActive ? (
                              <>
                                <Pause className="h-3 w-3" /> Pause
                              </>
                            ) : (
                              <>
                                <Play className="h-3 w-3" /> Resume
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(watch)}
                            className="inline-flex items-center justify-center rounded-lg border border-[#27272A] bg-[#18181B] p-1.5 text-zinc-400 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-60"
                            title="Delete watch"
                            aria-label="Delete watch"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          <Link href="/seat-watch" className="inline-flex text-sm text-[#d1b47d] hover:underline">Create a seat alert →</Link>
        </section>

    <IngestHelperModal open={helperOpen} onClose={() => setHelperOpen(false)}
      email={lookupEmail} theme={PLATFORM_THEMES.district} sourceUrl={workerTarget?.url} watchId={workerTarget?.id}/>
  </>;
}
