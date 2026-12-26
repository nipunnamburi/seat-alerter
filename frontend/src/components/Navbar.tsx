"use client";

import React, { useEffect, useRef, useState } from "react";
import { useSiteSettings } from "@/frontend/components/admin/SiteSettingsProvider";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, ChevronDown, MailSearch, MapPin } from "lucide-react";
import { CITY_LIST, CITIES, type CityCode } from "@/shared/lib/cities";
import { PLATFORM_THEMES } from "@/shared/lib/platform-theme";
import type { PlatformId } from "@/shared/types/alert";

interface NavbarProps {
  platform?: PlatformId;
  city?: CityCode;
  onChangeCity?: (city: CityCode) => void;
  totalAlertsCount?: number;
  onOpenLookupDrawer?: () => void;
  rightSlot?: React.ReactNode;
}

function CitySwitcher({
  city,
  onChangeCity,
  platform,
}: {
  city: CityCode;
  onChangeCity: (city: CityCode) => void;
  platform: PlatformId;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const theme = PLATFORM_THEMES[platform];
  const current = CITIES[city];
  const settings = useSiteSettings();

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="cinema-city inline-flex h-9 shrink-0 items-center gap-1.5 px-2 text-xs text-zinc-300 transition-colors"
      >
        <MapPin className={`h-3.5 w-3.5 ${theme.accentText}`} />
        <span>{current.label}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-zinc-500 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Select city"
          className="absolute left-0 z-50 mt-1.5 w-44 rounded-xl border border-[#27272a] bg-[#09090b] p-1 shadow-2xl"
        >
          {CITY_LIST.filter(option => settings.cities[option.code][platform]).map((option) => {
            const active = option.code === city;
            return (
              <button
                key={option.code}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  onChangeCity(option.code);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                  active
                    ? theme.softActiveRow
                    : "text-zinc-300 hover:bg-zinc-900 hover:text-zinc-100"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-medium">{option.label}</span>
                  <span className="font-mono-num rounded bg-zinc-800/80 px-1 py-0.5 text-[9px] font-semibold text-zinc-400">
                    {option.shortLabel}
                  </span>
                </div>
                {active && (
                  <Check className={`h-3.5 w-3.5 shrink-0 ${theme.accentText}`} />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PlatformSwitcher({
  activePlatform,
  city,
}: {
  activePlatform: PlatformId;
  city: CityCode;
}) {
  const qs = city !== "hyderabad" ? `?city=${encodeURIComponent(city)}` : "";
  const pathname = usePathname();
  const seatWatchActive = pathname.startsWith("/seat-watch");
  const watchlistActive = pathname.startsWith("/watchlist");

  const settings = useSiteSettings();
  const districtCity = settings.cities[city].district ? city : settings.cities.hyderabad.district ? "hyderabad" : "bengaluru";
  const bmsCity = settings.cities[city].bookmyshow ? city : settings.cities.hyderabad.bookmyshow ? "hyderabad" : "bengaluru";
  const cityQuery = (value: CityCode) => value === "hyderabad" ? "" : "?city=bengaluru";
  const links = [
    { enabled: Object.values(settings.cities).some(value => value.district), label: districtCity === "hyderabad" ? "District Hyd" : "District Bangalore", href: `/${cityQuery(districtCity)}`, active: !seatWatchActive && !watchlistActive && activePlatform === "district" },
    { enabled: Object.values(settings.cities).some(value => value.bookmyshow), label: "BookMyShow", href: `/bookmyshow-theatres${cityQuery(bmsCity)}`, active: !seatWatchActive && !watchlistActive && activePlatform === "bookmyshow" },
    { enabled: settings.seatWatch, label: "Seat Watch", href: "/seat-watch", active: seatWatchActive },
    { enabled: settings.ott, label: "OTT Tracker", href: "/watchlist/ott", active: watchlistActive },
  ];

  return (
    <nav aria-label="Explore Seat Alerter" className="cinema-nav">
      {links.filter(link => link.enabled).map(link => (
        <Link key={link.label} href={link.href} aria-current={link.active ? "page" : undefined}>
          {link.label}
        </Link>
      ))}
    </nav>
  );
}

export function Navbar({
  platform = "district",
  city = "hyderabad",
  onChangeCity,
  totalAlertsCount = 0,
  onOpenLookupDrawer,
  rightSlot,
}: NavbarProps) {
  const theme = PLATFORM_THEMES[platform];
  const qs = city !== "hyderabad" ? `?city=${encodeURIComponent(city)}` : "";

  return (
    <header className="cinema-header sticky top-0 z-40">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8">
        {/* Left: Brand + City Switcher */}
        <div className="flex items-center gap-3">
          <Link
            href={
              platform === "bookmyshow"
                ? `/bookmyshow-theatres${qs}`
                : `/${qs}`
            }
            className="flex items-center gap-2.5 shrink-0"
          >
            <span className="font-editorial whitespace-nowrap text-2xl tracking-tight text-[#f3eadb] sm:text-3xl">
              Seat Alerter<span className="text-[#b99a66]">.</span>
            </span>
          </Link>

          {onChangeCity && (
            <CitySwitcher
              city={city}
              onChangeCity={onChangeCity}
              platform={platform}
            />
          )}
        </div>

        {/* Center: Platform Switcher (Desktop/Tablet) */}
        <div className="hidden sm:flex">
          <PlatformSwitcher activePlatform={platform} city={city} />
        </div>

        {/* Right: Manage alerts Button or custom slot */}
        {onOpenLookupDrawer ? (
          <button
            type="button"
            onClick={onOpenLookupDrawer}
            className="cinema-manage inline-flex h-9 shrink-0 items-center gap-2 text-xs transition-colors"
          >
            <MailSearch className={`h-3.5 w-3.5 ${theme.accentText}`} />
            <span className="sm:hidden">Alerts</span>
            <span className="hidden sm:inline">Manage alerts</span>
            {totalAlertsCount > 0 && <span className="text-[#b99a66]">({totalAlertsCount})</span>}
          </button>
        ) : (
          rightSlot ?? (
            <span className="font-mono-num inline-flex h-9 items-center rounded-lg border border-[#27272a] bg-[#121215] px-3 text-[11px] font-medium text-zinc-300">
              Zero-Login Alerts
            </span>
          )
        )}
      </div>

      {/* Mobile Platform Switcher */}
      <div className="flex justify-center border-t border-white/[0.06] px-4 py-2 sm:hidden">
        <PlatformSwitcher activePlatform={platform} city={city} />
      </div>
    </header>
  );
}
