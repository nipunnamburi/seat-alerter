export interface BmsTheatreRecord {
  id: string;
  city?: string;
  bmsVenueCode: string;
  name: string;
  normalizedName: string;
  areaOrLocality: string | null;
  latitude: number | null;
  longitude: number | null;
  sourceUrl: string | null;
  isActive: boolean;
  lastSyncedAt: Date | null;
}

export interface BmsShowtimeSlot {
  movieTitle: string;
  movieKey: string;
  showDate: string;
  showTimes: string[];
  format?: string;
  bookingUrl?: string;
}

export type BmsFetchResult =
  | { status: "ok"; shows: BmsShowtimeSlot[] }
  | { status: "blocked"; httpStatus: number; reason: string }
  | { status: "error"; httpStatus?: number; reason: string };
