import type { PlatformId } from "@/shared/types/alert";

export interface PlatformTheme {
  id: PlatformId;
  name: string;
  badgeLabel: string;
  heroTitle: string;
  heroSubtitle: string;
  watchlistSubtitle: string;
  theatreSearchPlaceholder: string;
  bookingCtaLabel: string;
  bookingBaseUrl: string;
  selectionClass: string;
  ambientGlowClass: string;
  accentText: string;
  accentTextSoft: string;
  accentDot: string;
  badgePill: string;
  countBadge: string;
  primaryButton: string;
  primaryButtonSmall: string;
  outlineButton: string;
  softActiveRow: string;
  softActiveBorderRow: string;
  pillActive: string;
  checkboxActive: string;
  dashedAction: string;
  inputFocus: string;
  inputFocusWithRing: string;
  iconBox: string;
  linkAccent: string;
  watchlistVariantHover: string;
  statusPill: string;
  heroBadge: string;
}

export const PLATFORM_THEMES: Record<PlatformId, PlatformTheme> = {
  district: {
    id: "district",
    name: "District",
    badgeLabel: "District • Hyderabad",
    heroTitle: "Never miss a Hyderabad ticket drop.",
    heroSubtitle:
      "Zero login required. Pick a movie, District theatre, date, and email — we'll ping you the second bookings open.",
    watchlistSubtitle:
      "Current & upcoming releases on District — separate alerts available per language.",
    theatreSearchPlaceholder:
      "Search PVR Nexus, INOX, Cinepolis, 70MM, Atmos...",
    bookingCtaLabel: "Book on District",
    bookingBaseUrl: "https://www.district.in/movies?city=hyderabad",
    selectionClass: "selection:bg-[#b99a66]/30 selection:text-white",
    ambientGlowClass:
      "bg-[radial-gradient(ellipse_60%_35%_at_50%_0%,rgba(124,58,237,0.14),transparent)]",
    accentText: "text-[#d6bb8c]",
    accentTextSoft: "text-[#e3cfaa]",
    accentDot: "bg-[#b99a66]",
    badgePill:
      "border border-[#b99a66]/40 bg-[#b99a66]/15 text-[#e3cfaa]",
    countBadge: "bg-[#b99a66]/15 text-[#e3cfaa]",
    primaryButton:
      "bg-[#d0b17a] text-[#201b14] hover:bg-[#e1c89d]",
    primaryButtonSmall: "bg-[#d0b17a] text-[#201b14] hover:bg-[#e1c89d]",
    outlineButton:
      "border-[#b99a66]/35 bg-[#b99a66]/10 text-[#e3cfaa] hover:border-[#b99a66]/60 hover:bg-[#b99a66]/20",
    softActiveRow: "bg-[#b99a66]/15 text-zinc-100",
    softActiveBorderRow:
      "border-[#b99a66]/60 bg-[#b99a66]/15 text-zinc-100",
    pillActive: "border-[#b99a66] bg-[#b99a66]/20 text-[#e3cfaa]",
    checkboxActive: "border-[#b99a66] bg-[#d0b17a] text-[#201b14]",
    dashedAction:
      "border-[#b99a66]/45 bg-[#b99a66]/10 text-[#e3cfaa] hover:bg-[#b99a66]/20",
    inputFocus: "focus:border-[#b99a66] focus:outline-none",
    inputFocusWithRing:
      "focus:border-[#b99a66] focus:outline-none focus:ring-1 focus:ring-[#b99a66]/40",
    iconBox: "border-[#b99a66]/35 bg-[#b99a66]/15 text-[#d6bb8c]",
    linkAccent: "text-[#d6bb8c] hover:text-[#e3cfaa]",
    watchlistVariantHover:
      "hover:border-[#b99a66]/60 hover:bg-[#b99a66]/15 hover:text-[#e3cfaa]",
    statusPill:
      "border border-[#b99a66]/35 bg-[#b99a66]/15 text-[#e3cfaa]",
    heroBadge:
      "border-[#b99a66]/35 bg-[#d0b17a]/15 text-[#e3cfaa]",
  },
  bookmyshow: {
    id: "bookmyshow",
    name: "BookMyShow",
    badgeLabel: "BookMyShow • Hyderabad",
    heroTitle: "Never miss a Hyderabad ticket drop.",
    heroSubtitle:
      "Zero login required. Pick a movie, BookMyShow theatre, date, and email — we'll ping you the second bookings open.",
    watchlistSubtitle:
      "Current & upcoming releases on BookMyShow — separate alerts available per language.",
    theatreSearchPlaceholder:
      "Search AMB, Prasads, AAA, PVR, Sandhya, Atmos...",
    bookingCtaLabel: "Book on BookMyShow",
    bookingBaseUrl: "https://in.bookmyshow.com/explore/movies-hyderabad",
    selectionClass: "selection:bg-[#b99a66]/30 selection:text-white",
    ambientGlowClass:
      "bg-[radial-gradient(ellipse_60%_35%_at_50%_0%,rgba(248,68,100,0.14),transparent)]",
    accentText: "text-[#b99a66]",
    accentTextSoft: "text-[#e3cfaa]",
    accentDot: "bg-[#b99a66]",
    badgePill:
      "border border-[#b99a66]/40 bg-[#b99a66]/15 text-[#e3cfaa]",
    countBadge: "bg-[#b99a66]/15 text-[#e3cfaa]",
    primaryButton:
      "bg-[#d0b17a] text-[#201b14] hover:bg-[#e1c89d]",
    primaryButtonSmall: "bg-[#d0b17a] text-[#201b14] hover:bg-[#e1c89d]",
    outlineButton:
      "border-[#b99a66]/35 bg-[#b99a66]/10 text-[#e3cfaa] hover:border-[#b99a66]/60 hover:bg-[#b99a66]/20",
    softActiveRow: "bg-[#b99a66]/15 text-zinc-100",
    softActiveBorderRow:
      "border-[#b99a66]/60 bg-[#b99a66]/15 text-zinc-100",
    pillActive: "border-[#b99a66] bg-[#b99a66]/20 text-[#e3cfaa]",
    checkboxActive: "border-[#b99a66] bg-[#d0b17a] text-[#201b14]",
    dashedAction:
      "border-[#b99a66]/45 bg-[#b99a66]/10 text-[#e3cfaa] hover:bg-[#b99a66]/20",
    inputFocus: "focus:border-[#b99a66] focus:outline-none",
    inputFocusWithRing:
      "focus:border-[#b99a66] focus:outline-none focus:ring-1 focus:ring-[#b99a66]/40",
    iconBox: "border-[#b99a66]/35 bg-[#b99a66]/15 text-[#b99a66]",
    linkAccent: "text-[#b99a66] hover:text-[#e3cfaa]",
    watchlistVariantHover:
      "hover:border-[#b99a66]/60 hover:bg-[#b99a66]/15 hover:text-[#e3cfaa]",
    statusPill:
      "border border-[#b99a66]/35 bg-[#b99a66]/15 text-[#e3cfaa]",
    heroBadge:
      "border-[#b99a66]/35 bg-[#b99a66]/15 text-[#e3cfaa]",
  },
};
