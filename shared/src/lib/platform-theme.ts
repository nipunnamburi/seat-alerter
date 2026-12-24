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
    selectionClass: "selection:bg-[#8b5cf6]/30 selection:text-white",
    ambientGlowClass:
      "bg-[radial-gradient(ellipse_60%_35%_at_50%_0%,rgba(124,58,237,0.14),transparent)]",
    accentText: "text-[#a78bfa]",
    accentTextSoft: "text-[#c4b5fd]",
    accentDot: "bg-[#8b5cf6]",
    badgePill:
      "border border-[#8b5cf6]/40 bg-[#8b5cf6]/15 text-[#c4b5fd]",
    countBadge: "bg-[#8b5cf6]/15 text-[#c4b5fd]",
    primaryButton:
      "bg-[#7c3aed] text-white shadow-[0_0_24px_rgba(124,58,237,0.35)] hover:bg-[#6d28d9]",
    primaryButtonSmall: "bg-[#7c3aed] text-white hover:bg-[#6d28d9]",
    outlineButton:
      "border-[#8b5cf6]/35 bg-[#8b5cf6]/10 text-[#c4b5fd] hover:border-[#8b5cf6]/60 hover:bg-[#8b5cf6]/20",
    softActiveRow: "bg-[#8b5cf6]/15 text-zinc-100",
    softActiveBorderRow:
      "border-[#8b5cf6]/60 bg-[#8b5cf6]/15 text-zinc-100",
    pillActive: "border-[#8b5cf6] bg-[#8b5cf6]/20 text-[#c4b5fd]",
    checkboxActive: "border-[#8b5cf6] bg-[#7c3aed] text-white",
    dashedAction:
      "border-[#8b5cf6]/45 bg-[#8b5cf6]/10 text-[#c4b5fd] hover:bg-[#8b5cf6]/20",
    inputFocus: "focus:border-[#8b5cf6] focus:outline-none",
    inputFocusWithRing:
      "focus:border-[#8b5cf6] focus:outline-none focus:ring-1 focus:ring-[#8b5cf6]/40",
    iconBox: "border-[#8b5cf6]/35 bg-[#8b5cf6]/15 text-[#a78bfa]",
    linkAccent: "text-[#a78bfa] hover:text-[#c4b5fd]",
    watchlistVariantHover:
      "hover:border-[#8b5cf6]/60 hover:bg-[#8b5cf6]/15 hover:text-[#c4b5fd]",
    statusPill:
      "border border-[#8b5cf6]/35 bg-[#8b5cf6]/15 text-[#c4b5fd]",
    heroBadge:
      "border-[#8b5cf6]/35 bg-[#7c3aed]/15 text-[#c4b5fd]",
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
    selectionClass: "selection:bg-[#f84464]/30 selection:text-white",
    ambientGlowClass:
      "bg-[radial-gradient(ellipse_60%_35%_at_50%_0%,rgba(248,68,100,0.14),transparent)]",
    accentText: "text-[#f84464]",
    accentTextSoft: "text-[#fda4af]",
    accentDot: "bg-[#f84464]",
    badgePill:
      "border border-[#f84464]/40 bg-[#f84464]/15 text-[#fda4af]",
    countBadge: "bg-[#f84464]/15 text-[#fda4af]",
    primaryButton:
      "bg-[#f84464] text-white shadow-[0_0_24px_rgba(248,68,100,0.35)] hover:bg-[#e02e4f]",
    primaryButtonSmall: "bg-[#f84464] text-white hover:bg-[#e02e4f]",
    outlineButton:
      "border-[#f84464]/35 bg-[#f84464]/10 text-[#fda4af] hover:border-[#f84464]/60 hover:bg-[#f84464]/20",
    softActiveRow: "bg-[#f84464]/15 text-zinc-100",
    softActiveBorderRow:
      "border-[#f84464]/60 bg-[#f84464]/15 text-zinc-100",
    pillActive: "border-[#f84464] bg-[#f84464]/20 text-[#fda4af]",
    checkboxActive: "border-[#f84464] bg-[#f84464] text-white",
    dashedAction:
      "border-[#f84464]/45 bg-[#f84464]/10 text-[#fda4af] hover:bg-[#f84464]/20",
    inputFocus: "focus:border-[#f84464] focus:outline-none",
    inputFocusWithRing:
      "focus:border-[#f84464] focus:outline-none focus:ring-1 focus:ring-[#f84464]/40",
    iconBox: "border-[#f84464]/35 bg-[#f84464]/15 text-[#f84464]",
    linkAccent: "text-[#f84464] hover:text-[#fda4af]",
    watchlistVariantHover:
      "hover:border-[#f84464]/60 hover:bg-[#f84464]/15 hover:text-[#fda4af]",
    statusPill:
      "border border-[#f84464]/35 bg-[#f84464]/15 text-[#fda4af]",
    heroBadge:
      "border-[#f84464]/35 bg-[#f84464]/15 text-[#fda4af]",
  },
};
