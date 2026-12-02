"use client";

import React from "react";
import { MailSearch } from "lucide-react";

interface NavbarProps {
  totalAlertsCount: number;
  onOpenLookupDrawer: () => void;
}

export function Navbar({ totalAlertsCount, onOpenLookupDrawer }: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#09090b]/75 backdrop-blur-xl supports-[backdrop-filter]:bg-[#09090b]/60">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Left: Brand + Tracking Hyderabad Pill */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt="Seat Alerter logo"
              className="h-8 w-8 rounded-xl object-contain ring-1 ring-white/10"
            />
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-zinc-50 sm:text-base">
              Seat <span className="text-[#fb7185]">Alerter</span>
            </span>
          </div>

          <div className="hidden items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/[0.08] px-2.5 py-0.5 text-[11px] font-medium tracking-tight text-emerald-400 sm:flex">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            Tracking Hyderabad
          </div>
        </div>

        {/* Right: Manage / Close Alerts Button */}
        <button
          type="button"
          onClick={onOpenLookupDrawer}
          className="inline-flex h-10 sm:h-9 items-center gap-2 rounded-lg border border-[#27272a] bg-[#121215] px-3 sm:px-3.5 text-xs font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-900 transition-colors cursor-pointer shrink-0"
        >
          <MailSearch className="h-3.5 w-3.5 text-[#fb7185]" />
          <span className="sm:hidden">Alerts</span>
          <span className="hidden sm:inline">Manage / Close Alerts</span>
          <span className="font-mono-num inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#e11d48]/15 px-1.5 text-[11px] font-semibold text-[#fda4af]">
            {totalAlertsCount}
          </span>
        </button>
      </div>
    </header>
  );
}
