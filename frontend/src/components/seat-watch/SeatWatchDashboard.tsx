"use client";

import React, { useCallback, useEffect, useState, useRef } from "react";
import { Navbar } from "@/frontend/components/Navbar";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Bookmark,
  CheckCircle2,
  Clock,
  ExternalLink,
  Filter,
  Loader2,
  Mail,
  Pause,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { SeatMapPicker } from "./SeatMapPicker";
import { GuidedShowPicker } from "./GuidedShowPicker";
import type { SeatLayout } from "@/shared/seat-watch/types";
import { IngestHelperModal } from "./IngestHelperModal";
import { formatShowDateLabel, formatTimestampIst, getTodayIst } from "@/shared/seat-watch/date";
import {
  CITY_META,
  PLATFORM_THEMES,
  type City,
  type DistrictShowOption,
  type Platform,
  type SeatCluster,
  type SeatWatchDTO,
  type WatchStatus,
} from "@/shared/seat-watch/types";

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

export function SeatWatchDashboard() {
  const searchParams = useSearchParams();
  const todayIso = getTodayIst();

  // Dynamic platform theming
  const [platform, setPlatform] = useState<Platform>("district");
  const theme = PLATFORM_THEMES[platform];

  // Add Seat Watch form state
  const [sourceUrl, setSourceUrl] = useState("");
  const [movieTitle, setMovieTitle] = useState("");
  const [language, setLanguage] = useState("");
  const city: City = "hyderabad";
  const [venueName, setVenueName] = useState("");
  const [screen, setScreen] = useState("");
  const [showDate, setShowDate] = useState(todayIso);
  const [showTimeIst, setShowTimeIst] = useState("");

  const [layout, setLayout] = useState<SeatLayout | null>(null);
  const [selectedShow, setSelectedShow] = useState<DistrictShowOption | null>(null);
  const [targetSeats, setTargetSeats] = useState<string[]>([]);
  const inspectionRequest = useRef(0);

  // Optional seat filters
  const [targetRowsInput, setTargetRowsInput] = useState("");
  const [seatRange, setSeatRange] = useState("");
  const [minConsecutive, setMinConsecutive] = useState(2);
  const [watchHolds, setWatchHolds] = useState(true);

  // Zero-login email state
  const [email, setEmail] = useState("");
  const [lookupEmail, setLookupEmail] = useState("");

  // Inspect URL & District showtime picker state
  const [inspecting, setInspecting] = useState(false);
  const [inspectNote, setInspectNote] = useState<string | null>(null);
  const [inspectTone, setInspectTone] = useState<"info" | "warn" | "ok">("info");

  // Submit & UI feedback
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Watchlist state
  const [watches, setWatches] = useState<SeatWatchDTO[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [busyWatchId, setBusyWatchId] = useState<string | null>(null);
  const [simBanner, setSimBanner] = useState<SimulationBannerState | null>(null);
  const [helperOpen, setHelperOpen] = useState(false);
  const [workerTarget, setWorkerTarget] = useState<{ id: string; url: string } | null>(null);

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
      setEmail(initialEmail);
      setLookupEmail(initialEmail);
      void loadWatches(initialEmail);
    }
  }, [searchParams, loadWatches]);

  const selectedPositions = layout?.seats.filter(seat => targetSeats.includes(seat.id)) || [];
  const selectedRows = [...new Set(selectedPositions.map(seat => seat.row))].join(", ");
  const selectedSummary = selectedPositions.map(seat => seat.label || `${seat.row} position ${seat.column}`).join(", ");

  const selectSeats = (ids: string[]) => {
    setTargetSeats(ids);
    if (!ids.length) { setTargetRowsInput(""); setSeatRange(""); setMinConsecutive(2); return; }
    const seats = layout?.seats.filter(seat => ids.includes(seat.id)) || [];
    const ordered = [...seats].sort((a,b) => a.column-b.column);
    const together = ordered.every((seat,index) => index === 0 ||
      seat.section === ordered[0].section && seat.row === ordered[0].row && seat.column === ordered[index-1].column+1);
    setMinConsecutive(together ? Math.min(12, seats.length) : 1);
    setTargetRowsInput(""); setSeatRange("");
  };

  const clearShow = () => {
    ++inspectionRequest.current; setSelectedShow(null); setSourceUrl(""); setLayout(null);
    setTargetSeats([]); setTargetRowsInput(""); setSeatRange(""); setMinConsecutive(2);
    setInspectNote(null); setInspecting(false); setFormError(null); setFormSuccess(null);
  };

  const importCapture = async (file?: File) => {
    if (!file) return;
    const requestId = ++inspectionRequest.current;
    setInspecting(false); setFormError(null);
    try {
      if (file.size > 2000000) throw new Error("Capture must be smaller than 2 MB.");
      const res = await fetch('/api/seat-watch/capture', {method:'POST',headers:{'Content-Type':'application/json'},body:await file.text()});
      const data=await res.json(); if(!res.ok) throw new Error(data.error);
      if (requestId !== inspectionRequest.current) return;
      if (!selectedShow) throw new Error("Choose a show first.");
      const capturedUrl = new URL(data.layout.sourceUrl);
      const selectedUrl = new URL(selectedShow.bookingUrl);
      const sameSession = platform === "bookmyshow"
        ? capturedUrl.hostname === selectedUrl.hostname && capturedUrl.pathname === selectedUrl.pathname
        : capturedUrl.hostname === selectedUrl.hostname && capturedUrl.searchParams.get("sessionid") === selectedUrl.searchParams.get("sessionid");
      if (!sameSession) throw new Error("Capture does not match the selected show.");
      if (platform === "bookmyshow") throw new Error("Refresh the BookMyShow seat map to keep the same seat position identifiers used by its monitoring source.");
      setLayout(data.layout); setTargetSeats([]); setTargetRowsInput(''); setSeatRange('');
      setInspectTone('ok');
      setInspectNote('Browser capture imported. Choose seats below and confirm missing show details.');
    } catch(err){setFormError(err instanceof Error ? err.message : 'Could not import capture.');}
  };

  const chooseShow = async (show: DistrictShowOption) => {
    const requestId = ++inspectionRequest.current;
    setWorkerTarget(null);
    setSelectedShow(show); setSourceUrl(show.bookingUrl); setMovieTitle(show.title);
    setLanguage(show.language || ''); setVenueName(show.cinemaName);
    setShowDate(show.showDate); setShowTimeIst(show.showTimeIst); setScreen(show.screen || '');
    setLayout(null); setTargetSeats([]); setTargetRowsInput(""); setSeatRange(""); setMinConsecutive(2); setFormError(null); setInspectNote(null); setInspecting(true);
    try {
      const res = await fetch('/api/seat-watch/inspect-url', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:show.bookingUrl})});
      const data = await res.json();
      if (requestId !== inspectionRequest.current) return;
      if (res.ok && data.layout?.seats?.length) {
        setLayout(data.layout); if (data.metadata?.screen) { setScreen(data.metadata.screen); setSelectedShow({...show,screen:data.metadata.screen}); } setInspectTone('ok');
        setInspectNote(`Loaded ${data.layout.seats.length} seats${platform === "bookmyshow" ? " from seats.movie" : ""}. Select the seats you want below.`);
      } else {
        setInspectTone('warn');
        setInspectNote(data.fetchNote || data.error || 'The selected show did not provide a seat map. Try refreshing or opening the show.');
      }
    } catch {
      if (requestId === inspectionRequest.current) { setInspectTone('warn'); setInspectNote('Could not load the seat map. You can still set row/range filters.'); }
    } finally { if (requestId === inspectionRequest.current) setInspecting(false); }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    if (!selectedShow) { setFormError('Choose a movie, date, theatre, and showtime first.'); return; }
    setSubmitting(true);

    try {
      const cleanedEmail = email.trim().toLowerCase();
      const res = await fetch("/api/seat-watch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: cleanedEmail,
          platform,
          city,
          sourceUrl: sourceUrl.trim(),
          movieTitle: movieTitle.trim(),
          language: language.trim() || null,
          venueName: venueName.trim(),
          screen: screen.trim() || null,
          showDate,
          showTimeIst: showTimeIst.trim(),
          targetRows: targetSeats.length ? selectedRows : targetRowsInput,
          targetSeats,
          initialSnapshot: layout ? { capturedAt: layout.capturedAt, seatStates: Object.fromEntries(layout.seats.map(s=>[s.id,s.state])) } : undefined,
          seatRange: targetSeats.length ? null : seatRange.trim() || null,
          minConsecutive,
          watchHolds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || "Could not create seat watch.");
        return;
      }

      if (typeof window !== "undefined") {
        window.localStorage.setItem(EMAIL_STORAGE_KEY, cleanedEmail);
      }
      setLookupEmail(cleanedEmail);
      setWatches((prev) => [data.watch, ...prev]);
      setWorkerTarget({id:data.watch.id,url:data.watch.sourceUrl});
      setFormSuccess(
        `Saved watch for ${data.watch.movieTitle} at ${data.watch.venueName} (${data.watch.showTimeIst}). Start the monitoring worker from the help panel to receive seat alerts.`
      );
      setHelperOpen(true);
    } catch {
      setFormError("Network error while creating watch.");
    } finally {
      setSubmitting(false);
    }
  };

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

  return (
    <div data-platform={platform} className="booking-shell min-h-screen text-zinc-100">
      <Navbar platform={platform} rightSlot={<a href="#watchlist" className="rounded-lg border border-zinc-800 px-3 py-2 text-xs text-zinc-300 hover:text-white">Your watches</a>} />
      {/* Subtle platform ambient glow */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-72 opacity-40 transition-all duration-500"
        style={{
          background: `radial-gradient(60% 100% at 50% 0%, ${theme.soft} 0%, transparent 75%)`,
        }}
      />

      <div className="page-enter relative mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-medium text-slate-400">Seat Watch</p>
            <h2 className="font-editorial text-4xl leading-tight text-white sm:text-5xl">Find a show &amp; set an alert</h2>
            <p className="mt-2 text-sm text-slate-400">Browse cinema sessions, choose your preferred seats and get notified when they open.</p>
          </div>
          <div className="rounded-lg border border-[#27272a] bg-[#121215] px-4 py-2.5 text-sm font-medium text-slate-200">Hyderabad · India</div>
        </div>
        <div className="mb-5 flex flex-wrap items-center gap-4 text-xs text-zinc-400">
          <a href="#booking" className="hover:text-white">Browse shows</a>
          <a href="#watchlist" className="hover:text-white">Your watchlist</a>
          <button type="button" onClick={() => setHelperOpen(true)} className="ml-auto inline-flex items-center gap-1.5 hover:text-white">
            <Bookmark className="h-3.5 w-3.5" />Capture &amp; monitoring setup
          </button>
        </div>
        <section
          id="booking"
          className="booking-main-panel mb-10 scroll-mt-5 rounded-2xl p-4 transition-colors sm:p-6"
          style={{ borderColor: theme.border }}
        >
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="flex items-center gap-2">
              {(["district", "bookmyshow"] as const).map(provider => <button key={provider} type="button" aria-pressed={platform === provider} onClick={() => { if (provider !== platform) { clearShow(); setPlatform(provider); } }} className={`brand-provider rounded-lg border px-4 py-2 text-sm font-semibold ${platform === provider ? "border-violet-500 bg-violet-500/20 text-white" : "border-slate-700 bg-slate-900 text-slate-400"}`}>{provider === "district" ? "District" : "BookMyShow"}</button>)}
            </div>
            <GuidedShowPicker key={platform} platform={platform} selectedShow={selectedShow} onSelect={show => { void chooseShow(show); requestAnimationFrame(() => document.getElementById("selected-session")?.scrollIntoView({ behavior: "smooth", block: "start" })); }} onClear={clearShow} />

            {selectedShow && <div id="selected-session" className="booking-alert-panel scroll-mt-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-violet-300">Selected show</p>
              <p className="mt-1 text-sm font-semibold text-white">{selectedShow.title} <span className="font-normal text-zinc-400">· {selectedShow.language || "Language unavailable"}</span></p>
              <p className="mt-1 text-xs text-zinc-300">{selectedShow.showDate} · {selectedShow.cinemaName} · {selectedShow.showTimeIst}{selectedShow.screen ? ` · ${selectedShow.screen}` : ""}</p>
              <a href={selectedShow.bookingUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-violet-300 hover:underline">Open seating page <ExternalLink className="h-3 w-3" /></a>
            </div>}

            {selectedShow && <div className="space-y-3">
              {inspecting && <p className="flex items-center gap-2 text-xs text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" />Loading seat map…</p>}
              {inspectNote && <p role="status" className={`rounded-lg border p-3 text-xs ${inspectTone === "ok" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200" : "border-amber-500/30 bg-amber-500/10 text-amber-200"}`}>{inspectNote}</p>}
              {!inspecting && <div className="flex flex-wrap items-center gap-3 text-xs">
                {platform === "district" && <label className="cursor-pointer rounded-lg border border-zinc-700 px-3 py-2 text-zinc-200 hover:border-violet-500">Import this show’s browser capture
                  <input type="file" accept="application/json,.json" className="sr-only" onChange={event => { void importCapture(event.target.files?.[0]); event.target.value = ""; }} />
                </label>}
                <button type="button" onClick={() => void chooseShow(selectedShow)} className="text-violet-300 hover:underline">Refresh seat map</button>
                {platform === "district" && <button type="button" onClick={() => setHelperOpen(true)} className="text-violet-300 hover:underline">How to capture a seating plan</button>}
              </div>}
              {layout && <SeatMapPicker layout={layout} selected={targetSeats} onChange={selectSeats} />}
            </div>}

            {selectedShow && <div className="booking-alert-panel">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold"><Filter className="h-4 w-4 text-violet-400" />Seat alert preferences</h3>
              <p className="mb-3 text-xs text-zinc-400">{targetSeats.length ? `${targetSeats.length} exact seat positions selected. Clear the map selection to use manual row and seat range filters.` : "Choose seats on the map above, or enter a row/range. Leave both blank to watch for any matching consecutive seats."}</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-xs text-zinc-400">Rows<input type="text" readOnly={targetSeats.length > 0} value={targetSeats.length ? selectedRows : targetRowsInput} onChange={event => setTargetRowsInput(event.target.value)} placeholder="D, E, F" className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#111114] p-2.5 text-sm text-white" /></label>
                <label className="text-xs text-zinc-400">{targetSeats.length ? "Selected seats" : "Seat range"}<input type="text" readOnly={targetSeats.length > 0} value={targetSeats.length ? selectedSummary : seatRange} title={targetSeats.length ? selectedSummary : undefined} onChange={event => setSeatRange(event.target.value)} placeholder="1-12 or G5-G10" className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#111114] p-2.5 text-sm text-white" /></label>
                <label className="text-xs text-zinc-400">Minimum together<input type="number" min={1} max={12} value={minConsecutive} onChange={event => setMinConsecutive(Math.max(1, Number(event.target.value) || 1))} className="mt-1 w-full rounded-lg border border-zinc-700 bg-[#111114] p-2.5 text-sm text-white" /></label>
              </div>
              <label className="mt-4 flex items-center gap-2 text-xs text-zinc-300"><input type="checkbox" checked={watchHolds} onChange={event => setWatchHolds(event.target.checked)} className="accent-violet-500" />Alert when held seats become available</label>
            </div>}

            {selectedShow && <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <label className="text-xs font-medium text-zinc-400">Alert email<input type="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" className="mt-1.5 w-full rounded-xl border border-zinc-700 bg-[#09090B] p-3 text-sm text-white" /></label>
              <button type="submit" disabled={submitting || inspecting || !selectedShow} className="flex items-center justify-center gap-2 brand-primary rounded-xl px-6 py-3 text-sm font-semibold text-white hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50">{submitting || inspecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />} Set seat alert</button>
            </div>}
            {formError && <p role="alert" className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-300">{formError}</p>}
            {formSuccess && <p role="status" className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-300">{formSuccess}</p>}
            <p className="text-xs text-zinc-500">District alerts use the browser worker. BookMyShow alerts use independently published seats.movie snapshots through the same worker.</p>
          </form>
        </section>

        {/* Watchlist Section */}
        <section id="watchlist" className="scroll-mt-6 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-zinc-50">
                Your Watchlist
              </h2>
              <p className="text-xs text-zinc-400">
                {watches.length} active or saved watch{watches.length === 1 ? "" : "es"}
              </p>
            </div>

            {/* Email Lookup Bar */}
            <form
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
                Create a watch above or enter your email in the lookup bar to load existing watches.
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
        </section>

        <footer className="mt-12 border-t border-[#27272A] pt-5 text-center font-mono text-[11px] text-zinc-500">
          Seat Alerter · Seat Watch · Hyderabad
        </footer>
      </div>

      <IngestHelperModal
        open={helperOpen}
        onClose={() => setHelperOpen(false)}
        email={email || lookupEmail}
        theme={theme}
        sourceUrl={workerTarget?.url || selectedShow?.bookingUrl}
        watchId={workerTarget?.id}
      />
    </div>
  );
}
