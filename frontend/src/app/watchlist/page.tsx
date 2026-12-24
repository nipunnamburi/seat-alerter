import { Suspense } from "react";
import { SeatWatchList } from "@/frontend/components/seat-watch/SeatWatchList";
export default function WatchlistPage() {
  return <div className="seat-watch-feature"><Suspense fallback={<p role="status">Loading saved seat alerts…</p>}><SeatWatchList/></Suspense></div>;
}
