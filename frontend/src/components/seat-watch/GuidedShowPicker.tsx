"use client";

import { readSeatWatchResponse } from "@/shared/seat-watch/api-response";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, ChevronRight, Film, Loader2, MapPin, Search, Ticket } from "lucide-react";
import { createPortal } from "react-dom";
import { getAuditoriumSpecs } from "@/shared/seat-watch/auditoriums";
import type { DistrictMovieOption, DistrictShowOption, Platform } from "@/shared/seat-watch/types";

interface Props {
  platform: Platform;
  selectedShow: DistrictShowOption | null;
  onSelect: (show: DistrictShowOption) => void;
  onClear: () => void;
}

export function GuidedShowPicker({ platform, selectedShow, onSelect, onClear }: Props) {
  const [movies, setMovies] = useState<DistrictMovieOption[]>([]);
  const [movieId, setMovieId] = useState("");
  const [query, setQuery] = useState("");
  const [theatreQuery, setTheatreQuery] = useState("");
  const [shows, setShows] = useState<DistrictShowOption[]>([]);
  const [date, setDate] = useState("");
  const [dates, setDates] = useState<string[]>([]);
  const [language, setLanguage] = useState("");
  const [loadingMovies, setLoadingMovies] = useState(true);
  const [loadingShows, setLoadingShows] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/seat-watch/discover?platform=${platform}`, { signal: controller.signal, cache: "no-store" })
      .then(async res => { const data = await readSeatWatchResponse(res); if (!res.ok) throw new Error(data.error || "Could not load movies."); return data; })
      .then(data => setMovies(data.movies || []))
      .catch(err => { if (!controller.signal.aborted) setError(err.message || "Could not load movies."); })
      .finally(() => { if (!controller.signal.aborted) setLoadingMovies(false); });
    return () => controller.abort();
  }, [platform]);

  useEffect(() => {
    const movie = movies.find(item => item.id === movieId);
    if (!movie) return;
    const currentRequest = ++requestId.current;
    const controller = new AbortController();
    setLoadingShows(true); setError(""); setShows([]); setDate(""); setDates([]); setLanguage("");
    fetch("/api/seat-watch/discover", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: movie.url }), signal: controller.signal,
    })
      .then(async res => { const data = await readSeatWatchResponse(res); if (!res.ok || data.error) throw new Error(data.error || "Could not load showtimes."); return data; })
      .then(data => {
        if (currentRequest !== requestId.current) return;
        const next: DistrictShowOption[] = data.shows || [];
        setShows(next);
        const first = [...new Set(next.map(show => show.showDate))].sort()[0];
        if (first) {
          const start = new Date(`${first}T12:00:00Z`);
          setDates(data.dates?.length ? data.dates : Array.from({length: 7}, (_, index) => { const day = new Date(start); day.setUTCDate(day.getUTCDate() + index); return day.toISOString().slice(0, 10); }));
          setDate(first);
        }
        if (!next.length) setError("No dated showtimes are currently listed for this movie in Hyderabad.");
      })
      .catch(err => { if (!controller.signal.aborted && currentRequest === requestId.current) setError(err.message || "Could not load showtimes."); })
      .finally(() => { if (!controller.signal.aborted && currentRequest === requestId.current) setLoadingShows(false); });
    return () => controller.abort();
  }, [movieId, movies]);

  const visibleMovies = useMemo(() => movies.filter(movie => movie.title.toLowerCase().includes(query.toLowerCase())), [movies, query]);
  const languages = useMemo(() => [...new Set(shows.filter(show => show.showDate === date).map(show => show.language).filter((value): value is string => Boolean(value)))].sort(), [shows, date]);
  const theatres = useMemo(() => {
    const grouped = new Map<string, DistrictShowOption[]>();
    for (const show of shows) {
      if (show.showDate !== date || (language && show.language !== language)) continue;
      grouped.set(show.cinemaName, [...(grouped.get(show.cinemaName) || []), show]);
    }
    return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, sessions]) => ({ name, sessions: sessions.sort((a, b) => {
      const minutes = (time: string) => {
        const match = time.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
        return match ? (Number(match[1]) % 12 + (match[3].toUpperCase() === "PM" ? 12 : 0)) * 60 + Number(match[2]) : 0;
      };
      return minutes(a.showTimeIst) - minutes(b.showTimeIst);
    }) }));
  }, [shows, date, language]);

  const chooseDate = async (day: string) => {
    const currentRequest = ++requestId.current;
    setDate(day); setLanguage(""); onClear(); setError(""); setShows([]);
    const movie = movies.find(item => item.id === movieId);
    if (!movie) return;
    setLoadingShows(true);
    try {
      const res = await fetch('/api/seat-watch/discover', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:movie.url,date:day})});
      const data = await readSeatWatchResponse(res);
      if (currentRequest !== requestId.current) return;
      if (!res.ok) throw new Error(data.error || 'Could not load showtimes.');
      setShows(data.shows || []);
      if (!data.shows?.length) setError(`No showtimes are listed for ${day}.`);
    } catch (err) { if (currentRequest === requestId.current) setError(err instanceof Error ? err.message : 'Could not load showtimes.'); }
    finally { if (currentRequest === requestId.current) setLoadingShows(false); }
  };

  const filteredTheatres = theatres.filter(theatre => theatre.name.toLowerCase().includes(theatreQuery.toLowerCase()));
  const currentMovie = movies.find(movie => movie.id === movieId);
  return <div className="booking-picker">
    <nav aria-label="Booking progress" className="booking-steps">
      {["Movie", "Date", "Showtime", "Seat alert"].map((step, index) => {
        const current = selectedShow ? 3 : date ? 2 : movieId ? 1 : 0;
        return <div key={step} className={`booking-step ${index === current ? "current" : index < current ? "complete" : ""}`}><span className="step-marker">{index < current ? <Check size={14}/> : index + 1}</span><span>{step}</span>{index < 3 && <ChevronRight className="step-chevron" size={16}/>}</div>;
      })}
    </nav>
    {platform === "bookmyshow" && <p className="mb-4 text-xs text-slate-400">BookMyShow listings via independently published <a className="text-violet-300 underline" href="https://seats.movie/hyderabad" target="_blank" rel="noreferrer">seats.movie</a>. Availability may be cached by the source.</p>}
    <div className="booking-workspace">
      <aside className="booking-movies">
        <div className="booking-panel-heading"><div><h3>Movies</h3><p>{loadingMovies ? "Loading catalogue…" : `${movies.length} titles in Hyderabad`}</p></div><Film size={19}/></div>
        <div className="booking-search"><Search size={17}/><input id="movie-search" aria-label="Search movies" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search movies"/></div>
        {loadingMovies ? <div className="booking-empty"><Loader2 className="animate-spin" size={22}/>Loading movies…</div> :
          <div className="movie-catalogue" role="listbox" aria-label="Movies">
            {visibleMovies.map(movie => <button key={movie.id} type="button" role="option" aria-selected={movieId === movie.id} onClick={() => { if (movieId !== movie.id) { setMovieId(movie.id); onClear(); } }} className="movie-card">
              <div className="movie-poster">{movie.posterUrl ? <img src={movie.posterUrl} alt="" loading="lazy" onError={event => { event.currentTarget.style.display = "none"; }}/> : null}<Film className="poster-fallback" size={24}/></div>
              <div className="movie-info"><strong>{movie.title}</strong><span>{movie.language || "Language unavailable"}</span></div>
              {movieId === movie.id ? <Check className="movie-check" size={17}/> : <ChevronRight className="movie-arrow" size={16}/>}
            </button>)}
            {!visibleMovies.length && <div className="booking-empty">No matching movies.</div>}
          </div>}
      </aside>
      <section className="booking-schedule">
        <div className="booking-panel-heading"><div><h3>{currentMovie ? currentMovie.title : "Showtimes"}</h3><p>{currentMovie ? currentMovie.language : "Select a movie to browse available sessions"}</p></div><span className="provider-chip">{platform === "bookmyshow" ? "BookMyShow" : "District"}</span></div>
        {dates.length > 0 && <div className="date-block">
          <div className="booking-label"><CalendarDays size={16}/> Select date</div>
          <div className="date-strip">{dates.map(day => {const d = new Date(`${day}T12:00:00+05:30`); return <button key={day} type="button" aria-pressed={date === day} onClick={() => { if (date !== day) void chooseDate(day); }} className="date-tile"><span>{new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",weekday:"short"}).format(d)}</span><strong>{new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",day:"numeric"}).format(d)}</strong><small>{new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",month:"short"}).format(d)}</small></button>;})}</div>
        </div>}
        {loadingShows && <div className="booking-empty"><Loader2 className="animate-spin" size={24}/>Loading showtimes…</div>}
        {error && <p role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">{error} <button type="button" onClick={() => location.reload()} className="underline">Retry</button></p>}
        {!movieId && !loadingMovies && !error && <div className="booking-empty booking-placeholder"><div className="booking-empty-icon"><Ticket size={32}/></div><strong>Find your next showing</strong><p>Choose a movie from the catalogue to see theatres and showtimes.</p></div>}
        {date && !loadingShows && <div className="schedule-results">
          <div className="booking-result-toolbar"><div><h4>Theatres &amp; showtimes</h4><p>{filteredTheatres.length} theatres · {filteredTheatres.reduce((count, theatre) => count + theatre.sessions.length, 0)} shows</p></div>{languages.length > 1 && <select aria-label="Filter language" value={language} onChange={event => { setLanguage(event.target.value); onClear(); }}><option value="">All languages</option>{languages.map(value => <option key={value}>{value}</option>)}</select>}</div>
          <div className="booking-search"><Search size={16}/><input aria-label="Search theatres" value={theatreQuery} onChange={event => setTheatreQuery(event.target.value)} placeholder="Search theatres or locations"/></div>
          <div className="theatre-results">{filteredTheatres.map(theatre => <article key={theatre.name} className="theatre-card"><header><div className="theatre-icon"><MapPin size={17}/></div><div><h5>{theatre.name}</h5><p>{theatre.sessions.length} showtimes</p></div></header><div className="showtime-grid">{theatre.sessions.map(show => <ShowtimeTile key={`${show.id}:${show.bookingUrl}`} show={show} selected={selectedShow?.bookingUrl === show.bookingUrl} onSelect={() => onSelect(show)}/>)}</div></article>)}{!filteredTheatres.length && <div className="booking-empty">No shows match your filters.</div>}</div>
        </div>}
      </section>
    </div>
  </div>;
}

function ShowtimeTile({ show, selected, onSelect }: { show: DistrictShowOption; selected: boolean; onSelect: () => void }) {
  const [resolvedScreen, setResolvedScreen] = useState<string>();
  const [resolving, setResolving] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const specs = getAuditoriumSpecs({...show, screen: resolvedScreen || show.screen});
  const id = useId();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const showTooltip = (element: HTMLButtonElement) => {
    if (specs) setAnchor(element.getBoundingClientRect());
  };
  useEffect(() => {
    if (!anchor) return;
    const close = () => setAnchor(null);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [anchor]);
  useEffect(() => {
    if (!anchor || show.screen || resolvedScreen || attempted || !show.bookingUrl.includes("bookmyshow.com")) return;
    const timer = setTimeout(async () => {
      setAttempted(true);
      setResolving(true);
      try {
        const response = await fetch("/api/seat-watch/inspect-url", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:show.bookingUrl})});
        const data = await response.json();
        if (data.metadata?.screen) setResolvedScreen(data.metadata.screen);
      } catch { /* The published screen can remain unknown. */ }
      finally { setResolving(false); }
    }, 600);
    return () => clearTimeout(timer);
  }, [anchor, show.screen, show.bookingUrl, resolvedScreen, attempted]);
  return <>
    <button type="button" onClick={() => { setAnchor(null); onSelect(); }} aria-pressed={selected}
      aria-describedby={anchor && specs ? id : undefined}
      onMouseEnter={event => showTooltip(event.currentTarget)} onMouseLeave={() => setAnchor(null)}
      onFocus={event => showTooltip(event.currentTarget)} onBlur={() => setAnchor(null)}
      onKeyDown={event => { if (event.key === "Escape") setAnchor(null); }}
      className={`showtime-tile ${specs?.premiumFormat ? "showtime-premium" : ""}`}>
      <strong>{show.showTimeIst}</strong>
      <span>{[show.language, show.screenFormat].filter(Boolean).join(" · ")}</span>
      {specs?.premiumFormat && <span className="showtime-format-badge">{specs.premiumFormat}</span>}
    </button>
    {anchor && specs && createPortal(
      <div id={id} role="tooltip" className="auditorium-tooltip" style={{
        left: Math.max(8, Math.min(anchor.left + anchor.width / 2 - 140, window.innerWidth - 288)),
        ...(anchor.bottom + 210 < window.innerHeight ? { top: anchor.bottom + 7 } : { bottom: window.innerHeight - anchor.top + 7 })
      }}>
        <strong>{resolving ? "Looking up auditorium…" : specs.auditorium}</strong>
        {specs.premiumFormat && <div className="auditorium-tooltip-format">{specs.premiumFormat}</div>}
        <dl>
          <div><dt>Aspect ratio</dt><dd>{specs.aspectRatio}</dd></div>
          <div><dt>Audio</dt><dd>{specs.audio}</dd></div>
          {specs.projection && <div><dt>Projection</dt><dd>{specs.projection}</dd></div>}
        </dl>
        <small>Published cinema specifications</small>
      </div>, document.body
    )}
  </>;
}
