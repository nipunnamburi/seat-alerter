export type Platform = "district" | "bookmyshow";
export type City = "hyderabad" | "bengaluru";
export type SeatState = "available" | "booked" | "held" | "blocked";
export type WatchStatus =
  | "WATCHING"
  | "SEAT_MATCHED"
  | "ERROR_BLOCKED"
  | "EXPIRED"
  | "PAUSED";
export type TriggerReason = "NEWLY_UNBLOCKED_ROW" | "HOLD_RELEASED";

export interface SeatHistoryEntry {
  lastAvailableAt?: string;
  unavailableSince?: string;
  lastState?: SeatState;
}

export type SeatStatesMap = Record<string, SeatState>;
export type AvailableHistoryMap = Record<string, SeatHistoryEntry>;

export interface SeatCluster {
  row: string;
  seatIds: string[];
  label: string; // e.g. "D4–D6" or "E5"
  count: number;
  reason: TriggerReason;
}

export interface SeatWatchDTO {
  id: string;
  email: string;
  platform: Platform;
  city: City;
  sourceUrl: string;
  movieTitle: string;
  language: string | null;
  venueName: string;
  screen: string | null;
  showDate: string;
  showTimeIst: string;
  targetRows: string[];
  targetSeats: string[];
  seatRange: string | null;
  minConsecutive: number;
  watchHolds: boolean;
  lastCheckedAt: string | null;
  lastStatus: WatchStatus;
  lastError: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  latestSnapshot?: {
    totalSeats: number;
    availableCount: number;
    capturedAt: string;
  } | null;
  lastAlert?: {
    seatIds: string[];
    triggerReason: string;
    sentAt: string;
  } | null;
}

export interface ParsedUrlMetadata {
  platform: Platform | null;
  city: City | null;
  movieTitle: string | null;
  language: string | null;
  venueName: string | null;
  screen: string | null;
  showDate: string | null;
  showTimeIst: string | null;
  movieCode: string | null;
  notes: string[];
}

export interface DistrictShowtimeOption {
  id: string;
  cinemaName: string;
  locality?: string;
  showDate: string; // YYYY-MM-DD
  showTimeIst: string; // e.g. "07:30 PM"
  language?: string;
  screenFormat?: string;
  screen?: string;
  bookingUrl?: string;
}

export interface PlatformTheme {
  key: Platform;
  label: string;
  shortLabel: string;
  accent: string;
  button: string;
  soft: string;
  border: string;
}

export const PLATFORM_THEMES: Record<Platform, PlatformTheme> = {
  district: {
    key: "district",
    label: "District",
    shortLabel: "DISTRICT",
    accent: "#B99A66",
    button: "#D0B17A",
    soft: "rgba(185, 154, 102, 0.16)",
    border: "rgba(185, 154, 102, 0.35)",
  },
  bookmyshow: {
    key: "bookmyshow",
    label: "BookMyShow",
    shortLabel: "BOOKMYSHOW",
    accent: "#B99A66",
    button: "#D0B17A",
    soft: "rgba(185, 154, 102, 0.16)",
    border: "rgba(185, 154, 102, 0.35)",
  },
};

export const CITY_META: Record<
  City,
  { key: City; label: string; short: string; upper: string }
> = {
  hyderabad: {
    key: "hyderabad",
    label: "Hyderabad",
    short: "HYD",
    upper: "HYDERABAD",
  },
  bengaluru: {
    key: "bengaluru",
    label: "Bengaluru",
    short: "BLR",
    upper: "BENGALURU",
  },
};

export interface LayoutSeat {
  id: string;
  section: string;
  row: string;
  column: number;
  label: string | null;
  state: SeatState;
}
export interface SeatLayout {
  sourceUrl: string;
  capturedAt: string;
  seats: LayoutSeat[];
  provenance: 'rendered-page' | 'browser-import' | 'independent-listing';
}
export interface TheatreListing {
  id: string;
  name: string;
  url: string;
  platform: Platform;
  source?: "district" | "bookmyshow" | "hyderabadtheatres";
  locality?: string;
  screenCount?: number | null;
  guideUrl?: string;
}

export interface DistrictMovieOption { id: string; title: string; language?: string; url: string; code?: string; posterUrl?: string }
export interface DistrictMovieDay { date: string; movies: DistrictMovieOption[]; shows?: DistrictShowOption[] }
export interface DistrictShowOption { id:string; catalogueCinemaId?:string; title:string; language?:string; cinemaName:string; showDate:string; showTimeIst:string; screen?:string; screenFormat?:string; premiumLabel?:string; bookingUrl:string }
export interface DistrictCinemaShow { id: string; movieTitle: string; language?: string; showDate: string; showTimeIst: string; cinemaName: string; screen?: string; screenFormat?: string; bookingUrl?: string }
