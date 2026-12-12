"use client";

import React from "react";
import Link from "next/link";
import { MailSearch } from "lucide-react";
import { PLATFORM_THEMES } from "@/lib/platform-theme";
import type { PlatformId } from "@/types/alert";

interface NavbarProps {
  platform?: PlatformId;
  totalAlertsCount?: number;
  onOpenLookupDrawer?: () => void;
  rightSlot?: React.ReactNode;
}

function PlatformSwitcher({ activePlatform }: { activePlatform: PlatformId }) {
  return (
    <nav
      aria-label="Ticketing platform"
      className="inline-flex items-center gap-1 rounded-xl border border-[#27272a] bg-[#121215] p-1"
    >
      <Link
        href="/"
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
          activePlatform === "district"
            ? "border border-[#8b5cf6]/50 bg-[#7c3aed]/20 text-[#c4b5fd]"
            : "border border-transparent text-zinc-400 hover:text-zinc-200"
        }`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[#8b5cf6]" />
        <span>District</span>
      </Link>

      <Link
        href="/bookmyshow-theatres"
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
          activePlatform === "bookmyshow"
            ? "border border-[#f84464]/50 bg-[#f84464]/20 text-[#fda4af]"
            : "border border-transparent text-zinc-400 hover:text-zinc-200"
        }`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[#f84464]" />
        <span>BookMyShow</span>
      </Link>
    </nav>
  );
}

export function Navbar({
  platform = "district",
  totalAlertsCount = 0,
  onOpenLookupDrawer,
  rightSlot,
}: NavbarProps) {
  const theme = PLATFORM_THEMES[platform];

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#09090b]/75 backdrop-blur-xl supports-[backdrop-filter]:bg-[#09090b]/60">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Left: Brand + Tracking Hyderabad Pill */}
        <div className="flex items-center gap-3">
          <Link
            href={platform === "bookmyshow" ? "/bookmyshow-theatres" : "/"}
            className="flex items-center gap-2.5"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Seat Alerter logo"
              className="h-8 w-8 rounded-xl object-contain ring-1 ring-white/10"
            />
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-zinc-50 sm:text-base">
              Seat <span className={theme.accentText}>Alerter</span>
            </span>
          </Link>

          <div className="hidden items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/[0.08] px-2.5 py-0.5 text-[11px] font-medium tracking-tight text-emerald-400 md:flex">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            Tracking Hyderabad
          </div>
        </div>

        {/* Center: Platform Switcher (Desktop/Tablet) */}
        <div className="hidden sm:flex">
          <PlatformSwitcher activePlatform={platform} />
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
        <PlatformSwitcher activePlatform={platform} />
      </div>
    </header>
  );
}
