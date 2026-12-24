"use client";

import React, { useEffect, useState, useRef } from "react";
import { Navbar } from "@/frontend/components/Navbar";
import { useSearchParams } from "next/navigation";
import {
  Bell,
  Bookmark,
  ExternalLink,
  Filter,
  Loader2,
} from "lucide-react";
import { SeatMapPicker } from "./SeatMapPicker";
import { GuidedShowPicker } from "./GuidedShowPicker";
import type { SeatLayout } from "@/shared/seat-watch/types";
import { IngestHelperModal } from "./IngestHelperModal";
import { getTodayIst } from "@/shared/seat-watch/date";
import {
  PLATFORM_THEMES,
  type City,
  type DistrictShowOption,
  type Platform,
} from "@/shared/seat-watch/types";

const EMAIL_STORAGE_KEY = "seat-watch:last-email";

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

  // Inspect URL & District showtime picker state
  const [inspecting, setInspecting] = useState(false);
  const [inspectNote, setInspectNote] = useState<string | null>(null);
  const [inspectTone, setInspectTone] = useState<"info" | "warn" | "ok">("info");

  // Submit & UI feedback
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const [helperOpen, setHelperOpen] = useState(false);
  const [workerTarget, setWorkerTarget] = useState<{ id: string; url: string } | null>(null);
  useEffect(() => {
    const initialEmail = searchParams.get("email")?.trim().toLowerCase() || window.localStorage.getItem(EMAIL_STORAGE_KEY) || "";
    setEmail(initialEmail);
  }, [searchParams]);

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

  return (
    <div data-platform={platform} className="cinema-app booking-shell relative min-h-screen text-zinc-100">
      <Navbar platform={platform} rightSlot={<a href="/watchlist" className="cinema-manage text-xs transition-colors">Your watches</a>} />
      <div aria-hidden="true" className="cinema-backdrop" />

      <div className="page-enter relative mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="cinema-intro mb-8 flex min-h-64 flex-wrap items-end justify-between gap-6 pb-3 pt-12 sm:min-h-80 lg:pb-6">
          <div>
            <p className="mb-2 text-xs font-medium text-slate-400">Seat Watch</p>
            <h1 className="font-editorial max-w-xl text-5xl leading-[1.05] text-[#faf4e9] sm:text-6xl lg:text-7xl">A seat worth waiting for.</h1>
            <p className="mt-5 max-w-lg text-sm leading-relaxed text-zinc-300 sm:text-base">Browse cinema sessions, choose your preferred seats and get notified when they open.</p>
          </div>
          <div className="rounded-lg border border-[#27272a] bg-[#121215] px-4 py-2.5 text-sm font-medium text-slate-200">Hyderabad · India</div>
        </div>
        <div className="mb-5 flex flex-wrap items-center gap-4 text-xs text-zinc-400">
          <a href="#booking" className="hover:text-white">Browse shows</a>
          <a href="/watchlist" className="hover:text-white">Your watchlist</a>
          <button type="button" onClick={() => setHelperOpen(true)} className="ml-auto inline-flex items-center gap-1.5 hover:text-white">
            <Bookmark className="h-3.5 w-3.5" />Capture &amp; monitoring setup
          </button>
        </div>
        <section
          id="booking"
          className="cinema-panel booking-main-panel mb-10 scroll-mt-5 rounded-2xl p-4 transition-colors sm:p-6"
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
            {formSuccess && <p role="status" className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-300">{formSuccess} <a href="/watchlist" className="ml-1 underline">View saved alerts</a></p>}
            <p className="text-xs text-zinc-500">District alerts use the browser worker. BookMyShow alerts use independently published seats.movie snapshots through the same worker.</p>
          </form>
        </section>


        <footer className="mt-12 border-t border-[#27272A] pt-5 text-center font-mono text-[11px] text-zinc-500">
          Seat Alerter · Seat Watch · Hyderabad
        </footer>
      </div>

      <IngestHelperModal
        open={helperOpen}
        onClose={() => setHelperOpen(false)}
        email={email}
        theme={theme}
        sourceUrl={workerTarget?.url || selectedShow?.bookingUrl}
        watchId={workerTarget?.id}
      />
    </div>
  );
}
