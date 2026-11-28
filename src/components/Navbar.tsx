"use client";

import React from "react";
import { MailSearch, Ticket } from "lucide-react";

interface NavbarProps {
  totalAlertsCount: number;
  onOpenLookupDrawer: () => void;
}

export function Navbar({ totalAlertsCount, onOpenLookupDrawer }: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-[#27272a] bg-[#09090b]/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        {/* Left: Brand + Tracking Hyderabad Pill */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#8b5cf6]/40 bg-[#8b5cf6]/15 text-[#a78bfa] shadow-[0_0_16px_rgba(139,92,246,0.2)]">
              <Ticket className="h-4 w-4" />
            </div>
            <span className="text-base font-semibold tracking-tight text-zinc-100 sm:text-lg">
              Seat <span className="text-[#a78bfa]">Alerter</span>
            </span>
          </div>

          <div className="hidden items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400 sm:flex">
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
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#27272a] bg-[#121215] px-3.5 text-xs font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-900 transition-colors cursor-pointer"
        >
          <MailSearch className="h-3.5 w-3.5 text-[#a78bfa]" />
          <span>Manage / Close Alerts</span>
          <span className="font-mono-num inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#8b5cf6]/15 px-1.5 text-[11px] font-semibold text-[#c4b5fd]">
            {totalAlertsCount}
          </span>
        </button>
      </div>
    </header>
  );
}
