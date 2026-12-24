"use client";
import { useSiteSettings } from "@/frontend/components/admin/SiteSettingsProvider";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Tv } from "lucide-react";

export function WatchlistNavigation() {
  const settings = useSiteSettings();
  const path = usePathname();
  return <nav className="watchlist-navigation" aria-label="Watchlist sections">
    {settings.seatWatch && <Link href="/watchlist" aria-current={path==="/watchlist" ? "page" : undefined}><Bell size={16}/>Seat alerts</Link>}
    <Link href="/watchlist/ott" aria-current={path.startsWith("/watchlist/ott") ? "page" : undefined}><Tv size={16}/>OTT Tracker</Link>
  </nav>;
}
