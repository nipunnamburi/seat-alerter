import type { Metadata } from "next";
import { Navbar } from "@/frontend/components/Navbar";
import { WatchlistNavigation } from "@/frontend/components/ott/WatchlistNavigation";
import "../seat-watch/seat-watch.css";
import "./watchlist.css";

export const metadata: Metadata = { title:"OTT Tracker | Seat Alerter" };
export default function WatchlistLayout({children}:{children:React.ReactNode}) {
  return <div className="cinema-app min-h-screen bg-[#09090b] text-zinc-100">
    <Navbar/>
    <main className="watchlist-page mx-auto max-w-7xl px-4 pb-16 pt-10 sm:px-6 lg:px-8">
      <div className="watchlist-intro">
        <p className="ott-eyebrow">Seat Alerter / OTT Tracker</p>
        <h1 className="font-editorial">Keep the movies coming.</h1>
        <p>Discover the next films coming to streaming.</p>
      </div>
      <WatchlistNavigation/>
      {children}
    </main>
  </div>;
}
