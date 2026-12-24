import React, { Suspense } from "react";
import { Navbar } from "@/frontend/components/Navbar";
import { SeatWatchDashboard } from "@/frontend/components/seat-watch/SeatWatchDashboard";

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#09090b]" role="status" aria-label="Loading Seat Watch">
          <Navbar rightSlot={<a href="/watchlist" className="text-xs text-zinc-400">Your watches</a>} />
          <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
            <div className="h-12 w-3/4 rounded-lg bg-zinc-900 motion-safe:animate-pulse" />
            <div className="h-4 w-1/2 rounded bg-zinc-900 motion-safe:animate-pulse" />
            <div className="h-96 rounded-2xl border border-zinc-800 bg-[#121215] motion-safe:animate-pulse" />
          </div>
        </div>
      }
    >
      <div className="seat-watch-feature"><SeatWatchDashboard /></div>
    </Suspense>
  );
}
