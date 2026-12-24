"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { defaultSettings, settingsSchema } from "@/shared/admin/settings";
const SettingsContext = createContext(defaultSettings);
export function SiteSettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState(defaultSettings);
  useEffect(() => {
    const refresh = () => {
      void fetch("/api/site-settings", { cache: "no-store" })
        .then(response => response.ok ? response.json() : null)
        .then(data => { const result = settingsSchema.safeParse(data); if (result.success) setSettings(result.data); })
        .catch(() => {});
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  return <SettingsContext.Provider value={settings}>{children}</SettingsContext.Provider>;
}
export const useSiteSettings = () => useContext(SettingsContext);
