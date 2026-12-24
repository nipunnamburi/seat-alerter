"use client";

import { useEffect, useMemo, useState } from "react";
import { Bookmark, BookmarkCheck, CalendarDays, Check, ExternalLink, Film, Loader2, RefreshCw, Search, Tv } from "lucide-react";
import type { OttFeed, OttRelease } from "@/shared/ott/types";
import { getTodayIst } from "@/shared/seat-watch/date";

type View = "upcoming" | "streaming" | "unannounced" | "saved";
const STORAGE_KEY = "seat-alerter:ott-watchlist";
const views: {id:View;label:string}[] = [
  {id:"upcoming",label:"Coming soon"},
  {id:"streaming",label:"Streaming now"},
  {id:"unannounced",label:"Date to be announced"},
  {id:"saved",label:"Saved movies"},
];

function status(movie: OttRelease, today: string) {
  if (!movie.releaseDate) return "unannounced";
  return movie.releaseDate > today ? "upcoming" : "streaming";
}
function dateLabel(date: string | null) {
  if (!date) return "Date not announced";
  return new Intl.DateTimeFormat("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kolkata"}).format(new Date(date + "T12:00:00+05:30"));
}

export function OttTracker() {
  const [feed, setFeed] = useState<OttFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState("");
  const [platform, setPlatform] = useState("");
  const [view, setView] = useState<View>("upcoming");
  const [saved, setSaved] = useState<OttRelease[]>([]);
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const today = getTodayIst();

  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]");
      if (Array.isArray(stored)) setSaved(stored.filter((item): item is OttRelease =>
        item && typeof item === "object" && typeof item.id === "string" && typeof item.title === "string"
        && typeof item.language === "string" && Array.isArray(item.platforms)
        && item.platforms.every((name:unknown) => typeof name === "string")
        && (item.releaseDate === null || typeof item.releaseDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.releaseDate))
        && typeof item.sourceUrl === "string" && item.sourceUrl.startsWith("https://cinebuds.com/movies/")
      ));
    } catch { setStorageError("Saved movies could not be read from this browser."); }
    setStorageReady(true);
  }, []);
  useEffect(() => {
    if (!storageReady) return;
    try { window.localStorage.setItem(STORAGE_KEY,JSON.stringify(saved)); }
    catch { setStorageError("This browser cannot store your saved movies."); }
  }, [saved, storageReady]);

  async function load(signal?: AbortSignal) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/ott",{cache:"no-store",signal});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load releases.");
      if (!signal?.aborted) setFeed(data);
    } catch (err) {
      if (!signal?.aborted) setError(err instanceof Error ? err.message : "Could not load releases.");
    } finally { if (!signal?.aborted) setLoading(false); }
  }
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!feed) return;
    setSaved(current => current.map(movie => feed.releases.find(release => release.id === movie.id) || movie));
  }, [feed]);
  const releases = feed?.releases || [];
  const languages = [...new Set(releases.map(movie=>movie.language))].sort();
  const platforms = [...new Set(releases.flatMap(movie=>movie.platforms))].sort();
  const filtered = useMemo(() => {
    return (view === "saved" ? saved : feed?.releases || []).filter(movie =>
      (view === "saved" || status(movie,today) === view)
      && (!language || movie.language === language)
      && (!platform || movie.platforms.includes(platform))
      && movie.title.toLowerCase().includes(query.toLowerCase())
    ).sort((a,b) => {
      if (!a.releaseDate) return b.releaseDate ? 1 : a.title.localeCompare(b.title);
      if (!b.releaseDate) return -1;
      return view === "streaming" ? b.releaseDate.localeCompare(a.releaseDate) : a.releaseDate.localeCompare(b.releaseDate);
    });
  }, [feed,view,saved,language,platform,query,today]);

  function toggleSaved(movie: OttRelease) {
    setSaved(current => current.some(item=>item.id === movie.id) ? current.filter(item=>item.id!==movie.id) : [...current,movie]);
  }

  return <section aria-label="OTT release tracker" className="ott-tracker">
    <div className="ott-section-heading">
      <div>
        <p className="ott-eyebrow">Your next movie night</p>
        <h2 className="font-editorial">From the big screen to yours.</h2>
        <p>Streaming dates, platforms and a place to save what you want to watch.</p>
      </div>
      <button type="button" onClick={()=>void load()} disabled={loading} className="ott-refresh">
        <RefreshCw size={15} className={loading ? "animate-spin" : ""}/>Refresh
      </button>
    </div>

    <div className="ott-status-tabs" role="group" aria-label="Filter release status">
      {views.map(item => <button type="button" key={item.id} aria-pressed={view===item.id} onClick={()=>setView(item.id)}>
        {item.id === "saved" && <Bookmark size={14}/>}
        {item.label}
        {feed && <span>{item.id === "saved" ? saved.length : releases.filter(movie => status(movie,today) === item.id).length}</span>}
      </button>)}
    </div>
    <div className="ott-filters">
      <label className="ott-search"><Search size={17}/><span className="sr-only">Search OTT movies</span><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search movies…"/></label>
      <label><span className="sr-only">OTT language</span><select value={language} onChange={event=>setLanguage(event.target.value)}><option value="">All languages</option>{languages.map(item=><option key={item}>{item}</option>)}</select></label>
      <label><span className="sr-only">Streaming platform</span><select value={platform} onChange={event=>setPlatform(event.target.value)}><option value="">All platforms</option>{platforms.map(item=><option key={item}>{item}</option>)}</select></label>
    </div>

    {error && <div role="alert" className="ott-error">{error} <button type="button" onClick={()=>void load()}>Try again</button></div>}
    {storageError && <p role="status" className="text-sm text-amber-200">{storageError}</p>}
    {loading && !feed ? <div className="ott-loading" role="status"><Loader2 size={24} className="animate-spin"/><p>Loading OTT releases…</p></div> :
      <><p className="ott-result-count" aria-live="polite">{filtered.length} movie{filtered.length===1 ? "" : "s"}{view === "saved" ? " saved in this browser" : ""}</p>
      <div className="ott-grid">
        {filtered.map(movie=>{
          const isSaved = saved.some(item=>item.id === movie.id);
          const movieStatus = status(movie,today);
          return <article key={movie.id} className="ott-card">
            <div className="ott-poster">
              {movie.posterUrl ? <img src={movie.posterUrl} alt={movie.title + " poster"} loading="lazy" onError={event=>{event.currentTarget.style.display="none";}}/> : null}
              <Film size={30} className="ott-poster-fallback" aria-hidden="true"/>
              <span className="ott-language">{movie.language}</span>
              <button type="button" disabled={!storageReady} aria-label={isSaved ? "Remove "+movie.title+" from saved movies" : "Save "+movie.title} aria-pressed={isSaved} className="ott-save" onClick={()=>toggleSaved(movie)}>{isSaved ? <BookmarkCheck size={18}/> : <Bookmark size={18}/>}</button>
            </div>
            <div className="ott-card-body">
              <div className="ott-platforms">{movie.platforms.length ? movie.platforms.map(name=><span key={name}><Tv size={12}/>{name}</span>) : <span>Platform not announced</span>}</div>
              <h3>{movie.title}</h3>
              <p className="ott-release-date"><CalendarDays size={15}/><time dateTime={movie.releaseDate || undefined}>{dateLabel(movie.releaseDate)}</time></p>
              <p className="ott-date-note">{movie.dateCertainty === "expected" ? "Expected date" : movieStatus === "unannounced" ? "Awaiting a release date" : movieStatus === "streaming" ? "Reported streaming release" : "Reported release date"}</p>
              {view === "saved" && feed && !feed.releases.some(release=>release.id===movie.id) && <p className="ott-date-note">Saved from an earlier listing · check the source for updates</p>}
              <a href={movie.sourceUrl} target="_blank" rel="noreferrer">Details on Cinebuds<ExternalLink size={12}/></a>
            </div>
          </article>;
        })}
      </div>
      {!filtered.length && !error && <div className="ott-empty"><Bookmark size={28}/><h3>{view==="saved" ? "Your movie night starts here." : "No movies match these filters."}</h3><p>{view==="saved" ? "Save a movie using the bookmark on its poster." : "Try another language, platform or release status."}</p><button type="button" onClick={()=>{setQuery("");setLanguage("");setPlatform("");if(view==="saved")setView("upcoming");}}>Browse releases</button></div>}
      </>}
    <div className="ott-source-note">
      <span><Check size={14}/>Release details reported by <a href="https://cinebuds.com/" target="_blank" rel="noreferrer">Cinebuds</a>. Dates can change; availability varies by region.</span>
      {feed && <span>Fetched {new Intl.DateTimeFormat("en-IN",{day:"numeric",month:"short",hour:"numeric",minute:"2-digit",timeZone:"Asia/Kolkata"}).format(new Date(feed.fetchedAt))} IST · cached up to 1 hour</span>}
    </div>
  </section>;
}
