"use client";

import React, { useEffect, useRef, useState } from "react";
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
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#27272a] bg-[#121215] px-2.5 text-xs font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-900 transition-colors cursor-pointer shrink-0"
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
          {CITY_LIST.map((option) => {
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
  const seatWatchActive = usePathname().startsWith("/seat-watch");

  return (
    <nav
      aria-label="Ticketing platform"
      className="inline-flex items-center gap-1 rounded-xl border border-[#27272a] bg-[#121215] p-1"
    >
      <Link
        href={`/${qs}`}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
          !seatWatchActive && activePlatform === "district"
            ? "border border-[#8b5cf6]/50 bg-[#7c3aed]/20 text-[#c4b5fd]"
            : "border border-transparent text-zinc-400 hover:text-zinc-200"
        }`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[#8b5cf6]" />
        <span>District</span>
      </Link>

      <Link
        href={`/bookmyshow-theatres${qs}`}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
          !seatWatchActive && activePlatform === "bookmyshow"
            ? "border border-[#f84464]/50 bg-[#f84464]/20 text-[#fda4af]"
            : "border border-transparent text-zinc-400 hover:text-zinc-200"
        }`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[#f84464]" />
        <span>BookMyShow</span>
      </Link>
      <Link
        href="/seat-watch"
        aria-current={seatWatchActive ? "page" : undefined}
        className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${seatWatchActive ? "border-amber-200/30 bg-amber-200/10 text-amber-100" : "border-transparent text-zinc-400 hover:text-zinc-200"}`}
      >Seat Watch</Link>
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
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#09090b]/75 backdrop-blur-xl supports-[backdrop-filter]:bg-[#09090b]/60">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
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
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Seat Alerter logo"
              className="h-8 w-8 rounded-xl object-contain ring-1 ring-white/10"
            />
            <span className="font-editorial hidden sm:inline text-[21px] tracking-[-0.02em] text-zinc-50 sm:text-base">
              Seat <span className={theme.accentText}>Alerter</span>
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

        {/* Right: Manage / Close Alerts Button or custom slot */}
        {onOpenLookupDrawer ? (
          <button
            type="button"
            onClick={onOpenLookupDrawer}
            className="inline-flex h-10 sm:h-9 items-center gap-2 rounded-lg border border-[#27272a] bg-[#121215] px-3 sm:px-3.5 text-xs font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-900 transition-colors cursor-pointer shrink-0"
          >
            <MailSearch className={`h-3.5 w-3.5 ${theme.accentText}`} />
            <span className="sm:hidden">Alerts</span>
            <span className="hidden sm:inline">Manage / Close Alerts</span>
            <span
              className={`font-mono-num inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold ${theme.countBadge}`}
            >
              {totalAlertsCount}
            </span>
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
