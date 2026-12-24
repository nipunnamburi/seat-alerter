import React, { Suspense } from "react";
import { SeatWatchDashboard } from "@/frontend/components/seat-watch/SeatWatchDashboard";

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#09090B] font-mono text-xs text-zinc-500">
          Loading seat-watch...
        </div>
      }
    >
      <div className="seat-watch-feature"><SeatWatchDashboard /></div>
    </Suspense>
  );
}
