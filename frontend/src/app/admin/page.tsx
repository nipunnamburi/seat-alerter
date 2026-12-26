"use client";
import { useEffect, useState } from "react";
import { defaultSettings, type SiteSettings } from "@/shared/admin/settings";

const features = [
  ["seatWatch", "Seat Watch", "Seat availability tools and saved seat watches."],
  ["ott", "OTT Tracker", "Streaming releases and OTT discovery."],
] as const;

export default function AdminPage() {
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState<SiteSettings>(defaultSettings);
  const [message, setMessage] = useState("");
  useEffect(() => {
    fetch("/api/admin", { cache: "no-store" }).then(async response => {
      if (response.ok) { setSettings((await response.json()).settings); setAuthenticated(true); }
    }).catch(() => setMessage("Unable to connect.")).finally(() => setLoading(false));
  }, []);
  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: form.get("username"), password: form.get("password") }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      const profile = await fetch("/api/admin", { cache: "no-store" });
      if (!profile.ok) throw new Error("Unable to load settings.");
      setSettings((await profile.json()).settings); setAuthenticated(true);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to sign in."); }
    finally { setBusy(false); }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/admin", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) });
      const result = await response.json();
      if (response.status === 401) setAuthenticated(false);
      if (!response.ok) throw new Error(result.error);
      setSettings(result.settings); setMessage("Settings saved. New requests use these settings immediately.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save."); }
    finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true);
    try {
      const response = await fetch("/api/admin", { method: "DELETE" });
      if (!response.ok) throw new Error("Unable to sign out.");
      setAuthenticated(false); setMessage("");
    } catch { setMessage("Unable to sign out. Please try again."); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto min-h-screen max-w-3xl px-6 py-12 text-[#eee4d4]">
    <a href="/" className="font-editorial text-3xl">Seat Alerter.</a>
    <div className="my-10 flex items-center justify-between gap-4"><h1 className="font-editorial text-5xl">{authenticated ? "Site controls" : "Admin sign in"}</h1>{authenticated && <button disabled={busy} onClick={logout} className="text-sm underline">Sign out</button>}</div>
    {loading ? <p role="status">Loading…</p> : authenticated ? <form onSubmit={save} className="space-y-8">
      <fieldset className="space-y-5 rounded-lg border border-[#3b342b] p-6"><legend className="px-2 font-editorial text-2xl">Public features</legend>
        {(["hyderabad", "bengaluru"] as const).map(city => (
          <fieldset key={city} className="space-y-4 border-b border-[#3b342b] pb-5">
            <legend className="mb-3 font-editorial text-2xl">{city === "hyderabad" ? "Hyderabad" : "Bangalore"}</legend>
            {(["district", "bookmyshow"] as const).map(provider => (
              <label key={provider} className="flex cursor-pointer justify-between gap-6 pl-4">
                {provider === "district" ? "District" : "BookMyShow"}
                <input type="checkbox" aria-label={`${city === "hyderabad" ? "Hyderabad" : "Bangalore"} ${provider === "district" ? "District" : "BookMyShow"}`} checked={settings.cities[city][provider]}
                  onChange={event => setSettings({ ...settings, cities: { ...settings.cities, [city]: { ...settings.cities[city], [provider]: event.target.checked } } })}
                  className="h-5 w-5 accent-[#d0b17a]" />
              </label>
            ))}
          </fieldset>
        ))}
        {features.map(([key, label, description]) => <label key={key} className="flex cursor-pointer items-start justify-between gap-6"><span><span className="block">{label}</span><span className="mt-1 block text-xs text-zinc-400">{description}</span></span><input type="checkbox" checked={settings[key]} onChange={event => setSettings({ ...settings, [key]: event.target.checked })} className="mt-1 h-5 w-5 accent-[#d0b17a]" /></label>)}
      </fieldset>
      <fieldset className="space-y-4 rounded-lg border border-[#3b342b] p-6"><legend className="px-2 font-editorial text-2xl">Lockdown mode</legend>
        <label className="flex justify-between gap-6">Show maintenance page<input type="checkbox" checked={settings.maintenance} onChange={event => setSettings({ ...settings, maintenance: event.target.checked })} className="h-5 w-5 accent-[#d0b17a]" /></label>
        <p className="text-xs leading-relaxed text-zinc-400">Public pages, APIs, and scheduled endpoint requests return HTTP 503. This admin page stays accessible.</p>
        <label className="block text-sm">Maintenance message<textarea required maxLength={240} value={settings.maintenanceMessage} onChange={event => setSettings({ ...settings, maintenanceMessage: event.target.value })} className="mt-2 min-h-24 w-full rounded border border-[#3b342b] bg-[#171512] p-3" /></label>
      </fieldset>
      <button disabled={busy} className="rounded bg-[#d0b17a] px-6 py-3 text-[#201b14] disabled:opacity-50">{busy ? "Saving…" : "Save settings"}</button>
    </form> : <form onSubmit={login} className="max-w-sm space-y-5">
      <label className="block">Username<input required name="username" autoComplete="username" className="mt-2 w-full rounded border border-[#3b342b] bg-[#171512] p-3" /></label>
      <label className="block">Password<input required type="password" name="password" autoComplete="current-password" className="mt-2 w-full rounded border border-[#3b342b] bg-[#171512] p-3" /></label>
      <button disabled={busy} className="rounded bg-[#d0b17a] px-6 py-3 text-[#201b14] disabled:opacity-50">{busy ? "Signing in…" : "Sign in"}</button>
    </form>}
    {message && <p role="status" className="mt-6 text-sm text-[#d0b17a]">{message}</p>}
  </main>;
}
